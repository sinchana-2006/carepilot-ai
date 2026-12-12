import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getDb } from '../db/database.ts';
import { normalizePhone } from '../mock_hospital/router.ts';
import { getJourney } from '../state/machine.ts';

export type UserRole = 'PATIENT' | 'NURSE' | 'ADMIN';
export type AuthMethod = 'receptionist_assisted' | 'manual_patient' | 'staff_credentials';

export interface AuthSessionUser {
  session_id: string;
  user_id: string;
  role: UserRole;
  patient_id: string | null;
  display_name: string;
  auth_method: AuthMethod;
  staff_badge?: string | null;
  department_name?: string | null;
  phone?: string | null;
  email?: string | null;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthSessionUser | null;
}

export const SESSION_COOKIE_NAME = 'carepilot_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derived = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derived.length) return false;
    return crypto.timingSafeEqual(keyBuf, derived);
  } catch {
    return false;
  }
}

export function normalizeDobInput(raw: string): string {
  const cleaned = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) return cleaned;
  const dmy = cleaned.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const [, dd, mm, yyyy] = dmy;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  return cleaned;
}

export function ensureUserForPatient(params: {
  patientId: string;
  name: string;
  phone: string;
}): string {
  const db = getDb();
  const normPhone = normalizePhone(params.phone);
  const existing = db
    .prepare('SELECT id FROM users WHERE patient_id = ? OR phone = ? LIMIT 1')
    .get(params.patientId, normPhone) as { id: string } | undefined;

  if (existing) {
    db.prepare('UPDATE users SET patient_id = ?, display_name = ?, phone = ? WHERE id = ?').run(
      params.patientId,
      params.name,
      normPhone,
      existing.id
    );
    return existing.id;
  }

  const userId = `usr_pat_${crypto.randomBytes(4).toString('hex')}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO users (id, role, email, phone, password_hash, display_name, patient_id, staff_badge, department_name, is_active, created_at)
     VALUES (?, 'PATIENT', NULL, ?, NULL, ?, ?, NULL, NULL, 1, ?)`
  ).run(userId, normPhone, params.name, params.patientId, now);
  return userId;
}

export function createAuthSession(params: {
  userId: string;
  role: UserRole;
  patientId?: string | null;
  displayName: string;
  authMethod: AuthMethod;
}): { token: string; expiresAt: string; sessionId: string } {
  const db = getDb();
  const sessionId = `auth_${crypto.randomBytes(6).toString('hex')}`;
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

  db.prepare(
    `INSERT INTO auth_sessions (id, token, user_id, role, patient_id, display_name, auth_method, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    sessionId,
    token,
    params.userId,
    params.role,
    params.patientId || null,
    params.displayName,
    params.authMethod,
    expiresAt,
    now.toISOString()
  );

  db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now.toISOString(), params.userId);
  return { token, expiresAt, sessionId };
}

export function parseCookieHeader(cookieHeader?: string): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    if (key) result[key] = val;
  }
  return result;
}

export function extractSessionToken(headers: {
  cookie?: string;
  authorization?: string;
}): string | null {
  const authHeader = headers.authorization;
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookies = parseCookieHeader(headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || null;
}

export function getAuthSessionByToken(token: string | null | undefined): AuthSessionUser | null {
  if (!token) return null;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT s.id as session_id, s.user_id, s.role, s.patient_id, s.display_name, s.auth_method, s.expires_at,
              u.staff_badge, u.department_name, u.phone, u.email, u.is_active
       FROM auth_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?
       LIMIT 1`
    )
    .get(token) as Record<string, unknown> | undefined;

  if (!row || Number(row.is_active) !== 1) return null;
  if (Date.parse(String(row.expires_at)) <= Date.now()) {
    db.prepare('DELETE FROM auth_sessions WHERE token = ?').run(token);
    return null;
  }

  return {
    session_id: String(row.session_id),
    user_id: String(row.user_id),
    role: String(row.role) as UserRole,
    patient_id: row.patient_id ? String(row.patient_id) : null,
    display_name: String(row.display_name),
    auth_method: String(row.auth_method) as AuthMethod,
    staff_badge: row.staff_badge ? String(row.staff_badge) : null,
    department_name: row.department_name ? String(row.department_name) : null,
    phone: row.phone ? String(row.phone) : null,
    email: row.email ? String(row.email) : null,
  };
}

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_MS,
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
}

