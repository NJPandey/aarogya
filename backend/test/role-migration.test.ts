import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDb } from '../src/database/db';
import { ensureSystemRolesForAllClinics } from '../src/shared/roles';
import { loadUserByEmail, publicUserFromRow } from '../src/shared/auth';

describe('1.2.0 → 1.3.0 role schema migration', () => {
  it('preserves existing accounts, removes the fixed-role CHECK, and backfills built-in roles', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'aarogya-role-migration-'));
    const file = path.join(dir, 'old.db');
    try {
      const old = new DatabaseSync(file);
      old.exec(`
        CREATE TABLE clinics (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, city TEXT NOT NULL DEFAULT '',
          address TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '',
          email TEXT NOT NULL DEFAULT '', timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
          patient_prefix TEXT NOT NULL DEFAULT 'A1', next_patient_seq INTEGER NOT NULL DEFAULT 1,
          plan_name TEXT NOT NULL DEFAULT 'Clinic Pro', plan_price_inr INTEGER NOT NULL DEFAULT 5999,
          plan_renewal_date TEXT NOT NULL DEFAULT '2027-01-01', plan_seats INTEGER NOT NULL DEFAULT 15,
          created_at TEXT NOT NULL DEFAULT '2025-01-01T00:00:00.000Z'
        );
        CREATE TABLE users (
          id TEXT PRIMARY KEY,
          clinic_id TEXT NOT NULL REFERENCES clinics(id),
          full_name TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL CHECK (role IN ('admin','doctor','receptionist','nurse','pharmacist','lab')),
          title TEXT,
          specialization TEXT,
          registration_no TEXT,
          phone TEXT,
          is_active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          last_login_at TEXT
        );
        INSERT INTO clinics (id, name) VALUES ('clinic-old', 'Old Clinic');
        INSERT INTO users
          (id, clinic_id, full_name, email, password_hash, role, title, is_active, created_at)
        VALUES ('usr-old-doctor', 'clinic-old', 'Dr. Old', 'old@clinic.health',
                'legacy-hash', 'doctor', 'Physician', 1, '2025-01-01T00:00:00.000Z');
      `);
      old.close();

      const db = openDb(file);
      const columns = (db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>).map(
        (column) => column.name,
      );
      expect(columns).toEqual(expect.arrayContaining(['manager_id', 'patient_id', 'created_by']));
      const usersSql = (
        db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'").get() as {
          sql: string;
        }
      ).sql;
      expect(usersSql).not.toMatch(/CHECK\s*\(\s*role\s+IN/i);
      expect((db.prepare('SELECT id, role FROM users').get() as any)).toEqual({
        id: 'usr-old-doctor',
        role: 'doctor',
      });
      expect((db.prepare("SELECT value FROM schema_meta WHERE key = 'schema_version'").get() as any).value).toBe(
        '2',
      );

      ensureSystemRolesForAllClinics(db);
      const roles = db.prepare('SELECT key FROM roles WHERE clinic_id = ? ORDER BY level DESC').all('clinic-old') as Array<{
        key: string;
      }>;
      expect(roles.map((row) => row.key).sort()).toEqual(
        ['admin', 'doctor', 'assistant', 'receptionist', 'nurse', 'pharmacist', 'lab', 'patient'].sort(),
      );
      const row = loadUserByEmail(db, 'old@clinic.health');
      const user = publicUserFromRow(row);
      expect(user.roleName).toBe('Doctor');
      expect(user.level).toBe(80);
      expect(user.permissions).toContain('staff.manage');

      // The old CHECK constraint is gone: the new assistant role can be stored.
      db.prepare(
        "INSERT INTO users (id, clinic_id, full_name, email, password_hash, role, is_active, created_at) VALUES ('usr-new-assistant', 'clinic-old', 'New Assistant', 'assistant@clinic.health', 'x', 'assistant', 1, '2026-01-01T00:00:00.000Z')",
      ).run();
      expect((db.prepare("SELECT role FROM users WHERE id = 'usr-new-assistant'").get() as any).role).toBe(
        'assistant',
      );
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
