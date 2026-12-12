import crypto from 'node:crypto';
import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  attachAuth,
  type AuthenticatedRequest,
  authenticatePatientManual,
  authenticateStaff,
  clearSessionCookie,
  exchangeCallSessionForPatientAuth,
  extractSessionToken,
  getAuthSessionByToken,
  registerPatientManual,
  requireRole,
  revokeAuthSession,
  setSessionCookie,
} from './backend/auth/session.ts';
import { agent } from './backend/brain/agent.ts';
import { createTtsRouter } from './backend/brain/tts.ts';
import { CONFIG, getActiveLlmProvider } from './backend/config.ts';
import { getDb } from './backend/db/database.ts';
import {
  emitEvent,
  maskPhone,
  subscribeDashboard,
  subscribeSession,
} from './backend/events/schema.ts';
import {
  createMockHospitalRouter,
  isFailMode,
  setFailMode,
} from './backend/mock_hospital/router.ts';
import { bindJourneyToAuthenticatedPatient, getJourney, saveJourney } from './backend/state/machine.ts';
import { seedDatabase } from './data/seed.ts';

function ensureDatabaseSeeded(): void {
  const db = getDb();
  const row = db.prepare('SELECT COUNT(*) as cnt FROM departments').get() as { cnt: number };
  if (!row || row.cnt === 0) {
    seedDatabase(true);
  }
}

function getDashboardSnapshot() {
  const db = getDb();
  const journeys = db
    .prepare(
      `SELECT j.*, c.staff_name
       FROM journeys j
       LEFT JOIN conversations c ON c.session_id = j.session_id
       ORDER BY j.updated_at DESC
       LIMIT 30`
    )
    .all() as Array<Record<string, unknown>>;

  const calls = journeys.map((j) => {
    const ctx = JSON.parse(String(j.context_json || '{}'));
    return {
      session_id: String(j.session_id),
      patient_id: j.patient_id ? String(j.patient_id) : null,
      patient_name: ctx.slots?.name || ctx.returning_patient?.name || 'New Caller',
      phone_masked: maskPhone(String(j.caller_phone || ctx.slots?.phone || '')),
      language: String(j.language || 'en'),
      intent: j.intent ? String(j.intent) : ctx.slots?.intent || 'general_inquiry',
      current_state: String(j.current_state),
      status: String(j.status),
      staff_name: j.staff_name ? String(j.staff_name) : ctx.staff_joined || null,
      slots: ctx.slots || {},
      state_history: ctx.state_history || [],
      started_at: String(j.started_at),
      updated_at: String(j.updated_at),
    };
  });

  const escalations = db
    .prepare('SELECT * FROM escalations ORDER BY created_at DESC LIMIT 50')
    .all()
    .map((e: Record<string, unknown>) => ({
      ...e,
      collected_slots: JSON.parse(String(e.collected_slots_json || '{}')),
    }));

  const recentEvents = db
    .prepare('SELECT * FROM audit_events ORDER BY ts DESC LIMIT 120')
    .all()
    .map((ev: Record<string, unknown>) => ({
      id: ev.id,
      session_id: ev.session_id,
      ts: ev.ts,
      actor: ev.actor,
      type: ev.type,
      payload: JSON.parse(String(ev.payload_json || '{}')),
    }));

  const toolStats = db
    .prepare("SELECT COUNT(*) as total, SUM(CASE WHEN status = 'FAILED' THEN 1 ELSE 0 END) as failed FROM tool_executions")
    .get() as { total: number; failed: number };

  const latencyRows = db
    .prepare("SELECT payload_json FROM audit_events WHERE type = 'latency' ORDER BY ts DESC LIMIT 40")
    .all() as Array<{ payload_json: string }>;

  let avgLatencyMs = 0;
  if (latencyRows.length > 0) {
    const vals = latencyRows
      .map((r) => {
        try {
          const p = JSON.parse(r.payload_json);
          return Number(p.llm_first_token_ms || p.total_ms || 0);
        } catch {
          return 0;
        }
      })
      .filter((v) => v > 0);
    if (vals.length > 0) {
      avgLatencyMs = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
    }
  }

  let llmInfo = { provider: 'unconfigured', model: 'none' };
  try {
    llmInfo = getActiveLlmProvider();
  } catch {
    // surfaced cleanly
  }

  return {
    metrics: {
      active_calls: calls.filter((c) => c.status === 'ACTIVE').length,
      completed_journeys: calls.filter(
        (c) => c.current_state === 'APPOINTMENT_CONFIRMED' || c.current_state === 'COMPLETED'
      ).length,
      pending_escalations: escalations.filter((e: Record<string, unknown>) => e.status === 'OPEN').length,
      tool_failures: Number(toolStats?.failed || 0),
      avg_latency_ms: avgLatencyMs,
    },
    fail_mode: isFailMode(),
    llm: llmInfo,
    calls,
    escalations,
    audit_events: recentEvents,
  };
}

