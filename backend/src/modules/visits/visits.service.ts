import { Inject, Injectable } from '@nestjs/common';
import type { Db } from '../../database/db';
import { nowIso, withTransaction } from '../../database/db';
import { AppError } from '../../shared/errors';
import { DB_TOKEN } from '../../shared/tokens';
import { hasPermission } from '../../shared/permissions';
import type { AuthContext } from '../../shared/types';
import {
  actorFrom,
  getVisitFull,
  notifyPermission,
  writeAudit,
} from '../../shared/domain';
import { applyVisitPayload, parseDraftPayload } from '../../shared/visit-payload';

/**
 * Narrow finalized-prescription view for a reader with `visits.read` but no
 * clinical-chart permission (for example, the pharmacist dispensing lane).
 *
 * Deliberately omits history/examination/clinical notes, vitals, chief
 * complaint, severity, lab orders/results, diagnosis notes, previous visit,
 * appointment reason and contact/emergency/condition details. The printable
 * prescription only needs identity, allergy alerts, diagnoses, medicines and
 * patient instructions.
 */
function prescriptionProjection(visit: any): any {
  const patient = visit.patient ?? {};
  const appointment = visit.appointment ?? {};
  return {
    id: visit.id,
    appointmentId: visit.appointmentId,
    patientId: visit.patientId,
    doctorId: visit.doctorId,
    doctorName: visit.doctorName,
    visitDate: visit.visitDate,
    status: visit.status,
    diagnoses: (visit.diagnoses ?? []).map((diagnosis: any) => ({
      id: diagnosis.id,
      code: diagnosis.code,
      name: diagnosis.name,
      type: diagnosis.type,
    })),
    medicines: visit.medicines ?? [],
    planItems: visit.planItems ?? [],
    followUpDate: visit.followUpDate ?? null,
    referredTo: visit.referredTo ?? '',
    createdAt: visit.createdAt,
    updatedAt: visit.updatedAt,
    finalizedAt: visit.finalizedAt,
    finalizedBy: visit.finalizedBy,
    appointment: {
      id: appointment.id,
      tokenNo: appointment.tokenNo,
      slotTime: appointment.slotTime,
      appointmentType: appointment.appointmentType,
      status: appointment.status,
      date: appointment.date,
    },
    patient: {
      id: patient.id,
      code: patient.code,
      fullName: patient.fullName,
      gender: patient.gender,
      age: patient.age,
      bloodGroup: patient.bloodGroup ?? null,
      allergies: patient.allergies ?? [],
    },
    clinic: visit.clinic,
    doctor: visit.doctor,
  };
}

@Injectable()
export class VisitsService {
  constructor(@Inject(DB_TOKEN) private readonly db: Db) {}

  private findVisit(visitId: string, clinicId: string): any {
    const visit = this.db
      .prepare('SELECT * FROM visits WHERE id = ? AND clinic_id = ?')
      .get(visitId, clinicId) as any;
    if (!visit) throw new AppError(404, 'VISIT_NOT_FOUND', 'Visit not found.');
    return visit;
  }

