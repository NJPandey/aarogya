import { Inject, Injectable } from '@nestjs/common';
import type { Db } from '../../database/db';
import { addDays, parseJson, todayInClinic } from '../../database/db';
import { AppError } from '../../shared/errors';
import { DB_TOKEN } from '../../shared/tokens';
import type { AuthContext } from '../../shared/types';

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
        `SELECT u.role AS role, COUNT(*) AS total, COALESCE(SUM(u.is_active), 0) AS active
         FROM users u JOIN roles r ON r.clinic_id = u.clinic_id AND r.key = u.role
         WHERE u.clinic_id = ? GROUP BY u.role`,
      )
      .all(user.clinicId) as any[];
    const activeByRole: Record<string, number> = {};
    let staffTotal = 0;
    let staffActive = 0;
    for (const r of roleRows) {
      // Patient portal accounts are not clinic seats.
      if (r.role === 'patient' || r.role === 'pending') continue;
      activeByRole[r.role] = Number(r.active);
      staffTotal += Number(r.total);
      staffActive += Number(r.active);
    }
    const staff = {
      total: staffTotal,
      active: staffActive,
      doctors: activeByRole.doctor ?? 0,
      assistants: activeByRole.assistant ?? 0,
      receptionists: activeByRole.receptionist ?? 0,
      nurses: activeByRole.nurse ?? 0,
      pharmacists: activeByRole.pharmacist ?? 0,
      lab: activeByRole.lab ?? 0,
      admins: activeByRole.admin ?? 0,
      // Custom-role staff still occupy seats and belong in the breakdown sum.
      other: Object.entries(activeByRole).reduce(
        (sum, [role, count]) =>
          ['doctor', 'assistant', 'receptionist', 'nurse', 'pharmacist', 'lab', 'admin'].includes(role)
            ? sum
            : sum + count,
        0,
      ),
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
