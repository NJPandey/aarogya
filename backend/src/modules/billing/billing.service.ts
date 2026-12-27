import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Db } from '../../database/db';
import { nowIso, withTransaction } from '../../database/db';
import { AppError } from '../../shared/errors';
import { actorFrom, writeAudit } from '../../shared/domain';
import { DB_TOKEN } from '../../shared/tokens';
import type { AuthContext } from '../../shared/types';
import { Validator, requireBody } from '../../shared/validation';

const CATEGORIES = ['consultation', 'lab', 'pharmacy', 'daycare', 'procedure', 'other'] as const;
const METHODS = ['cash', 'upi', 'card', 'bank', 'other'] as const;

const RECEIPT_SELECT = `
  SELECT r.*, p.full_name AS patient_name, p.code AS patient_code,
         u.full_name AS issued_by_name
  FROM payment_receipts r
  JOIN patients p ON p.id = r.patient_id
  LEFT JOIN users u ON u.id = r.issued_by
`;

function mapReceipt(row: any): any {
  return {
    id: row.id,
    receiptNo: row.receipt_no,
    patientId: row.patient_id,
    patientName: row.patient_name ?? '',
    patientCode: row.patient_code ?? '',
    visitId: row.visit_id ?? null,
    amountInr: Number(row.amount_inr),
    category: row.category,
    method: row.method,
    notes: row.notes ?? '',
    issuedById: row.issued_by ?? null,
    issuedByName: row.issued_by_name ?? null,
    issuedAt: row.issued_at,
  };
}

@Injectable()
export class BillingService {
  constructor(@Inject(DB_TOKEN) private readonly db: Db) {}

  list(auth: AuthContext, rawPatientId?: string) {
    const patientId = typeof rawPatientId === 'string' && rawPatientId ? rawPatientId : null;
    const rows = patientId
      ? (this.db
          .prepare(`${RECEIPT_SELECT} WHERE r.clinic_id = ? AND r.patient_id = ? ORDER BY r.issued_at DESC, r.rowid DESC`)
          .all(auth.user.clinicId, patientId) as any[])
      : (this.db
          .prepare(`${RECEIPT_SELECT} WHERE r.clinic_id = ? ORDER BY r.issued_at DESC, r.rowid DESC LIMIT 500`)
          .all(auth.user.clinicId) as any[]);
    const items = rows.map(mapReceipt);
    return {
      items,
      totalAmountInr: items.reduce((sum, receipt) => sum + receipt.amountInr, 0),
    };
  }

  get(auth: AuthContext, id: string) {
    const row = this.db
      .prepare(`${RECEIPT_SELECT} WHERE r.id = ? AND r.clinic_id = ?`)
      .get(id, auth.user.clinicId) as any;
    if (!row) throw new AppError(404, 'RECEIPT_NOT_FOUND', 'Receipt not found.');
    return { receipt: mapReceipt(row) };
  }

  create(auth: AuthContext, rawBody: unknown) {
    const body = requireBody(rawBody);
    const v = new Validator();
    const patientId = v.str(body.patientId, 'patientId', { max: 100 });
    const visitId = v.str(body.visitId, 'visitId', { optional: true, max: 100, defaultValue: '' });
    const amountInr = v.num(body.amountInr, 'amountInr', { integer: true, min: 1, max: 10_000_000 });
    const category = v.oneOf(body.category, 'category', CATEGORIES);
    const method = v.oneOf(body.method, 'method', METHODS);
    const notes = v.str(body.notes, 'notes', { optional: true, max: 500, defaultValue: '' });
    if (patientId) {
      const patient = this.db
        .prepare('SELECT id FROM patients WHERE id = ? AND clinic_id = ?')
        .get(patientId, auth.user.clinicId);
      if (!patient) v.issue('patientId', 'Patient not found in this clinic.');
    }
    if (visitId) {
      const visit = this.db
        .prepare('SELECT patient_id FROM visits WHERE id = ? AND clinic_id = ?')
        .get(visitId, auth.user.clinicId) as { patient_id?: string } | undefined;
      if (!visit || visit.patient_id !== patientId) v.issue('visitId', 'Visit must belong to this patient.');
    }
    v.assert();
    const id = randomUUID();
    const at = nowIso();
    withTransaction(this.db, () => {
      const last = this.db
        .prepare(
          `SELECT receipt_no FROM payment_receipts
           WHERE clinic_id = ? ORDER BY CAST(substr(receipt_no, 3) AS INTEGER) DESC LIMIT 1`,
        )
        .get(auth.user.clinicId) as { receipt_no?: string } | undefined;
      const next = last?.receipt_no ? Number(last.receipt_no.slice(2)) + 1 : 1;
      const receiptNo = `R-${String(next).padStart(5, '0')}`;
      this.db
        .prepare(
          `INSERT INTO payment_receipts
             (id, clinic_id, patient_id, visit_id, receipt_no, amount_inr, category, method,
              notes, issued_by, issued_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id, auth.user.clinicId, patientId, visitId || null, receiptNo, amountInr!, category,
          method, notes, auth.user.id, at,
        );
      writeAudit(this.db, actorFrom(auth), 'receipt.issued', 'receipt', id, {
        receiptNo,
        patientId,
        amountInr,
        category,
        method,
      });
    });
    const row = this.db
      .prepare(`${RECEIPT_SELECT} WHERE r.id = ? AND r.clinic_id = ?`)
      .get(id, auth.user.clinicId) as any;
    return { receipt: mapReceipt(row) };
  }
}
