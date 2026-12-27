import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Db } from '../../database/db';
import { nowIso, parseJson, withTransaction } from '../../database/db';
import { hashPassword } from '../../shared/auth';
import { AppError } from '../../shared/errors';
import {
  ALL_PERMISSIONS,
  PERMISSION_INFO,
  canManageLevel,
  hasPermission,
  homePathForPermissions,
  isPermission,
  type Permission,
} from '../../shared/permissions';
import { DB_TOKEN } from '../../shared/tokens';
import type { AuthContext } from '../../shared/types';
import { Validator, requireBody } from '../../shared/validation';
import { actorFrom, writeAudit } from '../../shared/domain';

interface RoleRow {
  id: string;
  clinic_id: string;
  key: string;
  name: string;
  description: string;
  level: number;
  permissions: string;
  home_path: string;
  is_system: number;
  is_active: number;
  created_at: string;
  updated_at: string;
  user_count?: number;
}

function rolePermissions(row: Pick<RoleRow, 'permissions'>): string[] {
  const parsed = parseJson<unknown>(row.permissions, []);
  return Array.isArray(parsed)
    ? [...new Set(parsed.filter((value): value is string => typeof value === 'string'))]
    : [];
}

function mapUser(row: any): any {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    roleName: row.role === 'pending' ? 'Pending signup' : (row.role_name ?? row.role),
    roleLevel: Number(row.role_level ?? 0),
    isPending: row.role === 'pending',
    title: row.title ?? null,
    specialization: row.specialization ?? null,
    registrationNo: row.registration_no ?? null,
    phone: row.phone ?? null,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at ?? null,
    managerId: row.manager_id ?? null,
    managerName: row.manager_name ?? null,
    patientId: row.patient_id ?? null,
    patientName: row.patient_name ?? null,
  };
}

const USER_SELECT = `
  SELECT u.*, r.name AS role_name, r.level AS role_level,
         m.full_name AS manager_name, p.full_name AS patient_name
  FROM users u
  LEFT JOIN roles r ON r.clinic_id = u.clinic_id AND r.key = u.role
  LEFT JOIN users m ON m.id = u.manager_id
  LEFT JOIN patients p ON p.id = u.patient_id
`;

@Injectable()
export class AccessService {
  constructor(@Inject(DB_TOKEN) private readonly db: Db) {}

  private roleById(id: string, clinicId: string): RoleRow | undefined {
    return this.db
      .prepare('SELECT * FROM roles WHERE id = ? AND clinic_id = ?')
      .get(id, clinicId) as RoleRow | undefined;
  }

  private roleByKey(key: string, clinicId: string): RoleRow | undefined {
    return this.db
      .prepare('SELECT * FROM roles WHERE key = ? AND clinic_id = ?')
      .get(key, clinicId) as RoleRow | undefined;
  }

  private userView(id: string, clinicId: string): any | undefined {
    return this.db.prepare(`${USER_SELECT} WHERE u.id = ? AND u.clinic_id = ?`).get(id, clinicId);
  }

