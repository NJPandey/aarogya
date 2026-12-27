import { Inject, Injectable } from '@nestjs/common';
import type { Db } from '../../database/db';
import { isDateString, nowIso, todayInClinic, withTransaction } from '../../database/db';
import { AppError } from '../../shared/errors';
import { DB_TOKEN } from '../../shared/tokens';
import type { AuthContext } from '../../shared/types';
import { Validator } from '../../shared/validation';
import { actorFrom, listDaycareSessions, writeAudit } from '../../shared/domain';

const has = (obj: Record<string, any>, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== undefined;

@Injectable()
export class CareService {
  constructor(@Inject(DB_TOKEN) private readonly db: Db) {}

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
    return {
      date,
      items: listDaycareSessions(this.db, {
        clinicId: auth.user.clinicId,
        date,
        includeClinical: true,
      }),
    };
  }

  update(auth: AuthContext, sessionId: string, rawBody: unknown) {
    const user = auth.user;
    const body =
      rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody)
        ? (rawBody as Record<string, any>)
        : {};
    const session = this.db
      .prepare(
        `SELECT ds.* FROM daycare_sessions ds
         JOIN appointments a ON a.id = ds.appointment_id
         WHERE ds.id = ? AND ds.clinic_id = ?`,
      )
      .get(sessionId, user.clinicId) as any;
    if (!session) throw new AppError(404, 'SESSION_NOT_FOUND', 'Day-care session not found.');
    if (session.status === 'cancelled') {
      throw new AppError(409, 'INVALID_STATE', 'This day-care session has been cancelled.');
    }
    if (session.status === 'completed') {
      throw new AppError(409, 'SESSION_LOCKED', 'This day-care session is complete and read-only.');
    }

    const v = new Validator();
    const next = {
      bpSystolic: (session.bp_systolic ?? null) as number | null,
      bpDiastolic: (session.bp_diastolic ?? null) as number | null,
      pulse: (session.pulse ?? null) as number | null,
      temperatureC: (session.temperature_c ?? null) as number | null,
      spo2: (session.spo2 ?? null) as number | null,
      weightKg: (session.weight_kg ?? null) as number | null,
    };
    let observationChanged = false;
    if (has(body, 'bpSystolic')) {
      next.bpSystolic = v.num(body.bpSystolic, 'bpSystolic', { integer: true, min: 50, max: 300 });
      observationChanged = true;
    }
    if (has(body, 'bpDiastolic')) {
      next.bpDiastolic = v.num(body.bpDiastolic, 'bpDiastolic', { integer: true, min: 30, max: 200 });
      observationChanged = true;
    }
    if ((next.bpSystolic === null) !== (next.bpDiastolic === null)) {
      v.issue('bpDiastolic', 'Enter both systolic and diastolic blood pressure.');
    }
    if (has(body, 'pulse')) {
      next.pulse = v.num(body.pulse, 'pulse', { integer: true, min: 20, max: 250 });
      observationChanged = true;
    }
    if (has(body, 'temperatureC')) {
      next.temperatureC = v.num(body.temperatureC, 'temperatureC', { min: 30, max: 45 });
      observationChanged = true;
    }
    if (has(body, 'spo2')) {
      next.spo2 = v.num(body.spo2, 'spo2', { integer: true, min: 50, max: 100 });
      observationChanged = true;
    }
    if (has(body, 'weightKg')) {
      next.weightKg = v.num(body.weightKg, 'weightKg', { min: 0.5, max: 400 });
      observationChanged = true;
    }
    let notes = session.notes ?? '';
    if (has(body, 'notes')) {
      notes = v.str(body.notes, 'notes', { optional: true, max: 3000, defaultValue: '' });
      observationChanged = true;
    }
    const targetStatus = has(body, 'status')
      ? v.oneOf(body.status, 'status', ['in_progress', 'completed'] as const)
      : null;

    let statusChanged = false;
    let transitionMessage: string | null = null;
    if (targetStatus) {
      const valid =
        (session.status === 'scheduled' && targetStatus === 'in_progress') ||
        (session.status === 'in_progress' && targetStatus === 'completed');
      if (!valid) {
        transitionMessage =
          session.status === 'scheduled' && targetStatus === 'completed'
            ? 'Start care before marking this session complete.'
            : `A ${session.status.replace('_', ' ')} session cannot move to ${targetStatus.replace('_', ' ')}.`;
      } else {
        statusChanged = true;
      }
    }
    v.assert();
    if (transitionMessage) {
      throw new AppError(409, 'INVALID_TRANSITION', transitionMessage, {
        current: session.status,
        requested: targetStatus,
      });
    }

    const at = nowIso();
    const nextStatus = statusChanged ? (targetStatus as string) : session.status;
    const startedAt =
      nextStatus === 'in_progress' || nextStatus === 'completed'
        ? session.started_at ?? at
        : session.started_at;
    const completedAt = nextStatus === 'completed' ? at : session.completed_at;
    withTransaction(this.db, () => {
      this.db
        .prepare(
          `UPDATE daycare_sessions SET
             bp_systolic = ?, bp_diastolic = ?, pulse = ?, temperature_c = ?, spo2 = ?, weight_kg = ?,
             notes = ?, status = ?, started_at = ?, completed_at = ?,
             recorded_by = ?, recorded_at = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          next.bpSystolic,
          next.bpDiastolic,
          next.pulse,
          next.temperatureC,
          next.spo2,
          next.weightKg,
          notes,
          nextStatus,
          startedAt,
          completedAt,
          observationChanged ? user.id : session.recorded_by,
          observationChanged ? at : session.recorded_at,
          at,
          session.id,
        );
      if (statusChanged) {
        writeAudit(this.db, actorFrom(auth), 'daycare.updated', 'daycare_session', session.id, {
          from: session.status,
          to: nextStatus,
        });
      }
      if (observationChanged) {
        writeAudit(this.db, actorFrom(auth), 'daycare.observed', 'daycare_session', session.id, {
          hasNotes: notes.length > 0,
        });
      }
    });

    const updated = listDaycareSessions(this.db, {
      clinicId: user.clinicId,
      date: session.session_date,
      patientId: session.patient_id,
      includeClinical: true,
    }).find((s) => s.id === session.id);
    return { session: updated };
  }
}
