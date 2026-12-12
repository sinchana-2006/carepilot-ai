import crypto from 'node:crypto';
import { ensureUserForPatient } from '../auth/session.ts';
import { getDb } from '../db/database.ts';
import { emitEvent, maskPhone } from '../events/schema.ts';
import { searchKnowledge } from '../knowledge/retriever.ts';
import { isFailMode, normalizePhone } from '../mock_hospital/router.ts';
import {
  getJourney,
  JourneyState,
  saveJourney,
  transitionState,
  updateSlots,
} from '../state/machine.ts';

export interface ToolExecutionContext {
  sessionId: string;
  userText: string;
}

export interface ToolResponse {
  ok: boolean;
  data?: Record<string, unknown>;
  error?: string;
  sources?: string[];
  escalated?: boolean;
}

const EXPLICIT_CONFIRM_REGEX =
  /\b(yes|yeah|yep|yup|sure|confirm|confirmed|go\s+ahead|book\s+it|please\s+book|reschedule\s+it|cancel\s+it|ok|okay|alright|correct|sounds\s+good|do\s+it|proceed|haan|ha|han|haanji|ji|theek\s+hai|thik\s+hai|kar\s+do|kardo|book\s+kar|confirm\s+hai)\b|हां|हाँ|जी|ठीक\s*है|कर\s*दो|बुक\s*कर/i;

export function hasExplicitUserConfirmation(userText: string): boolean {
  return EXPLICIT_CONFIRM_REGEX.test(userText || '');
}