function getSessionDetail(sessionId: string) {
  const db = getDb();
  const journey = getJourney(sessionId);
  if (!journey) return null;

  const messages = db
    .prepare('SELECT * FROM messages WHERE session_id = ? ORDER BY created_at ASC')
    .all(sessionId)
    .map((m: Record<string, unknown>) => ({
      ...m,
      sources: JSON.parse(String(m.sources_json || '[]')),
    }));

  const toolExecutions = db
    .prepare('SELECT * FROM tool_executions WHERE session_id = ? ORDER BY created_at DESC')
    .all(sessionId)
    .map((t: Record<string, unknown>) => ({
      ...t,
      args: JSON.parse(String(t.args_json || '{}')),
      result: JSON.parse(String(t.result_json || '{}')),
    }));

  const notifications = db
    .prepare('SELECT * FROM notifications WHERE session_id = ? ORDER BY created_at ASC')
    .all(sessionId);

  const escalations = db
    .prepare('SELECT * FROM escalations WHERE session_id = ? ORDER BY created_at DESC')
    .all(sessionId)
    .map((e: Record<string, unknown>) => ({
      ...e,
      collected_slots: JSON.parse(String(e.collected_slots_json || '{}')),
    }));

  const events = db
    .prepare('SELECT * FROM audit_events WHERE session_id = ? ORDER BY ts ASC')
    .all(sessionId)
    .map((ev: Record<string, unknown>) => ({
      id: ev.id,
      session_id: ev.session_id,
      ts: ev.ts,
      actor: ev.actor,
      type: ev.type,
      payload: JSON.parse(String(ev.payload_json || '{}')),
    }));

  const maskedSlots = { ...journey.context.slots };
  if (maskedSlots.phone) maskedSlots.phone = maskPhone(maskedSlots.phone);
  if (maskedSlots.dob) maskedSlots.dob = '••••-••-••';

  return {
    session_id: sessionId,
    current_state: journey.current_state,
    status: journey.status,
    language: journey.language,
    intent: journey.intent,
    phone_masked: maskPhone(journey.caller_phone || journey.context.slots.phone),
    staff_joined: journey.context.staff_joined || null,
    slots: maskedSlots,
    state_history: journey.context.state_history,
    messages,
    tool_executions: toolExecutions,
    notifications,
    escalations,
    events,
  };
}

