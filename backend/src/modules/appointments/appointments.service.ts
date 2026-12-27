import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Db } from '../../database/db';
import { isDateString, nowIso, todayInClinic, withTransaction } from '../../database/db';
import { AppError } from '../../shared/errors';
import { DB_TOKEN } from '../../shared/tokens';
import type { AuthContext } from '../../shared/types';
import { Validator, isSlot, requireBody } from '../../shared/validation';
import {
  actorFrom,
  getVisitFull,
  mapAppointment,
  notifyPermission,
  writeAudit,
} from '../../shared/domain';

@Injectable()
export class AppointmentsService {
  constructor(@Inject(DB_TOKEN) private readonly db: Db) {}

  receptionOverview(auth: AuthContext, rawDate?: string) {
    const user = auth.user;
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
        'SELECT * FROM appointments WHERE clinic_id = ? AND appointment_date = ? ORDER BY slot_time, token_no',
      )
      .all(user.clinicId, date) as any[];
    const appointments = rows.map((row) => mapAppointment(this.db, row, false));
    const count = (status: string) => rows.filter((r) => r.status === status).length;
    const stats = {
      total: rows.length,
      booked: count('booked'),
      checkedIn: count('checked_in'),
      inConsult: count('in_consult'),
      completed: count('completed'),
      cancelled: count('cancelled'),
    };
    const doctorRows = this.db
      .prepare(
        `SELECT u.id, u.full_name, u.title, u.specialization,
           (SELECT COUNT(*) FROM appointments a
             WHERE a.doctor_id = u.id AND a.appointment_date = ? AND a.status != 'cancelled') AS today_count
         FROM users u
         WHERE u.clinic_id = ? AND u.role = 'doctor' AND u.is_active = 1
         ORDER BY u.rowid`,
      )
      .all(date, user.clinicId) as any[];
    const doctors = doctorRows.map((d) => ({
      id: d.id,
      fullName: d.full_name,
      title: d.title ?? null,
      specialization: d.specialization ?? null,
      todayCount: d.today_count,
    }));
    return { date, stats, appointments, doctors };
  }

  book(auth: AuthContext, rawBody: unknown) {
    const user = auth.user;
    const body = requireBody(rawBody);
    const today = todayInClinic();
    const v = new Validator();
    const patientId = v.str(body.patientId, 'patientId', { max: 100 });
    const doctorId = v.str(body.doctorId, 'doctorId', { max: 100 });
    const date = v.date(body.date, 'date', { minDate: today });
    const slot = typeof body.slot === 'string' && isSlot(body.slot) ? body.slot : null;
    if (!slot) {
      v.issue('slot', 'Choose a valid 15-minute slot between 08:00 and 20:00.');
    }
    const type =
      v.oneOf(body.type, 'type', ['opd', 'followup', 'daycare'] as const, {
        optional: true,
        defaultValue: 'opd',
      }) ?? 'opd';
    const reason = v.str(body.reason, 'reason', { optional: true, max: 300, defaultValue: '' });
    const checkIn = body.checkIn === undefined ? false : v.bool(body.checkIn, 'checkIn');
    v.assert();

    const appointmentId = randomUUID();
    let tokenNo = 0;
    withTransaction(this.db, () => {
      const patient = this.db
        .prepare('SELECT id, full_name FROM patients WHERE id = ? AND clinic_id = ?')
        .get(patientId, user.clinicId) as any;
      if (!patient) throw new AppError(404, 'PATIENT_NOT_FOUND', 'Patient not found.');
      const doctor = this.db
        .prepare(
          "SELECT id, full_name, is_active FROM users WHERE id = ? AND clinic_id = ? AND role = 'doctor'",
        )
        .get(doctorId, user.clinicId) as any;
      if (!doctor) throw new AppError(404, 'DOCTOR_NOT_FOUND', 'Doctor not found.');
      if (doctor.is_active !== 1) {
        throw new AppError(400, 'DOCTOR_INACTIVE', 'That doctor is not currently accepting appointments.');
      }

      const clash = this.db
        .prepare(
          "SELECT id FROM appointments WHERE doctor_id = ? AND appointment_date = ? AND slot_time = ? AND status != 'cancelled' LIMIT 1",
        )
        .get(doctorId, date, slot) as any;
      if (clash) {
        throw new AppError(409, 'SLOT_TAKEN', 'That slot was just taken. Please choose another time.');
      }
      const next = this.db
        .prepare(
          'SELECT COALESCE(MAX(token_no), 0) + 1 AS n FROM appointments WHERE doctor_id = ? AND appointment_date = ?',
        )
        .get(doctorId, date) as { n: number };
      tokenNo = next.n;
      const at = nowIso();
      const status = checkIn ? 'checked_in' : 'booked';
      this.db
        .prepare(
          `INSERT INTO appointments
             (id, clinic_id, patient_id, doctor_id, appointment_date, slot_time, appointment_type,
              token_no, status, reason, created_by, created_at, checked_in_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          appointmentId,
          user.clinicId,
          patientId,
          doctorId,
          date,
          slot,
          type,
          tokenNo,
          status,
          reason || null,
          user.id,
          at,
          checkIn ? at : null,
        );

      if (type === 'daycare') {
        this.db
          .prepare(
            `INSERT INTO daycare_sessions
               (id, clinic_id, appointment_id, patient_id, doctor_id, session_date, scheduled_time,
                planned_procedure, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?)`,
          )
          .run(
            randomUUID(),
            user.clinicId,
            appointmentId,
            patientId,
            doctorId,
            date,
            slot,
            reason || 'Day care',
            at,
            at,
          );
        notifyPermission(
          this.db,
          user.clinicId,
          'care.manage',
          {
            title: `New day-care booking · ${patient.full_name}`,
            body: `${doctor.full_name} · ${date} at ${slot}. ${reason || 'Day care'}`,
            kind: 'care',
            link: '/nurse',
          },
          { excludeUserId: user.id },
        );
      }
      writeAudit(this.db, actorFrom(auth), 'appointment.created', 'appointment', appointmentId, {
        tokenNo,
        type,
        date,
        slot,
        checkIn,
        doctorId,
      });
    });

    const row = this.db.prepare('SELECT * FROM appointments WHERE id = ?').get(appointmentId) as any;
    return { appointment: mapAppointment(this.db, row, false) };
  }

  checkIn(auth: AuthContext, appointmentId: string) {
    const user = auth.user;
    const row = this.db
      .prepare('SELECT * FROM appointments WHERE id = ? AND clinic_id = ?')
      .get(appointmentId, user.clinicId) as any;
    if (!row) throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment not found.');
    if (row.status !== 'booked') {
      throw new AppError(409, 'INVALID_STATE', 'Only a booked appointment can be checked in.');
    }
    withTransaction(this.db, () => {
      this.db
        .prepare("UPDATE appointments SET status = 'checked_in', checked_in_at = ? WHERE id = ?")
        .run(nowIso(), row.id);
      writeAudit(this.db, actorFrom(auth), 'appointment.checked_in', 'appointment', row.id, {
        tokenNo: row.token_no,
      });
    });
    const updated = this.db.prepare('SELECT * FROM appointments WHERE id = ?').get(row.id) as any;
    return { appointment: mapAppointment(this.db, updated, false) };
  }

  cancel(auth: AuthContext, appointmentId: string, rawBody: unknown) {
    const user = auth.user;
    const body = rawBody && typeof rawBody === 'object' ? (rawBody as any) : {};
    const row = this.db
      .prepare('SELECT * FROM appointments WHERE id = ? AND clinic_id = ?')
      .get(appointmentId, user.clinicId) as any;
    if (!row) throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment not found.');
    if (!['booked', 'checked_in'].includes(row.status)) {
      throw new AppError(
        409,
        'INVALID_STATE',
        'This appointment can no longer be cancelled because the consultation has started.',
      );
    }
    withTransaction(this.db, () => {
      const at = nowIso();
      this.db
        .prepare("UPDATE appointments SET status = 'cancelled', cancelled_at = ? WHERE id = ?")
        .run(at, row.id);
      this.db
        .prepare(
          "UPDATE daycare_sessions SET status = 'cancelled', updated_at = ? WHERE appointment_id = ? AND status IN ('scheduled','in_progress')",
        )
        .run(at, row.id);
      writeAudit(this.db, actorFrom(auth), 'appointment.cancelled', 'appointment', row.id, {
        tokenNo: row.token_no,
        reason: typeof body.reason === 'string' ? body.reason.slice(0, 200) : '',
      });
    });
    const updated = this.db.prepare('SELECT * FROM appointments WHERE id = ?').get(row.id) as any;
    return { appointment: mapAppointment(this.db, updated, false) };
  }

  startConsult(auth: AuthContext, appointmentId: string) {
    const user = auth.user;
    const appointment = this.db
      .prepare('SELECT * FROM appointments WHERE id = ? AND clinic_id = ?')
      .get(appointmentId, user.clinicId) as any;
    if (!appointment) throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment not found.');
    if (appointment.doctor_id !== user.id) {
      throw new AppError(403, 'FORBIDDEN', 'This appointment is assigned to another doctor.');
    }
    if (!['checked_in', 'in_consult'].includes(appointment.status)) {
      const message =
        appointment.status === 'booked'
          ? 'Check the patient in at reception before starting the consultation.'
          : 'This appointment can no longer be started.';
      throw new AppError(409, 'INVALID_STATE', message, { status: appointment.status });
    }

    let visitId = '';
    withTransaction(this.db, () => {
      const visit = this.db
        .prepare('SELECT * FROM visits WHERE appointment_id = ?')
        .get(appointment.id) as any;
      const at = nowIso();
      if (!visit) {
        visitId = randomUUID();
        this.db
          .prepare(
            `INSERT INTO visits
               (id, clinic_id, appointment_id, patient_id, doctor_id, visit_date, status,
                chief_complaint, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?)`,
          )
          .run(
            visitId,
            user.clinicId,
            appointment.id,
            appointment.patient_id,
            user.id,
            appointment.appointment_date,
            appointment.reason ?? '',
            at,
            at,
          );
        writeAudit(this.db, actorFrom(auth), 'visit.started', 'visit', visitId, {
          appointmentId: appointment.id,
          tokenNo: appointment.token_no,
        });
      } else {
        visitId = visit.id;
      }
      if (appointment.status !== 'in_consult') {
        this.db
          .prepare(
            "UPDATE appointments SET status = 'in_consult', started_at = COALESCE(started_at, ?) WHERE id = ?",
          )
          .run(at, appointment.id);
      }
    });

    return { visit: getVisitFull(this.db, visitId, { includePrevious: true }) };
  }
}