export function revokeAuthSession(token: string | null | undefined): void {
  if (!token) return;
  const db = getDb();
  db.prepare('DELETE FROM auth_sessions WHERE token = ?').run(token);
}

export function attachAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const token = extractSessionToken({
    cookie: req.headers.cookie,
    authorization: req.headers.authorization,
  });
  req.auth = getAuthSessionByToken(token);
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!roles.includes(req.auth.role)) {
      res.status(403).json({ error: `Access denied for role ${req.auth.role}` });
      return;
    }
    next();
  };
}

export function authenticateStaff(identifier: string, password: string): {
  ok: true;
  user: AuthSessionUser;
  token: string;
} | {
  ok: false;
  error: string;
} {
  const db = getDb();
  const cleanId = identifier.trim().toLowerCase();
  if (!cleanId || !password) {
    return { ok: false, error: 'Email or staff badge ID and password are required.' };
  }

  const row = db
    .prepare(
      `SELECT * FROM users
       WHERE role IN ('NURSE', 'ADMIN')
         AND is_active = 1
         AND (lower(email) = ? OR lower(staff_badge) = ?)
       LIMIT 1`
    )
    .get(cleanId, cleanId) as Record<string, unknown> | undefined;

  if (!row || !verifyPassword(password, row.password_hash ? String(row.password_hash) : null)) {
    return { ok: false, error: 'Invalid staff credentials.' };
  }

  const { token, sessionId } = createAuthSession({
    userId: String(row.id),
    role: String(row.role) as UserRole,
    patientId: null,
    displayName: String(row.display_name),
    authMethod: 'staff_credentials',
  });

  return {
    ok: true,
    token,
    user: {
      session_id: sessionId,
      user_id: String(row.id),
      role: String(row.role) as UserRole,
      patient_id: null,
      display_name: String(row.display_name),
      auth_method: 'staff_credentials',
      staff_badge: row.staff_badge ? String(row.staff_badge) : null,
      department_name: row.department_name ? String(row.department_name) : null,
      email: row.email ? String(row.email) : null,
    },
  };
}

export function authenticatePatientManual(phone: string, dob: string): {
  ok: true;
  user: AuthSessionUser;
  token: string;
} | {
  ok: false;
  error: string;
} {
  const db = getDb();
  const digits = phone.replace(/\D/g, '');
  const last10 = digits.slice(-10);
  const normDob = normalizeDobInput(dob);
  if (last10.length < 7 || !/^\d{4}-\d{2}-\d{2}$/.test(normDob)) {
    return { ok: false, error: 'Enter a valid mobile number and date of birth (YYYY-MM-DD).' };
  }

  const pat = db
    .prepare(`SELECT * FROM patients WHERE replace(phone, '+', '') LIKE ? LIMIT 1`)
    .get(`%${last10}`) as Record<string, unknown> | undefined;

  if (!pat || String(pat.dob).trim() !== normDob) {
    return { ok: false, error: 'Phone number or date of birth did not match our patient records.' };
  }

  const patientId = String(pat.id);
  const userId = ensureUserForPatient({
    patientId,
    name: String(pat.name),
    phone: String(pat.phone),
  });

  const { token, sessionId } = createAuthSession({
    userId,
    role: 'PATIENT',
    patientId,
    displayName: String(pat.name),
    authMethod: 'manual_patient',
  });

  return {
    ok: true,
    token,
    user: {
      session_id: sessionId,
      user_id: userId,
      role: 'PATIENT',
      patient_id: patientId,
      display_name: String(pat.name),
      auth_method: 'manual_patient',
      phone: String(pat.phone),
    },
  };
}

