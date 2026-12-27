import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Db } from '../../database/db';
import { nowIso, withTransaction } from '../../database/db';
import { AppError } from '../../shared/errors';
import { DB_TOKEN } from '../../shared/tokens';
import type { AuthContext } from '../../shared/types';
import { Validator, requireBody } from '../../shared/validation';
import {
  actorFrom,
  inventoryKey,
  listInventory,
  listPharmacyPrescriptions,
  writeAudit,
} from '../../shared/domain';

@Injectable()
export class PharmacyService {
  constructor(@Inject(DB_TOKEN) private readonly db: Db) {}

  prescriptions(auth: AuthContext) {
    return { items: listPharmacyPrescriptions(this.db, auth.user.clinicId) };
  }

  dispense(auth: AuthContext, visitId: string, rawBody: unknown) {
    const user = auth.user;
    const body = rawBody && typeof rawBody === 'object' ? (rawBody as any) : {};
    const v = new Validator();
    const notes = v.str(body.notes, 'notes', { optional: true, max: 500, defaultValue: '' });
    v.assert();

    const visit = this.db
      .prepare('SELECT id, status FROM visits WHERE id = ? AND clinic_id = ?')
      .get(visitId, user.clinicId) as any;
    if (!visit) throw new AppError(404, 'VISIT_NOT_FOUND', 'Prescription not found.');
    if (visit.status !== 'finalized') {
      throw new AppError(409, 'INVALID_STATE', 'Only finalized prescriptions can be dispensed.');
    }
    const items = this.db
      .prepare('SELECT * FROM prescription_items WHERE visit_id = ? ORDER BY position, rowid')
      .all(visit.id) as any[];
    if (items.length === 0) {
      throw new AppError(409, 'NOTHING_TO_DISPENSE', 'This prescription has no medicines.');
    }
    const existing = this.db
      .prepare('SELECT id FROM pharmacy_dispenses WHERE visit_id = ?')
      .get(visit.id);
    if (existing) {
      throw new AppError(409, 'ALREADY_DISPENSED', 'This prescription has already been dispensed.');
    }

    const invRows = this.db
      .prepare('SELECT * FROM medicines WHERE clinic_id = ?')
      .all(user.clinicId) as any[];
    const byKey = new Map<string, any>();
    for (const m of invRows) byKey.set(inventoryKey(m.name, m.strength, m.form), m);
    const shortages = items
      .map((item) => {
        const inv = byKey.get(inventoryKey(item.drug_name, item.strength, item.form));
        if (!inv) return null;
        if (inv.stock_qty < item.quantity) {
          return {
            drugName: item.drug_name,
            strength: item.strength,
            needed: item.quantity,
            available: inv.stock_qty,
          };
        }
        return null;
      })
      .filter(Boolean);
    if (shortages.length) {
      throw new AppError(
        409,
        'INSUFFICIENT_STOCK',
        'There is not enough stock to dispense this prescription.',
        { shortages },
      );
    }

    const at = nowIso();
    withTransaction(this.db, () => {
      const stillPending = this.db
        .prepare('SELECT id FROM pharmacy_dispenses WHERE visit_id = ?')
        .get(visit.id);
      if (stillPending) {
        throw new AppError(409, 'ALREADY_DISPENSED', 'This prescription has already been dispensed.');
      }
      for (const item of items) {
        const inv = byKey.get(inventoryKey(item.drug_name, item.strength, item.form));
        if (!inv) continue;
        const result = this.db
          .prepare(
            'UPDATE medicines SET stock_qty = stock_qty - ?, updated_at = ? WHERE id = ? AND stock_qty >= ?',
          )
          .run(item.quantity, at, inv.id, item.quantity);
        if (Number(result.changes) === 0) {
          throw new AppError(409, 'INSUFFICIENT_STOCK', 'Stock changed while dispensing. Please try again.', {
            shortages: [
              {
                drugName: item.drug_name,
                strength: item.strength,
                needed: item.quantity,
                available: inv.stock_qty,
              },
            ],
          });
        }
      }
      this.db
        .prepare(
          `INSERT INTO pharmacy_dispenses (id, visit_id, clinic_id, dispensed_by, dispensed_at, notes)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(randomUUID(), visit.id, user.clinicId, user.id, at, notes || '');
      writeAudit(this.db, actorFrom(auth), 'pharmacy.dispensed', 'visit', visit.id, {
        visitId: visit.id,
        itemCount: items.length,
      });
    });
    return { ok: true, dispensedAt: at, visitId: visit.id };
  }

  inventory(auth: AuthContext, q?: string) {
    return { items: listInventory(this.db, auth.user.clinicId, q) };
  }

  restock(auth: AuthContext, id: string, rawBody: unknown) {
    const user = auth.user;
    const body = requireBody(rawBody);
    const v = new Validator();
    const quantity = v.num(body.quantity, 'quantity', { integer: true, min: 1, max: 100000 });
    v.assert();
    const med = this.db
      .prepare('SELECT * FROM medicines WHERE id = ? AND clinic_id = ?')
      .get(id, user.clinicId) as any;
    if (!med) throw new AppError(404, 'MEDICINE_NOT_FOUND', 'Medicine not found.');
    withTransaction(this.db, () => {
      this.db
        .prepare('UPDATE medicines SET stock_qty = stock_qty + ?, updated_at = ? WHERE id = ?')
        .run(quantity as number, nowIso(), med.id);
      writeAudit(this.db, actorFrom(auth), 'inventory.restocked', 'medicine', med.id, {
        added: quantity,
        medicineName: med.name,
      });
    });
    const item = listInventory(this.db, user.clinicId).find((m: any) => m.id === med.id);
    return { item };
  }
}
