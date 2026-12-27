import { Inject, Injectable } from '@nestjs/common';
import type { Db } from '../../database/db';
import { nowIso, withTransaction } from '../../database/db';
import { AppError } from '../../shared/errors';
import { DB_TOKEN } from '../../shared/tokens';
import type { AuthContext } from '../../shared/types';
import { Validator, requireBody } from '../../shared/validation';
import {
  actorFrom,
  listLabOrders,
  notifyUser,
  writeAudit,
} from '../../shared/domain';

const LAB_STATUSES = ['ordered', 'sample_collected', 'processing', 'completed'] as const;

@Injectable()
export class LabService {
  constructor(@Inject(DB_TOKEN) private readonly db: Db) {}

  list(auth: AuthContext, rawStatus?: string) {
    let status: string | undefined;
    if (rawStatus !== undefined) {
      if (
        typeof rawStatus !== 'string' ||
        (rawStatus !== 'all' &&
          rawStatus !== 'active' &&
          !LAB_STATUSES.includes(rawStatus as any))
      ) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Unknown lab status filter.', [
          { field: 'status', message: 'Use active, all, or a known lab status.' },
        ]);
      }
      status = rawStatus;
    }
    return {
      items: listLabOrders(this.db, { clinicId: auth.user.clinicId, status }),
    };
  }

  update(auth: AuthContext, orderId: string, rawBody: unknown) {
    const user = auth.user;
    const body = requireBody(rawBody);
    const order = this.db
      .prepare('SELECT * FROM lab_orders WHERE id = ? AND clinic_id = ?')
      .get(orderId, user.clinicId) as any;
    if (!order) throw new AppError(404, 'LAB_ORDER_NOT_FOUND', 'Lab order not found.');
    if (order.status === 'completed') {
      throw new AppError(409, 'LOCKED', 'This result has been released and is now read-only.');
    }

    const v = new Validator();
    const action = v.oneOf(body.action, 'action', ['collect', 'process', 'complete'] as const) ?? 'collect';
    v.assert();
    const expected =
      action === 'collect' ? 'ordered' : action === 'process' ? 'sample_collected' : 'processing';
    if (order.status !== expected) {
      const nextStep =
        order.status === 'ordered'
          ? 'collect the sample first'
          : order.status === 'sample_collected'
            ? 'start processing first'
            : 'enter the result';
      throw new AppError(
        409,
        'INVALID_TRANSITION',
        `This order is ${order.status.replace('_', ' ')} — ${nextStep}.`,
        { current: order.status, action },
      );
    }

    const at = nowIso();
    if (action === 'complete') {
      const rv = new Validator();
      const resultValue = rv.str(body.resultValue, 'resultValue', { min: 1, max: 2000 });
      const resultFlag = rv.oneOf(body.resultFlag, 'resultFlag', [
        'normal',
        'high',
        'low',
        'critical',
      ] as const);
      const resultUnit = rv.str(body.resultUnit, 'resultUnit', {
        optional: true,
        max: 40,
        defaultValue: '',
      });
      const referenceRange = rv.str(body.referenceRange, 'referenceRange', {
        optional: true,
        max: 160,
        defaultValue: '',
      });
      const resultNotes = rv.str(body.resultNotes, 'resultNotes', {
        optional: true,
        max: 1500,
        defaultValue: '',
      });
      rv.assert();

      const patient = this.db
        .prepare('SELECT full_name FROM patients WHERE id = ?')
        .get(order.patient_id) as any;
      withTransaction(this.db, () => {
        this.db
          .prepare(
            `UPDATE lab_orders SET status = 'completed', result_value = ?, result_unit = ?, reference_range = ?,
               result_flag = ?, result_notes = ?, performed_by = ?, completed_at = ?
             WHERE id = ?`,
          )
          .run(
            resultValue,
            resultUnit || null,
            referenceRange || null,
            resultFlag,
            resultNotes || null,
            user.id,
            at,
            order.id,
          );
        notifyUser(this.db, user.clinicId, order.doctor_id, {
          title: `Lab result ready · ${patient?.full_name ?? 'Patient'}`,
          body: `${order.test_name} is ready for review.`,
          kind: 'lab',
          link: `/patients/${order.patient_id}?tab=labs`,
        });
        writeAudit(this.db, actorFrom(auth), 'lab.result_released', 'lab_order', order.id, {
          testName: order.test_name,
          flag: resultFlag,
        });
      });
    } else if (action === 'collect') {
      withTransaction(this.db, () => {
        this.db
          .prepare(
            "UPDATE lab_orders SET status = 'sample_collected', sample_collected_at = ? WHERE id = ?",
          )
          .run(at, order.id);
        writeAudit(this.db, actorFrom(auth), 'lab.sample_collected', 'lab_order', order.id, {
          testName: order.test_name,
        });
      });
    } else {
      withTransaction(this.db, () => {
        this.db
          .prepare("UPDATE lab_orders SET status = 'processing', processing_at = ? WHERE id = ?")
          .run(at, order.id);
        writeAudit(this.db, actorFrom(auth), 'lab.processing', 'lab_order', order.id, {
          testName: order.test_name,
        });
      });
    }
    const mapped = listLabOrders(this.db, {
      clinicId: user.clinicId,
      orderId: order.id,
    })[0];
    return { order: mapped };
  }
}
