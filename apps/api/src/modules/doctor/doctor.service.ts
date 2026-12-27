import { Inject, Injectable } from '@nestjs/common';
import type { Db } from '../../database/db';
import { addDays, ageFromDob, todayInClinic } from '../../database/db';
import { DB_TOKEN } from '../../shared/tokens';
import type { AuthContext } from '../../shared/types';
import { listLabOrders, mapAppointment } from '../../shared/domain';

@Injectable()
export class DoctorService {
  constructor(@Inject(DB_TOKEN) private readonly db: Db) {}

  overview(auth: AuthContext) {
    const user = auth.user;
    const today = todayInClinic();
    const queueRows = this.db
      .prepare(
        `SELECT * FROM appointments
         WHERE clinic_id = ? AND doctor_id = ? AND appointment_date = ? AND status != 'cancelled'
         ORDER BY token_no, slot_time`,
      )
      .all(user.clinicId, user.id, today) as any[];
    const queue = queueRows.map((row) => mapAppointment(this.db, row, true));
    const count = (status: string) => queueRows.filter((r) => r.status === status).length;
    const stats: any = {
      total: queue.length,
      booked: count('booked'),
      checkedIn: count('checked_in'),
      inConsult: count('in_consult'),
      completed: count('completed'),
      resultsReady: 0,
    };

    const readyOrders = listLabOrders(this.db, {
      clinicId: user.clinicId,
      doctorId: user.id,
      status: 'completed',
      limit: 40,
    });
    const resultsReady = readyOrders.slice(0, 6).map((o) => ({
      orderId: o.id,
      patientId: o.patient.id,
      patientName: o.patient.fullName,
      testName: o.testName,
      flag: o.resultFlag,
      completedAt: o.completedAt,
      visitId: o.visitId,
    }));
    stats.resultsReady = resultsReady.length;

    const followRows = this.db
      .prepare(
        `SELECT v.id, v.patient_id, v.visit_date, v.follow_up_date, v.chief_complaint,
                p.full_name, p.date_of_birth, p.gender
         FROM visits v JOIN patients p ON p.id = v.patient_id
         WHERE v.clinic_id = ? AND v.doctor_id = ? AND v.status = 'finalized'
           AND v.follow_up_date IS NOT NULL
         ORDER BY v.visit_date DESC, v.finalized_at DESC`,
      )
      .all(user.clinicId, user.id) as any[];
    const followUps: any[] = [];
    const seenPatients = new Set<string>();
    const from = addDays(today, -7);
    const until = addDays(today, 7);
    for (const row of followRows) {
      if (seenPatients.has(row.patient_id)) continue;
      seenPatients.add(row.patient_id);
      if (row.follow_up_date < from || row.follow_up_date > until) continue;
      const booked = this.db
        .prepare(
          "SELECT 1 AS x FROM appointments WHERE patient_id = ? AND doctor_id = ? AND appointment_date = ? AND status != 'cancelled' LIMIT 1",
        )
        .get(row.patient_id, user.id, row.follow_up_date);
      if (booked) continue;
      followUps.push({
        patientId: row.patient_id,
        patientName: row.full_name,
        age: ageFromDob(row.date_of_birth),
        gender: row.gender,
        visitId: row.id,
        visitDate: row.visit_date,
        followUpDate: row.follow_up_date,
        chiefComplaint: row.chief_complaint ?? '',
      });
      if (followUps.length >= 6) break;
    }
    followUps.sort((a, b) => a.followUpDate.localeCompare(b.followUpDate));

    const recentRows = this.db
      .prepare(
        `SELECT v.id, v.patient_id, v.visit_date, v.finalized_at,
                p.full_name, p.date_of_birth, p.gender, p.code,
                (SELECT name FROM visit_diagnoses d WHERE d.visit_id = v.id AND d.type = 'primary'
                  ORDER BY position LIMIT 1) AS diagnosis_name
         FROM visits v JOIN patients p ON p.id = v.patient_id
         WHERE v.clinic_id = ? AND v.doctor_id = ? AND v.status = 'finalized'
         ORDER BY COALESCE(v.finalized_at, v.visit_date) DESC
         LIMIT 40`,
      )
      .all(user.clinicId, user.id) as any[];
    const recentPatients: any[] = [];
    const seenRecent = new Set<string>();
    for (const row of recentRows) {
      if (seenRecent.has(row.patient_id)) continue;
      seenRecent.add(row.patient_id);
      recentPatients.push({
        id: row.patient_id,
        fullName: row.full_name,
        age: ageFromDob(row.date_of_birth),
        gender: row.gender,
        code: row.code,
        lastVisitId: row.id,
        lastVisitDate: row.visit_date,
        diagnosis: row.diagnosis_name ?? 'Diagnosis recorded',
      });
      if (recentPatients.length >= 5) break;
    }

    return { date: today, stats, queue, followUps, resultsReady, recentPatients };
  }
}
