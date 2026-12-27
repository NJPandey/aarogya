import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Db } from '../../database/db';
import { isDateString, nowIso, round1, todayInClinic, withTransaction } from '../../database/db';
import { AppError } from '../../shared/errors';
import { actorFrom, notifyUser, writeAudit } from '../../shared/domain';
import { DB_TOKEN } from '../../shared/tokens';
import type { AuthContext } from '../../shared/types';
import { Validator, requireBody } from '../../shared/validation';

function bmiOf(weightKg: number | null, heightCm: number | null): number | null {
  if (!weightKg || !heightCm) return null;
  const metres = heightCm / 100;
  return round1(weightKg / (metres * metres));
}

function mapIntake(row: any): any {
  return {
    id: row.id,
    appointmentId: row.appointment_id,
    patientId: row.patient_id,
    patientName: row.patient_name ?? null,
    appointmentDate: row.appointment_date ?? null,
    slotTime: row.slot_time ?? null,
    tokenNo: row.token_no === undefined ? null : row.token_no,
    recordedById: row.recorded_by ?? null,
    recordedByName: row.recorded_by_name ?? null,
    recordedAt: row.recorded_at,
    updatedAt: row.updated_at,
    weightKg: row.weight_kg ?? null,
    heightCm: row.height_cm ?? null,
    bmi: bmiOf(row.weight_kg ?? null, row.height_cm ?? null),
    bpSystolic: row.bp_systolic ?? null,
    bpDiastolic: row.bp_diastolic ?? null,
    pulse: row.pulse ?? null,
    temperatureC: row.temperature_c ?? null,
    spo2: row.spo2 ?? null,
    bloodSugarMgDl: row.blood_sugar_mg_dl ?? null,
    notes: row.notes ?? '',
  };
}

const INTAKE_SELECT = `
  SELECT i.*, a.appointment_date, a.slot_time, a.token_no, a.doctor_id,
         p.full_name AS patient_name, u.full_name AS recorded_by_name
  FROM intake_vitals i
  JOIN appointments a ON a.id = i.appointment_id
  JOIN patients p ON p.id = i.patient_id
  LEFT JOIN users u ON u.id = i.recorded_by
`;

@Injectable()
export class IntakeService {
  constructor(@Inject(DB_TOKEN) private readonly db: Db) {}

  private getByAppointmentId(appointmentId: string, clinicId: string): any | undefined {
    return this.db
      .prepare(`${INTAKE_SELECT} WHERE i.appointment_id = ? AND i.clinic_id = ?`)
      .get(appointmentId, clinicId) as any | undefined;
  }

