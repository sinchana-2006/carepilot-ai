import crypto from 'node:crypto';
import { getDb } from '../db/database.ts';
import { emitEvent, type EventActor, maskPhone } from '../events/schema.ts';

export enum JourneyState {
  NEW_INTERACTION = 'NEW_INTERACTION',
  IDENTITY_VERIFICATION = 'IDENTITY_VERIFICATION',
  REGISTRATION = 'REGISTRATION',
  INTAKE = 'INTAKE',
  DEPARTMENT_SELECTION = 'DEPARTMENT_SELECTION',
  SCHEDULING = 'SCHEDULING',
  CONFIRM = 'CONFIRM',
  APPOINTMENT_CONFIRMED = 'APPOINTMENT_CONFIRMED',
  RESCHEDULING = 'RESCHEDULING',
  PREPARATION = 'PREPARATION',
  INFO = 'INFO',
  FOLLOW_UP = 'FOLLOW_UP',
  ESCALATED = 'ESCALATED',
  COMPLETED = 'COMPLETED',
}

export const ALL_JOURNEY_STATES: JourneyState[] = Object.values(JourneyState);

/**
 * Explicit allowed transition table.
 * Note: Any state can transition to ESCALATED (handled in canTransition) or stay in itself.
 */
export const ALLOWED_TRANSITIONS: Record<JourneyState, JourneyState[]> = {
  [JourneyState.NEW_INTERACTION]: [
    JourneyState.IDENTITY_VERIFICATION,
    JourneyState.REGISTRATION,
    JourneyState.INTAKE,
    JourneyState.DEPARTMENT_SELECTION,
    JourneyState.INFO,
    JourneyState.PREPARATION,
    JourneyState.RESCHEDULING,
    JourneyState.FOLLOW_UP,
    JourneyState.COMPLETED,
  ],
  [JourneyState.IDENTITY_VERIFICATION]: [
    JourneyState.REGISTRATION,
    JourneyState.INTAKE,
    JourneyState.DEPARTMENT_SELECTION,
    JourneyState.SCHEDULING,
    JourneyState.RESCHEDULING,
    JourneyState.INFO,
    JourneyState.PREPARATION,
    JourneyState.FOLLOW_UP,
    JourneyState.COMPLETED,
  ],
  [JourneyState.REGISTRATION]: [
    JourneyState.INTAKE,
    JourneyState.DEPARTMENT_SELECTION,
    JourneyState.SCHEDULING,
    JourneyState.CONFIRM,
    JourneyState.INFO,
    JourneyState.COMPLETED,
  ],
  [JourneyState.INTAKE]: [
    JourneyState.REGISTRATION,
    JourneyState.IDENTITY_VERIFICATION,
    JourneyState.DEPARTMENT_SELECTION,
    JourneyState.SCHEDULING,
    JourneyState.RESCHEDULING,
    JourneyState.INFO,
    JourneyState.PREPARATION,
    JourneyState.FOLLOW_UP,
  ],
  [JourneyState.DEPARTMENT_SELECTION]: [
    JourneyState.REGISTRATION,
    JourneyState.IDENTITY_VERIFICATION,
    JourneyState.SCHEDULING,
    JourneyState.INFO,
    JourneyState.PREPARATION,
  ],
  [JourneyState.SCHEDULING]: [
    JourneyState.REGISTRATION,
    JourneyState.IDENTITY_VERIFICATION,
    JourneyState.DEPARTMENT_SELECTION,
    JourneyState.CONFIRM,
    JourneyState.INFO,
    JourneyState.FOLLOW_UP,
  ],
  [JourneyState.CONFIRM]: [
    JourneyState.APPOINTMENT_CONFIRMED,
    JourneyState.SCHEDULING,
    JourneyState.RESCHEDULING,
    JourneyState.REGISTRATION,
    JourneyState.IDENTITY_VERIFICATION,
    JourneyState.FOLLOW_UP,
    JourneyState.COMPLETED,
  ],
  [JourneyState.APPOINTMENT_CONFIRMED]: [
    JourneyState.PREPARATION,
    JourneyState.INFO,
    JourneyState.FOLLOW_UP,
    JourneyState.RESCHEDULING,
    JourneyState.COMPLETED,
  ],
  [JourneyState.RESCHEDULING]: [
    JourneyState.IDENTITY_VERIFICATION,
    JourneyState.SCHEDULING,
    JourneyState.CONFIRM,
    JourneyState.APPOINTMENT_CONFIRMED,
    JourneyState.PREPARATION,
    JourneyState.INFO,
    JourneyState.FOLLOW_UP,
    JourneyState.COMPLETED,
  ],
  [JourneyState.PREPARATION]: [
    JourneyState.INFO,
    JourneyState.SCHEDULING,
    JourneyState.RESCHEDULING,
    JourneyState.FOLLOW_UP,
    JourneyState.COMPLETED,
  ],
  [JourneyState.INFO]: [
    JourneyState.IDENTITY_VERIFICATION,
    JourneyState.REGISTRATION,
    JourneyState.INTAKE,
    JourneyState.DEPARTMENT_SELECTION,
    JourneyState.SCHEDULING,
    JourneyState.RESCHEDULING,
    JourneyState.PREPARATION,
    JourneyState.FOLLOW_UP,
    JourneyState.COMPLETED,
  ],
  [JourneyState.FOLLOW_UP]: [
    JourneyState.IDENTITY_VERIFICATION,
    JourneyState.SCHEDULING,
    JourneyState.RESCHEDULING,
    JourneyState.CONFIRM,
    JourneyState.APPOINTMENT_CONFIRMED,
    JourneyState.PREPARATION,
    JourneyState.INFO,
    JourneyState.COMPLETED,
  ],
  [JourneyState.ESCALATED]: [
    JourneyState.COMPLETED,
    JourneyState.FOLLOW_UP,
  ],
  [JourneyState.COMPLETED]: [
    JourneyState.INFO,
    JourneyState.FOLLOW_UP,
    JourneyState.RESCHEDULING,
    JourneyState.SCHEDULING,
  ],
};

