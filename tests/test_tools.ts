import assert from 'node:assert/strict';
import test from 'node:test';
import { getDb } from '../backend/db/database.ts';
import { searchKnowledge } from '../backend/knowledge/retriever.ts';
import { getOrCreateJourney } from '../backend/state/machine.ts';
import { executeTool } from '../backend/tools/registry.ts';
import { seedDatabase } from '../data/seed.ts';

test.beforeEach(() => {
  getDb(':memory:');
  seedDatabase(true);
});

test('Knowledge retriever returns grounded hospital docs with source citations and flags unknown topics', () => {
  const fasting = searchKnowledge('do I need to fast before dermatology appointment');
  assert.equal(fasting.found, true);
  assert.ok(
    fasting.chunks.some((c) => c.source === 'dermatology_first_visit_prep.md' || c.source === 'blood_test_fasting_prep.md')
  );

  const ecg = searchKnowledge('ECG preparation lotion clothing');
  assert.equal(ecg.found, true);
  assert.equal(ecg.chunks[0].source, 'ecg_prep.md');

  const unknown = searchKnowledge('quantum teleportation spaceship helipad');
  assert.equal(unknown.found, false);
  assert.equal(unknown.chunks.length, 0);
});

test('Cross-call memory recognizes Priya Sharma and blocks records until DOB verified', async () => {
  const sid = 'test_priya_1';
  const journey = getOrCreateJourney(sid, '+919876544821', 'en');

  assert.ok(journey.context.returning_patient, 'Priya should be recognized by caller ID');
  assert.equal(journey.context.returning_patient?.name, 'Priya Sharma');
  assert.equal(journey.context.returning_patient?.upcoming_appointments.length, 1);
  assert.equal(journey.context.slots.verified, false);

  // Blocked before DOB verification
  const blocked = await executeTool('get_report_status', { patient_id: 'pat_priya' }, { sessionId: sid, userText: 'Check my reports' });
  assert.equal(blocked.ok, false);
  assert.ok(blocked.error?.includes('PRIVACY_BLOCKED_UNVERIFIED'));

  // Wrong DOB rejected
  const wrongDob = await executeTool(
    'verify_identity',
    { patient_id: 'pat_priya', dob: '1990-01-01' },
    { sessionId: sid, userText: '1990-01-01' }
  );
  assert.equal(wrongDob.ok, false);

  // Correct DOB passes -> report status & reschedule work + notifications fire
  const rightDob = await executeTool(
    'verify_identity',
    { patient_id: 'pat_priya', dob: '1994-03-12' },
    { sessionId: sid, userText: '1994-03-12' }
  );
  assert.equal(rightDob.ok, true);

  const reports = await executeTool('get_report_status', { patient_id: 'pat_priya' }, { sessionId: sid, userText: 'Check my reports' });
  assert.equal(reports.ok, true);
  assert.ok(Array.isArray(reports.data?.reports) && (reports.data?.reports as unknown[]).length > 0);

  const newSlot = getDb()
    .prepare("SELECT id FROM slots WHERE doctor_id = 'doc_meera' AND is_booked = 0 LIMIT 1")
    .get() as { id: string };

  const resched = await executeTool(
    'reschedule_appointment',
    { appointment_id: 'apt_priya_derm', new_slot_id: newSlot.id, confirmed: true },
    { sessionId: sid, userText: 'Yes please confirm the reschedule' }
  );
  assert.equal(resched.ok, true);
  assert.equal(resched.data?.status, 'RESCHEDULED');

  const notifs = getDb().prepare('SELECT * FROM notifications WHERE session_id = ?').all(sid);
  assert.ok(notifs.length >= 2, 'SMS and WhatsApp confirmation notifications should be logged');
});