  list(auth: AuthContext, rawDate?: string) {
    let date = todayInClinic();
    if (rawDate !== undefined) {
      if (typeof rawDate !== 'string' || !isDateString(rawDate)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Use date=YYYY-MM-DD.', [
          { field: 'date', message: 'Enter a valid date.' },
        ]);
      }
      date = rawDate;
    }
    const rows = this.db
      .prepare(
        `${INTAKE_SELECT}
         WHERE i.clinic_id = ? AND a.appointment_date = ?
         ORDER BY a.slot_time, a.token_no`,
      )
      .all(auth.user.clinicId, date) as any[];
    return { date, items: rows.map(mapIntake) };
  }

  get(auth: AuthContext, appointmentId: string) {
    const appointment = this.db
      .prepare('SELECT id FROM appointments WHERE id = ? AND clinic_id = ?')
      .get(appointmentId, auth.user.clinicId);
    if (!appointment) throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment not found.');
    const row = this.getByAppointmentId(appointmentId, auth.user.clinicId);
    return { record: row ? mapIntake(row) : null };
  }

  record(auth: AuthContext, appointmentId: string, rawBody: unknown) {
    const appointment = this.db
      .prepare('SELECT * FROM appointments WHERE id = ? AND clinic_id = ?')
      .get(appointmentId, auth.user.clinicId) as any;
    if (!appointment) throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment not found.');
    if (appointment.status === 'cancelled') {
      throw new AppError(409, 'INVALID_STATE', 'Cancelled appointments cannot receive intakes.');
    }
    if (appointment.status === 'completed') {
      throw new AppError(409, 'VISIT_LOCKED', 'This appointment is complete and read-only.');
    }
    const body = requireBody(rawBody);
    const v = new Validator();
    const numberOrNull = (
      field: string,
      opts: { min: number; max: number; integer?: boolean },
    ): number | null => {
      const raw = body[field];
      if (raw === undefined || raw === null || raw === '') return null;
      return v.num(raw, field, opts);
    };
    const weightKg = numberOrNull('weightKg', { min: 0.5, max: 400 });
    const heightCm = numberOrNull('heightCm', { min: 20, max: 250 });
    const bpSystolic = numberOrNull('bpSystolic', { min: 50, max: 300, integer: true });
    const bpDiastolic = numberOrNull('bpDiastolic', { min: 30, max: 200, integer: true });
    const pulse = numberOrNull('pulse', { min: 20, max: 250, integer: true });
    const temperatureC = numberOrNull('temperatureC', { min: 30, max: 45 });
    const spo2 = numberOrNull('spo2', { min: 50, max: 100, integer: true });
    const bloodSugarMgDl = numberOrNull('bloodSugarMgDl', { min: 20, max: 800 });
    const notes = v.str(body.notes, 'notes', { optional: true, max: 2000, defaultValue: '' });
    if ((bpSystolic === null) !== (bpDiastolic === null)) {
      v.issue('bpDiastolic', 'Enter both systolic and diastolic blood pressure.');
    }
    if (
      weightKg === null &&
      heightCm === null &&
      bpSystolic === null &&
      bpDiastolic === null &&
      pulse === null &&
      temperatureC === null &&
      spo2 === null &&
      bloodSugarMgDl === null &&
      !notes
    ) {
      v.issue('weightKg', 'Record at least one vital or note.');
    }
    v.assert();
    const at = nowIso();
    const existing = this.db
      .prepare('SELECT id FROM intake_vitals WHERE appointment_id = ?')
      .get(appointmentId) as { id?: string } | undefined;
    withTransaction(this.db, () => {
      if (existing?.id) {
        this.db
          .prepare(
            `UPDATE intake_vitals SET
               recorded_by = ?, updated_at = ?, weight_kg = ?, height_cm = ?,
               bp_systolic = ?, bp_diastolic = ?, pulse = ?, temperature_c = ?,
               spo2 = ?, blood_sugar_mg_dl = ?, notes = ?
             WHERE id = ?`,
          )
          .run(
            auth.user.id, at, weightKg, heightCm, bpSystolic, bpDiastolic, pulse,
            temperatureC, spo2, bloodSugarMgDl, notes, existing.id,
          );
        writeAudit(this.db, actorFrom(auth), 'intake.updated', 'intake', existing.id, {
          appointmentId,
          hasSugar: bloodSugarMgDl !== null,
        });
      } else {
        const id = randomUUID();
        this.db
          .prepare(
            `INSERT INTO intake_vitals
               (id, clinic_id, appointment_id, patient_id, recorded_by, recorded_at, updated_at,
                weight_kg, height_cm, bp_systolic, bp_diastolic, pulse, temperature_c, spo2,
                blood_sugar_mg_dl, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            id, auth.user.clinicId, appointmentId, appointment.patient_id, auth.user.id, at, at,
            weightKg, heightCm, bpSystolic, bpDiastolic, pulse, temperatureC, spo2,
            bloodSugarMgDl, notes,
          );
        writeAudit(this.db, actorFrom(auth), 'intake.recorded', 'intake', id, {
          appointmentId,
          hasSugar: bloodSugarMgDl !== null,
        });
        notifyUser(this.db, auth.user.clinicId, appointment.doctor_id, {
          title: 'Pre-consult vitals ready',
          body: `${appointment.patient_id ? 'Vitals' : 'Intake'} recorded for token ${appointment.token_no}. Open the consultation to review.`,
          kind: 'appointment',
          link: `/doctor/consult/${appointmentId}`,
        });
      }
    });
    const row = this.getByAppointmentId(appointmentId, auth.user.clinicId);
    return { record: mapIntake(row) };
  }
}
