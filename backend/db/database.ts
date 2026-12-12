import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { CONFIG } from '../config.ts';

let dbInstance: DatabaseSync | null = null;
let currentDbPath: string = CONFIG.DB_PATH;

export function getDb(customPath?: string): DatabaseSync {
  const targetPath = customPath || currentDbPath;
  if (dbInstance && targetPath === currentDbPath) {
    return dbInstance;
  }
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore close errors
    }
  }
  currentDbPath = targetPath;
  if (targetPath !== ':memory:') {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
  dbInstance = new DatabaseSync(targetPath);
  dbInstance.exec('PRAGMA journal_mode = WAL;');
  dbInstance.exec('PRAGMA foreign_keys = ON;');
  initSchema(dbInstance);
  return dbInstance;
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

export function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS patients (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      age INTEGER NOT NULL,
      phone TEXT NOT NULL UNIQUE,
      dob TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'en',
      consent INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS departments (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      floor TEXT NOT NULL,
      wing TEXT NOT NULL,
      description TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS doctors (
      id TEXT PRIMARY KEY,
      department_id TEXT NOT NULL,
      name TEXT NOT NULL,
      qualification TEXT NOT NULL,
      languages TEXT NOT NULL,
      consultation_fee INTEGER NOT NULL,
      FOREIGN KEY (department_id) REFERENCES departments(id)
    );

    CREATE TABLE IF NOT EXISTS slots (
      id TEXT PRIMARY KEY,
      doctor_id TEXT NOT NULL,
      slot_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      is_booked INTEGER NOT NULL DEFAULT 0,
      UNIQUE(doctor_id, start_time),
      FOREIGN KEY (doctor_id) REFERENCES doctors(id)
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id TEXT PRIMARY KEY,
      booking_reference TEXT NOT NULL UNIQUE,
      patient_id TEXT NOT NULL,
      doctor_id TEXT NOT NULL,
      department_id TEXT NOT NULL,
      slot_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'CONFIRMED',
      idempotency_key TEXT UNIQUE,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id),
      FOREIGN KEY (doctor_id) REFERENCES doctors(id),
      FOREIGN KEY (department_id) REFERENCES departments(id),
      FOREIGN KEY (slot_id) REFERENCES slots(id)
    );

    CREATE TABLE IF NOT EXISTS journeys (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL UNIQUE,
      patient_id TEXT,
      caller_phone TEXT,
      current_state TEXT NOT NULL DEFAULT 'NEW_INTERACTION',
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      language TEXT NOT NULL DEFAULT 'en',
      intent TEXT,
      context_json TEXT NOT NULL DEFAULT '{}',
      started_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id)
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL UNIQUE,
      journey_id TEXT NOT NULL,
      caller_phone TEXT,
      patient_id TEXT,
      staff_name TEXT,
      started_at TEXT NOT NULL,
      ended_at TEXT,
      FOREIGN KEY (journey_id) REFERENCES journeys(id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      language TEXT,
      sources_json TEXT,
      decided_by TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS escalations (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      patient_id TEXT,
      urgency TEXT NOT NULL,
      reason TEXT NOT NULL,
      summary TEXT NOT NULL,
      collected_slots_json TEXT NOT NULL DEFAULT '{}',
      journey_state TEXT NOT NULL,
      decided_by TEXT NOT NULL DEFAULT 'rules',
      status TEXT NOT NULL DEFAULT 'OPEN',
      assigned_staff TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tool_executions (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      tool_name TEXT NOT NULL,
      args_json TEXT NOT NULL,
      result_json TEXT,
      status TEXT NOT NULL,
      latency_ms INTEGER NOT NULL,
      retried INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      session_id TEXT,
      patient_id TEXT NOT NULL,
      phone TEXT NOT NULL,
      channel TEXT NOT NULL,
      template TEXT NOT NULL,
      body TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'SENT',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      ts TEXT NOT NULL,
      actor TEXT NOT NULL,
      type TEXT NOT NULL,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS billing_records (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      invoice_no TEXT NOT NULL,
      description TEXT NOT NULL,
      amount_inr INTEGER NOT NULL,
      status TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id)
    );

    CREATE TABLE IF NOT EXISTS lab_reports (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      report_name TEXT NOT NULL,
      status TEXT NOT NULL,
      ready_at TEXT NOT NULL,
      collection_desk TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id)
    );

    CREATE TABLE IF NOT EXISTS queue_tokens (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      department_id TEXT NOT NULL,
      token_number TEXT NOT NULL,
      patients_ahead INTEGER NOT NULL,
      estimated_wait_mins INTEGER NOT NULL,
      status TEXT NOT NULL,
      FOREIGN KEY (patient_id) REFERENCES patients(id)
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      role TEXT NOT NULL CHECK(role IN ('PATIENT', 'NURSE', 'ADMIN')),
      email TEXT UNIQUE,
      phone TEXT UNIQUE,
      password_hash TEXT,
      display_name TEXT NOT NULL,
      patient_id TEXT,
      staff_badge TEXT,
      department_name TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      last_login_at TEXT,
      FOREIGN KEY (patient_id) REFERENCES patients(id)
    );

    CREATE TABLE IF NOT EXISTS auth_sessions (
      id TEXT PRIMARY KEY,
      token TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('PATIENT', 'NURSE', 'ADMIN')),
      patient_id TEXT,
      display_name TEXT NOT NULL,
      auth_method TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS contact_inquiries (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT,
      email TEXT,
      topic TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'NEW',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_audit_session ON audit_events(session_id);
    CREATE INDEX IF NOT EXISTS idx_audit_ts ON audit_events(ts);
    CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(session_id);
    CREATE INDEX IF NOT EXISTS idx_slots_doctor_date ON slots(doctor_id, slot_date);
    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
    CREATE INDEX IF NOT EXISTS idx_auth_sessions_token ON auth_sessions(token);
  `);

  ensureColumn(db, 'journeys', 'auth_user_id', 'TEXT');
  ensureColumn(db, 'journeys', 'actor_role', "TEXT NOT NULL DEFAULT 'PATIENT'");
  ensureColumn(db, 'conversations', 'auth_user_id', 'TEXT');
  ensureColumn(db, 'conversations', 'actor_role', "TEXT NOT NULL DEFAULT 'PATIENT'");
}

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}