export interface ExtractedSlots {
  patient_id?: string | null;
  name?: string | null;
  age?: number | null;
  phone?: string | null;
  dob?: string | null;
  consent?: boolean | null;
  department?: string | null;
  department_id?: string | null;
  doctor?: string | null;
  doctor_id?: string | null;
  preferred_date?: string | null;
  chosen_slot?: string | null;
  chosen_slot_id?: string | null;
  appointment_id?: string | null;
  booking_reference?: string | null;
  language?: string | null;
  intent?: string | null;
  verified?: boolean;
  confirmed_by_patient?: boolean;
  pending_action?: string | null;
}

export interface JourneyContext {
  slots: ExtractedSlots;
  state_history: Array<{ from: JourneyState | null; to: JourneyState; ts: string; actor: EventActor; reason?: string }>;
  returning_patient?: {
    id: string;
    name: string;
    phone: string;
    language: string;
    upcoming_appointments: Array<{
      id: string;
      booking_reference: string;
      doctor_name: string;
      doctor_id: string;
      department_name: string;
      slot_id: string;
      slot_date: string;
      start_time: string;
      status: string;
    }>;
    last_journey_summary?: string | null;
  } | null;
  last_available_slots?: Array<{ id: string; doctor_id: string; doctor_name: string; slot_date: string; time: string }>;
  consecutive_failures: number;
  ambiguous_turns: number;
  tool_failure_count: number;
  staff_joined?: string | null;
  disclosed_ai: boolean;
  last_user_text?: string;
  interrupted_state?: JourneyState | null;
}

export interface JourneyRecord {
  id: string;
  session_id: string;
  patient_id: string | null;
  caller_phone: string | null;
  current_state: JourneyState;
  status: string;
  language: string;
  intent: string | null;
  context: JourneyContext;
  started_at: string;
  updated_at: string;
}

export function canTransition(from: JourneyState, to: JourneyState): boolean {
  if (from === to) return true;
  if (to === JourneyState.ESCALATED) return true;
  return (ALLOWED_TRANSITIONS[from] || []).includes(to);
}

