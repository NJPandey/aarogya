import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Db } from '../../database/db';
import { ageFromDob, nowIso, todayInClinic, withTransaction } from '../../database/db';
import { AppError } from '../../shared/errors';
import { DB_TOKEN } from '../../shared/tokens';
import { hasPermission } from '../../shared/permissions';
import type { AuthContext } from '../../shared/types';
import { Validator, requireBody } from '../../shared/validation';
import {
  actorFrom,
  getPatientDetail,
  listPatients,
  mapPatientBase,
  patientAllergies,
  patientConditions,
  writeAudit,
} from '../../shared/domain';

@Injectable()
export class PatientsService {
  constructor(@Inject(DB_TOKEN) private readonly db: Db) {}

  list(auth: AuthContext, q: string | undefined) {
    const user = auth.user;
    const includeClinical = hasPermission(user, 'patients.clinical.read');
    return { items: listPatients(this.db, user.clinicId, q, includeClinical) };
  }

  search(auth: AuthContext, rawQ: string | undefined) {
    const user = auth.user;
    const q = (rawQ ?? '').trim().slice(0, 80);
    if (!q) return { patients: [] };
    const includeClinical = hasPermission(user, 'patients.clinical.read');
    return {
      patients: listPatients(this.db, user.clinicId, q, includeClinical).slice(0, 5),
    };
  }

  get(auth: AuthContext, id: string) {
    return getPatientDetail(this.db, id, auth.user);
  }

  create(auth: AuthContext, rawBody: unknown) {
    const user = auth.user;
    const body = requireBody(rawBody);
    const today = todayInClinic();
    const v = new Validator();

    const fullName = v.str(body.fullName, 'fullName', { min: 2, max: 120 });
    const phone = v.phone(body.phone, 'phone');
    const gender = v.oneOf(body.gender, 'gender', ['female', 'male', 'other'] as const);
    const dob = v.date(body.dateOfBirth, 'dateOfBirth');
    if (dob) {
      if (dob > today) v.issue('dateOfBirth', 'Date of birth cannot be in the future.');
      else if (ageFromDob(dob, today) > 120) v.issue('dateOfBirth', 'Please check the date of birth.');
    }
    const bloodGroup = v.str(body.bloodGroup, 'bloodGroup', {
      optional: true,
      max: 8,
      defaultValue: '',
    });
    const address = v.str(body.address, 'address', { optional: true, max: 500, defaultValue: '' });
    const city = v.str(body.city, 'city', { optional: true, max: 100, defaultValue: '' });
    const emergencyContactName = v.str(body.emergencyContactName, 'emergencyContactName', {
      optional: true,
      max: 120,
      defaultValue: '',
    });
    const emergencyContactPhone =
      body.emergencyContactPhone === undefined ||
      body.emergencyContactPhone === null ||
      body.emergencyContactPhone === ''
        ? null
        : v.phone(body.emergencyContactPhone, 'emergencyContactPhone', true);
    const force = v.bool(body.force, 'force', true);

    const rawAllergies =
      body.allergies === undefined ? [] : v.array(body.allergies, 'allergies', { max: 12 });
    const allergies: Array<{ allergen: string; reaction: string; severity: string }> = [];
    rawAllergies.forEach((item: any, i: number) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        v.issue(`allergies[${i}]`, 'Each allergy must be an object.');
        return;
      }
      const allergen = v.str(item.allergen, `allergies[${i}].allergen`, { min: 2, max: 100 });
      const reaction = v.str(item.reaction, `allergies[${i}].reaction`, {
        optional: true,
        max: 200,
        defaultValue: '',
      });
      const severity =
        v.oneOf(
          item.severity,
          `allergies[${i}].severity`,
          ['mild', 'moderate', 'severe'] as const,
          { optional: true, defaultValue: 'moderate' },
        ) ?? 'moderate';
      allergies.push({ allergen, reaction, severity });
    });

    const rawConditions =
      body.conditions === undefined ? [] : v.array(body.conditions, 'conditions', { max: 20 });
    const conditions: Array<{ name: string; sinceYear: number | null; notes: string }> = [];
    rawConditions.forEach((item: any, i: number) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        v.issue(`conditions[${i}]`, 'Each condition must be an object.');
        return;
      }
      const name = v.str(item.name, `conditions[${i}].name`, { min: 2, max: 120 });
      const sinceYear = v.num(item.sinceYear, `conditions[${i}].sinceYear`, {
        optional: true,
        integer: true,
        min: 1900,
        max: new Date().getFullYear(),
        defaultValue: null,
      });
      const notes = v.str(item.notes, `conditions[${i}].notes`, {
        optional: true,
        max: 300,
        defaultValue: '',
      });
      conditions.push({ name, sinceYear, notes });
    });
    v.assert();

    const existing = this.db
      .prepare(
        'SELECT id, code, full_name, phone, date_of_birth FROM patients WHERE clinic_id = ? AND phone = ? ORDER BY created_at LIMIT 10',
      )
      .all(user.clinicId, phone as string) as any[];
    if (existing.length && !force) {
      throw new AppError(409, 'DUPLICATE_PHONE', 'A patient with this phone number already exists.', {
        existing: existing.map((p) => ({
          id: p.id,
          code: p.code,
          fullName: p.full_name,
          phone: p.phone,
          age: ageFromDob(p.date_of_birth, today),
        })),
      });
    }

    const patientId = randomUUID();
    const at = nowIso();
    withTransaction(this.db, () => {
      const clinic = this.db
        .prepare('SELECT patient_prefix, next_patient_seq FROM clinics WHERE id = ?')
        .get(user.clinicId) as { patient_prefix: string; next_patient_seq: number };
      const seq = clinic.next_patient_seq;
      this.db
        .prepare('UPDATE clinics SET next_patient_seq = ? WHERE id = ?')
        .run(seq + 1, user.clinicId);
      const code = `${clinic.patient_prefix}-${String(seq).padStart(4, '0')}`;
      this.db
        .prepare(
          `INSERT INTO patients
             (id, clinic_id, code, full_name, phone, gender, date_of_birth, blood_group, address, city,
              emergency_contact_name, emergency_contact_phone, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          patientId,
          user.clinicId,
          code,
          fullName,
          phone,
          gender,
          dob,
          bloodGroup || null,
          address || null,
          city || null,
          emergencyContactName || null,
          emergencyContactPhone,
          user.id,
          at,
          at,
        );
      const insertAllergy = this.db.prepare(
        'INSERT INTO patient_allergies (id, patient_id, allergen, reaction, severity, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      );
      for (const a of allergies) {
        insertAllergy.run(randomUUID(), patientId, a.allergen, a.reaction || null, a.severity, at);
      }
      const insertCondition = this.db.prepare(
        'INSERT INTO patient_conditions (id, patient_id, name, since_year, notes, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      );
      for (const c of conditions) {
        insertCondition.run(randomUUID(), patientId, c.name, c.sinceYear, c.notes || null, at);
      }
      writeAudit(this.db, actorFrom(auth), 'patient.created', 'patient', patientId, {
        patientCode: code,
        source: user.role,
      });
    });

    const created = this.db.prepare('SELECT * FROM patients WHERE id = ?').get(patientId) as any;
    return {
      patient: {
        ...mapPatientBase(created, today),
        allergies: patientAllergies(this.db, patientId),
        conditions: patientConditions(this.db, patientId),
      },
    };
  }
}
