import crypto from 'node:crypto';
import express from 'express';
import { getDb } from '../db/database.ts';
import { emitEvent, maskPhone } from '../events/schema.ts';

let failModeEnabled = false;

export function isFailMode(): boolean {
  return failModeEnabled;
}

export function setFailMode(enabled: boolean): void {
  failModeEnabled = enabled;
  emitEvent('system', 'system', 'audit', {
    action: 'fail_mode_toggled',
    fail_mode: enabled,
    message: enabled
      ? 'Scheduling API outage simulation ENABLED (503 responses)'
      : 'Scheduling API outage simulation DISABLED (healthy)',
  });
}

export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return raw.startsWith('+') ? raw : `+${digits}`;
}

export function createMockHospitalRouter(): express.Router {
  const router = express.Router();

  // OpenAPI 3.0 spec for the mock hospital system
  router.get('/openapi.json', (_req, res) => {
    res.json({
      openapi: '3.0.3',
      info: {
        title: 'Aarogya Mock Hospital Information System (HIS) API',
        version: '1.0.0',
        description:
          'Synthetic mock hospital REST API for CarePilot AI hackathon prototype. Supports failure injection via POST /admin/fail-mode.',
      },
      servers: [{ url: '/mock/api/v1' }],
      paths: {
        '/departments': { get: { summary: 'List hospital departments' } },
        '/doctors': { get: { summary: 'List doctors, optionally filtered by department' } },
        '/availability': { get: { summary: 'Get open appointment slots for a doctor and date' } },
        '/patients': { post: { summary: 'Register a new patient' } },
        '/patients/lookup': { get: { summary: 'Lookup patient by phone number' } },
        '/appointments': { post: { summary: 'Create appointment with idempotency key' } },
        '/appointments/{id}': {
          patch: { summary: 'Reschedule an existing appointment' },
          delete: { summary: 'Cancel an existing appointment' },
        },
        '/queue/{patient_id}': { get: { summary: 'Get live OPD queue position' } },
        '/billing/{patient_id}': { get: { summary: 'Get billing & invoice status' } },
        '/reports/{patient_id}': { get: { summary: 'Get lab/diagnostic report collection status' } },
        '/notifications': { post: { summary: 'Send simulated SMS/WhatsApp message' } },
        '/handoffs': { post: { summary: 'Create human staff escalation handoff' } },
      },
    });
  });

  router.get('/departments', (_req, res) => {
    const db = getDb();
    const rows = db.prepare('SELECT id, name, floor, wing, description FROM departments ORDER BY name').all();
    res.json({ departments: rows });
  });

  router.get('/doctors', (req, res) => {
    const db = getDb();
    const dept = String(req.query.dept || '').trim();
    if (dept) {
      const rows = db
        .prepare(
          `SELECT d.id, d.name, d.qualification, d.languages, d.consultation_fee,
                  dept.id as department_id, dept.name as department_name
           FROM doctors d
           JOIN departments dept ON dept.id = d.department_id
           WHERE lower(dept.name) LIKE lower(?) OR lower(dept.id) = lower(?)
           ORDER BY d.name`
        )
        .all(`%${dept}%`, dept);
      res.json({ doctors: rows });
      return;
    }
    const rows = db
      .prepare(
        `SELECT d.id, d.name, d.qualification, d.languages, d.consultation_fee,
                dept.id as department_id, dept.name as department_name
         FROM doctors d
         JOIN departments dept ON dept.id = d.department_id
         ORDER BY dept.name, d.name`
      )
      .all();
    res.json({ doctors: rows });
  });

  router.get('/availability', (req, res) => {
    if (failModeEnabled) {
      res.status(503).json({
        error: 'HIS_SCHEDULING_UNAVAILABLE',
        message: 'Hospital scheduling service is temporarily unavailable (503 simulated outage).',
      });
      return;
    }
    const db = getDb();
    const doctorId = String(req.query.doctor_id || '').trim();
    const date = String(req.query.date || '').trim();
    if (!doctorId) {
      res.status(400).json({ error: 'doctor_id is required' });
      return;
    }
    const rows = date
      ? db
          .prepare(
            `SELECT id, doctor_id, slot_date, start_time, end_time, is_booked
             FROM slots
             WHERE doctor_id = ? AND slot_date = ? AND is_booked = 0
             ORDER BY start_time`
          )
          .all(doctorId, date)
      : db
          .prepare(
            `SELECT id, doctor_id, slot_date, start_time, end_time, is_booked
             FROM slots
             WHERE doctor_id = ? AND is_booked = 0
             ORDER BY slot_date, start_time
             LIMIT 12`
          )
          .all(doctorId);
    res.json({ doctor_id: doctorId, date: date || 'upcoming', available_slots: rows });
  });

  router.post('/patients', (req, res) => {
    const db = getDb();
    const { name, age, phone, dob, language = 'en', consent = true } = req.body || {};
    if (!name || !phone || !dob || age === undefined) {
      res.status(400).json({ error: 'name, age, phone, and dob are required' });
      return;
    }
    const normPhone = normalizePhone(String(phone));
    const existing = db.prepare('SELECT * FROM patients WHERE phone = ?').get(normPhone) as Record<string, unknown> | undefined;
    if (existing) {
      res.status(200).json({ patient: existing, already_existed: true });
      return;
    }
    const id = `pat_${crypto.randomBytes(4).toString('hex')}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO patients (id, name, age, phone, dob, language, consent, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, String(name).trim(), Number(age), normPhone, String(dob).trim(), String(language), consent ? 1 : 0, now);
    const created = db.prepare('SELECT * FROM patients WHERE id = ?').get(id);
    res.status(201).json({ patient: created, already_existed: false });
  });

  router.get('/patients/lookup', (req, res) => {
    const db = getDb();
    const phone = String(req.query.phone || '').trim();
    if (!phone) {
      res.status(400).json({ error: 'phone query parameter is required' });
      return;
    }
    const digits = phone.replace(/\D/g, '');
    const last10 = digits.slice(-10);
    const patient = db
      .prepare(`SELECT * FROM patients WHERE phone = ? OR replace(phone, '+', '') LIKE ? LIMIT 1`)
      .get(normalizePhone(phone), `%${last10}`) as Record<string, unknown> | undefined;
    if (!patient) {
      res.status(404).json({ error: 'Patient not found', found: false });
      return;
    }
    const appointments = db
      .prepare(
        `SELECT a.id, a.booking_reference, a.status, a.created_at,
                d.name as doctor_name, d.id as doctor_id,
                dept.name as department_name, dept.id as department_id,
                s.id as slot_id, s.slot_date, s.start_time, s.end_time
         FROM appointments a
         JOIN doctors d ON d.id = a.doctor_id
         JOIN departments dept ON dept.id = a.department_id
         JOIN slots s ON s.id = a.slot_id
         WHERE a.patient_id = ? AND a.status != 'CANCELLED'
         ORDER BY s.slot_date, s.start_time`
      )
      .all(String(patient.id));
    res.json({ found: true, patient, appointments });
  });

  router.post('/appointments', (req, res) => {
    if (failModeEnabled) {
      res.status(503).json({
        error: 'HIS_SCHEDULING_UNAVAILABLE',
        message: 'Hospital scheduling service is temporarily unavailable (503 simulated outage).',
      });
      return;
    }
    const db = getDb();
    const { patient_id, doctor_id, slot_id, idempotency_key, notes = '' } = req.body || {};
    if (!patient_id || !doctor_id || !slot_id) {
      res.status(400).json({ error: 'patient_id, doctor_id, and slot_id are required' });
      return;
    }

    if (idempotency_key) {
      const existing = db
        .prepare(
          `SELECT a.*, d.name as doctor_name, dept.name as department_name,
                  s.slot_date, s.start_time, s.end_time
           FROM appointments a
           JOIN doctors d ON d.id = a.doctor_id
           JOIN departments dept ON dept.id = a.department_id
           JOIN slots s ON s.id = a.slot_id
           WHERE a.idempotency_key = ?`
        )
        .get(String(idempotency_key));
      if (existing) {
        res.status(200).json({ appointment: existing, idempotent_replay: true });
        return;
      }
    }

    const slot = db
      .prepare('SELECT * FROM slots WHERE id = ? AND doctor_id = ?')
      .get(String(slot_id), String(doctor_id)) as Record<string, unknown> | undefined;
    if (!slot) {
      res.status(404).json({ error: 'Slot not found for this doctor' });
      return;
    }
    if (Number(slot.is_booked) === 1) {
      res.status(409).json({ error: 'Slot is already booked. Please choose another available slot.' });
      return;
    }
    const doctor = db.prepare('SELECT * FROM doctors WHERE id = ?').get(String(doctor_id)) as
      | Record<string, unknown>
      | undefined;
    if (!doctor) {
      res.status(404).json({ error: 'Doctor not found' });
      return;
    }

    const id = `apt_${crypto.randomBytes(4).toString('hex')}`;
    const bookingRef = `ARG-${Math.floor(100000 + Math.random() * 900000)}`;
    const now = new Date().toISOString();

    db.exec('BEGIN IMMEDIATE');
    try {
      const upd = db
        .prepare('UPDATE slots SET is_booked = 1 WHERE id = ? AND is_booked = 0')
        .run(String(slot_id));
      if (upd.changes === 0) {
        db.exec('ROLLBACK');
        res.status(409).json({ error: 'Slot was just taken. Please pick another time.' });
        return;
      }
      db.prepare(
        `INSERT INTO appointments (id, booking_reference, patient_id, doctor_id, department_id, slot_id, status, idempotency_key, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'CONFIRMED', ?, ?, ?, ?)`
      ).run(
        id,
        bookingRef,
        String(patient_id),
        String(doctor_id),
        String(doctor.department_id),
        String(slot_id),
        idempotency_key ? String(idempotency_key) : null,
        String(notes),
        now,
        now
      );
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Booking failed', detail: String(err) });
      return;
    }

    const created = db
      .prepare(
        `SELECT a.*, d.name as doctor_name, dept.name as department_name,
                s.slot_date, s.start_time, s.end_time
         FROM appointments a
         JOIN doctors d ON d.id = a.doctor_id
         JOIN departments dept ON dept.id = a.department_id
         JOIN slots s ON s.id = a.slot_id
         WHERE a.id = ?`
      )
      .get(id);
    res.status(201).json({ appointment: created, idempotent_replay: false });
  });

  router.patch('/appointments/:id', (req, res) => {
    if (failModeEnabled) {
      res.status(503).json({
        error: 'HIS_SCHEDULING_UNAVAILABLE',
        message: 'Hospital scheduling service is temporarily unavailable (503 simulated outage).',
      });
      return;
    }
    const db = getDb();
    const appointmentId = String(req.params.id);
    const { new_slot_id } = req.body || {};
    if (!new_slot_id) {
      res.status(400).json({ error: 'new_slot_id is required' });
      return;
    }
    const apt = db.prepare('SELECT * FROM appointments WHERE id = ? OR booking_reference = ?').get(
      appointmentId,
      appointmentId
    ) as Record<string, unknown> | undefined;
    if (!apt) {
      res.status(404).json({ error: 'Appointment not found' });
      return;
    }
    const newSlot = db.prepare('SELECT * FROM slots WHERE id = ?').get(String(new_slot_id)) as
      | Record<string, unknown>
      | undefined;
    if (!newSlot) {
      res.status(404).json({ error: 'Target slot not found' });
      return;
    }
    if (Number(newSlot.is_booked) === 1 && String(newSlot.id) !== String(apt.slot_id)) {
      res.status(409).json({ error: 'Target slot is already booked' });
      return;
    }
    const newDoc = db.prepare('SELECT * FROM doctors WHERE id = ?').get(String(newSlot.doctor_id)) as Record<
      string,
      unknown
    >;
    const now = new Date().toISOString();

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('UPDATE slots SET is_booked = 0 WHERE id = ?').run(String(apt.slot_id));
      db.prepare('UPDATE slots SET is_booked = 1 WHERE id = ?').run(String(newSlot.id));
      db.prepare(
        `UPDATE appointments
         SET slot_id = ?, doctor_id = ?, department_id = ?, status = 'RESCHEDULED', updated_at = ?
         WHERE id = ?`
      ).run(String(newSlot.id), String(newSlot.doctor_id), String(newDoc.department_id), now, String(apt.id));
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Reschedule failed', detail: String(err) });
      return;
    }

    const updated = db
      .prepare(
        `SELECT a.*, d.name as doctor_name, dept.name as department_name,
                s.slot_date, s.start_time, s.end_time
         FROM appointments a
         JOIN doctors d ON d.id = a.doctor_id
         JOIN departments dept ON dept.id = a.department_id
         JOIN slots s ON s.id = a.slot_id
         WHERE a.id = ?`
      )
      .get(String(apt.id));
    res.json({ appointment: updated });
  });

  router.delete('/appointments/:id', (req, res) => {
    if (failModeEnabled) {
      res.status(503).json({
        error: 'HIS_SCHEDULING_UNAVAILABLE',
        message: 'Hospital scheduling service is temporarily unavailable (503 simulated outage).',
      });
      return;
    }
    const db = getDb();
    const appointmentId = String(req.params.id);
    const apt = db.prepare('SELECT * FROM appointments WHERE id = ? OR booking_reference = ?').get(
      appointmentId,
      appointmentId
    ) as Record<string, unknown> | undefined;
    if (!apt) {
      res.status(404).json({ error: 'Appointment not found' });
      return;
    }
    const now = new Date().toISOString();
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('UPDATE slots SET is_booked = 0 WHERE id = ?').run(String(apt.slot_id));
      db.prepare("UPDATE appointments SET status = 'CANCELLED', updated_at = ? WHERE id = ?").run(now, String(apt.id));
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: 'Cancellation failed', detail: String(err) });
      return;
    }
    res.json({ cancelled: true, appointment_id: apt.id, booking_reference: apt.booking_reference });
  });

  router.get('/queue/:patient_id', (req, res) => {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT q.*, d.name as department_name
         FROM queue_tokens q
         JOIN departments d ON d.id = q.department_id
         WHERE q.patient_id = ?`
      )
      .all(String(req.params.patient_id));
    res.json({ patient_id: req.params.patient_id, queue: rows });
  });

  router.get('/billing/:patient_id', (req, res) => {
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM billing_records WHERE patient_id = ? ORDER BY updated_at DESC')
      .all(String(req.params.patient_id));
    res.json({ patient_id: req.params.patient_id, billing: rows });
  });

  router.get('/reports/:patient_id', (req, res) => {
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM lab_reports WHERE patient_id = ? ORDER BY ready_at DESC')
      .all(String(req.params.patient_id));
    res.json({ patient_id: req.params.patient_id, reports: rows });
  });

  router.post('/notifications', (req, res) => {
    const db = getDb();
    const { patient_id, session_id = null, channel = 'SMS', template = 'GENERAL', body } = req.body || {};
    if (!patient_id || !body) {
      res.status(400).json({ error: 'patient_id and body are required' });
      return;
    }
    const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(String(patient_id)) as
      | Record<string, unknown>
      | undefined;
    const phone = patient ? String(patient.phone) : 'Unknown';
    const id = `ntf_${crypto.randomBytes(4).toString('hex')}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO notifications (id, session_id, patient_id, phone, channel, template, body, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'SENT', ?)`
    ).run(id, session_id, String(patient_id), phone, String(channel).toUpperCase(), String(template), String(body), now);

    emitEvent(String(session_id || 'system'), 'system', 'notification', {
      notification_id: id,
      patient_id,
      phone_masked: maskPhone(phone),
      channel: String(channel).toUpperCase(),
      template,
      body,
      ts: now,
    });

    res.status(201).json({ id, status: 'SENT', channel: String(channel).toUpperCase(), created_at: now });
  });

  router.post('/handoffs', (req, res) => {
    const db = getDb();
    const {
      session_id,
      patient_id = null,
      urgency = 'HIGH',
      reason = 'Staff assistance requested',
      summary = '',
      collected_slots = {},
      journey_state = 'ESCALATED',
      decided_by = 'rules',
    } = req.body || {};
    if (!session_id) {
      res.status(400).json({ error: 'session_id is required' });
      return;
    }
    const id = `esc_${crypto.randomBytes(4).toString('hex')}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO escalations (id, session_id, patient_id, urgency, reason, summary, collected_slots_json, journey_state, decided_by, status, assigned_staff, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', NULL, ?, ?)`
    ).run(
      id,
      String(session_id),
      patient_id ? String(patient_id) : null,
      String(urgency).toUpperCase(),
      String(reason),
      String(summary),
      JSON.stringify(collected_slots),
      String(journey_state),
      String(decided_by),
      now,
      now
    );

    const record = db.prepare('SELECT * FROM escalations WHERE id = ?').get(id);
    emitEvent(String(session_id), decided_by === 'rules' ? 'rules' : 'llm', 'handoff', {
      escalation_id: id,
      urgency: String(urgency).toUpperCase(),
      reason,
      summary,
      collected_slots,
      journey_state,
      decided_by,
      status: 'OPEN',
      timestamp: now,
    });

    res.status(201).json({ handoff: record });
  });

  return router;
}