export function getOrCreateJourney(sessionId: string, callerPhone?: string | null, langHint = 'en'): JourneyRecord {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM journeys WHERE session_id = ?').get(sessionId) as
    | Record<string, unknown>
    | undefined;

  if (existing) {
    return parseJourneyRow(existing);
  }

  const now = new Date().toISOString();
  const id = `jrn_${crypto.randomBytes(5).toString('hex')}`;
  const context: JourneyContext = {
    slots: {
      phone: callerPhone || null,
      language: langHint || 'en',
      verified: false,
      confirmed_by_patient: false,
    },
    state_history: [{ from: null, to: JourneyState.NEW_INTERACTION, ts: now, actor: 'system', reason: 'Session started' }],
    returning_patient: null,
    consecutive_failures: 0,
    ambiguous_turns: 0,
    tool_failure_count: 0,
    staff_joined: null,
    disclosed_ai: false,
  };

  let patientId: string | null = null;

  // Cross-call memory: recognize caller ID automatically (still require DOB verification before changes)
  if (callerPhone) {
    const digits = callerPhone.replace(/\D/g, '');
    const last10 = digits.slice(-10);
    if (last10.length >= 7) {
      const pat = db
        .prepare(`SELECT * FROM patients WHERE replace(phone, '+', '') LIKE ? LIMIT 1`)
        .get(`%${last10}`) as Record<string, unknown> | undefined;
      if (pat) {
        patientId = String(pat.id);
        const appts = db
          .prepare(
            `SELECT a.id, a.booking_reference, a.status,
                    d.name as doctor_name, d.id as doctor_id,
                    dept.name as department_name,
                    s.id as slot_id, s.slot_date, s.start_time
             FROM appointments a
             JOIN doctors d ON d.id = a.doctor_id
             JOIN departments dept ON dept.id = a.department_id
             JOIN slots s ON s.id = a.slot_id
             WHERE a.patient_id = ? AND a.status != 'CANCELLED'
             ORDER BY s.slot_date, s.start_time`
          )
          .all(patientId) as Array<Record<string, unknown>>;

        const prevJourney = db
          .prepare(
            `SELECT current_state, intent, context_json, updated_at
             FROM journeys
             WHERE patient_id = ? AND session_id != ?
             ORDER BY updated_at DESC LIMIT 1`
          )
          .get(patientId, sessionId) as Record<string, unknown> | undefined;

        let lastSummary: string | null = null;
        if (prevJourney) {
          try {
            const prevCtx = JSON.parse(String(prevJourney.context_json || '{}')) as JourneyContext;
            lastSummary = `Previous call ended in ${prevJourney.current_state}${
              prevJourney.intent ? ` (intent: ${prevJourney.intent})` : ''
            }${prevCtx.slots?.booking_reference ? `, booking ref ${prevCtx.slots.booking_reference}` : ''}.`;
          } catch {
            lastSummary = `Previous call ended in ${prevJourney.current_state}.`;
          }
        }

        context.returning_patient = {
          id: patientId,
          name: String(pat.name),
          phone: String(pat.phone),
          language: String(pat.language || 'en'),
          upcoming_appointments: appts.map((a) => ({
            id: String(a.id),
            booking_reference: String(a.booking_reference),
            doctor_name: String(a.doctor_name),
            doctor_id: String(a.doctor_id),
            department_name: String(a.department_name),
            slot_id: String(a.slot_id),
            slot_date: String(a.slot_date),
            start_time: String(a.start_time),
            status: String(a.status),
          })),
          last_journey_summary: lastSummary,
        };
        context.slots.patient_id = patientId;
        context.slots.name = String(pat.name);
        context.slots.phone = String(pat.phone);
        if (appts.length > 0) {
          context.slots.appointment_id = String(appts[0].id);
          context.slots.booking_reference = String(appts[0].booking_reference);
          context.slots.department = String(appts[0].department_name);
          context.slots.doctor = String(appts[0].doctor_name);
          context.slots.doctor_id = String(appts[0].doctor_id);
        }
      }
    }
  }

  db.prepare(
    `INSERT INTO journeys (id, session_id, patient_id, caller_phone, current_state, status, language, intent, context_json, started_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, NULL, ?, ?, ?)`
  ).run(
    id,
    sessionId,
    patientId,
    callerPhone || null,
    JourneyState.NEW_INTERACTION,
    langHint || 'en',
    JSON.stringify(context),
    now,
    now
  );

  db.prepare(
    `INSERT OR IGNORE INTO conversations (id, session_id, journey_id, caller_phone, patient_id, staff_name, started_at)
     VALUES (?, ?, ?, ?, ?, NULL, ?)`
  ).run(`conv_${crypto.randomBytes(5).toString('hex')}`, sessionId, id, callerPhone || null, patientId, now);

  emitEvent(sessionId, 'system', 'state_change', {
    from: null,
    to: JourneyState.NEW_INTERACTION,
    caller_masked: maskPhone(callerPhone),
    returning_patient: context.returning_patient ? context.returning_patient.name : null,
    decided_by: 'rules',
  });

  if (context.returning_patient) {
    emitEvent(sessionId, 'system', 'slots_updated', {
      slots: context.slots,
      source: 'cross_call_memory',
    });
  }

  return getJourney(sessionId)!;
}

