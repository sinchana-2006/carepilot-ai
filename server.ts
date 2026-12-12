import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, type WebSocket } from 'ws';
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
import { getJourney, saveJourney } from './backend/state/machine.ts';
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

  // Supervisor Dashboard snapshot
  app.get('/api/dashboard/state', (_req, res) => {
    res.json(getDashboardSnapshot());
  });

  // Session detail
  app.get('/api/sessions/:sessionId', (req, res) => {
    const detail = getSessionDetail(String(req.params.sessionId));
    if (!detail) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }
    res.json(detail);
  });

  // REST session start & text-mode turn (same brain entry point)
  app.post('/api/sessions/start', (req, res) => {
    const { session_id, caller_phone, lang_hint = 'en' } = req.body || {};
    const sid = String(session_id || `sess_${Date.now()}`);
    const out = agent.startSession(sid, caller_phone || null, lang_hint);
    res.json({
      session_id: sid,
      greeting: out.greeting,
      language: out.language,
      state: out.journey.current_state,
      returning_patient: out.journey.context.returning_patient || null,
    });
  });

  app.post('/api/sessions/:sessionId/turn', async (req, res) => {
    const sid = String(req.params.sessionId);
    const { text, lang = 'en', caller_phone = null, stt_ms = 0 } = req.body || {};
    if (!text) {
      res.status(400).json({ error: 'text is required' });
      return;
    }
    let finalEvent = null;
    for await (const ev of agent.handleTurn(sid, String(text), String(lang), {
      callerPhone: caller_phone,
      sttMs: Number(stt_ms || 0),
    })) {
      if (ev.type === 'turn_complete' || ev.type === 'error') {
        finalEvent = ev;
      }
    }
    res.json(finalEvent || { type: 'error', error: 'No response generated' });
  });

  // Escalation Take Over (Staff joins the call)
  app.post('/api/escalations/:id/takeover', (req, res) => {
    const db = getDb();
    const escId = String(req.params.id);
    const staffName = String(req.body?.staff_name || 'Nurse Anjali Rao').trim();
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

  // Escalation Resolve
  app.post('/api/escalations/:id/resolve', (req, res) => {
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

  // Audited PII Reveal on Supervisor Dashboard
  app.post('/api/audit/reveal-pii', (req, res) => {
    const sessionId = String(req.body?.session_id || '');
    const staffName = String(req.body?.staff_name || 'Supervisor');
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

  // Read-only directory endpoint for Appointments, Patients, and Integrations views
  app.get('/api/directory', (_req, res) => {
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
    if (url.pathname === '/ws/dashboard') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        handleDashboardWs(ws);
      });
      return;
    }
    const callMatch = url.pathname.match(/^\/ws\/call\/([^/]+)$/);
    if (callMatch) {
      const sessionId = decodeURIComponent(callMatch[1]);
      wss.handleUpgrade(request, socket, head, (ws) => {
        handleCallWs(ws, sessionId);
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

  function handleCallWs(ws: WebSocket, sessionId: string) {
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
        const started = agent.startSession(sessionId, callerPhone, lang);
        ws.send(
          JSON.stringify({
            type: 'session_started',
            session_id: sessionId,
            greeting: started.greeting,
            language: started.language,
            state: started.journey.current_state,
            returning_patient: started.journey.context.returning_patient || null,
            slots: started.journey.context.slots,
          })
        );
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

        try {
          for await (const ev of agent.handleTurn(sessionId, text, lang, {
            callerPhone,
            sttMs,
            signal: controller.signal,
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