export function registerPatientManual(params: {
  name: string;
  age: number;
  phone: string;
  dob: string;
  language?: string;
  consent: boolean;
}): {
  ok: true;
  user: AuthSessionUser;
  token: string;
  already_existed: boolean;
} | {
  ok: false;
  error: string;
} {
  const db = getDb();
  const name = params.name.trim();
  const age = Number(params.age);
  const phoneRaw = params.phone.trim();
  const dob = normalizeDobInput(params.dob);
  const language = (params.language || 'en').trim() || 'en';

  if (!name || !Number.isFinite(age) || age <= 0 || age > 120 || !phoneRaw || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
    return { ok: false, error: 'Valid name, age, phone number, and date of birth (YYYY-MM-DD) are required.' };
  }
  if (!params.consent) {
    return { ok: false, error: 'Patient registration consent is required.' };
  }

  const normPhone = normalizePhone(phoneRaw);
  const existing = db.prepare('SELECT * FROM patients WHERE phone = ?').get(normPhone) as Record<string, unknown> | undefined;
  if (existing) {
    if (String(existing.dob).trim() !== dob) {
      return {
        ok: false,
        error: 'An account with this phone number already exists. Please sign in with your registered date of birth.',
      };
    }
    const patientId = String(existing.id);
    const userId = ensureUserForPatient({
      patientId,
      name: String(existing.name),
      phone: String(existing.phone),
    });
    const { token, sessionId } = createAuthSession({
      userId,
      role: 'PATIENT',
      patientId,
      displayName: String(existing.name),
      authMethod: 'manual_patient',
    });
    return {
      ok: true,
      already_existed: true,
      token,
      user: {
        session_id: sessionId,
        user_id: userId,
        role: 'PATIENT',
        patient_id: patientId,
        display_name: String(existing.name),
        auth_method: 'manual_patient',
        phone: String(existing.phone),
      },
    };
  }

  const patientId = `pat_${crypto.randomBytes(4).toString('hex')}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO patients (id, name, age, phone, dob, language, consent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
  ).run(patientId, name, age, normPhone, dob, language, now);

  const userId = ensureUserForPatient({ patientId, name, phone: normPhone });
  const { token, sessionId } = createAuthSession({
    userId,
    role: 'PATIENT',
    patientId,
    displayName: name,
    authMethod: 'manual_patient',
  });

  return {
    ok: true,
    already_existed: false,
    token,
    user: {
      session_id: sessionId,
      user_id: userId,
      role: 'PATIENT',
      patient_id: patientId,
      display_name: name,
      auth_method: 'manual_patient',
      phone: normPhone,
    },
  };
}

export function exchangeCallSessionForPatientAuth(callSessionId: string): {
  ok: true;
  user: AuthSessionUser;
  token: string;
} | {
  ok: false;
  error: string;
} {
  const journey = getJourney(callSessionId);
  if (!journey) {
    return { ok: false, error: 'Call session not found.' };
  }
  const verified = Boolean(journey.context.slots.verified);
  const patientId = journey.patient_id || journey.context.slots.patient_id;
  if (!verified || !patientId) {
    return { ok: false, error: 'Patient identity has not been verified in this receptionist call yet.' };
  }

  const db = getDb();
  const pat = db.prepare('SELECT * FROM patients WHERE id = ?').get(patientId) as Record<string, unknown> | undefined;
  if (!pat) {
    return { ok: false, error: 'Patient profile not found.' };
  }

  const userId = ensureUserForPatient({
    patientId: String(pat.id),
    name: String(pat.name),
    phone: String(pat.phone),
  });

  const { token, sessionId } = createAuthSession({
    userId,
    role: 'PATIENT',
    patientId: String(pat.id),
    displayName: String(pat.name),
    authMethod: 'receptionist_assisted',
  });

  db.prepare("UPDATE journeys SET auth_user_id = ?, actor_role = 'PATIENT' WHERE session_id = ?").run(
    userId,
    callSessionId
  );
  db.prepare("UPDATE conversations SET auth_user_id = ?, actor_role = 'PATIENT' WHERE session_id = ?").run(
    userId,
    callSessionId
  );

  return {
    ok: true,
    token,
    user: {
      session_id: sessionId,
      user_id: userId,
      role: 'PATIENT',
      patient_id: String(pat.id),
      display_name: String(pat.name),
      auth_method: 'receptionist_assisted',
      phone: String(pat.phone),
    },
  };
}