  private toRoleView(row: RoleRow, actor: AuthContext['user']): any {
    const permissions = rolePermissions(row);
    const assignable =
      row.is_active === 1 &&
      row.key !== 'admin' &&
      hasPermission(actor, 'staff.manage') &&
      canManageLevel(actor, row.level);
    const editable =
      row.is_system === 0 &&
      hasPermission(actor, 'roles.manage') &&
      (actor.permissions.includes('*') || actor.level > row.level);
    return {
      id: row.id,
      key: row.key,
      name: row.name,
      description: row.description,
      level: Number(row.level),
      permissions,
      homePath: row.home_path,
      isSystem: row.is_system === 1,
      isActive: row.is_active === 1,
      userCount: Number(row.user_count ?? 0),
      assignable,
      editable,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  loginRoles(auth: AuthContext): any[] {
    const rows = this.db
      .prepare(
        `SELECT r.*, COUNT(u.id) AS user_count
         FROM roles r LEFT JOIN users u ON u.role = r.key AND u.clinic_id = r.clinic_id
         WHERE r.clinic_id = ? AND r.is_active = 1
         GROUP BY r.id ORDER BY r.level DESC, r.name`,
      )
      .all(auth.user.clinicId) as unknown as RoleRow[];
    return rows
      .filter((row) => row.key !== 'admin')
      .map((row) => ({
        role: row.key,
        label: row.name,
        description: row.description,
        icon: this.iconForRole(row.key),
        level: row.level,
        permissions: rolePermissions(row),
      }));
  }

  private iconForRole(key: string): string {
    return (
      {
        doctor: 'stethoscope',
        assistant: 'clipboard-list',
        receptionist: 'concierge-bell',
        nurse: 'heart-pulse',
        pharmacist: 'pill',
        lab: 'flask-conical',
        patient: 'heart-pulse',
      }[key] ?? 'user-round-cog'
    );
  }

  roles(auth: AuthContext) {
    const actor = auth.user;
    const rows = this.db
      .prepare(
        `SELECT r.*, COUNT(u.id) AS user_count
         FROM roles r LEFT JOIN users u ON u.role = r.key AND u.clinic_id = r.clinic_id
         WHERE r.clinic_id = ?
         GROUP BY r.id ORDER BY r.level DESC, r.name`,
      )
      .all(actor.clinicId) as unknown as RoleRow[];
    const ceiling = this.delegablePermissions(actor);
    return {
      items: rows.map((row) => this.toRoleView(row, actor)),
      permissionCatalog: ALL_PERMISSIONS.map((permission) => ({
        key: permission,
        ...PERMISSION_INFO[permission],
        allowed: hasPermission(actor, permission),
        delegable: actor.permissions.includes('*') || ceiling.has(permission),
      })),
    };
  }

  private validateRolePayload(actor: AuthContext['user'], rawBody: unknown): {
    name: string | null;
    description: string;
    level: number | null;
    permissions: Permission[];
  } {
    const body = requireBody(rawBody);
    const v = new Validator();
    const name = v.str(body.name, 'name', { min: 2, max: 80 });
    const description = v.str(body.description, 'description', {
      optional: true,
      max: 500,
      defaultValue: '',
    });
    const level = v.num(body.level, 'level', { integer: true, min: 1, max: 99 });
    const rawPermissions = v.array(body.permissions, 'permissions', { max: 50 });
    v.assert();
    const permissions: string[] = [];
    for (const value of rawPermissions) {
      if (typeof value !== 'string' || !isPermission(value)) {
        v.issue('permissions', `Unknown permission: ${String(value)}`);
      } else if (!permissions.includes(value)) {
        permissions.push(value);
      }
    }
    v.assert();
    if (level !== null) {
      if (!actor.permissions.includes('*') && actor.level <= level) {
        throw new AppError(
          403,
          'ROLE_LEVEL_TOO_HIGH',
          'You can only create roles below your own seniority level.',
        );
      }
    }
    if (!actor.permissions.includes('*')) {
      const ceiling = this.delegablePermissions(actor);
      const elevated = permissions.find((permission) => !ceiling.has(permission));
      if (elevated) {
        throw new AppError(
          403,
          'PERMISSION_ESCALATION',
          `You cannot grant that permission at your delegation ceiling (${elevated}).`,
        );
      }
    }
    return { name, description, level, permissions: permissions as Permission[] };
  }

  /**
   * A manager may delegate their own grants plus every capability already
   * present in a lower-level clinic role. This is what lets an assistant
   * create a phlebotomy custom role carrying labs.manage (from the lab role)
   * without allowing them to mint a doctor/admin grant.
   */
  private delegablePermissions(actor: AuthContext['user']): Set<string> {
    const ceiling = new Set<string>(actor.permissions);
    const rows = this.db
      .prepare('SELECT permissions FROM roles WHERE clinic_id = ? AND is_active = 1 AND level < ?')
      .all(actor.clinicId, actor.level) as unknown as Array<{ permissions: string }>;
    for (const row of rows) for (const permission of rolePermissions(row)) ceiling.add(permission);
    return ceiling;
  }

  createRole(auth: AuthContext, rawBody: unknown) {
    const actor = auth.user;
    const payload = this.validateRolePayload(actor, rawBody);
    if (payload.level === null) throw new AppError(400, 'VALIDATION_ERROR', 'Enter a role level.');
    const at = nowIso();
    const id = randomUUID();
    const key = `custom-${randomUUID().slice(0, 8)}`;
    withTransaction(this.db, () => {
      this.db
        .prepare(
          `INSERT INTO roles
             (id, clinic_id, key, name, description, level, permissions, home_path,
              is_system, is_active, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?, ?)`,
        )
        .run(
          id,
          actor.clinicId,
          key,
          payload.name,
          payload.description,
          payload.level,
          JSON.stringify(payload.permissions),
          homePathForPermissions(payload.permissions),
          actor.id,
          at,
          at,
        );
      writeAudit(this.db, actorFrom(auth), 'role.created', 'role', id, {
        key,
        name: payload.name,
        level: payload.level,
        permissions: payload.permissions,
      });
    });
    const row = this.roleById(id, actor.clinicId)!;
    return { role: this.toRoleView({ ...row, user_count: 0 }, actor) };
  }

  updateRole(auth: AuthContext, roleId: string, rawBody: unknown) {
    const actor = auth.user;
    const role = this.roleById(roleId, actor.clinicId);
    if (!role) throw new AppError(404, 'ROLE_NOT_FOUND', 'Role not found.');
    if (role.is_system === 1) {
      throw new AppError(400, 'SYSTEM_ROLE_IMMUTABLE', 'Built-in roles cannot be edited.');
    }
    if (!actor.permissions.includes('*') && actor.level <= role.level) {
      throw new AppError(403, 'ROLE_LEVEL_TOO_HIGH', 'You cannot edit a role at your level or above.');
    }
    const body = requireBody(rawBody);
    const payload = this.validateRolePayload(actor, {
      name: body.name ?? role.name,
      description: body.description ?? role.description,
      level: body.level ?? role.level,
      permissions: body.permissions ?? rolePermissions(role),
    });
    if (payload.level === null) throw new AppError(400, 'VALIDATION_ERROR', 'Enter a role level.');
    withTransaction(this.db, () => {
      this.db
        .prepare(
          `UPDATE roles SET name = ?, description = ?, level = ?, permissions = ?,
             home_path = ?, updated_at = ? WHERE id = ? AND clinic_id = ?`,
        )
        .run(
          payload.name,
          payload.description,
          payload.level,
          JSON.stringify(payload.permissions),
          homePathForPermissions(payload.permissions),
          nowIso(),
          roleId,
          actor.clinicId,
        );
      writeAudit(this.db, actorFrom(auth), 'role.updated', 'role', roleId, {
        key: role.key,
        name: payload.name,
        level: payload.level,
        permissions: payload.permissions,
      });
    });
    return { role: this.toRoleView(this.roleById(roleId, actor.clinicId)!, actor) };
  }

  users(auth: AuthContext) {
    const actor = auth.user;
    const wildcard = actor.permissions.includes('*');
    const pendingFirst = 'CASE WHEN u.role = \'pending\' THEN 0 ELSE 1 END';
    const rows = wildcard
      ? (this.db
          .prepare(`${USER_SELECT} WHERE u.clinic_id = ? ORDER BY ${pendingFirst}, r.level DESC, u.full_name`)
          .all(actor.clinicId) as any[])
      : (this.db
          .prepare(
            `${USER_SELECT} WHERE u.clinic_id = ? AND (u.id = ? OR r.level < ? OR u.role = 'pending')
             ORDER BY ${pendingFirst}, r.level DESC, u.full_name`,
          )
          .all(actor.clinicId, actor.id, actor.level) as any[]);
    return {
      items: rows.map((row) => ({
        ...mapUser(row),
        manageable:
          row.id !== actor.id &&
          row.role !== 'admin' &&
          hasPermission(actor, 'staff.manage') &&
          canManageLevel(actor, Number(row.role_level ?? 0)),
      })),
    };
  }

  createUser(auth: AuthContext, rawBody: unknown) {
    const actor = auth.user;
    const body = requireBody(rawBody);
    if (body.role === 'admin') {
      throw new AppError(
        400,
        'ROLE_NOT_ALLOWED',
        'Administrator accounts cannot be assigned through delegation.',
      );
    }
    const v = new Validator();
    const fullName = v.str(body.fullName, 'fullName', { min: 2, max: 120 });
    const email = v.email(body.email);
    const role = typeof body.role === 'string' ? this.roleByKey(body.role, actor.clinicId) : undefined;
    if (!role) v.issue('role', 'Choose a valid role from this clinic.');
    const password = v.str(body.password, 'password', { min: 8, max: 200 });
    const title = v.str(body.title, 'title', { optional: true, max: 100, defaultValue: '' });
    const specialization = v.str(body.specialization, 'specialization', {
      optional: true,
      max: 100,
      defaultValue: '',
    });
    const registrationNo = v.str(body.registrationNo, 'registrationNo', {
      optional: true,
      max: 60,
      defaultValue: '',
    });
    const phone =
      body.phone === undefined || body.phone === null || body.phone === ''
        ? null
        : v.phone(body.phone, 'phone', true);
    v.assert();
    if (!role) throw new AppError(400, 'VALIDATION_ERROR', 'Choose a valid role from this clinic.');
    if (role.key === 'admin') {
      throw new AppError(
        403,
        'ROLE_NOT_ALLOWED',
        'Administrator accounts cannot be assigned through delegation.',
      );
    }
    if (!canManageLevel(actor, role.level)) {
      throw new AppError(
        403,
        'ROLE_LEVEL_TOO_HIGH',
        'You can only assign roles below your own seniority level.',
      );
    }
    const existing = this.db
      .prepare('SELECT id FROM users WHERE lower(email) = lower(?)')
      .get(email);
    if (existing) throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');
    let patientId: string | null = null;
    if (role.key === 'patient') {
      if (typeof body.patientId !== 'string' || !body.patientId) {
        v.issue('patientId', 'Choose the patient this portal account belongs to.');
        v.assert();
      }
      const patient = this.db
        .prepare('SELECT id FROM patients WHERE id = ? AND clinic_id = ?')
        .get(body.patientId, actor.clinicId) as { id?: string } | undefined;
      if (!patient) throw new AppError(404, 'PATIENT_NOT_FOUND', 'Patient not found.');
      patientId = patient.id ?? body.patientId;
      const taken = this.db
        .prepare("SELECT id FROM users WHERE clinic_id = ? AND patient_id = ? AND role = 'patient'")
        .get(actor.clinicId, patientId);
      if (taken) throw new AppError(409, 'PATIENT_ACCOUNT_TAKEN', 'This patient already has a portal account.');
    }
    const id = randomUUID();
    const at = nowIso();
    withTransaction(this.db, () => {
      this.db
        .prepare(
          `INSERT INTO users
             (id, clinic_id, full_name, email, password_hash, role, title, specialization,
              registration_no, phone, is_active, created_at, manager_id, patient_id, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
        )
        .run(
          id,
          actor.clinicId,
          fullName,
          email,
          hashPassword(password),
          role.key,
          title || null,
          specialization || null,
          registrationNo || null,
          phone,
          at,
          actor.id,
          patientId,
          actor.id,
        );
      writeAudit(this.db, actorFrom(auth), 'user.created', 'user', id, {
        email,
        role: role.key,
        roleName: role.name,
        fullName,
        managerId: actor.id,
      });
    });
    return { user: mapUser(this.userView(id, actor.clinicId)) };
  }

  updateUser(auth: AuthContext, targetId: string, rawBody: unknown) {
    const actor = auth.user;
    const target = this.db
      .prepare(`${USER_SELECT} WHERE u.id = ? AND u.clinic_id = ?`)
      .get(targetId, actor.clinicId) as any;
    if (!target) throw new AppError(404, 'USER_NOT_FOUND', 'Team member not found.');
    if (target.id === actor.id) {
      throw new AppError(400, 'SELF_ACTION_NOT_ALLOWED', 'You cannot change your own access here.');
    }
    if (target.role === 'admin') {
      throw new AppError(400, 'ROLE_NOT_ALLOWED', 'Administrator accounts cannot be changed here.');
    }
    if (target.manager_id !== actor.id && !actor.permissions.includes('*') && !canManageLevel(actor, Number(target.role_level ?? 0))) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot manage this account.');
    }
    if (!canManageLevel(actor, Number(target.role_level ?? 0))) {
      throw new AppError(403, 'ROLE_LEVEL_TOO_HIGH', 'You cannot manage an account at your level or above.');
    }
    const body = requireBody(rawBody);
    const hasIsActive = typeof body.isActive === 'boolean';
    const hasRole = typeof body.role === 'string' && body.role.length > 0;
    if (!hasIsActive && !hasRole) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Send isActive and/or role.', [
        { field: 'isActive', message: 'Provide true or false, or a role to change.' },
      ]);
    }
    if (target.role === 'pending' && !hasRole) {
      throw new AppError(400, 'ROLE_REQUIRED', 'Choose a role to approve this signup.');
    }
    const approvingSignup = target.role === 'pending' && hasRole;
    let nextRole = target.role as string;
    let nextPatientId = (target.patient_id ?? null) as string | null;
    if (hasRole && body.role !== target.role) {
      const role = this.roleByKey(body.role, actor.clinicId);
      if (!role) throw new AppError(400, 'VALIDATION_ERROR', 'Choose a valid role from this clinic.', [
        { field: 'role', message: 'Unknown role.' },
      ]);
      if (role.key === 'admin') {
        throw new AppError(403, 'ROLE_NOT_ALLOWED', 'Administrator accounts cannot be assigned here.');
      }
      if (!canManageLevel(actor, role.level)) {
        throw new AppError(403, 'ROLE_LEVEL_TOO_HIGH', 'You can only assign roles below your own level.');
      }
      nextRole = role.key;
      if (role.key === 'patient') {
        const patientId = typeof body.patientId === 'string' ? body.patientId : nextPatientId;
        if (!patientId) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Choose the patient for this portal account.', [
            { field: 'patientId', message: 'Patient is required for a patient role.' },
          ]);
        }
        if (patientId !== nextPatientId) {
          const taken = this.db
            .prepare("SELECT id FROM users WHERE clinic_id = ? AND patient_id = ? AND id != ? AND role = 'patient'")
            .get(actor.clinicId, patientId, targetId);
          if (taken) throw new AppError(409, 'PATIENT_ACCOUNT_TAKEN', 'This patient already has a portal account.');
        }
        nextPatientId = patientId;
      } else {
        nextPatientId = null;
      }
    }
    const nextIsActive = approvingSignup ? 1 : hasIsActive ? (body.isActive ? 1 : 0) : Number(target.is_active);
    const at = nowIso();
    withTransaction(this.db, () => {
      if (approvingSignup) {
        const assignedRole = this.roleByKey(nextRole, actor.clinicId);
        this.db
          .prepare(
            'UPDATE users SET role = ?, patient_id = ?, is_active = 1, manager_id = ? WHERE id = ?',
          )
          .run(nextRole, nextPatientId, actor.id, target.id);
        writeAudit(this.db, actorFrom(auth), 'user.approved', 'user', target.id, {
          email: target.email,
          fullName: target.full_name,
          fromRole: 'pending',
          toRole: nextRole,
          roleName: assignedRole?.name ?? nextRole,
          managerId: actor.id,
        });
      } else {
        if (hasIsActive && target.is_active !== nextIsActive) {
          this.db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(nextIsActive, target.id);
          if (nextIsActive === 0) {
            this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(target.id);
          }
          writeAudit(
            this.db,
            actorFrom(auth),
            nextIsActive ? 'user.reactivated' : 'user.deactivated',
            'user',
            target.id,
            { email: target.email, role: target.role, fullName: target.full_name },
          );
        }
        if (nextRole !== target.role || nextPatientId !== (target.patient_id ?? null)) {
          this.db
            .prepare('UPDATE users SET role = ?, patient_id = ? WHERE id = ?')
            .run(nextRole, nextPatientId, target.id);
          writeAudit(this.db, actorFrom(auth), 'user.role_changed', 'user', target.id, {
            email: target.email,
            fromRole: target.role,
            toRole: nextRole,
            at,
          });
        }
      }
    });
    return { user: mapUser(this.userView(target.id, actor.clinicId)) };
  }
}
