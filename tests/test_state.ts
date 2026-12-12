import assert from 'node:assert/strict';
import test from 'node:test';
import { getDb } from '../backend/db/database.ts';
import { setFailMode } from '../backend/mock_hospital/router.ts';
import {
  canTransition,
  getJourney,
  getOrCreateJourney,
  JourneyState,
  transitionState,
  updateSlots,
} from '../backend/state/machine.ts';
import { executeTool } from '../backend/tools/registry.ts';
import { seedDatabase } from '../data/seed.ts';

test.beforeEach(() => {
  getDb(':memory:');
  seedDatabase(true);
});

test('FSM enforces valid and invalid transitions and allows any state -> ESCALATED', () => {
  assert.equal(canTransition(JourneyState.NEW_INTERACTION, JourneyState.REGISTRATION), true);
  assert.equal(canTransition(JourneyState.NEW_INTERACTION, JourneyState.APPOINTMENT_CONFIRMED), false);
  assert.equal(canTransition(JourneyState.SCHEDULING, JourneyState.ESCALATED), true);
  assert.equal(canTransition(JourneyState.PREPARATION, JourneyState.ESCALATED), true);

  const sid = 'test_fsm_1';
  getOrCreateJourney(sid, '+919800001111', 'en');

  // Invalid jump directly to APPOINTMENT_CONFIRMED must be rejected and logged
  const bad = transitionState(sid, JourneyState.APPOINTMENT_CONFIRMED, 'llm', 'Skip steps');
  assert.equal(bad.ok, false);
  assert.equal(getJourney(sid)?.current_state, JourneyState.NEW_INTERACTION);

  const auditRow = getDb()
    .prepare("SELECT * FROM audit_events WHERE session_id = ? AND type = 'audit'")
    .get(sid) as Record<string, unknown> | undefined;
  assert.ok(auditRow, 'Rejected transition must be logged in audit_events');

  // Valid transition path
  assert.equal(transitionState(sid, JourneyState.REGISTRATION, 'rules', 'New caller').ok, true);
  assert.equal(transitionState(sid, JourneyState.SCHEDULING, 'rules', 'Registered').ok, true);
  assert.equal(transitionState(sid, JourneyState.ESCALATED, 'rules', 'Emergency').ok, true);
  assert.equal(getJourney(sid)?.current_state, JourneyState.ESCALATED);
});

test('Booking is deterministically refused without verification or explicit confirmation', async () => {
  const sid = 'test_gate_1';
  getOrCreateJourney(sid, '+919876544821', 'en');

  const db = getDb();
  const slot = db.prepare("SELECT id FROM slots WHERE doctor_id = 'doc_meera' AND is_booked = 0 LIMIT 1").get() as {
    id: string;
  };

  // 1. Unverified caller -> refused
  const unverifiedRes = await executeTool(
    'book_appointment',
    { patient_id: 'pat_priya', doctor_id: 'doc_meera', slot_id: slot.id, confirmed: true },
    { sessionId: sid, userText: 'Yes book it' }
  );
  assert.equal(unverifiedRes.ok, false);
  assert.ok(unverifiedRes.error?.includes('UNVERIFIED'));

  // 2. Verify identity -> still refused if patient has NOT explicitly confirmed
  const ver = await executeTool(
    'verify_identity',
    { patient_id: 'pat_priya', dob: '1994-03-12' },
    { sessionId: sid, userText: 'My DOB is 1994-03-12' }
  );
  assert.equal(ver.ok, true);

  const unconfirmedRes = await executeTool(
    'book_appointment',
    { patient_id: 'pat_priya', doctor_id: 'doc_meera', slot_id: slot.id, confirmed: true },
    { sessionId: sid, userText: 'Tell me about that slot' }
  );
  assert.equal(unconfirmedRes.ok, false);
  assert.ok(unconfirmedRes.error?.includes('CONFIRMATION_REQUIRED'));

  // 3. Explicit confirmation -> succeeds!
  const confirmedRes = await executeTool(
    'book_appointment',
    { patient_id: 'pat_priya', doctor_id: 'doc_meera', slot_id: slot.id, confirmed: true },
    { sessionId: sid, userText: 'Yes, please confirm and book it.' }
  );
  assert.equal(confirmedRes.ok, true);
  assert.ok(confirmedRes.data?.booking_reference);

  // 4. Duplicate booking call with same session+patient+doctor+slot -> idempotent replay (no duplicate row)
  const replay = await executeTool(
    'book_appointment',
    { patient_id: 'pat_priya', doctor_id: 'doc_meera', slot_id: slot.id, confirmed: true },
    { sessionId: sid, userText: 'Yes confirm again' }
  );
  assert.equal(replay.ok, true);
  assert.equal(replay.data?.idempotent_replay, true);
  assert.equal(replay.data?.booking_reference, confirmedRes.data?.booking_reference);
});

test('API outage retries once, preserves collected slots, logs staff follow-up, and recovers cleanly without duplicates', async () => {
  const sid = 'test_outage_1';
  getOrCreateJourney(sid, '+919876544821', 'en');
  updateSlots(sid, { verified: true, patient_id: 'pat_priya', name: 'Priya Sharma' }, 'rules');

  const db = getDb();
  const slot = db.prepare("SELECT id FROM slots WHERE doctor_id = 'doc_arvind' AND is_booked = 0 LIMIT 1").get() as {
    id: string;
  };

  // Enable simulated 503 scheduling outage
  setFailMode(true);
  const failed = await executeTool(
    'book_appointment',
    { patient_id: 'pat_priya', doctor_id: 'doc_arvind', slot_id: slot.id, confirmed: true },
    { sessionId: sid, userText: 'Yes please confirm and book' }
  );
  assert.equal(failed.ok, false);
  assert.ok(failed.error?.includes('SCHEDULING_OUTAGE_AFTER_RETRY'));

  // Verify collected slots were preserved and retried=1 + staff escalation logged
  const journey = getJourney(sid)!;
  assert.equal(journey.context.slots.chosen_slot_id, slot.id);
  assert.equal(journey.context.slots.doctor_id, 'doc_arvind');

  const tx = db
    .prepare("SELECT * FROM tool_executions WHERE session_id = ? AND tool_name = 'book_appointment'")
    .get(sid) as Record<string, unknown>;
  assert.equal(tx.status, 'FAILED');
  assert.equal(tx.retried, 1);

  const esc = db.prepare('SELECT * FROM escalations WHERE session_id = ?').get(sid) as Record<string, unknown>;
  assert.ok(esc, 'Staff follow-up task must be created on scheduling outage');

  // Turn outage OFF and retry -> succeeds cleanly without duplicates
  setFailMode(false);
  const recovered = await executeTool(
    'book_appointment',
    { patient_id: 'pat_priya', doctor_id: 'doc_arvind', slot_id: slot.id, confirmed: true },
    { sessionId: sid, userText: 'Please retry booking now, yes confirm' }
  );
  assert.equal(recovered.ok, true);
  assert.ok(recovered.data?.booking_reference);

  const count = db
    .prepare("SELECT COUNT(*) as c FROM appointments WHERE slot_id = ? AND status = 'CONFIRMED'")
    .get(slot.id) as { c: number };
  assert.equal(count.c, 1);
});
