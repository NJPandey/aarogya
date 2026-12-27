import { randomUUID } from 'node:crypto';
import type { Db } from '../database/db';
import { nowIso } from '../database/db';
import { SYSTEM_ROLES } from './permissions';

/** Inserts/refreshes built-in role blueprints for one clinic. Custom roles untouched. */
export function ensureSystemRoles(db: Db, clinicId: string): void {
  const at = nowIso();
  for (const role of SYSTEM_ROLES) {
    const row = db
      .prepare('SELECT id FROM roles WHERE clinic_id = ? AND key = ?')
      .get(clinicId, role.key) as { id?: string } | undefined;
    if (row?.id) {
      db.prepare(
        `UPDATE roles
         SET name = ?, description = ?, level = ?, permissions = ?, home_path = ?,
             is_system = 1, is_active = 1, updated_at = ?
         WHERE id = ?`,
      ).run(
        role.name,
        role.description,
        role.level,
        JSON.stringify(role.permissions),
        role.homePath,
        at,
        row.id,
      );
    } else {
      db.prepare(
        `INSERT INTO roles
           (id, clinic_id, key, name, description, level, permissions, home_path,
            is_system, is_active, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, NULL, ?, ?)`,
      ).run(
        randomUUID(),
        clinicId,
        role.key,
        role.name,
        role.description,
        role.level,
        JSON.stringify(role.permissions),
        role.homePath,
        at,
        at,
      );
    }
  }
}

export function ensureSystemRolesForAllClinics(db: Db): void {
  const clinics = db.prepare('SELECT id FROM clinics ORDER BY rowid').all() as Array<{ id: string }>;
  for (const clinic of clinics) ensureSystemRoles(db, clinic.id);
}
