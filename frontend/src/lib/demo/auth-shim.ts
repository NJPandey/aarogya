/**
 * Browser-only authentication helpers for the static demo.
 *
 * The real deployment keeps scrypt hashes in SQLite and a hashed session token
 * in an HttpOnly cookie. A static Pages site has neither a server nor a cookie
 * jar, so the demo keeps the signed-in user id in localStorage. This file is
 * ONLY loaded by the Vite Pages build; the Next.js app and Docker runtime keep
 * using `backend/src/shared/auth.ts` unchanged.
 */
import type { ClinicInfo, PublicUser, Role } from '../../../../backend/src/shared/types';

const DEMO_PASSWORD = 'Aerogya-local-demo-password-that-never-matches';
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

function digest(input: string): string {
  // FNV-1a is intentionally NOT a production password hash. This is a clear
  // browser-only demo and no value ever leaves this origin.
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** Compatible return shape for AdminService.createUser; local demo only. */
export function hashPassword(password: string): string {
  const salt = Math.random().toString(36).slice(2, 10);
  return `local$${salt}$${digest(`${salt}:${password}`)}`;
}

export function verifyPassword(password: string, stored: string | null | undefined): boolean {
  if (!stored) return false;
  if (stored.startsWith('local$')) {
    const [, salt, expected] = stored.split('$');
    return Boolean(salt && expected) && digest(`${salt}:${password}`) === expected;
  }
  // All seeded accounts deliberately share this known demo password. The
  // snapshot's real scrypt hash is not usable in synchronous browser JS.
  return password === 'Aarogya@2026' && stored.startsWith('scrypt$');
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
    if (Array.isArray(parsed)) permissions = parsed.filter((value) => typeof value === 'string');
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

export function loadUserByEmail(db: any, email: string): any {
  return db
    .prepare(`SELECT ${USER_COLUMNS} ${USER_JOIN} WHERE lower(u.email) = lower(?)`)
    .get(email);
}

export function loadUserById(db: any, id: string): any {
  return db.prepare(`SELECT ${USER_COLUMNS} ${USER_JOIN} WHERE u.id = ?`).get(id);
}

export function pickDemoUserId(db: any, role: Role): string | null {
  const row = db
    .prepare(
      `SELECT id FROM users WHERE role = ? AND is_active = 1
       AND clinic_id = (SELECT id FROM clinics ORDER BY rowid LIMIT 1)
       ORDER BY rowid LIMIT 1`,
    )
    .get(role) as { id?: string } | undefined;
  return row?.id ?? null;
}

// Kept exported for parity with the server auth module's public surface in
// case a shared helper starts importing one of these names.
export { DEMO_PASSWORD };
