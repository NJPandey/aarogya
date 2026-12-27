import type { IntakeVitalsRecord, Vitals } from './types';

export type VitalsForm = Record<keyof Vitals, string>;

/** Intake fields that also exist in the doctor's editable visit vitals. */
export type IntakeVitalField =
  | 'temperatureC'
  | 'bpSystolic'
  | 'bpDiastolic'
  | 'pulse'
  | 'spo2'
  | 'weightKg'
  | 'heightCm';

const INTAKE_VITAL_FIELDS: IntakeVitalField[] = [
  'temperatureC',
  'bpSystolic',
  'bpDiastolic',
  'pulse',
  'spo2',
  'weightKg',
  'heightCm',
];

/**
 * Copies non-null reception-intake vitals into EMPTY visit-vital fields only.
 * Existing doctor input is never overwritten. Returns the next vitals map and
 * how many fields changed so callers can show an accurate toast.
 */
export function fillEmptyVitalsFromIntake(
  vitals: VitalsForm,
  intake: Pick<IntakeVitalsRecord, IntakeVitalField>,
): { vitals: VitalsForm; changed: number } {
  const next = { ...vitals };
  let changed = 0;
  for (const field of INTAKE_VITAL_FIELDS) {
    const value = intake[field];
    if (next[field] === '' && value !== null && value !== undefined) {
      next[field] = String(value);
      changed += 1;
    }
  }
  return { vitals: next, changed };
}
