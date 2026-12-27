import { Inject, Injectable } from '@nestjs/common';
import type { Db } from '../../database/db';
import { DB_TOKEN } from '../../shared/tokens';
import type { AuthContext } from '../../shared/types';
import { AppError } from '../../shared/errors';
import {
  getVisitFull,
  listLabOrders,
  mapPatientBase,
  patientAllergies,
  patientConditions,
} from '../../shared/domain';
import { BillingService } from '../billing/billing.service';

const MAX_VISITS = 50;
const MAX_LABS = 200;

@Injectable()
export class PortalService {
  constructor(
    @Inject(DB_TOKEN) private readonly db: Db,
    private readonly billing: BillingService,
  ) {}

  overview(auth: AuthContext) {
    const user = auth.user;
    if (!user.patientId) {
      throw new AppError(
        403,
        'PORTAL_NOT_LINKED',
        'This account is not linked to a patient record.',
      );
    }
    const patientRow = this.db
      .prepare('SELECT * FROM patients WHERE id = ? AND clinic_id = ?')
      .get(user.patientId, user.clinicId) as any;
    if (!patientRow) throw new AppError(404, 'PATIENT_NOT_FOUND', 'Patient record not found.');

    const visitIds = this.db
      .prepare(
        `SELECT id FROM visits
         WHERE clinic_id = ? AND patient_id = ? AND status = 'finalized'
         ORDER BY visit_date DESC, finalized_at DESC LIMIT ?`,
      )
      .all(user.clinicId, user.patientId, MAX_VISITS) as Array<{ id: string }>;
    const prescriptions = visitIds
      .map((row) => getVisitFull(this.db, row.id))
      .filter(Boolean);

    const labReports = listLabOrders(this.db, {
      clinicId: user.clinicId,
      patientId: user.patientId,
      status: 'completed',
      limit: MAX_LABS,
    });
    const receipts = this.billing.list(auth, user.patientId).items;
    const clinic = this.db
      .prepare('SELECT name, city, phone, email, address FROM clinics WHERE id = ?')
      .get(user.clinicId) as any;
    return {
      patient: {
        ...mapPatientBase(patientRow),
        allergies: patientAllergies(this.db, patientRow.id),
        conditions: patientConditions(this.db, patientRow.id),
      },
      clinic: {
        name: clinic?.name ?? '',
        city: clinic?.city ?? '',
        phone: clinic?.phone ?? '',
        email: clinic?.email ?? '',
        address: clinic?.address ?? '',
      },
      prescriptions,
      labReports,
      receipts,
      generatedAt: new Date().toISOString(),
    };
  }
}
