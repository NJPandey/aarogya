import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Db } from '../../database/db';
import { addDays, nowIso, parseJson, todayInClinic, withTransaction } from '../../database/db';
import { hashPassword } from '../../shared/auth';
import { AppError } from '../../shared/errors';
import { DB_TOKEN } from '../../shared/tokens';
import { STAFF_ROLES, type AuthContext, type Role } from '../../shared/types';
import { Validator, requireBody } from '../../shared/validation';
import { actorFrom, writeAudit } from '../../shared/domain';

function mapAdminUser(row: any): any {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    title: row.title ?? null,
    specialization: row.specialization ?? null,
    registrationNo: row.registration_no ?? null,
    phone: row.phone ?? null,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at ?? null,
  };
}

function listAudit(db: Db, clinicId: string, limit: number): any[] {
  const rows = db
    .prepare(
      `SELECT a.*, u.full_name AS actor_name
       FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
       WHERE a.clinic_id = ?
       ORDER BY a.created_at DESC, a.rowid DESC
       LIMIT ?`,
    )
    .all(clinicId, limit) as any[];
  return rows.map((r) => ({
    id: r.id,
    actorName: r.actor_name ?? 'System',
    actorRole: r.actor_role ?? null,
    action: r.action,
    entityType: r.entity_type,
    entityId: r.entity_id ?? null,
    metadata: parseJson<Record<string, unknown>>(r.metadata, {}),
    createdAt: r.created_at,
  }));
}

@Injectable()
export class AdminService {
  constructor(@Inject(DB_TOKEN) private readonly db: Db) {}

  overview(auth: AuthContext) {
    const user = auth.user;
    const today = todayInClinic();
    const start = addDays(today, -6);
    const clinic = this.db
      .prepare(
        `SELECT name, city, plan_name, plan_price_inr, plan_renewal_date, plan_seats
         FROM clinics WHERE id = ?`,
      )
      .get(user.clinicId) as any;
    const roleRows = this.db
      .prepare(
        'SELECT role, COUNT(*) AS total, COALESCE(SUM(is_active), 0) AS active FROM users WHERE clinic_id = ? GROUP BY role',
      )
      .all(user.clinicId) as any[];
    const activeByRole: Record<string, number> = {};
    let staffTotal = 0;
    let staffActive = 0;
    for (const r of roleRows) {
      activeByRole[r.role] = Number(r.active);
      staffTotal += Number(r.total);
      staffActive += Number(r.active);
    }
    const staff = {
      total: staffTotal,
      active: staffActive,
      doctors: activeByRole.doctor ?? 0,
      receptionists: activeByRole.receptionist ?? 0,
      nurses: activeByRole.nurse ?? 0,
      pharmacists: activeByRole.pharmacist ?? 0,
      lab: activeByRole.lab ?? 0,
      admins: activeByRole.admin ?? 0,
    };
    const count = (sql: string, ...params: any[]): number =>
      Number((this.db.prepare(sql).get(...params) as any)?.n ?? 0);
    const totalPatients = count(
      'SELECT COUNT(*) AS n FROM patients WHERE clinic_id = ?',
      user.clinicId,
    );
    const last7Days = {
      appointments: count(
        "SELECT COUNT(*) AS n FROM appointments WHERE clinic_id = ? AND appointment_date BETWEEN ? AND ? AND status != 'cancelled'",
        user.clinicId,
        start,
        today,
      ),
      completedVisits: count(
        "SELECT COUNT(*) AS n FROM visits WHERE clinic_id = ? AND status = 'finalized' AND visit_date BETWEEN ? AND ?",
        user.clinicId,
        start,
        today,
      ),
      dispenses: count(
        'SELECT COUNT(*) AS n FROM pharmacy_dispenses WHERE clinic_id = ? AND substr(dispensed_at, 1, 10) BETWEEN ? AND ?',
        user.clinicId,
        start,
        today,
      ),
      labOrdersCompleted: count(
        "SELECT COUNT(*) AS n FROM lab_orders WHERE clinic_id = ? AND status = 'completed' AND substr(completed_at, 1, 10) BETWEEN ? AND ?",
        user.clinicId,
        start,
        today,
      ),
    };
    const pendingLabOrders = count(
      "SELECT COUNT(*) AS n FROM lab_orders WHERE clinic_id = ? AND status != 'completed'",
      user.clinicId,
    );
    const apptByDate = this.db
      .prepare(
        `SELECT appointment_date AS date,
                SUM(CASE WHEN status != 'cancelled' THEN 1 ELSE 0 END) AS count,
                SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed
         FROM appointments WHERE clinic_id = ? AND appointment_date BETWEEN ? AND ?
         GROUP BY appointment_date`,
      )
      .all(user.clinicId, start, today) as any[];
    const byDate = new Map(apptByDate.map((r) => [r.date, r]));
    const appointmentsSeries = Array.from({ length: 7 }, (_, i) => {
      const date = addDays(start, i);
      const row = byDate.get(date) as any;
      return {
        date,
        count: Number(row?.count ?? 0),
        completed: Number(row?.completed ?? 0),
      };
    });
    const seatsUsed = staffActive;
    const seatsTotal = clinic.plan_seats;
    const planUsage = {
      seatsUsed,
      seatsTotal,
      utilizationPct: seatsTotal > 0 ? Math.round((seatsUsed / seatsTotal) * 100) : 0,
      renewalDate: clinic.plan_renewal_date,
    };
    return {
      clinic: {
        name: clinic.name,
        city: clinic.city,
        planName: clinic.plan_name,
        planPriceInr: clinic.plan_price_inr,
        planRenewalDate: clinic.plan_renewal_date,
        planSeats: clinic.plan_seats,
      },
      staff,
      totalPatients,
      last7Days,
      pendingLabOrders,
      appointmentsSeries,
      planUsage,
      recentAudit: listAudit(this.db, user.clinicId, 8),
    };
  }

