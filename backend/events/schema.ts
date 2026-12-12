import crypto from 'node:crypto';
import { getDb } from '../db/database.ts';

export type EventActor = 'patient' | 'agent' | 'rules' | 'llm' | 'staff' | 'system';

export type EventType =
  | 'turn'
  | 'state_change'
  | 'slots_updated'
  | 'tool_call'
  | 'tool_result'
  | 'safety_flag'
  | 'escalation'
  | 'handoff'
  | 'notification'
  | 'latency'
  | 'audit';

export interface CarePilotEvent {
  id: string;
  session_id: string;
  ts: string;
  actor: EventActor;
  type: EventType;
  payload: Record<string, unknown>;
}

type EventListener = (event: CarePilotEvent) => void;
const dashboardListeners = new Set<EventListener>();
const sessionListeners = new Map<string, Set<EventListener>>();

export function subscribeDashboard(listener: EventListener): () => void {
  dashboardListeners.add(listener);
  return () => dashboardListeners.delete(listener);
}

export function subscribeSession(sessionId: string, listener: EventListener): () => void {
  let set = sessionListeners.get(sessionId);
  if (!set) {
    set = new Set();
    sessionListeners.set(sessionId, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
    if (set && set.size === 0) {
      sessionListeners.delete(sessionId);
    }
  };
}

export function emitEvent(
  sessionId: string,
  actor: EventActor,
  type: EventType,
  payload: Record<string, unknown>
): CarePilotEvent {
  const event: CarePilotEvent = {
    id: `evt_${crypto.randomBytes(6).toString('hex')}`,
    session_id: sessionId,
    ts: new Date().toISOString(),
    actor,
    type,
    payload,
  };

  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO audit_events (id, session_id, ts, actor, type, payload_json)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(event.id, event.session_id, event.ts, event.actor, event.type, JSON.stringify(event.payload));
  } catch (err) {
    console.error('[events] Failed to persist audit_event:', err);
  }

  for (const listener of dashboardListeners) {
    try {
      listener(event);
    } catch {
      // ignore closed listener errors
    }
  }

  const sessSet = sessionListeners.get(sessionId);
  if (sessSet) {
    for (const listener of sessSet) {
      try {
        listener(event);
      } catch {
        // ignore
      }
    }
  }

  return event;
}

export function maskPhone(phone?: string | null): string {
  if (!phone) return 'Unknown';
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return '••••';
  return `••••${digits.slice(-4)}`;
}
