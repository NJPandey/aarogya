import '../load-env';
import { randomUUID } from 'node:crypto';
import { addDays, nowIso, openDb, todayInClinic } from '../database/db';
import { defaultDbPath } from '../database/paths';
import { hashPassword } from '../shared/auth';
import { ensureSystemRoles } from '../shared/roles';

const dbPath = defaultDbPath();
const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD || '';
const name = process.env.ADMIN_NAME || 'Clinic Admin';
const clinicName = process.env.CLINIC_NAME || 'My Clinic';
const city = process.env.CLINIC_CITY || 'India';

if (!email || password.length < 8) {
  console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD (at least 8 characters).');
  process.exit(1);
}
const db = openDb(dbPath);
try {
  const existing = db.prepare('SELECT id FROM users WHERE lower(email) = lower(?)').get(email);
  if (existing) {
    console.error('An account with that email already exists.');
    process.exit(1);
  }
  let clinic = db.prepare('SELECT id FROM clinics ORDER BY rowid LIMIT 1').get() as
    | { id: string }
    | undefined;
  const at = nowIso();
  if (!clinic) {
    const clinicId = randomUUID();
    db.prepare(
      `INSERT INTO clinics (id, name, city, address, phone, email, timezone, patient_prefix, next_patient_seq,
         plan_name, plan_price_inr, plan_renewal_date, plan_seats, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'Asia/Kolkata', 'A1', 1, 'Clinic Pro', 5999, ?, 15, ?)`,
    ).run(clinicId, clinicName, city, '', '', email, addDays(todayInClinic(), 30), at);
    clinic = { id: clinicId };
  }
  ensureSystemRoles(db, clinic.id);
  db.prepare(
    `INSERT INTO users (id, clinic_id, full_name, email, password_hash, role, title, is_active, created_at)
     VALUES (?, ?, ?, ?, ?, 'admin', 'Founder & Platform Admin', 1, ?)`,
  ).run(randomUUID(), clinic.id, name, email, hashPassword(password), at);
  console.log(`[aarogya] Admin created for ${email}`);
} finally {
  db.close();
}