  users(auth: AuthContext) {
    const rows = this.db
      .prepare('SELECT * FROM users WHERE clinic_id = ? ORDER BY rowid')
      .all(auth.user.clinicId) as any[];
    return { items: rows.map(mapAdminUser) };
  }

  createUser(auth: AuthContext, rawBody: unknown) {
    const actor = auth.user;
    const body = requireBody(rawBody);
    if (body.role === 'admin') {
      throw new AppError(
        400,
        'ROLE_NOT_ALLOWED',
        'Platform admin accounts are managed by the founder only.',
      );
    }
    const v = new Validator();
    const fullName = v.str(body.fullName, 'fullName', { min: 2, max: 120 });
    const email = v.email(body.email);
    const role = v.oneOf(body.role, 'role', STAFF_ROLES as readonly Role[]);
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

    const existing = this.db
      .prepare('SELECT id FROM users WHERE lower(email) = lower(?)')
      .get(email);
    if (existing) throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');

    const id = randomUUID();
    const at = nowIso();
    withTransaction(this.db, () => {
      this.db
        .prepare(
          `INSERT INTO users
             (id, clinic_id, full_name, email, password_hash, role, title, specialization,
              registration_no, phone, is_active, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        )
        .run(
          id,
          actor.clinicId,
          fullName,
          email,
          hashPassword(password),
          role,
          title || null,
          specialization || null,
          registrationNo || null,
          phone,
          at,
        );
      writeAudit(this.db, actorFrom(auth), 'user.created', 'user', id, {
        email,
        role,
        fullName,
      });
    });
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as any;
    return { user: mapAdminUser(row) };
  }

  updateUser(auth: AuthContext, targetId: string, rawBody: unknown) {
    const actor = auth.user;
    const target = this.db
      .prepare('SELECT * FROM users WHERE id = ? AND clinic_id = ?')
      .get(targetId, actor.clinicId) as any;
    if (!target) throw new AppError(404, 'USER_NOT_FOUND', 'Staff member not found.');
    if (target.id === actor.id) {
      throw new AppError(
        400,
        'SELF_ACTION_NOT_ALLOWED',
        'You cannot deactivate your own platform admin account.',
      );
    }
    if (target.role === 'admin') {
      throw new AppError(400, 'ROLE_NOT_ALLOWED', 'Platform admin accounts cannot be changed here.');
    }
    const body = requireBody(rawBody);
    const v = new Validator();
    const isActive = v.bool(body.isActive, 'isActive');
    v.assert();
    const next = isActive ? 1 : 0;
    if (target.is_active === next) {
      return { user: mapAdminUser(target) };
    }
    withTransaction(this.db, () => {
      this.db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(next, target.id);
      if (!isActive) this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(target.id);
      writeAudit(
        this.db,
        actorFrom(auth),
        isActive ? 'user.reactivated' : 'user.deactivated',
        'user',
        target.id,
        { email: target.email, role: target.role, fullName: target.full_name },
      );
    });
    const updated = this.db.prepare('SELECT * FROM users WHERE id = ?').get(target.id) as any;
    return { user: mapAdminUser(updated) };
  }

  audit(auth: AuthContext, rawLimit?: string) {
    let limit = 100;
    if (rawLimit !== undefined) {
      const n = Number(rawLimit);
      if (!Number.isFinite(n) || n < 1) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Use a positive limit.', [
          { field: 'limit', message: 'Use a positive number.' },
        ]);
      }
      limit = Math.min(Math.floor(n), 200);
    }
    return { items: listAudit(this.db, auth.user.clinicId, limit) };
  }
}