function recordToolExecution(
  sessionId: string,
  toolName: string,
  args: Record<string, unknown>,
  result: ToolResponse,
  latencyMs: number,
  retried: boolean
): void {
  const db = getDb();
  const id = `tx_${crypto.randomBytes(5).toString('hex')}`;
  const now = new Date().toISOString();
  const status = result.ok ? 'SUCCESS' : 'FAILED';

  db.prepare(
    `INSERT INTO tool_executions (id, session_id, tool_name, args_json, result_json, status, latency_ms, retried, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, sessionId, toolName, JSON.stringify(args), JSON.stringify(result), status, latencyMs, retried ? 1 : 0, now);

  emitEvent(sessionId, 'rules', 'tool_result', {
    execution_id: id,
    tool_name: toolName,
    status,
    latency_ms: latencyMs,
    retried,
    ok: result.ok,
    error: result.error || null,
    sources: result.sources || [],
    summary: result.ok ? summarizeToolResult(toolName, result.data) : result.error,
    decided_by: 'rules',
  });
}

function summarizeToolResult(toolName: string, data?: Record<string, unknown>): string {
  if (!data) return `${toolName} succeeded`;
  if (data.booking_reference) return `Ref ${data.booking_reference}`;
  if (Array.isArray(data.departments)) return `${data.departments.length} departments`;
  if (Array.isArray(data.doctors)) return `${data.doctors.length} doctors`;
  if (Array.isArray(data.available_slots)) return `${data.available_slots.length} open slots`;
  if (Array.isArray(data.chunks)) return `${data.chunks.length} grounded docs`;
  if (data.verified === true) return 'Identity verified';
  if (data.patient_id) return `Patient ${data.patient_id}`;
  if (data.escalation_id) return `Escalation ${data.escalation_id}`;
  return `${toolName} ok`;
}

export function createStaffEscalation(params: {
  sessionId: string;
  patientId?: string | null;
  urgency: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  reason: string;
  summary?: string;
  decidedBy: 'rules' | 'llm';
}): { escalation_id: string; handoff: Record<string, unknown> } {
  const db = getDb();
  const journey = getJourney(params.sessionId);
  const collectedSlots = journey?.context.slots || {};
  const journeyState = journey?.current_state || JourneyState.ESCALATED;

  const autoSummary =
    params.summary ||
    `${params.urgency} escalation: ${params.reason}. Patient: ${collectedSlots.name || 'Unidentified'} (${maskPhone(
      collectedSlots.phone || journey?.caller_phone
    )}). Dept/Doctor: ${collectedSlots.department || 'N/A'} / ${collectedSlots.doctor || 'N/A'}. State: ${journeyState}.`;

  const id = `esc_${crypto.randomBytes(4).toString('hex')}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO escalations (id, session_id, patient_id, urgency, reason, summary, collected_slots_json, journey_state, decided_by, status, assigned_staff, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', NULL, ?, ?)`
  ).run(
    id,
    params.sessionId,
    params.patientId || journey?.patient_id || null,
    params.urgency,
    params.reason,
    autoSummary,
    JSON.stringify(collectedSlots),
    journeyState,
    params.decidedBy,
    now,
    now
  );

  const handoffPacket = {
    escalation_id: id,
    session_id: params.sessionId,
    urgency: params.urgency,
    reason: params.reason,
    summary: autoSummary,
    collected_slots: collectedSlots,
    journey_state: journeyState,
    transcript_link: `/dashboard?session=${params.sessionId}`,
    decided_by: params.decidedBy,
    status: 'OPEN',
    timestamp: now,
  };

  emitEvent(params.sessionId, params.decidedBy, 'escalation', handoffPacket);
  emitEvent(params.sessionId, params.decidedBy, 'handoff', handoffPacket);

  return { escalation_id: id, handoff: handoffPacket };
}

function sendSimulatedNotification(params: {
  sessionId: string;
  patientId: string;
  channel: string;
  template: string;
  body: string;
}): { id: string; channel: string; body: string; created_at: string } {
  const db = getDb();
  const pat = db.prepare('SELECT phone FROM patients WHERE id = ?').get(params.patientId) as
    | { phone: string }
    | undefined;
  const phone = pat?.phone || getJourney(params.sessionId)?.caller_phone || 'Unknown';
  const id = `ntf_${crypto.randomBytes(4).toString('hex')}`;
  const now = new Date().toISOString();
  const channel = params.channel.toUpperCase() === 'WHATSAPP' ? 'WHATSAPP' : 'SMS';

  db.prepare(
    `INSERT INTO notifications (id, session_id, patient_id, phone, channel, template, body, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'SENT', ?)`
  ).run(id, params.sessionId, params.patientId, phone, channel, params.template, params.body, now);

  emitEvent(params.sessionId, 'system', 'notification', {
    notification_id: id,
    patient_id: params.patientId,
    phone_masked: maskPhone(phone),
    channel,
    template: params.template,
    body: params.body,
    ts: now,
  });

  return { id, channel, body: params.body, created_at: now };
}

/**
 * Execute a hospital tool with deterministic validation, verification gates,
 * confirmation gates, idempotency, retry-once on 503 outage, and full audit logging.
 */
export async function executeTool(
  toolName: string,
  rawArgs: Record<string, unknown>,
  ctx: ToolExecutionContext
): Promise<ToolResponse> {
  const start = Date.now();
  const args = rawArgs || {};

  // Mask phone/dob in emitted tool_call log
  const sanitizedArgs = { ...args };
  if (typeof sanitizedArgs.phone === 'string') {
    sanitizedArgs.phone = maskPhone(sanitizedArgs.phone);
  }
  if (typeof sanitizedArgs.dob === 'string') {
    sanitizedArgs.dob = '••••-••-••';
  }

  emitEvent(ctx.sessionId, 'llm', 'tool_call', {
    tool_name: toolName,
    args: sanitizedArgs,
    decided_by: 'llm',
  });

  let retried = false;
  let result: ToolResponse;

  const attempt = async (): Promise<ToolResponse> => {
    const db = getDb();
    const journey = getJourney(ctx.sessionId);

    switch (toolName) {
      case 'lookup_patient': {
        const phone = String(args.phone || journey?.caller_phone || '').trim();
        if (!phone) return { ok: false, error: 'phone is required' };
        const digits = phone.replace(/\D/g, '');
        const last10 = digits.slice(-10);

        if (journey?.context.auth_context?.authenticated && journey.context.auth_context.patient_id) {
          const ownPat = db
            .prepare('SELECT id, name, age, phone, language FROM patients WHERE id = ? LIMIT 1')
            .get(journey.context.auth_context.patient_id) as Record<string, unknown> | undefined;
          const ownDigits = String(ownPat?.phone || '').replace(/\D/g, '').slice(-10);
          if (ownPat && last10 && ownDigits !== last10) {
            emitEvent(ctx.sessionId, 'rules', 'safety_flag', {
              type: 'cross_patient_lookup_blocked',
              decided_by: 'rules',
            });
            return {
              ok: false,
              error: `PRIVACY_BLOCKED_CROSS_PATIENT: You are signed in as ${ownPat.name}. You can only look up your own appointments and records.`,
            };
          }
        }

        const pat = db
          .prepare(`SELECT id, name, age, phone, language FROM patients WHERE replace(phone, '+', '') LIKE ? LIMIT 1`)
          .get(`%${last10}`) as Record<string, unknown> | undefined;
        if (!pat) {
          transitionState(ctx.sessionId, JourneyState.REGISTRATION, 'rules', 'New patient not found in HIS');
          return { ok: true, data: { found: false, message: 'No existing patient found with this phone number.' } };
        }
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
          .all(String(pat.id));

        updateSlots(ctx.sessionId, { patient_id: String(pat.id), name: String(pat.name), phone: String(pat.phone) }, 'rules');
        transitionState(ctx.sessionId, JourneyState.IDENTITY_VERIFICATION, 'rules', 'Returning patient located; requires DOB check');
        return {
          ok: true,
          data: {
            found: true,
            patient_id: pat.id,
            name: pat.name,
            phone_masked: maskPhone(String(pat.phone)),
            language: pat.language,
            upcoming_appointments: appts,
            note: 'Patient identity is NOT yet verified. Ask for date of birth and call verify_identity before modifying appointments or reading records.',
          },
        };
      }

      case 'verify_identity': {
        const patientId = String(args.patient_id || journey?.patient_id || journey?.context.slots.patient_id || '').trim();
        const dobInput = String(args.dob || '').trim();
        if (!patientId || !dobInput) {
          return { ok: false, error: 'patient_id and dob (YYYY-MM-DD) are required' };
        }
        if (
          journey?.context.auth_context?.authenticated &&
          journey.context.auth_context.patient_id &&
          journey.context.auth_context.patient_id !== patientId
        ) {
          return {
            ok: false,
            error: 'PRIVACY_BLOCKED_CROSS_PATIENT: Authenticated patient cannot verify as a different patient.',
          };
        }
        const pat = db.prepare('SELECT * FROM patients WHERE id = ?').get(patientId) as Record<string, unknown> | undefined;
        if (!pat) return { ok: false, error: 'Patient record not found' };

        const expectedDob = String(pat.dob).trim();
        const normInput = normalizeDob(dobInput);
        if (normInput !== expectedDob) {
          emitEvent(ctx.sessionId, 'rules', 'safety_flag', {
            type: 'identity_verification_failed',
            patient_id: patientId,
            decided_by: 'rules',
          });
          return {
            ok: false,
            error: 'Date of birth does not match our records. Please ask the patient to double-check their date of birth.',
          };
        }

        const userId = ensureUserForPatient({
          patientId: String(pat.id),
          name: String(pat.name),
          phone: String(pat.phone),
        });

        updateSlots(
          ctx.sessionId,
          {
            patient_id: String(pat.id),
            name: String(pat.name),
            age: Number(pat.age),
            phone: String(pat.phone),
            dob: expectedDob,
            verified: true,
          },
          'rules'
        );

        const freshAfterVerify = getJourney(ctx.sessionId);
        if (freshAfterVerify) {
          freshAfterVerify.context.auth_context = {
            authenticated: true,
            role: 'PATIENT',
            user_id: userId,
            patient_id: String(pat.id),
            auth_method: 'receptionist_assisted',
          };
          saveJourney(freshAfterVerify);
          db.prepare('UPDATE conversations SET patient_id = ?, caller_phone = ?, auth_user_id = ? WHERE session_id = ?').run(
            String(pat.id),
            String(pat.phone),
            userId,
            ctx.sessionId
          );
        }

        emitEvent(ctx.sessionId, 'rules', 'audit', {
          action: 'identity_verified',
          patient_id: pat.id,
          decided_by: 'rules',
        });
        return {
          ok: true,
          data: {
            verified: true,
            patient_id: pat.id,
            name: pat.name,
            authenticated: true,
          },
        };
      }

      case 'register_patient': {
        if (journey?.context.auth_context?.authenticated && journey.context.auth_context.patient_id) {
          return {
            ok: false,
            error: 'PRIVACY_BLOCKED_ALREADY_AUTHENTICATED: Please sign out before registering a new patient account.',
          };
        }
        const name = String(args.name || '').trim();
        const age = Number(args.age);
        const phoneRaw = String(args.phone || journey?.caller_phone || '').trim();
        const dob = normalizeDob(String(args.dob || '').trim());
        const language = String(args.language || journey?.language || 'en').trim();
        const consent = args.consent === true || String(args.consent).toLowerCase() === 'true';

        if (!name || !Number.isFinite(age) || age <= 0 || age > 120 || !phoneRaw || !dob) {
          return { ok: false, error: 'Valid name, age, phone, and dob (YYYY-MM-DD) are required for registration.' };
        }
        if (!consent) {
          return { ok: false, error: 'Explicit patient consent to register and receive appointment updates is required.' };
        }

        const normPhone = normalizePhone(phoneRaw);
        let pat = db.prepare('SELECT * FROM patients WHERE phone = ?').get(normPhone) as Record<string, unknown> | undefined;
        let newlyCreated = false;
        if (!pat) {
          const id = `pat_${crypto.randomBytes(4).toString('hex')}`;
          const now = new Date().toISOString();
          db.prepare(
            `INSERT INTO patients (id, name, age, phone, dob, language, consent, created_at)
             VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
          ).run(id, name, age, normPhone, dob, language, now);
          pat = db.prepare('SELECT * FROM patients WHERE id = ?').get(id) as Record<string, unknown>;
          newlyCreated = true;
        }

        const userId = ensureUserForPatient({
          patientId: String(pat.id),
          name: String(pat.name),
          phone: String(pat.phone),
        });

        updateSlots(
          ctx.sessionId,
          {
            patient_id: String(pat.id),
            name: String(pat.name),
            age: Number(pat.age),
            phone: String(pat.phone),
            dob: String(pat.dob),
            language,
            consent: true,
            verified: true,
          },
          'rules'
        );

        const freshAfterReg = getJourney(ctx.sessionId);
        if (freshAfterReg) {
          freshAfterReg.context.auth_context = {
            authenticated: true,
            role: 'PATIENT',
            user_id: userId,
            patient_id: String(pat.id),
            auth_method: 'receptionist_assisted',
          };
          saveJourney(freshAfterReg);
          db.prepare('UPDATE conversations SET patient_id = ?, caller_phone = ?, auth_user_id = ? WHERE session_id = ?').run(
            String(pat.id),
            String(pat.phone),
            userId,
            ctx.sessionId
          );
        }

        transitionState(ctx.sessionId, JourneyState.DEPARTMENT_SELECTION, 'rules', 'Patient registered & verified');

        return {
          ok: true,
          data: {
            patient_id: pat.id,
            name: pat.name,
            newly_created: newlyCreated,
            verified: true,
            authenticated: true,
          },
        };
      }

      case 'list_departments': {
        const rows = db.prepare('SELECT id, name, floor, wing, description FROM departments ORDER BY name').all();
        if (journey && journey.current_state === JourneyState.NEW_INTERACTION) {
          transitionState(ctx.sessionId, JourneyState.DEPARTMENT_SELECTION, 'rules', 'Listed departments');
        }
        return { ok: true, data: { departments: rows } };
      }

      case 'list_doctors': {
        const dept = String(args.dept || '').trim();
        const rows = dept
          ? (db
              .prepare(
                `SELECT d.id, d.name, d.qualification, d.languages, d.consultation_fee,
                        dept.id as department_id, dept.name as department_name
                 FROM doctors d
                 JOIN departments dept ON dept.id = d.department_id
                 WHERE lower(dept.name) LIKE lower(?) OR lower(dept.id) = lower(?)
                 ORDER BY d.name`
              )
              .all(`%${dept}%`, dept) as Array<Record<string, unknown>>)
          : (db
              .prepare(
                `SELECT d.id, d.name, d.qualification, d.languages, d.consultation_fee,
                        dept.id as department_id, dept.name as department_name
                 FROM doctors d
                 JOIN departments dept ON dept.id = d.department_id
                 ORDER BY dept.name, d.name`
              )
              .all() as Array<Record<string, unknown>>);

        if (rows.length > 0 && dept) {
          updateSlots(
            ctx.sessionId,
            {
              department: String(rows[0].department_name),
              department_id: String(rows[0].department_id),
            },
            'rules'
          );
          if (journey && journey.current_state !== JourneyState.REGISTRATION) {
            transitionState(ctx.sessionId, JourneyState.SCHEDULING, 'rules', `Doctors listed for ${rows[0].department_name}`);
          }
        }
        return { ok: true, data: { doctors: rows } };
      }

      case 'check_availability': {
        if (isFailMode()) {
          return {
            ok: false,
            error: 'HIS_503_SCHEDULING_UNAVAILABLE: Hospital scheduling service returned HTTP 503.',
          };
        }
        const doctorId = String(args.doctor_id || '').trim();
        const date = String(args.date || '').trim();
        if (!doctorId) return { ok: false, error: 'doctor_id is required' };
        const doc = db
          .prepare(
            `SELECT d.id, d.name, dept.name as department_name, dept.id as department_id
             FROM doctors d JOIN departments dept ON dept.id = d.department_id
             WHERE d.id = ?`
          )
          .get(doctorId) as Record<string, unknown> | undefined;
        if (!doc) return { ok: false, error: `Doctor ${doctorId} not found` };

        const rows = date
          ? db
              .prepare(
                `SELECT id, doctor_id, slot_date, start_time, end_time
                 FROM slots WHERE doctor_id = ? AND slot_date = ? AND is_booked = 0
                 ORDER BY start_time`
              )
              .all(doctorId, date)
          : db
              .prepare(
                `SELECT id, doctor_id, slot_date, start_time, end_time
                 FROM slots WHERE doctor_id = ? AND is_booked = 0
                 ORDER BY slot_date, start_time LIMIT 8`
              )
              .all(doctorId);

        updateSlots(
          ctx.sessionId,
          {
            doctor_id: String(doc.id),
            doctor: String(doc.name),
            department: String(doc.department_name),
            department_id: String(doc.department_id),
            preferred_date: date || undefined,
          },
          'rules'
        );
        const freshCheck = getJourney(ctx.sessionId);
        if (freshCheck) {
          freshCheck.context.last_available_slots = (rows as Array<Record<string, unknown>>).map((r) => ({
            id: String(r.id),
            doctor_id: String(r.doctor_id),
            doctor_name: String(doc.name),
            slot_date: String(r.slot_date),
            time: String(r.start_time).slice(11, 16),
          }));
          saveJourney(freshCheck);
        }
        transitionState(ctx.sessionId, JourneyState.SCHEDULING, 'rules', `Checked slots for ${doc.name}`);

        return {
          ok: true,
          data: {
            doctor_id: doc.id,
            doctor_name: doc.name,
            department: doc.department_name,
            date: date || 'upcoming',
            available_slots: rows,
          },
        };
      }

      case 'book_appointment': {
        const patientId = String(args.patient_id || journey?.patient_id || '').trim();
        const doctorId = String(args.doctor_id || '').trim();
        const slotId = String(args.slot_id || '').trim();
        const confirmedArg = args.confirmed === true;

        if (!patientId || !doctorId || !slotId) {
          return { ok: false, error: 'patient_id, doctor_id, and slot_id are required.' };
        }

        // Preserve slot selection even if booking is blocked or fails
        const slotRow = db.prepare('SELECT * FROM slots WHERE id = ?').get(slotId) as Record<string, unknown> | undefined;
        const docRow = db
          .prepare(
            `SELECT d.id, d.name, dept.id as department_id, dept.name as department_name
             FROM doctors d JOIN departments dept ON dept.id = d.department_id
             WHERE d.id = ?`
          )
          .get(doctorId) as Record<string, unknown> | undefined;

        if (slotRow && docRow) {
          updateSlots(
            ctx.sessionId,
            {
              doctor_id: String(docRow.id),
              doctor: String(docRow.name),
              department: String(docRow.department_name),
              department_id: String(docRow.department_id),
              chosen_slot_id: String(slotRow.id),
              chosen_slot: `${slotRow.slot_date} ${String(slotRow.start_time).slice(11, 16)}`,
              preferred_date: String(slotRow.slot_date),
            },
            'rules'
          );
        }

        // DETERMINISTIC GATE 1: Identity must be verified & scoped to the authenticated patient
        if (!journey?.context.slots.verified) {
          emitEvent(ctx.sessionId, 'rules', 'safety_flag', {
            type: 'unverified_booking_blocked',
            decided_by: 'rules',
          });
          return {
            ok: false,
            error:
              'BOOKING_BLOCKED_UNVERIFIED: Patient identity is not verified yet. Complete registration or DOB verification first.',
          };
        }
        if (journey.patient_id && patientId !== journey.patient_id) {
          return {
            ok: false,
            error: 'PRIVACY_BLOCKED_CROSS_PATIENT: You can only book appointments for the verified patient.',
          };
        }

        // DETERMINISTIC GATE 2: Explicit patient confirmation required
        const userConfirmedNow = hasExplicitUserConfirmation(ctx.userText) || journey.context.slots.confirmed_by_patient === true;
        if (!confirmedArg || !userConfirmedNow) {
          if (journey.current_state !== JourneyState.SCHEDULING && journey.current_state !== JourneyState.CONFIRM) {
            transitionState(ctx.sessionId, JourneyState.SCHEDULING, 'rules', 'Preparing slot confirmation');
          }
          transitionState(ctx.sessionId, JourneyState.CONFIRM, 'rules', 'Awaiting explicit patient confirmation before booking');
          return {
            ok: false,
            error:
              'CONFIRMATION_REQUIRED: You must read back the doctor name, date, and time to the patient and get their explicit confirmation ("yes/haan/confirm") BEFORE calling book_appointment with confirmed=true.',
          };
        }

        // Check Mock HIS FAIL_MODE
        if (isFailMode()) {
          return {
            ok: false,
            error: 'HIS_503_SCHEDULING_UNAVAILABLE: Hospital scheduling API returned 503 Service Unavailable.',
          };
        }

        if (!slotRow || !docRow) {
          return { ok: false, error: 'Invalid doctor_id or slot_id.' };
        }

        // Idempotency key prevents duplicates on retry
        const idempotencyKey = `idem_${ctx.sessionId}_${patientId}_${doctorId}_${slotId}`;
        const existing = db
          .prepare(
            `SELECT a.*, d.name as doctor_name, dept.name as department_name, s.slot_date, s.start_time
             FROM appointments a
             JOIN doctors d ON d.id = a.doctor_id
             JOIN departments dept ON dept.id = a.department_id
             JOIN slots s ON s.id = a.slot_id
             WHERE a.idempotency_key = ?`
          )
          .get(idempotencyKey) as Record<string, unknown> | undefined;

        if (existing) {
          return {
            ok: true,
            data: {
              appointment_id: existing.id,
              booking_reference: existing.booking_reference,
              doctor_name: existing.doctor_name,
              department_name: existing.department_name,
              slot_date: existing.slot_date,
              start_time: existing.start_time,
              idempotent_replay: true,
            },
          };
        }

        if (Number(slotRow.is_booked) === 1) {
          return { ok: false, error: 'That slot was already booked. Please offer another available slot.' };
        }

        const aptId = `apt_${crypto.randomBytes(4).toString('hex')}`;
        const bookingRef = `ARG-${Math.floor(100000 + Math.random() * 900000)}`;
        const now = new Date().toISOString();

        db.exec('BEGIN IMMEDIATE');
        try {
          const upd = db.prepare('UPDATE slots SET is_booked = 1 WHERE id = ? AND is_booked = 0').run(slotId);
          if (upd.changes === 0) {
            db.exec('ROLLBACK');
            return { ok: false, error: 'Slot is no longer available.' };
          }
          db.prepare(
            `INSERT INTO appointments (id, booking_reference, patient_id, doctor_id, department_id, slot_id, status, idempotency_key, notes, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 'CONFIRMED', ?, '', ?, ?)`
          ).run(aptId, bookingRef, patientId, doctorId, String(docRow.department_id), slotId, idempotencyKey, now, now);
          db.exec('COMMIT');
        } catch (err) {
          db.exec('ROLLBACK');
          return { ok: false, error: `Booking DB error: ${String(err)}` };
        }

        // Transition cleanly through SCHEDULING -> CONFIRM -> APPOINTMENT_CONFIRMED
        const curBeforeConfirm = getJourney(ctx.sessionId)!.current_state;
        if (curBeforeConfirm !== JourneyState.CONFIRM && curBeforeConfirm !== JourneyState.SCHEDULING) {
          transitionState(ctx.sessionId, JourneyState.SCHEDULING, 'rules', 'Finalizing slot selection');
        }
        if (getJourney(ctx.sessionId)!.current_state !== JourneyState.CONFIRM) {
          transitionState(ctx.sessionId, JourneyState.CONFIRM, 'rules', 'Confirmed booking details');
        }
        transitionState(ctx.sessionId, JourneyState.APPOINTMENT_CONFIRMED, 'rules', `Booked ${bookingRef}`);
        updateSlots(
          ctx.sessionId,
          {
            appointment_id: aptId,
            booking_reference: bookingRef,
            confirmed_by_patient: true,
          },
          'rules'
        );

        // Automatically dispatch SMS confirmation + WhatsApp prep instructions
        const timeStr = String(slotRow.start_time).slice(11, 16);
        sendSimulatedNotification({
          sessionId: ctx.sessionId,
          patientId,
          channel: 'SMS',
          template: 'BOOKING_CONFIRMATION',
          body: `Aarogya Hospital: Booking CONFIRMED (${bookingRef}). ${docRow.name} (${docRow.department_name}) on ${slotRow.slot_date} at ${timeStr}. Arrive 15 mins early with Photo ID.`,
        });

        const prepHint =
          String(docRow.department_name) === 'Dermatology'
            ? 'Prep: No fasting needed. Arrive with clean skin without heavy makeup or thick creams, and carry your product/medication list. Check in at 2nd Floor, Wing B.'
            : String(docRow.department_name) === 'Cardiology'
              ? 'Prep: No fasting needed for resting ECG. Avoid chest lotion/oil and wear loose two-piece clothing. Check in at 3rd Floor, Wing A.'
              : String(docRow.department_name) === 'Orthopaedics'
                ? 'Prep: No fasting needed for X-ray. Wear loose metal-free clothing and carry prior scan films. Check in at 1st Floor, Wing C.'
                : 'Prep: Carry Photo ID, previous prescriptions, and medication list. Check in at Ground Floor, Wing A.';

        sendSimulatedNotification({
          sessionId: ctx.sessionId,
          patientId,
          channel: 'WHATSAPP',
          template: 'VISIT_PREP_INSTRUCTIONS',
          body: `Namaste! Your appointment ${bookingRef} with ${docRow.name} is set for ${slotRow.slot_date} at ${timeStr}. ${prepHint}`,
        });

        return {
          ok: true,
          data: {
            appointment_id: aptId,
            booking_reference: bookingRef,
            doctor_name: docRow.name,
            department_name: docRow.department_name,
            slot_date: slotRow.slot_date,
            start_time: timeStr,
            notifications_sent: ['SMS', 'WHATSAPP'],
          },
        };
      }

      case 'reschedule_appointment': {
        const appointmentId = String(args.appointment_id || journey?.context.slots.appointment_id || '').trim();
        const newSlotId = String(args.new_slot_id || '').trim();
        const confirmedArg = args.confirmed === true;

        if (!appointmentId || !newSlotId) {
          return { ok: false, error: 'appointment_id and new_slot_id are required.' };
        }
        if (!journey?.context.slots.verified) {
          emitEvent(ctx.sessionId, 'rules', 'safety_flag', {
            type: 'unverified_reschedule_blocked',
            decided_by: 'rules',
          });
          return {
            ok: false,
            error: 'RESCHEDULE_BLOCKED_UNVERIFIED: You must verify the patient date of birth via verify_identity before rescheduling.',
          };
        }

        const newSlot = db.prepare('SELECT * FROM slots WHERE id = ?').get(newSlotId) as Record<string, unknown> | undefined;
        if (newSlot) {
          updateSlots(
            ctx.sessionId,
            {
              chosen_slot_id: String(newSlot.id),
              chosen_slot: `${newSlot.slot_date} ${String(newSlot.start_time).slice(11, 16)}`,
              preferred_date: String(newSlot.slot_date),
            },
            'rules'
          );
        }

        const userConfirmedNow = hasExplicitUserConfirmation(ctx.userText) || journey.context.slots.confirmed_by_patient === true;
        if (!confirmedArg || !userConfirmedNow) {
          transitionState(ctx.sessionId, JourneyState.CONFIRM, 'rules', 'Awaiting explicit patient confirmation to reschedule');
          return {
            ok: false,
            error:
              'CONFIRMATION_REQUIRED: Read back the new date and time to the patient and obtain their explicit confirmation before calling reschedule_appointment with confirmed=true.',
          };
        }

        if (isFailMode()) {
          return {
            ok: false,
            error: 'HIS_503_SCHEDULING_UNAVAILABLE: Hospital scheduling API returned 503 Service Unavailable.',
          };
        }

        const apt = db
          .prepare('SELECT * FROM appointments WHERE id = ? OR booking_reference = ?')
          .get(appointmentId, appointmentId) as Record<string, unknown> | undefined;
        if (!apt) return { ok: false, error: 'Appointment not found.' };
        if (journey.patient_id && String(apt.patient_id) !== journey.patient_id) {
          return {
            ok: false,
            error: 'PRIVACY_BLOCKED_CROSS_PATIENT: You can only reschedule appointments belonging to your verified account.',
          };
        }
        if (!newSlot) return { ok: false, error: 'Target slot not found.' };
        if (Number(newSlot.is_booked) === 1 && String(newSlot.id) !== String(apt.slot_id)) {
          return { ok: false, error: 'Target slot is already booked.' };
        }

        const doc = db
          .prepare(
            `SELECT d.id, d.name, dept.id as department_id, dept.name as department_name
             FROM doctors d JOIN departments dept ON dept.id = d.department_id
             WHERE d.id = ?`
          )
          .get(String(newSlot.doctor_id)) as Record<string, unknown>;

        const now = new Date().toISOString();
        db.exec('BEGIN IMMEDIATE');
        try {
          db.prepare('UPDATE slots SET is_booked = 0 WHERE id = ?').run(String(apt.slot_id));
          db.prepare('UPDATE slots SET is_booked = 1 WHERE id = ?').run(String(newSlot.id));
          db.prepare(
            `UPDATE appointments SET slot_id = ?, doctor_id = ?, department_id = ?, status = 'RESCHEDULED', updated_at = ?
             WHERE id = ?`
          ).run(String(newSlot.id), String(doc.id), String(doc.department_id), now, String(apt.id));
          db.exec('COMMIT');
        } catch (err) {
          db.exec('ROLLBACK');
          return { ok: false, error: `Reschedule failed: ${String(err)}` };
        }

        if (journey.current_state !== JourneyState.CONFIRM) {
          transitionState(ctx.sessionId, JourneyState.CONFIRM, 'rules', 'Confirmed reschedule details');
        }
        transitionState(ctx.sessionId, JourneyState.APPOINTMENT_CONFIRMED, 'rules', `Rescheduled ${apt.booking_reference}`);
        updateSlots(
          ctx.sessionId,
          {
            appointment_id: String(apt.id),
            booking_reference: String(apt.booking_reference),
            doctor: String(doc.name),
            department: String(doc.department_name),
            chosen_slot: `${newSlot.slot_date} ${String(newSlot.start_time).slice(11, 16)}`,
          },
          'rules'
        );

        const timeStr = String(newSlot.start_time).slice(11, 16);
        sendSimulatedNotification({
          sessionId: ctx.sessionId,
          patientId: String(apt.patient_id),
          channel: 'SMS',
          template: 'RESCHEDULE_CONFIRMATION',
          body: `Aarogya Hospital: Appointment ${apt.booking_reference} RESCHEDULED to ${newSlot.slot_date} at ${timeStr} with ${doc.name} (${doc.department_name}).`,
        });
        sendSimulatedNotification({
          sessionId: ctx.sessionId,
          patientId: String(apt.patient_id),
          channel: 'WHATSAPP',
          template: 'RESCHEDULE_PREP',
          body: `Updated confirmation (${apt.booking_reference}): ${doc.name} on ${newSlot.slot_date} at ${timeStr}. Please arrive 15 mins early.`,
        });

        return {
          ok: true,
          data: {
            appointment_id: apt.id,
            booking_reference: apt.booking_reference,
            doctor_name: doc.name,
            department_name: doc.department_name,
            new_date: newSlot.slot_date,
            new_time: timeStr,
            status: 'RESCHEDULED',
            notifications_sent: ['SMS', 'WHATSAPP'],
          },
        };
      }

      case 'cancel_appointment': {
        const appointmentId = String(args.appointment_id || journey?.context.slots.appointment_id || '').trim();
        const confirmedArg = args.confirmed === true;
        if (!appointmentId) return { ok: false, error: 'appointment_id is required.' };
        if (!journey?.context.slots.verified) {
          emitEvent(ctx.sessionId, 'rules', 'safety_flag', { type: 'unverified_cancel_blocked', decided_by: 'rules' });
          return { ok: false, error: 'CANCEL_BLOCKED_UNVERIFIED: Verify patient DOB before cancelling.' };
        }
        const userConfirmedNow = hasExplicitUserConfirmation(ctx.userText) || journey.context.slots.confirmed_by_patient === true;
        if (!confirmedArg || !userConfirmedNow) {
          transitionState(ctx.sessionId, JourneyState.CONFIRM, 'rules', 'Awaiting explicit cancellation confirmation');
          return { ok: false, error: 'CONFIRMATION_REQUIRED: Ask the patient to confirm cancellation before proceeding.' };
        }
        if (isFailMode()) {
          return { ok: false, error: 'HIS_503_SCHEDULING_UNAVAILABLE: Hospital scheduling API returned 503.' };
        }
        const apt = db
          .prepare('SELECT * FROM appointments WHERE id = ? OR booking_reference = ?')
          .get(appointmentId, appointmentId) as Record<string, unknown> | undefined;
        if (!apt) return { ok: false, error: 'Appointment not found.' };
        if (journey.patient_id && String(apt.patient_id) !== journey.patient_id) {
          return {
            ok: false,
            error: 'PRIVACY_BLOCKED_CROSS_PATIENT: You can only cancel appointments belonging to your verified account.',
          };
        }
        if (journey.patient_id && String(apt.patient_id) !== journey.patient_id) {
          return {
            ok: false,
            error: 'PRIVACY_BLOCKED_CROSS_PATIENT: You can only reschedule appointments belonging to your verified account.',
          };
        }
        const now = new Date().toISOString();
        db.prepare('UPDATE slots SET is_booked = 0 WHERE id = ?').run(String(apt.slot_id));
        db.prepare("UPDATE appointments SET status = 'CANCELLED', updated_at = ? WHERE id = ?").run(now, String(apt.id));

        sendSimulatedNotification({
          sessionId: ctx.sessionId,
          patientId: String(apt.patient_id),
          channel: 'SMS',
          template: 'CANCELLATION_CONFIRMATION',
          body: `Aarogya Hospital: Appointment ${apt.booking_reference} has been cancelled as requested.`,
        });
        transitionState(ctx.sessionId, JourneyState.COMPLETED, 'rules', `Cancelled ${apt.booking_reference}`);
        return { ok: true, data: { cancelled: true, booking_reference: apt.booking_reference } };
      }

      case 'get_queue_status':
      case 'get_billing_status':
      case 'get_report_status': {
        const patientId = String(args.patient_id || journey?.patient_id || '').trim();
        if (!journey?.context.slots.verified) {
          emitEvent(ctx.sessionId, 'rules', 'safety_flag', {
            type: 'unverified_sensitive_record_access_blocked',
            tool: toolName,
            decided_by: 'rules',
          });
          return {
            ok: false,
            error:
              'PRIVACY_BLOCKED_UNVERIFIED: Cannot access personal queue, billing, or lab report records until patient identity is verified via verify_identity.',
          };
        }
        if (journey.patient_id && patientId && patientId !== journey.patient_id) {
          emitEvent(ctx.sessionId, 'rules', 'safety_flag', {
            type: 'cross_patient_record_access_blocked',
            requested_patient_id: patientId,
            decided_by: 'rules',
          });
          return {
            ok: false,
            error: 'PRIVACY_BLOCKED: You can only view records belonging to the verified caller.',
          };
        }
        const targetId = journey.patient_id || patientId;
        if (toolName === 'get_queue_status') {
          const rows = db
            .prepare(
              `SELECT q.*, d.name as department_name FROM queue_tokens q JOIN departments d ON d.id = q.department_id WHERE q.patient_id = ?`
            )
            .all(targetId);
          return { ok: true, data: { queue: rows } };
        }
        if (toolName === 'get_billing_status') {
          const rows = db.prepare('SELECT * FROM billing_records WHERE patient_id = ?').all(targetId);
          return { ok: true, data: { billing: rows } };
        }
        const rows = db.prepare('SELECT * FROM lab_reports WHERE patient_id = ?').all(targetId);
        return { ok: true, data: { reports: rows } };
      }

      case 'search_knowledge': {
        const query = String(args.query || '').trim();
        if (!query) return { ok: false, error: 'query is required' };
        const res = searchKnowledge(query, 3);
        const sources = res.chunks.map((c) => c.source);
        if (journey) {
          const nextState = /fast|prep|ecg|xray|x-ray|carry|makeup/i.test(query)
            ? JourneyState.PREPARATION
            : JourneyState.INFO;
          if (journey.current_state !== JourneyState.ESCALATED) {
            transitionState(ctx.sessionId, nextState, 'rules', `Knowledge lookup: ${query}`);
          }
        }
        return {
          ok: true,
          sources,
          data: {
            found: res.found,
            sources,
            chunks: res.chunks,
            grounding_rule: res.found
              ? 'Answer strictly from these chunks and cite the source filename naturally only in metadata; keep speech concise.'
              : 'No matching hospital policy document found. State honestly that you do not have that information and offer to connect a staff member.',
          },
        };
      }

      case 'send_notification': {
        const patientId = String(args.patient_id || journey?.patient_id || '').trim();
        const channel = String(args.channel || 'SMS').toUpperCase();
        const template = String(args.template || 'INFO_UPDATE');
        const body = String(args.message || args.body || `Aarogya Hospital update (${template})`).trim();
        if (!patientId) return { ok: false, error: 'patient_id is required to send notification.' };
        const sent = sendSimulatedNotification({
          sessionId: ctx.sessionId,
          patientId,
          channel,
          template,
          body,
        });
        return { ok: true, data: sent };
      }

      case 'request_human': {
        const reason = String(args.reason || 'Patient needs human assistance').trim();
        const rawUrgency = String(args.urgency || 'HIGH').toUpperCase();
        const urgency: 'CRITICAL' | 'HIGH' | 'MEDIUM' =
          rawUrgency === 'CRITICAL' ? 'CRITICAL' : rawUrgency === 'MEDIUM' ? 'MEDIUM' : 'HIGH';

        transitionState(ctx.sessionId, JourneyState.ESCALATED, 'llm', reason);
        const { escalation_id, handoff } = createStaffEscalation({
          sessionId: ctx.sessionId,
          patientId: journey?.patient_id,
          urgency,
          reason,
          decidedBy: 'llm',
        });
        return {
          ok: true,
          escalated: true,
          data: {
            escalation_id,
            handoff,
            instruction: 'Inform the patient that hospital staff has been alerted, but do NOT claim staff has already joined until they click Take over.',
          },
        };
      }

      default:
        return { ok: false, error: `Unknown tool: ${toolName}` };
    }
  };

  // Run attempt; on 503 outage retry once automatically, then preserve slots and create staff follow-up task
  result = await attempt();
  if (!result.ok && result.error?.includes('HIS_503')) {
    retried = true;
    await new Promise((r) => setTimeout(r, 120));
    result = await attempt();

    if (!result.ok && result.error?.includes('HIS_503')) {
      const journey = getJourney(ctx.sessionId);
      if (journey) {
        journey.context.tool_failure_count += 1;
        saveJourney(journey);
        transitionState(ctx.sessionId, JourneyState.FOLLOW_UP, 'rules', 'Scheduling API 503 outage; slots preserved');
        createStaffEscalation({
          sessionId: ctx.sessionId,
          patientId: journey.patient_id,
          urgency: 'HIGH',
          reason: `Scheduling API outage during ${toolName} — manual booking follow-up required`,
          decidedBy: 'rules',
        });
      }
      result = {
        ok: false,
        error:
          'SCHEDULING_OUTAGE_AFTER_RETRY: The hospital scheduling system is temporarily unavailable even after retry. The appointment was NOT booked or changed. All patient details and selected slot have been safely saved, and a staff follow-up task has been created. Tell the patient honestly that the booking was NOT made, reassure them their details are saved, and offer to connect a human staff member.',
      };
    }
  }

  const latencyMs = Date.now() - start;
  recordToolExecution(ctx.sessionId, toolName, sanitizedArgs, result, latencyMs, retried);
  return result;
}

function normalizeDob(raw: string): string {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  // Support DD/MM/YYYY or DD-MM-YYYY
  const dmy = trimmed.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const [, dd, mm, yyyy] = dmy;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  // Support "12 March 1994" or "March 12, 1994"
  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) {
    const dt = new Date(parsed);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  return trimmed;
}