  get(auth: AuthContext, visitId: string) {
    const visit = this.findVisit(visitId, auth.user.clinicId);
    if (!hasPermission(auth.user, 'visits.write') && visit.status !== 'finalized') {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Only finalized clinical records are available to your role.',
      );
    }
    const full = getVisitFull(this.db, visit.id, {
      includePrevious: hasPermission(auth.user, 'visits.write'),
    });
    // Pharmacists (and any custom role with visits.read but no clinical-chart
    // permission) get only the prescription-safe projection, never VisitFull.
    const view = hasPermission(auth.user, 'patients.clinical.read')
      ? full
      : prescriptionProjection(full);
    return { visit: view };
  }

  saveDraft(auth: AuthContext, visitId: string, rawBody: unknown) {
    const visit = this.findVisit(visitId, auth.user.clinicId);
    if (visit.doctor_id !== auth.user.id) {
      throw new AppError(403, 'FORBIDDEN', 'Only the treating doctor can edit this consultation.');
    }
    if (visit.status === 'finalized') {
      throw new AppError(409, 'VISIT_LOCKED', 'This visit is finalized and cannot be changed.');
    }
    const payload = parseDraftPayload(rawBody, visit.visit_date);
    withTransaction(this.db, () => applyVisitPayload(this.db, visit.id, payload));
    return {
      visit: getVisitFull(this.db, visit.id, { includePrevious: true }),
      savedAt: nowIso(),
    };
  }

  finalize(auth: AuthContext, visitId: string, rawBody: unknown) {
    const visit = this.findVisit(visitId, auth.user.clinicId);
    if (visit.doctor_id !== auth.user.id) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Only the treating doctor can finalize this consultation.',
      );
    }
    if (visit.status === 'finalized') {
      throw new AppError(409, 'VISIT_LOCKED', 'This visit is already finalized.');
    }
    const payload = parseDraftPayload(rawBody, visit.visit_date, { finalize: true });
    const patient = this.db
      .prepare('SELECT full_name FROM patients WHERE id = ?')
      .get(visit.patient_id) as any;
    const appointment = this.db
      .prepare('SELECT id, token_no, appointment_type FROM appointments WHERE id = ?')
      .get(visit.appointment_id) as any;
    const doctor = this.db
      .prepare('SELECT full_name FROM users WHERE id = ?')
      .get(auth.user.id) as any;
    const at = nowIso();

    withTransaction(this.db, () => {
      applyVisitPayload(this.db, visit.id, payload);
      this.db
        .prepare(
          "UPDATE visits SET status = 'finalized', finalized_at = ?, finalized_by = ?, updated_at = ? WHERE id = ?",
        )
        .run(at, auth.user.id, at, visit.id);
      this.db
        .prepare("UPDATE appointments SET status = 'completed', completed_at = ? WHERE id = ?")
        .run(at, visit.appointment_id);

      if (payload.medicines.length > 0) {
        notifyPermission(
          this.db,
          auth.user.clinicId,
          'pharmacy.dispense',
          {
            title: `New prescription · ${patient.full_name}`,
            body: `${doctor.full_name} finalized ${payload.medicines.length} medicine${
              payload.medicines.length === 1 ? '' : 's'
            } for Token ${appointment.token_no}.`,
            kind: 'pharmacy',
            link: '/pharmacy',
          },
          { excludeUserId: auth.user.id },
        );
      }
      if (payload.labOrders.length > 0) {
        const urgent = payload.labOrders.some((l) => l.priority === 'urgent');
        notifyPermission(
          this.db,
          auth.user.clinicId,
          'labs.manage',
          {
            title: `New lab order · ${patient.full_name}`,
            body: `${payload.labOrders.length} test${
              payload.labOrders.length === 1 ? '' : 's'
            } ordered by ${doctor.full_name}${urgent ? ' · urgent' : ''}.`,
            kind: 'lab',
            link: '/lab',
          },
          { excludeUserId: auth.user.id },
        );
      }
      if (appointment.appointment_type === 'daycare') {
        notifyPermission(
          this.db,
          auth.user.clinicId,
          'care.manage',
          {
            title: `Day care ready · ${patient.full_name}`,
            body: `Care plan finalized for Token ${appointment.token_no}.`,
            kind: 'care',
            link: '/nurse',
          },
          { excludeUserId: auth.user.id },
        );
      }
      writeAudit(this.db, actorFrom(auth), 'visit.finalized', 'visit', visit.id, {
        visitId: visit.id,
        diagnoses: payload.diagnoses.length,
        medicines: payload.medicines.length,
        labs: payload.labOrders.length,
      });
    });

    return { visit: getVisitFull(this.db, visit.id, { includePrevious: true }) };
  }
}
