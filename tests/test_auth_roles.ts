import assert from 'node:assert/strict';
import test from 'node:test';
import {
  authenticatePatientManual,
  authenticateStaff,
  exchangeCallSessionForPatientAuth,
  getAuthSessionByToken,
  registerPatientManual,
} from '../backend/auth/session.ts';
import { agent } from '../backend/brain/agent.ts';
import { getDb } from '../backend/db/database.ts';
import { getOrCreateJourney } from '../backend/state/machine.ts';
import { executeTool } from '../backend/tools/registry.ts';
import { seedDatabase } from '../data/seed.ts';

test.beforeEach(() => {
  getDb(':memory:');
  seedDatabase(true);
});

test('Anonymous receptionist call NEVER assumes Priya Sharma', () => {
  const started = agent.startSession('anon_call_1', null, 'en');
  assert.equal(started.journey.patient_id, null);
  assert.equal(started.journey.caller_phone, null);
  assert.equal(started.journey.context.returning_patient, null);
  assert.equal(started.journey.context.slots.verified, false);
  assert.equal(started.greeting.includes('Priya'), false);
  assert.ok(started.greeting.toLowerCase().includes('sign in') || started.greeting.toLowerCase().includes('register'));
});

test('Manual patient login & registration create role-scoped sessions and reject wrong DOB', () => {
  const badLogin = authenticatePatientManual('+919876544821', '1990-01-01');
  assert.equal(badLogin.ok, false);

  const goodLogin = authenticatePatientManual('+919876544821', '1994-03-12');
  assert.equal(goodLogin.ok, true);
  if (goodLogin.ok) {
    assert.equal(goodLogin.user.role, 'PATIENT');
    assert.equal(goodLogin.user.patient_id, 'pat_priya');
    const session = getAuthSessionByToken(goodLogin.token);
    assert.equal(session?.patient_id, 'pat_priya');
  }

  const reg = registerPatientManual({
    name: 'Meera Krishnan',
    age: 31,
    phone: '+919845001122',
    dob: '1995-05-18',
    language: 'en',
    consent: true,
  });
  assert.equal(reg.ok, true);
  if (reg.ok) {
    assert.equal(reg.user.role, 'PATIENT');
    assert.equal(reg.user.display_name, 'Meera Krishnan');
    assert.ok(reg.user.patient_id);
  }
});

test('Receptionist-assisted verification upgrades call session and isolates cross-patient access', async () => {
  const sid = 'assisted_call_1';
  const started = agent.startSession(sid, null, 'en');
  assert.equal(started.journey.patient_id, null);

  // Before verification, exchange must fail
  const preExchange = exchangeCallSessionForPatientAuth(sid);
  assert.equal(preExchange.ok, false);

  // Lookup returning Rajesh Verma via receptionist
  const lookup = await executeTool('lookup_patient', { phone: '+919811223344' }, { sessionId: sid, userText: '9811223344' });
  assert.equal(lookup.ok, true);
  assert.equal(lookup.data?.found, true);

  // Verify Rajesh Verma DOB
  const verify = await executeTool(
    'verify_identity',
    { patient_id: 'pat_rajesh', dob: '1978-08-24' },
    { sessionId: sid, userText: 'My DOB is 1978-08-24' }
  );
  assert.equal(verify.ok, true);

  // Exchange call session -> real PATIENT session for Rajesh
  const postExchange = exchangeCallSessionForPatientAuth(sid);
  assert.equal(postExchange.ok, true);
  if (postExchange.ok) {
    assert.equal(postExchange.user.role, 'PATIENT');
    assert.equal(postExchange.user.patient_id, 'pat_rajesh');
  }

  // Attempting to read Priya's reports or lookup Priya from Rajesh's verified session must be blocked
  const crossReports = await executeTool(
    'get_report_status',
    { patient_id: 'pat_priya' },
    { sessionId: sid, userText: 'Check Priya reports' }
  );
  assert.equal(crossReports.ok, false);
  assert.ok(crossReports.error?.includes('PRIVACY_BLOCKED'));

  const crossLookup = await executeTool(
    'lookup_patient',
    { phone: '+919876544821' },
    { sessionId: sid, userText: 'Check 9876544821' }
  );
  assert.equal(crossLookup.ok, false);
  assert.ok(crossLookup.error?.includes('PRIVACY_BLOCKED_CROSS_PATIENT'));
});

test('Hospital staff credentials authenticate NURSE/ADMIN roles and reject invalid passwords', () => {
  const badStaff = authenticateStaff('anjali.rao@aarogyahospital.org', 'wrong-password');
  assert.equal(badStaff.ok, false);

  const nurse = authenticateStaff('RN-204', 'CarePilot@2026');
  assert.equal(nurse.ok, true);
  if (nurse.ok) {
    assert.equal(nurse.user.role, 'NURSE');
    assert.equal(nurse.user.display_name, 'Nurse Anjali Rao');
    assert.equal(nurse.user.patient_id, null);
  }

  const admin = authenticateStaff('ops.lead@aarogyahospital.org', 'CarePilot@2026');
  assert.equal(admin.ok, true);
  if (admin.ok) {
    assert.equal(admin.user.role, 'ADMIN');
  }
});

test('Authenticated patient session hydrates only that patient in getOrCreateJourney', () => {
  const j = getOrCreateJourney('auth_call_rajesh', null, 'hi', {
    userId: 'usr_test',
    patientId: 'pat_rajesh',
    role: 'PATIENT',
    authMethod: 'manual_patient',
  });
  assert.equal(j.patient_id, 'pat_rajesh');
  assert.equal(j.context.slots.verified, true);
  assert.equal(j.context.returning_patient?.name, 'Rajesh Verma');
});