export function getJourney(sessionId: string): JourneyRecord | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM journeys WHERE session_id = ?').get(sessionId) as
    | Record<string, unknown>
    | undefined;
  return row ? parseJourneyRow(row) : null;
}

function parseJourneyRow(row: Record<string, unknown>): JourneyRecord {
  return {
    id: String(row.id),
    session_id: String(row.session_id),
    patient_id: row.patient_id ? String(row.patient_id) : null,
    caller_phone: row.caller_phone ? String(row.caller_phone) : null,
    current_state: String(row.current_state) as JourneyState,
    status: String(row.status),
    language: String(row.language || 'en'),
    intent: row.intent ? String(row.intent) : null,
    context: JSON.parse(String(row.context_json || '{}')) as JourneyContext,
    started_at: String(row.started_at),
    updated_at: String(row.updated_at),
  };
}

export function saveJourney(journey: JourneyRecord): void {
  const db = getDb();
  const now = new Date().toISOString();
  journey.updated_at = now;
  db.prepare(
    `UPDATE journeys
     SET patient_id = ?, current_state = ?, status = ?, language = ?, intent = ?, context_json = ?, updated_at = ?
     WHERE session_id = ?`
  ).run(
    journey.patient_id,
    journey.current_state,
    journey.status,
    journey.language,
    journey.intent,
    JSON.stringify(journey.context),
    now,
    journey.session_id
  );
}

export function transitionState(
  sessionId: string,
  target: JourneyState,
  actor: EventActor,
  reason = ''
): { ok: boolean; from: JourneyState; to: JourneyState; error?: string } {
  const journey = getJourney(sessionId);
  if (!journey) {
    return { ok: false, from: JourneyState.NEW_INTERACTION, to: target, error: 'Journey not found' };
  }
  const from = journey.current_state;
  if (from === target) {
    return { ok: true, from, to: target };
  }
  if (!canTransition(from, target)) {
    emitEvent(sessionId, 'rules', 'audit', {
      action: 'invalid_state_transition_rejected',
      from,
      attempted_to: target,
      actor,
      reason,
      decided_by: 'rules',
    });
    return {
      ok: false,
      from,
      to: from,
      error: `Invalid state transition from ${from} to ${target}`,
    };
  }

  const now = new Date().toISOString();
  journey.current_state = target;
  if (target === JourneyState.ESCALATED) {
    journey.status = 'ESCALATED';
  } else if (target === JourneyState.COMPLETED || target === JourneyState.APPOINTMENT_CONFIRMED) {
    if (target === JourneyState.COMPLETED) {
      journey.status = 'COMPLETED';
    }
  }
  journey.context.state_history.push({ from, to: target, ts: now, actor, reason });
  saveJourney(journey);

  emitEvent(sessionId, actor, 'state_change', {
    from,
    to: target,
    reason,
    decided_by: actor === 'llm' ? 'llm' : 'rules',
  });

  return { ok: true, from, to: target };
}

export function updateSlots(
  sessionId: string,
  patch: Partial<ExtractedSlots>,
  actor: EventActor = 'system'
): ExtractedSlots {
  const journey = getJourney(sessionId);
  if (!journey) return {};

  const changed: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(patch)) {
    if (val !== undefined && val !== null && val !== '') {
      const k = key as keyof ExtractedSlots;
      if (journey.context.slots[k] !== val) {
        (journey.context.slots as Record<string, unknown>)[k] = val;
        changed[k] = val;
      }
    }
  }

  if (patch.patient_id) {
    journey.patient_id = patch.patient_id;
  }
  if (patch.language) {
    journey.language = patch.language;
  }
  if (patch.intent) {
    journey.intent = patch.intent;
  }

  if (Object.keys(changed).length > 0) {
    saveJourney(journey);
    emitEvent(sessionId, actor, 'slots_updated', {
      slots: journey.context.slots,
      changed,
      decided_by: actor === 'llm' ? 'llm' : 'rules',
    });
  }
  return journey.context.slots;
}