async function startServer() {
  ensureDatabaseSeeded();

  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use(attachAuth);

  // Health & provider check
  app.get('/api/health', (_req, res) => {
    let llm: Record<string, string> = { provider: 'missing', model: 'none' };
    try {
      llm = getActiveLlmProvider();
    } catch (err) {
      llm = { provider: 'error', error: err instanceof Error ? err.message : String(err) };
    }
    res.json({
      status: 'ok',
      fail_mode: isFailMode(),
      llm,
    });
  });

  // =========================================================================
  // PUBLIC ENTERPRISE WEBSITE ROUTES (Zero Patient PII)
  // =========================================================================
  app.get('/api/public/directory', (_req, res) => {
    const db = getDb();
    const departments = db
      .prepare('SELECT id, name, floor, wing, description FROM departments ORDER BY name ASC')
      .all();
    const doctors = db
      .prepare(
        `SELECT d.id, d.name, d.qualification, d.languages, d.consultation_fee,
                dept.id as department_id, dept.name as department_name, dept.floor, dept.wing
         FROM doctors d
         JOIN departments dept ON dept.id = d.department_id
         ORDER BY dept.name ASC, d.name ASC`
      )
      .all();
    res.json({
      hospital_name: CONFIG.HOSPITAL_NAME,
      emergency_number: CONFIG.EMERGENCY_NUMBER,
      departments,
      doctors,
    });
  });

  app.post('/api/public/contact', (req, res) => {
    const { name, phone = '', email = '', topic = 'General Inquiry', message } = req.body || {};
    if (!name || !String(name).trim() || !message || !String(message).trim()) {
      res.status(400).json({ error: 'Name and message are required.' });
      return;
    }
    const db = getDb();
    const id = `inq_${crypto.randomBytes(4).toString('hex')}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO contact_inquiries (id, name, phone, email, topic, message, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'NEW', ?)`
    ).run(
      id,
      String(name).trim(),
      String(phone || '').trim() || null,
      String(email || '').trim() || null,
      String(topic || 'General Inquiry').trim(),
      String(message).trim(),
      now
    );
    emitEvent('system', 'patient', 'audit', {
      action: 'contact_inquiry_submitted',
      inquiry_id: id,
      topic: String(topic),
      message: `New contact inquiry from ${String(name).trim()} (${String(topic)}).`,
    });
    res.status(201).json({ ok: true, inquiry_id: id, created_at: now });
  });

  // =========================================================================
  // ROLE-BASED AUTHENTICATION ROUTES
  // =========================================================================
  app.get('/api/auth/me', (req: AuthenticatedRequest, res) => {
    if (!req.auth) {
      res.json({ authenticated: false, user: null });
      return;
    }
    res.json({ authenticated: true, user: req.auth });
  });

  app.post('/api/auth/patient/login', (req, res) => {
    const { phone = '', dob = '' } = req.body || {};
    const result = authenticatePatientManual(String(phone), String(dob));
    if (!result.ok) {
      res.status(401).json({ error: result.error });
      return;
    }
    setSessionCookie(res, result.token);
    res.json({ ok: true, user: result.user });
  });

  app.post('/api/auth/patient/register', (req, res) => {
    const { name = '', age, phone = '', dob = '', language = 'en', consent = false } = req.body || {};
    const result = registerPatientManual({
      name: String(name),
      age: Number(age),
      phone: String(phone),
      dob: String(dob),
      language: String(language),
      consent: Boolean(consent),
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    setSessionCookie(res, result.token);
    res.status(result.already_existed ? 200 : 201).json({
      ok: true,
      user: result.user,
      already_existed: result.already_existed,
    });
  });

  app.post('/api/auth/patient/exchange-call', (req, res) => {
    const { session_id } = req.body || {};
    if (!session_id) {
      res.status(400).json({ error: 'session_id is required.' });
      return;
    }
    const result = exchangeCallSessionForPatientAuth(String(session_id));
    if (!result.ok) {
      res.status(403).json({ error: result.error });
      return;
    }
    setSessionCookie(res, result.token);
    res.json({ ok: true, user: result.user });
  });

  app.post('/api/auth/staff/login', (req, res) => {
    const { identifier = '', password = '' } = req.body || {};
    const result = authenticateStaff(String(identifier), String(password));
    if (!result.ok) {
      res.status(401).json({ error: result.error });
      return;
    }
    setSessionCookie(res, result.token);
    res.json({ ok: true, user: result.user });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractSessionToken({
      cookie: req.headers.cookie,
      authorization: req.headers.authorization,
    });
    revokeAuthSession(token);
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  // =========================================================================
  // PATIENT-SCOPED PORTAL ROUTES (PATIENT role only, strictly own records)
  // =========================================================================
  app.get('/api/patient/me/overview', requireRole('PATIENT'), (req: AuthenticatedRequest, res) => {
    const patientId = req.auth?.patient_id;
    if (!patientId) {
      res.status(403).json({ error: 'Patient profile not linked to session.' });
      return;
    }
    const db = getDb();
    const patient = db
      .prepare('SELECT id, name, age, phone, dob, language, created_at FROM patients WHERE id = ?')
      .get(patientId) as Record<string, unknown> | undefined;
    if (!patient) {
      res.status(404).json({ error: 'Patient record not found.' });
      return;
    }
    const appointments = db
      .prepare(
        `SELECT a.id, a.booking_reference, a.status, a.notes, a.created_at, a.updated_at,
                d.name as doctor_name, d.qualification,
                dept.name as department_name, dept.floor, dept.wing,
                s.slot_date, s.start_time, s.end_time
         FROM appointments a
         JOIN doctors d ON d.id = a.doctor_id
         JOIN departments dept ON dept.id = a.department_id
         JOIN slots s ON s.id = a.slot_id
         WHERE a.patient_id = ?
         ORDER BY s.slot_date ASC, s.start_time ASC`
      )
      .all(patientId);
    const reports = db
      .prepare('SELECT id, report_name, status, ready_at, collection_desk FROM lab_reports WHERE patient_id = ?')
      .all(patientId);
    const billing = db
      .prepare('SELECT id, invoice_no, description, amount_inr, status, updated_at FROM billing_records WHERE patient_id = ?')
      .all(patientId);
    const queue = db
      .prepare(
        `SELECT q.id, q.token_number, q.patients_ahead, q.estimated_wait_mins, q.status, dept.name as department_name
         FROM queue_tokens q JOIN departments dept ON dept.id = q.department_id
         WHERE q.patient_id = ?`
      )
      .all(patientId);
    const notifications = db
      .prepare(
        'SELECT id, channel, template, body, created_at FROM notifications WHERE patient_id = ? ORDER BY created_at DESC LIMIT 20'
      )
      .all(patientId);
    const pastCalls = db
      .prepare(
        'SELECT session_id, current_state, status, intent, language, started_at, updated_at FROM journeys WHERE patient_id = ? ORDER BY updated_at DESC LIMIT 10'
      )
      .all(patientId);

    res.json({
      patient: {
        id: String(patient.id),
        name: String(patient.name),
        age: Number(patient.age),
        phone_masked: maskPhone(String(patient.phone)),
        language: String(patient.language || 'en'),
        created_at: String(patient.created_at),
      },
      appointments,
      reports,
      billing,
      queue,
      notifications,
      past_calls: pastCalls,
    });
  });

  // Mock hospital REST API router
  app.use('/mock/api/v1', createMockHospitalRouter());

  // Pluggable TTS router (Sarvam Bulbul or Browser SpeechSynthesis)
  app.use('/api/tts', createTtsRouter());

  // Admin: toggle scheduling API outage (503)
  app.get('/admin/fail-mode', (_req, res) => {
    res.json({ fail_mode: isFailMode() });
  });

  app.post('/admin/fail-mode', (req, res) => {
    const enabled = typeof req.body?.enabled === 'boolean' ? req.body.enabled : !isFailMode();
    setFailMode(enabled);
    res.json({ fail_mode: isFailMode() });
  });

  // Admin: deterministic demo reset
  app.post('/admin/reset-demo', (_req, res) => {
    const seeded = seedDatabase(true);
    emitEvent('system', 'system', 'audit', {
      action: 'demo_data_reset',
      seeded,
      message: 'Demo database reset to deterministic seed state.',
    });
    res.json({ ok: true, seeded });
  });

  // Supervisor Dashboard snapshot (Staff only)
  app.get('/api/dashboard/state', requireRole('NURSE', 'ADMIN'), (_req, res) => {
    res.json(getDashboardSnapshot());
  });

  // Session detail (Staff only)
  app.get('/api/sessions/:sessionId', requireRole('NURSE', 'ADMIN'), (req, res) => {
    const detail = getSessionDetail(String(req.params.sessionId));
    if (!detail) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }
    res.json(detail);
  });

  // REST session start & text-mode turn (same brain entry point, bound to current auth role if signed in)
  app.post('/api/sessions/start', (req: AuthenticatedRequest, res) => {
    const { session_id, caller_phone, lang_hint = 'en' } = req.body || {};
    const sid = String(session_id || `sess_${Date.now()}`);
    const authOptions =
      req.auth?.role === 'PATIENT' && req.auth.patient_id
        ? {
            userId: req.auth.user_id,
            patientId: req.auth.patient_id,
            role: 'PATIENT' as const,
            authMethod: req.auth.auth_method,
          }
        : undefined;
    const out = agent.startSession(sid, caller_phone || null, lang_hint, authOptions);
    res.json({
      session_id: sid,
      greeting: out.greeting,
      language: out.language,
      state: out.journey.current_state,
      returning_patient: out.journey.context.returning_patient || null,
      authenticated: Boolean(out.journey.context.auth_context?.authenticated),
    });
  });

  app.post('/api/sessions/:sessionId/turn', async (req: AuthenticatedRequest, res) => {
    const sid = String(req.params.sessionId);
    const { text, lang = 'en', caller_phone = null, stt_ms = 0 } = req.body || {};
    if (!text) {
      res.status(400).json({ error: 'text is required' });
      return;
    }
    const authOptions =
      req.auth?.role === 'PATIENT' && req.auth.patient_id
        ? {
            userId: req.auth.user_id,
            patientId: req.auth.patient_id,
            role: 'PATIENT' as const,
            authMethod: req.auth.auth_method,
          }
        : undefined;
    let finalEvent = null;
    for await (const ev of agent.handleTurn(sid, String(text), String(lang), {
      callerPhone: caller_phone,
      sttMs: Number(stt_ms || 0),
      authOptions,
    })) {
      if (ev.type === 'turn_complete' || ev.type === 'error') {
        finalEvent = ev;
      }
    }
    res.json(finalEvent || { type: 'error', error: 'No response generated' });
  });

  // Escalation Take Over (Staff only)
  app.post('/api/escalations/:id/takeover', requireRole('NURSE', 'ADMIN'), (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const escId = String(req.params.id);
    const staffName = String(req.body?.staff_name || req.auth?.display_name || 'Nurse Anjali Rao').trim();
    const esc = db.prepare('SELECT * FROM escalations WHERE id = ?').get(escId) as
      | Record<string, unknown>
      | undefined;
    if (!esc) {
      res.status(404).json({ error: 'Escalation not found' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE escalations SET status = 'ACKNOWLEDGED', assigned_staff = ?, updated_at = ? WHERE id = ?`
    ).run(staffName, now, escId);

    const sessionId = String(esc.session_id);
    db.prepare('UPDATE conversations SET staff_name = ? WHERE session_id = ?').run(staffName, sessionId);

    const journey = getJourney(sessionId);
    if (journey) {
      journey.context.staff_joined = staffName;
      saveJourney(journey);
    }

    emitEvent(sessionId, 'staff', 'handoff', {
      action: 'staff_takeover',
      escalation_id: escId,
      staff_name: staffName,
      status: 'ACKNOWLEDGED',
      decided_by: 'staff',
      message: `${staffName} has taken over this call.`,
    });

    res.json({ ok: true, escalation_id: escId, status: 'ACKNOWLEDGED', staff_name: staffName, session_id: sessionId });
  });

  // Escalation Resolve (Staff only)
  app.post('/api/escalations/:id/resolve', requireRole('NURSE', 'ADMIN'), (req, res) => {
    const db = getDb();
    const escId = String(req.params.id);
    const esc = db.prepare('SELECT * FROM escalations WHERE id = ?').get(escId) as
      | Record<string, unknown>
      | undefined;
    if (!esc) {
      res.status(404).json({ error: 'Escalation not found' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare("UPDATE escalations SET status = 'RESOLVED', updated_at = ? WHERE id = ?").run(now, escId);
    emitEvent(String(esc.session_id), 'staff', 'audit', {
      action: 'escalation_resolved',
      escalation_id: escId,
      decided_by: 'staff',
    });
    res.json({ ok: true, escalation_id: escId, status: 'RESOLVED' });
  });

  // Audited PII Reveal on Supervisor Dashboard (Staff only)
  app.post('/api/audit/reveal-pii', requireRole('NURSE', 'ADMIN'), (req: AuthenticatedRequest, res) => {
    const sessionId = String(req.body?.session_id || '');
    const staffName = String(req.body?.staff_name || req.auth?.display_name || 'Supervisor');
    const journey = getJourney(sessionId);
    if (!journey) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }
    emitEvent(sessionId, 'staff', 'audit', {
      action: 'pii_revealed',
      staff_name: staffName,
      decided_by: 'staff',
      message: `${staffName} revealed unmasked phone/DOB for session ${sessionId}.`,
    });
    res.json({
      session_id: sessionId,
      phone: journey.context.slots.phone || journey.caller_phone || 'Not provided',
      dob: journey.context.slots.dob || 'Not verified',
    });
  });

  // AI Boundary documentation endpoint
  app.get('/api/docs/ai-boundary', (_req, res) => {
    const filePath = path.join(CONFIG.DOCS_DIR, 'ai-boundary.md');
    if (fs.existsSync(filePath)) {
      res.json({ markdown: fs.readFileSync(filePath, 'utf-8') });
      return;
    }
    res.json({ markdown: '# AI Boundary\nDocumentation loading...' });
  });

  // Staff contact inquiries management
  app.get('/api/staff/inquiries', requireRole('NURSE', 'ADMIN'), (_req, res) => {
    const db = getDb();
    const rows = db.prepare('SELECT * FROM contact_inquiries ORDER BY created_at DESC LIMIT 50').all();
    res.json({ inquiries: rows });
  });

  app.post('/api/staff/inquiries/:id/resolve', requireRole('NURSE', 'ADMIN'), (req, res) => {
    const db = getDb();
    const id = String(req.params.id);
    db.prepare("UPDATE contact_inquiries SET status = 'RESOLVED' WHERE id = ?").run(id);
    res.json({ ok: true, id, status: 'RESOLVED' });
  });

  // Staff-only directory endpoint for Appointments, Patients, and Integrations views
  app.get('/api/directory', requireRole('NURSE', 'ADMIN'), (_req, res) => {
    const db = getDb();
    const appointments = db
      .prepare(
        `SELECT a.id, a.booking_reference, a.status, a.notes, a.created_at, a.updated_at,
                p.id as patient_id, p.name as patient_name, p.phone as patient_phone,
                d.id as doctor_id, d.name as doctor_name,
                dept.id as department_id, dept.name as department_name,
                s.slot_date, s.start_time, s.end_time
         FROM appointments a
         JOIN patients p ON p.id = a.patient_id
         JOIN doctors d ON d.id = a.doctor_id
         JOIN departments dept ON dept.id = a.department_id
         JOIN slots s ON s.id = a.slot_id
         ORDER BY s.slot_date ASC, s.start_time ASC`
      )
      .all()
      .map((row: Record<string, unknown>) => ({
        id: String(row.id),
        booking_reference: String(row.booking_reference),
        status: String(row.status),
        patient_id: String(row.patient_id),
        patient_name: String(row.patient_name),
        patient_ref: maskPhone(String(row.patient_phone || '')),
        doctor_name: String(row.doctor_name),
        department_name: String(row.department_name),
        slot_date: String(row.slot_date),
        start_time: String(row.start_time).slice(11, 16),
        booked_by: 'CarePilot AI',
        created_at: String(row.created_at),
      }));

    const patientRows = db
      .prepare('SELECT id, name, age, phone, language, created_at FROM patients ORDER BY name ASC')
      .all() as Array<Record<string, unknown>>;

    const patients = patientRows.map((p) => {
      const pid = String(p.id);
      const journeys = db
        .prepare(
          `SELECT session_id, current_state, status, intent, language, started_at, updated_at
           FROM journeys WHERE patient_id = ? ORDER BY updated_at DESC LIMIT 10`
        )
        .all(pid);
      const aptCount = (
        db.prepare("SELECT COUNT(*) as c FROM appointments WHERE patient_id = ? AND status != 'CANCELLED'").get(pid) as {
          c: number;
        }
      ).c;
      return {
        id: pid,
        name: String(p.name),
        age: Number(p.age),
        phone_masked: maskPhone(String(p.phone || '')),
        language: String(p.language || 'en'),
        appointment_count: aptCount,
        created_at: String(p.created_at),
        journeys,
      };
    });

    const knowledgeFiles = fs.existsSync(CONFIG.KNOWLEDGE_DIR)
      ? fs.readdirSync(CONFIG.KNOWLEDGE_DIR).filter((f) => f.endsWith('.md'))
      : [];

    const notifCount = (db.prepare('SELECT COUNT(*) as c FROM notifications').get() as { c: number }).c;

    res.json({
      appointments,
      patients,
      knowledge_count: knowledgeFiles.length,
      knowledge_files: knowledgeFiles,
      notifications_count: notifCount,
    });
  });

  // Create HTTP server and attach WebSockets on the same port (3000)
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  // Track active AbortControllers per call session for instant barge-in cancellation
  const activeTurnAborts = new Map<string, AbortController>();

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    const token = extractSessionToken({ cookie: request.headers.cookie });
    const authUser = getAuthSessionByToken(token);

    if (url.pathname === '/ws/dashboard') {
      if (!authUser || (authUser.role !== 'NURSE' && authUser.role !== 'ADMIN')) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        handleDashboardWs(ws);
      });
      return;
    }
    const callMatch = url.pathname.match(/^\/ws\/call\/([^/]+)$/);
    if (callMatch) {
      const sessionId = decodeURIComponent(callMatch[1]);
      wss.handleUpgrade(request, socket, head, (ws) => {
        handleCallWs(ws, sessionId, authUser);
      });
      return;
    }
    socket.destroy();
  });

  function handleDashboardWs(ws: WebSocket) {
    ws.send(JSON.stringify({ type: 'snapshot', data: getDashboardSnapshot() }));
    const unsubscribe = subscribeDashboard((event) => {
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify({ type: 'event', event }));
      }
    });
    ws.on('close', () => unsubscribe());
    ws.on('error', () => unsubscribe());
  }

  function handleCallWs(
    ws: WebSocket,
    sessionId: string,
    initialAuth: ReturnType<typeof getAuthSessionByToken>
  ) {
    let currentAuth = initialAuth;

    const unsubscribe = subscribeSession(sessionId, (event) => {
      if (ws.readyState !== ws.OPEN) return;
      if (event.type === 'notification') {
        ws.send(JSON.stringify({ type: 'notification', data: event.payload }));
      } else if (event.type === 'handoff' && event.payload.action === 'staff_takeover') {
        // Cancel any in-flight AI reply immediately when human joins
        activeTurnAborts.get(sessionId)?.abort();
        ws.send(
          JSON.stringify({
            type: 'staff_joined',
            staff_name: event.payload.staff_name,
            escalation_id: event.payload.escalation_id,
          })
        );
      } else if (event.type === 'state_change') {
        ws.send(JSON.stringify({ type: 'state_change', state: event.payload.to, from: event.payload.from }));
      } else if (event.type === 'slots_updated') {
        ws.send(JSON.stringify({ type: 'slots_updated', slots: event.payload.slots }));
        const updatedSlots = event.payload.slots as Record<string, unknown> | undefined;
        if (updatedSlots?.verified === true && updatedSlots?.patient_id) {
          ws.send(
            JSON.stringify({
              type: 'patient_verified',
              patient_id: String(updatedSlots.patient_id),
              name: updatedSlots.name ? String(updatedSlots.name) : null,
            })
          );
        }
      }
    });

    ws.on('message', async (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      if (msg.type === 'start_session') {
        const callerPhone = msg.caller_phone ? String(msg.caller_phone) : null;
        const lang = String(msg.lang || 'en');
        const authOptions =
          currentAuth?.role === 'PATIENT' && currentAuth.patient_id
            ? {
                userId: currentAuth.user_id,
                patientId: currentAuth.patient_id,
                role: 'PATIENT' as const,
                authMethod: currentAuth.auth_method,
              }
            : undefined;
        const started = agent.startSession(sessionId, callerPhone, lang, authOptions);
        ws.send(
          JSON.stringify({
            type: 'session_started',
            session_id: sessionId,
            greeting: started.greeting,
            language: started.language,
            state: started.journey.current_state,
            returning_patient: started.journey.context.returning_patient || null,
            slots: started.journey.context.slots,
            authenticated: Boolean(started.journey.context.auth_context?.authenticated),
          })
        );
        return;
      }

      if (msg.type === 'refresh_auth') {
        const latestJourney = getJourney(sessionId);
        if (latestJourney?.context.auth_context?.authenticated && latestJourney.patient_id) {
          currentAuth = {
            session_id: sessionId,
            user_id: latestJourney.context.auth_context.user_id || '',
            role: 'PATIENT',
            patient_id: latestJourney.patient_id,
            display_name: latestJourney.context.slots.name || 'Patient',
            auth_method: (latestJourney.context.auth_context.auth_method as 'receptionist_assisted') || 'receptionist_assisted',
          };
        } else if (msg.patient_id && msg.user_id) {
          const bound = bindJourneyToAuthenticatedPatient(sessionId, {
            userId: String(msg.user_id),
            patientId: String(msg.patient_id),
            authMethod: 'manual_patient',
          });
          currentAuth = {
            session_id: sessionId,
            user_id: String(msg.user_id),
            role: 'PATIENT',
            patient_id: String(msg.patient_id),
            display_name: bound.context.slots.name || 'Patient',
            auth_method: 'manual_patient',
          };
        }
        return;
      }

      if (msg.type === 'interrupt') {
        const existingAbort = activeTurnAborts.get(sessionId);
        if (existingAbort) {
          existingAbort.abort();
          activeTurnAborts.delete(sessionId);
          emitEvent(sessionId, 'patient', 'audit', {
            action: 'barge_in_interrupt',
            message: 'Patient interrupted agent mid-speech; in-flight generation cancelled.',
          });
        }
        ws.send(JSON.stringify({ type: 'interrupted' }));
        return;
      }

      if (msg.type === 'user_turn') {
        const text = String(msg.text || '').trim();
        const lang = String(msg.lang || 'en');
        const callerPhone = msg.caller_phone ? String(msg.caller_phone) : null;
        const sttMs = Number(msg.stt_ms || 0);
        if (!text) return;

        // Abort previous in-flight generation if still running
        activeTurnAborts.get(sessionId)?.abort();
        const controller = new AbortController();
        activeTurnAborts.set(sessionId, controller);

        const authOptions =
          currentAuth?.role === 'PATIENT' && currentAuth.patient_id
            ? {
                userId: currentAuth.user_id,
                patientId: currentAuth.patient_id,
                role: 'PATIENT' as const,
                authMethod: currentAuth.auth_method,
              }
            : undefined;

        try {
          for await (const ev of agent.handleTurn(sessionId, text, lang, {
            callerPhone,
            sttMs,
            signal: controller.signal,
            authOptions,
          })) {
            if (ws.readyState !== ws.OPEN || controller.signal.aborted) break;
            ws.send(JSON.stringify(ev));
          }
        } catch (err) {
          if (ws.readyState === ws.OPEN && !controller.signal.aborted) {
            ws.send(JSON.stringify({ type: 'error', error: String(err) }));
          }
        } finally {
          if (activeTurnAborts.get(sessionId) === controller) {
            activeTurnAborts.delete(sessionId);
          }
        }
      }
    });

    ws.on('close', () => {
      activeTurnAborts.get(sessionId)?.abort();
      activeTurnAborts.delete(sessionId);
      unsubscribe();
    });
    ws.on('error', () => unsubscribe());
  }

  // Mount Vite in dev or serve built dist/ in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(CONFIG.PORT, '0.0.0.0', () => {
    console.log(`CarePilot AI server running on http://0.0.0.0:${CONFIG.PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CarePilot AI server:', err);
  process.exit(1);
});
