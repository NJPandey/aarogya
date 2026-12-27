import crypto from 'node:crypto';
import type { Response } from 'express';
import type { Db } from '../database/db';
import type { ClinicInfo, PublicUser, Role } from './types';

export const COOKIE_NAME = 'aarogya_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const USER_COLUMNS = `
  u.id, u.clinic_id, u.full_name, u.email, u.role, u.title, u.specialization,
  u.registration_no, u.phone, u.password_hash, u.is_active, u.created_at, u.last_login_at,
  u.manager_id, u.patient_id,
  r.id AS role_id, r.name AS role_name, r.level AS role_level,
  r.permissions AS role_permissions, r.home_path AS role_home_path,
  c.name AS clinic_name, c.city AS clinic_city, c.address AS clinic_address,
  c.phone AS clinic_phone, c.email AS clinic_email, c.timezone AS clinic_timezone,
  c.patient_prefix AS clinic_patient_prefix, c.plan_name AS clinic_plan_name,
  c.plan_price_inr AS clinic_plan_price_inr, c.plan_renewal_date AS clinic_plan_renewal_date,
  c.plan_seats AS clinic_plan_seats
`;

const USER_JOIN = `FROM users u
  JOIN clinics c ON c.id = u.clinic_id
  LEFT JOIN roles r ON r.clinic_id = u.clinic_id AND r.key = u.role`;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, stored: string | null | undefined): boolean {
  if (!stored) return false;
  const [scheme, salt, expected] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !expected) return false;
  try {
    const actual = crypto.scryptSync(password, salt, 64);
    const want = Buffer.from(expected, 'hex');
    return actual.length === want.length && crypto.timingSafeEqual(actual, want);
  } catch {
    return false;
  }
}

export function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function clinicFromRow(row: any): ClinicInfo {
  return {
    id: row.clinic_id,
    name: row.clinic_name,
    city: row.clinic_city,
    address: row.clinic_address,
    phone: row.clinic_phone,
    email: row.clinic_email,
    timezone: row.clinic_timezone,
    patientPrefix: row.clinic_patient_prefix,
    planName: row.clinic_plan_name,
    planPriceInr: row.clinic_plan_price_inr,
    planRenewalDate: row.clinic_plan_renewal_date,
    planSeats: row.clinic_plan_seats,
  };
}

export function publicUserFromRow(row: any): PublicUser {
  let permissions: string[] = [];
  try {
    const parsed = JSON.parse(row.role_permissions ?? '[]');
    if (Array.isArray(parsed)) permissions = parsed.filter((item) => typeof item === 'string');
  } catch {
    permissions = [];
  }
  return {
    id: row.id,
    clinicId: row.clinic_id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    roleId: row.role_id ?? '',
    roleName: row.role_name ?? row.role,
    level: Number(row.role_level ?? 0),
    permissions,
    homePath: row.role_home_path ?? '/patients',
    managerId: row.manager_id ?? null,
    patientId: row.patient_id ?? null,
    title: row.title ?? null,
    specialization: row.specialization ?? null,
    registrationNo: row.registration_no ?? null,
    phone: row.phone ?? null,
    clinic: clinicFromRow(row),
  };
}

export function loadUserByEmail(db: Db, email: string): any {
  return db
    .prepare(`SELECT ${USER_COLUMNS} ${USER_JOIN} WHERE lower(u.email) = lower(?)`)
    .get(email);
}

export function loadUserById(db: Db, id: string): any {
  return db.prepare(`SELECT ${USER_COLUMNS} ${USER_JOIN} WHERE u.id = ?`).get(id);
}

export function pickDemoUserId(db: Db, role: Role): string | null {
  const row = db
    .prepare(
      `SELECT id FROM users WHERE role = ? AND is_active = 1
       AND clinic_id = (SELECT id FROM clinics ORDER BY rowid LIMIT 1)
       ORDER BY rowid LIMIT 1`,
    )
    .get(role) as { id?: string } | undefined;
  return row?.id ?? null;
}

export function createSession(
  db: Db,
  res: Response,
  userId: string,
  secureCookies: boolean,
): { expiresAt: string } {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = sha256(token);
  const createdAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(createdAt);
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
  ).run(tokenHash, userId, createdAt, expiresAt);
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: secureCookies,
    maxAge: SESSION_TTL_MS,
    path: '/',
  });
  return { expiresAt };
}

export function destroySession(db: Db, tokenHash: string, res: Response): void {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
  res.clearCookie(COOKIE_NAME, { path: '/' });
}

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const raw = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(raw);
    } catch {
      out[key] = raw;
    }
  }
  return out;
}

export function sessionFromToken(db: Db, token: string | undefined): any | null {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT ${USER_COLUMNS}, s.expires_at AS session_expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN clinics c ON c.id = u.clinic_id
       JOIN roles r ON r.clinic_id = u.clinic_id AND r.key = u.role
       WHERE s.token_hash = ? AND s.expires_at > ? AND u.is_active = 1`,
    )
    .get(sha256(token), new Date().toISOString()) as any;
  return row ?? null;
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(COOKIE_NAME, { path: '/' });
}
