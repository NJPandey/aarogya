import { describe, expect, it } from 'vitest';
import {
  Validator,
  isEmail,
  isSlot,
  normalizePhone,
} from '../src/shared/validation';
import { parseDraftPayload } from '../src/shared/visit-payload';
import {
  addDays,
  ageFromDob,
  isDateString,
  parseJson,
  round1,
} from '../src/database/db';

describe('pure domain helpers (unit)', () => {
  it('normalises Indian mobile formats and rejects impossible numbers', () => {
    expect(normalizePhone('+91 98263 11001')).toBe('9826311001');
    expect(normalizePhone('09826311001')).toBe('9826311001');
    expect(normalizePhone('9826311001')).toBe('9826311001');
    expect(normalizePhone('12345')).toBeNull();
    expect(normalizePhone(null)).toBeNull();
  });

  it('validates email and 15-minute clinic slots', () => {
    expect(isEmail('ananya@aarogya.health')).toBe(true);
    expect(isEmail('not-an-email')).toBe(false);
    expect(isSlot('09:00')).toBe(true);
    expect(isSlot('15:45')).toBe(true);
    expect(isSlot('9:00')).toBe(false);
    expect(isSlot('20:15')).toBe(false);
    expect(isSlot('10:07')).toBe(false);
  });

  it('date helpers handle real calendar months, leap years and birthdays', () => {
    expect(isDateString('2026-12-27')).toBe(true);
    expect(isDateString('2026-02-31')).toBe(false);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(ageFromDob('2000-12-27', '2026-12-27')).toBe(26);
    expect(ageFromDob('2000-12-28', '2026-12-27')).toBe(25);
    expect(ageFromDob('bad', '2026-12-27')).toBe(0);
    expect(round1(26.44)).toBe(26.4);
    expect(round1(null)).toBeNull();
    expect(parseJson('{"ok":true}', {})).toEqual({ ok: true });
    expect(parseJson('not json', { safe: true })).toEqual({ safe: true });
  });

  it('Validator collects field issues instead of throwing on the first problem', () => {
    const v = new Validator();
    expect(v.str(undefined, 'email')).toBe('');
    expect(v.str('ab', 'name', { min: 3 })).toBe('');
    expect(v.num('12', 'pain', { integer: true, min: 1, max: 10 })).toBeNull();
    expect(v.date('', 'date')).toBeNull();
    expect(v.issues.map((issue) => issue.field)).toEqual(['email', 'name', 'pain', 'date']);
    expect(v.issues[0].message).toBe('This field is required.');
  });
});

describe('visit payload boundary (unit)', () => {
  const base = {
    chiefComplaint: 'Fever',
    diagnoses: [
      { code: 'J06.9', name: 'Acute upper respiratory infection', type: 'primary', notes: '' },
    ],
    medicines: [
      {
        drugName: 'Paracetamol',
        strength: '650 mg',
        form: 'Tablet',
        dose: '1 tablet',
        frequency: 'Thrice daily',
        timing: 'After food',
        durationDays: 3,
        quantity: 9,
        instructions: '',
      },
    ],
  };

  it('allows in-progress medicines and a one-sided BP pair only while drafting', () => {
    const draft = parseDraftPayload(
      {
        ...base,
        vitals: { bpSystolic: 120 },
        medicines: [{ ...base.medicines[0], drugName: '', strength: '', dose: '', frequency: '' }],
      },
      '2026-12-27',
    );
    expect(draft.vitals.bpSystolic).toBe(120);
    expect(draft.vitals.bpDiastolic).toBeNull();
    expect(draft.medicines[0]).toMatchObject({ drugName: '', strength: '', dose: '', frequency: '' });
  });

  it('rejects an incomplete BP pair and an incomplete medicine row at finalize', () => {
    expect(() =>
      parseDraftPayload({ ...base, vitals: { bpSystolic: 120 } }, '2026-12-27', { finalize: true }),
    ).toThrow();
    expect(() =>
      parseDraftPayload(
        { ...base, medicines: [{ ...base.medicines[0], dose: '' }] },
        '2026-12-27',
        { finalize: true },
      ),
    ).toThrow();
  });

  it('rejects invalid numeric ranges and duplicate diagnosis codes even in drafts', () => {
    expect(() =>
      parseDraftPayload({ ...base, severity: 11 }, '2026-12-27'),
    ).toThrow();
    expect(() =>
      parseDraftPayload(
        { ...base, diagnoses: [base.diagnoses[0], { ...base.diagnoses[0], name: 'Duplicate' }] },
        '2026-12-27',
      ),
    ).toThrow();
  });
});
