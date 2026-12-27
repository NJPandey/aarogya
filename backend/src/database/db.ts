import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export type Db = DatabaseSync;

const DEFAULT_TZ = 'Asia/Kolkata';

function clinicTz(): string {
  return process.env.CLINIC_TZ || DEFAULT_TZ;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS schema_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS clinics (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  address TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  patient_prefix TEXT NOT NULL DEFAULT 'A1',
  next_patient_seq INTEGER NOT NULL DEFAULT 1,
  plan_name TEXT NOT NULL DEFAULT 'Clinic Pro',
  plan_price_inr INTEGER NOT NULL DEFAULT 5999,
  plan_renewal_date TEXT NOT NULL,
  plan_seats INTEGER NOT NULL DEFAULT 15,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL REFERENCES clinics(id),
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL,
  title TEXT,
  specialization TEXT,
  registration_no TEXT,
  phone TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  last_login_at TEXT,
  manager_id TEXT REFERENCES users(id),
  patient_id TEXT,
  created_by TEXT REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_users_clinic_role ON users(clinic_id, role, is_active);

CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL REFERENCES clinics(id),
  key TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  level INTEGER NOT NULL CHECK (level BETWEEN 1 AND 100),
  permissions TEXT NOT NULL DEFAULT '[]',
  home_path TEXT NOT NULL DEFAULT '/patients',
  is_system INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (clinic_id, key)
);
CREATE INDEX IF NOT EXISTS idx_roles_clinic_level ON roles(clinic_id, level);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS patients (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL REFERENCES clinics(id),
  code TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  gender TEXT NOT NULL CHECK (gender IN ('female','male','other')),
  date_of_birth TEXT NOT NULL,
  blood_group TEXT,
  address TEXT,
  city TEXT,
  emergency_contact_name TEXT,
  emergency_contact_phone TEXT,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (clinic_id, code)
);
CREATE INDEX IF NOT EXISTS idx_patients_clinic_phone ON patients(clinic_id, phone);
CREATE INDEX IF NOT EXISTS idx_patients_clinic_name ON patients(clinic_id, full_name);

CREATE TABLE IF NOT EXISTS patient_allergies (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  allergen TEXT NOT NULL,
  reaction TEXT,
  severity TEXT NOT NULL DEFAULT 'moderate' CHECK (severity IN ('mild','moderate','severe')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_allergies_patient ON patient_allergies(patient_id);

CREATE TABLE IF NOT EXISTS patient_conditions (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  since_year INTEGER,
  notes TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_conditions_patient ON patient_conditions(patient_id);

CREATE TABLE IF NOT EXISTS appointments (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL REFERENCES clinics(id),
  patient_id TEXT NOT NULL REFERENCES patients(id),
  doctor_id TEXT NOT NULL REFERENCES users(id),
  appointment_date TEXT NOT NULL,
  slot_time TEXT NOT NULL,
  appointment_type TEXT NOT NULL CHECK (appointment_type IN ('opd','followup','daycare')),
  token_no INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked','checked_in','in_consult','completed','cancelled')),
  reason TEXT,
  created_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL,
  checked_in_at TEXT,
  started_at TEXT,
  completed_at TEXT,
  cancelled_at TEXT,
  UNIQUE (doctor_id, appointment_date, token_no)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_slot
  ON appointments(doctor_id, appointment_date, slot_time)
  WHERE status != 'cancelled';
CREATE INDEX IF NOT EXISTS idx_appointments_clinic_date ON appointments(clinic_id, appointment_date);
CREATE INDEX IF NOT EXISTS idx_appointments_doctor_date ON appointments(doctor_id, appointment_date, status);
CREATE INDEX IF NOT EXISTS idx_appointments_patient ON appointments(patient_id);

CREATE TABLE IF NOT EXISTS visits (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL REFERENCES clinics(id),
  appointment_id TEXT NOT NULL UNIQUE REFERENCES appointments(id),
  patient_id TEXT NOT NULL REFERENCES patients(id),
  doctor_id TEXT NOT NULL REFERENCES users(id),
  visit_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','finalized')),
  chief_complaint TEXT NOT NULL DEFAULT '',
  duration TEXT NOT NULL DEFAULT '',
  severity INTEGER CHECK (severity IS NULL OR (severity BETWEEN 1 AND 10)),
  history_notes TEXT NOT NULL DEFAULT '',
  examination_notes TEXT NOT NULL DEFAULT '',
  clinical_notes TEXT NOT NULL DEFAULT '',
  temperature_c REAL,
  bp_systolic INTEGER,
  bp_diastolic INTEGER,
  pulse INTEGER,
  resp_rate INTEGER,
  spo2 INTEGER,
  weight_kg REAL,
  height_cm REAL,
  follow_up_date TEXT,
  referred_to TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  finalized_at TEXT,
  finalized_by TEXT REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_visits_patient_date ON visits(patient_id, visit_date);
CREATE INDEX IF NOT EXISTS idx_visits_doctor_date ON visits(doctor_id, visit_date);
CREATE INDEX IF NOT EXISTS idx_visits_clinic_status ON visits(clinic_id, status);

CREATE TABLE IF NOT EXISTS visit_diagnoses (
  id TEXT PRIMARY KEY,
  visit_id TEXT NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'primary' CHECK (type IN ('primary','secondary')),
  notes TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  UNIQUE (visit_id, code)
);
CREATE INDEX IF NOT EXISTS idx_diagnoses_visit ON visit_diagnoses(visit_id);

CREATE TABLE IF NOT EXISTS prescription_items (
  id TEXT PRIMARY KEY,
  visit_id TEXT NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
  drug_name TEXT NOT NULL,
  strength TEXT NOT NULL,
  form TEXT NOT NULL DEFAULT 'Tablet',
  dose TEXT NOT NULL,
  frequency TEXT NOT NULL,
  timing TEXT NOT NULL DEFAULT '',
  duration_days INTEGER NOT NULL CHECK (duration_days > 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  instructions TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_prescription_visit ON prescription_items(visit_id);

CREATE TABLE IF NOT EXISTS lab_orders (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL REFERENCES clinics(id),
  visit_id TEXT NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
  patient_id TEXT NOT NULL REFERENCES patients(id),
  doctor_id TEXT NOT NULL REFERENCES users(id),
  test_name TEXT NOT NULL COLLATE NOCASE,
  test_code TEXT,
  priority TEXT NOT NULL DEFAULT 'routine' CHECK (priority IN ('routine','urgent')),
  clinical_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ordered' CHECK (status IN ('ordered','sample_collected','processing','completed')),
  result_value TEXT,
  result_unit TEXT,
  reference_range TEXT,
  result_flag TEXT CHECK (result_flag IS NULL OR result_flag IN ('normal','high','low','critical')),
  result_notes TEXT,
  performed_by TEXT REFERENCES users(id),
  ordered_at TEXT NOT NULL,
  sample_collected_at TEXT,
  processing_at TEXT,
  completed_at TEXT,
  UNIQUE (visit_id, test_name)
);
CREATE INDEX IF NOT EXISTS idx_lab_clinic_status ON lab_orders(clinic_id, status);
CREATE INDEX IF NOT EXISTS idx_lab_patient ON lab_orders(patient_id);
CREATE INDEX IF NOT EXISTS idx_lab_doctor_completed ON lab_orders(doctor_id, completed_at);

CREATE TABLE IF NOT EXISTS plan_items (
  id TEXT PRIMARY KEY,
  visit_id TEXT NOT NULL REFERENCES visits(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('advice','exercise','food')),
  text TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_plan_visit ON plan_items(visit_id);

CREATE TABLE IF NOT EXISTS medicines (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL REFERENCES clinics(id),
  name TEXT NOT NULL,
  strength TEXT NOT NULL DEFAULT '',
  form TEXT NOT NULL DEFAULT 'Tablet',
  unit TEXT NOT NULL DEFAULT 'tablet',
  stock_qty INTEGER NOT NULL DEFAULT 0,
  reorder_level INTEGER NOT NULL DEFAULT 10,
  price_inr REAL NOT NULL DEFAULT 0,
  batch_no TEXT,
  expiry_date TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE (clinic_id, name, strength, form)
);
CREATE INDEX IF NOT EXISTS idx_medicines_clinic ON medicines(clinic_id);

CREATE TABLE IF NOT EXISTS pharmacy_dispenses (
  id TEXT PRIMARY KEY,
  visit_id TEXT NOT NULL UNIQUE REFERENCES visits(id),
  clinic_id TEXT NOT NULL REFERENCES clinics(id),
  dispensed_by TEXT NOT NULL REFERENCES users(id),
  dispensed_at TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_dispenses_clinic ON pharmacy_dispenses(clinic_id, dispensed_at);

CREATE TABLE IF NOT EXISTS daycare_sessions (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL REFERENCES clinics(id),
  appointment_id TEXT NOT NULL UNIQUE REFERENCES appointments(id),
  patient_id TEXT NOT NULL REFERENCES patients(id),
  doctor_id TEXT NOT NULL REFERENCES users(id),
  session_date TEXT NOT NULL,
  scheduled_time TEXT NOT NULL,
  planned_procedure TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','in_progress','completed','cancelled')),
  bp_systolic INTEGER,
  bp_diastolic INTEGER,
  pulse INTEGER,
  temperature_c REAL,
  spo2 INTEGER,
  weight_kg REAL,
  notes TEXT NOT NULL DEFAULT '',
  recorded_by TEXT REFERENCES users(id),
  recorded_at TEXT,
  started_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_daycare_clinic_date ON daycare_sessions(clinic_id, session_date, status);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL REFERENCES clinics(id),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'info' CHECK (kind IN ('info','urgent','lab','pharmacy','appointment','care')),
  link TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL REFERENCES clinics(id),
  actor_id TEXT REFERENCES users(id),
  actor_role TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  metadata TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_clinic_date ON audit_logs(clinic_id, created_at);

CREATE TABLE IF NOT EXISTS intake_vitals (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL REFERENCES clinics(id),
  appointment_id TEXT NOT NULL UNIQUE REFERENCES appointments(id),
  patient_id TEXT NOT NULL REFERENCES patients(id),
  recorded_by TEXT REFERENCES users(id),
  recorded_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  weight_kg REAL,
  height_cm REAL,
  bp_systolic INTEGER,
  bp_diastolic INTEGER,
  pulse INTEGER,
  temperature_c REAL,
  spo2 INTEGER,
  blood_sugar_mg_dl REAL,
  notes TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_intake_clinic_date ON intake_vitals(clinic_id, recorded_at);
CREATE INDEX IF NOT EXISTS idx_intake_patient ON intake_vitals(patient_id);

CREATE TABLE IF NOT EXISTS payment_receipts (
  id TEXT PRIMARY KEY,
  clinic_id TEXT NOT NULL REFERENCES clinics(id),
  patient_id TEXT NOT NULL REFERENCES patients(id),
  visit_id TEXT REFERENCES visits(id),
  receipt_no TEXT NOT NULL,
  amount_inr INTEGER NOT NULL CHECK (amount_inr > 0),
  category TEXT NOT NULL CHECK (category IN ('consultation','lab','pharmacy','daycare','procedure','other')),
  method TEXT NOT NULL CHECK (method IN ('cash','upi','card','bank','other')),
  notes TEXT NOT NULL DEFAULT '',
  issued_by TEXT REFERENCES users(id),
  issued_at TEXT NOT NULL,
  UNIQUE (clinic_id, receipt_no)
);
CREATE INDEX IF NOT EXISTS idx_receipts_clinic_date ON payment_receipts(clinic_id, issued_at);
CREATE INDEX IF NOT EXISTS idx_receipts_patient ON payment_receipts(patient_id);
`;

function migrateRoleSchema(db: Db): void {
  const columns = (db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>).map(
    (column) => column.name,
  );
  const hasPatientId = columns.includes('patient_id');
  const usersSql =
    (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'").get() as
      | { sql?: string }
      | undefined)?.sql ?? '';
  const hasLegacyRoleCheck = /CHECK\s*\(\s*role\s+IN/i.test(usersSql);
  if (!hasPatientId || hasLegacyRoleCheck) {
    // SQLite cannot alter a CHECK constraint in place; rebuild the users table
    // while preserving every row so upgrades keep their data.
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN');
    try {
      db.exec(`CREATE TABLE users__role_migration (
        id TEXT PRIMARY KEY,
        clinic_id TEXT NOT NULL REFERENCES clinics(id),
        full_name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL,
        title TEXT,
        specialization TEXT,
        registration_no TEXT,
        phone TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        last_login_at TEXT,
        manager_id TEXT REFERENCES users(id),
        patient_id TEXT,
        created_by TEXT REFERENCES users(id)
      )`);
      db.exec(`INSERT INTO users__role_migration
        (id, clinic_id, full_name, email, password_hash, role, title, specialization,
         registration_no, phone, is_active, created_at, last_login_at, manager_id, patient_id, created_by)
        SELECT id, clinic_id, full_name, email, password_hash, role, title, specialization,
               registration_no, phone, is_active, created_at, last_login_at,
               ${columns.includes('manager_id') ? 'manager_id' : 'NULL'},
               ${columns.includes('patient_id') ? 'patient_id' : 'NULL'},
               ${columns.includes('created_by') ? 'created_by' : 'NULL'}
        FROM users`);
      db.exec('DROP TABLE users');
      db.exec('ALTER TABLE users__role_migration RENAME TO users');
      db.exec('CREATE INDEX IF NOT EXISTS idx_users_clinic_role ON users(clinic_id, role, is_active)');
      db.exec('CREATE INDEX IF NOT EXISTS idx_users_manager ON users(manager_id)');
      db.exec('CREATE INDEX IF NOT EXISTS idx_users_patient ON users(patient_id)');
      db.exec('COMMIT');
    } catch (error) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // Preserve the original migration failure.
      }
      throw error;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_users_manager ON users(manager_id)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_users_patient ON users(patient_id)');
  db.prepare(
    `INSERT INTO schema_meta(key, value) VALUES ('schema_version', '2')
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run();
}

export function openDb(filename: string): Db {
  if (filename !== ':memory:') {
    const dir = path.dirname(path.resolve(filename));
    fs.mkdirSync(dir, { recursive: true });
  }
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA_SQL);
  migrateRoleSchema(db);
  return db;
}

export function withTransaction<T>(db: Db, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // The original error is more useful than a rollback failure.
    }
    throw error;
  }
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function todayInClinic(tz: string = clinicTz()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function isDateString(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function addDays(dateString: string, days: number): string {
  const [y, m, d] = dateString.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function ageFromDob(dob: string, asOf: string = todayInClinic()): number {
  if (!isDateString(dob) || !isDateString(asOf)) return 0;
  const [by, bm, bd] = dob.split('-').map(Number);
  const [ty, tm, td] = asOf.split('-').map(Number);
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age -= 1;
  return Math.max(0, age);
}

export function round1(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  return Math.round(value * 10) / 10;
}

export function parseJson<T>(text: string | null | undefined, fallback: T): T {
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}
