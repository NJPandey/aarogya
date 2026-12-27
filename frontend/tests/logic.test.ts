import { describe, expect, it } from 'vitest';
import { SYSTEM_ROLES } from '../../backend/src/shared/permissions';
import {
  NAV_SPECS,
  ROLE_HOME,
  canAccessPath,
  hasPermission,
  homeForRole,
  isNavActive,
  navForUser,
} from '../src/lib/access';
import {
  addDaysISO,
  appointmentTypeLabel,
  bmiLabel,
  dayDelta,
  diagnosisCountLabel,
  followUpLabel,
  formatDate,
  formatLabResult,
  formatTime,
  genderLabel,
  initials,
  patientMeta,
  shortName,
} from '../src/lib/format';
import { seatOverage, seatOverageMessage, seatProgressValue } from '../src/lib/seat-usage';
import { commandEmptyHint } from '../src/lib/copy';
import { fillEmptyVitalsFromIntake, type VitalsForm } from '../src/lib/vitals';
import {
  auditActionLabel,
  auditIconName,
  auditMetadataEntries,
  auditTone,
} from '../src/lib/audit';

function principal(roleKey: string) {
  const role = SYSTEM_ROLES.find((candidate) => candidate.key === roleKey);
  if (!role) throw new Error(`Missing system role: ${roleKey}`);
  return {
    permissions: role.permissions,
    patientId: roleKey === 'patient' ? 'pat-01' : null,
  };
}

describe('permission-based routing and route guards', () => {
  it('maps every built-in role to its own home and allows custom home paths', () => {
    expect(homeForRole('doctor')).toBe('/doctor');
    expect(homeForRole('assistant')).toBe('/team');
    expect(homeForRole('receptionist')).toBe('/reception');
    expect(homeForRole('nurse')).toBe('/nurse');
    expect(homeForRole('pharmacist')).toBe('/pharmacy');
    expect(homeForRole('lab')).toBe('/lab');
    expect(homeForRole('admin')).toBe('/admin');
    expect(homeForRole('patient')).toBe('/patient');
    expect(ROLE_HOME.admin).toBe('/admin');
    expect(homeForRole('custom-cardiology')).toBe('/login');
  });

  it('gives admin wildcard access to every operational area but not a patient identity', () => {
    const admin = principal('admin');
    expect(canAccessPath(admin, '/admin')).toBe(true);
    expect(canAccessPath(admin, '/admin/team')).toBe(true);
    expect(canAccessPath(admin, '/admin/audit')).toBe(true);
    expect(canAccessPath(admin, '/patients')).toBe(true);
    expect(canAccessPath(admin, '/patients/pat-01')).toBe(true);
    expect(canAccessPath(admin, '/nurse')).toBe(true);
    expect(canAccessPath(admin, '/prescriptions/v1')).toBe(true);
    expect(canAccessPath(admin, '/lab')).toBe(true);
    expect(canAccessPath(admin, '/doctor/consult/apt-today-1')).toBe(true);
    expect(canAccessPath(admin, '/patient')).toBe(false);
    expect(hasPermission(admin, 'anything')).toBe(true);
  });

  it('gives the doctor every operational surface except the owner overview', () => {
    const doctor = principal('doctor');
    expect(canAccessPath(doctor, '/doctor')).toBe(true);
    expect(canAccessPath(doctor, '/doctor/consult/apt-today-1')).toBe(true);
    expect(canAccessPath(doctor, '/patients/pat-01')).toBe(true);
    expect(canAccessPath(doctor, '/prescriptions/visit-1')).toBe(true);
    expect(canAccessPath(doctor, '/pharmacy')).toBe(true);
    expect(canAccessPath(doctor, '/lab')).toBe(true);
    expect(canAccessPath(doctor, '/team')).toBe(true);
    expect(canAccessPath(doctor, '/billing')).toBe(true);
    expect(canAccessPath(doctor, '/admin')).toBe(false);
    expect(canAccessPath(doctor, '/admin/audit')).toBe(true);
  });

  it('keeps the assistant, receptionist, nurse, pharmacist, lab and patient surfaces in their permission lanes', () => {
    const assistant = principal('assistant');
    expect(canAccessPath(assistant, '/team')).toBe(true);
    expect(canAccessPath(assistant, '/reception')).toBe(true);
    expect(canAccessPath(assistant, '/patients')).toBe(true);
    expect(canAccessPath(assistant, '/prescriptions/visit-1')).toBe(true);
    expect(canAccessPath(assistant, '/billing')).toBe(true);
    expect(canAccessPath(assistant, '/lab')).toBe(true);
    expect(canAccessPath(assistant, '/doctor')).toBe(false);
    expect(canAccessPath(assistant, '/admin')).toBe(false);

    const receptionist = principal('receptionist');
    expect(canAccessPath(receptionist, '/reception')).toBe(true);
    expect(canAccessPath(receptionist, '/patients')).toBe(true);
    expect(canAccessPath(receptionist, '/patients/pat-01')).toBe(true);
    expect(canAccessPath(receptionist, '/billing')).toBe(true);
    expect(canAccessPath(receptionist, '/prescriptions/visit-1')).toBe(false);
    expect(canAccessPath(receptionist, '/doctor')).toBe(false);
    expect(canAccessPath(receptionist, '/nurse')).toBe(false);
    expect(canAccessPath(receptionist, '/team')).toBe(false);

    const nurse = principal('nurse');
    expect(canAccessPath(nurse, '/nurse')).toBe(true);
    expect(canAccessPath(nurse, '/patients/pat-01')).toBe(true);
    expect(canAccessPath(nurse, '/prescriptions/visit-1')).toBe(true);
    expect(canAccessPath(nurse, '/lab')).toBe(true);
    expect(canAccessPath(nurse, '/pharmacy')).toBe(false);
    expect(canAccessPath(nurse, '/team')).toBe(false);

    const pharmacist = principal('pharmacist');
    expect(canAccessPath(pharmacist, '/pharmacy')).toBe(true);
    expect(canAccessPath(pharmacist, '/pharmacy/inventory')).toBe(true);
    expect(canAccessPath(pharmacist, '/prescriptions/visit-1')).toBe(true);
    expect(canAccessPath(pharmacist, '/patients')).toBe(false);
    expect(canAccessPath(pharmacist, '/lab')).toBe(false);

    const lab = principal('lab');
    expect(canAccessPath(lab, '/lab')).toBe(true);
    expect(canAccessPath(lab, '/patients')).toBe(true);
    expect(canAccessPath(lab, '/patients/pat-01')).toBe(true);
    expect(canAccessPath(lab, '/prescriptions/visit-1')).toBe(false);
    expect(canAccessPath(lab, '/billing')).toBe(false);

    const patient = principal('patient');
    expect(canAccessPath(patient, '/patient')).toBe(true);
    expect(canAccessPath(patient, '/patients')).toBe(false);
    expect(canAccessPath(patient, '/billing')).toBe(false);
    expect(canAccessPath(patient, '/patient', )).toBe(true);
  });

  it('derives navigation from capabilities, including a brand-new custom role', () => {
    for (const role of SYSTEM_ROLES) {
      const user = principal(role.key);
      for (const item of navForUser(user)) {
        expect(canAccessPath(user, item.href), `${role.key} → ${item.href}`).toBe(true);
      }
    }
    const custom = { permissions: ['labs.read'], patientId: null };
    expect(navForUser(custom).map((item) => item.href)).toEqual(['/lab']);
    expect(canAccessPath(custom, '/lab')).toBe(true);
    expect(canAccessPath(custom, '/doctor')).toBe(false);
    expect(NAV_SPECS.every((item) => item.anyOf.length > 0)).toBe(true);
    expect(isNavActive({ href: '/doctor', label: 'Today', icon: 'stethoscope', exact: true, anyOf: [] }, '/doctor')).toBe(true);
    expect(isNavActive({ href: '/doctor', label: 'Today', icon: 'stethoscope', exact: true, anyOf: [] }, '/doctor/consult/1')).toBe(false);
    expect(isNavActive({ href: '/patients', label: 'Patients', icon: 'users', anyOf: [] }, '/patients/1')).toBe(true);
  });
});

describe('formatting helpers', () => {
  it('formats date-only values without timezone drift', () => {
    expect(formatDate('2026-12-26')).toMatch(/26 Dec 2026/);
    expect(formatDate('')).toBe('—');
    expect(formatDate('not-a-date')).toBe('—');
  });

  it('formats 24-hour slots in readable 12-hour time', () => {
    expect(formatTime('09:00')).toBe('9:00 am');
    expect(formatTime('13:15')).toBe('1:15 pm');
    expect(formatTime('00:30')).toBe('12:30 am');
    expect(formatTime('12:00')).toBe('12:00 pm');
    expect(formatTime('')).toBe('—');
  });

  it('builds clean initials and short names', () => {
    expect(initials('Dr. Ananya Sharma')).toBe('AS');
    expect(initials('Sister Lata Yadav')).toBe('LY');
    expect(initials('Sunita')).toBe('SU');
    expect(shortName('Dr. Ananya Sharma')).toBe('Ananya Sharma');
    expect(shortName('Kabir Mehta')).toBe('Kabir Mehta');
  });

  it('handles date arithmetic and follow-up language', () => {
    expect(addDaysISO('2026-12-26', 7)).toBe('2027-01-02');
    expect(addDaysISO('2026-03-01', -1)).toBe('2026-02-28');
    expect(dayDelta('2026-12-28', '2026-12-26')).toBe(2);
    expect(followUpLabel('2026-12-26', '2026-12-26')).toBe('Today');
    expect(followUpLabel('2026-12-27', '2026-12-26')).toBe('Tomorrow');
    expect(followUpLabel('2026-12-30', '2026-12-26')).toBe('In 4 days');
    expect(followUpLabel('2026-12-25', '2026-12-26')).toBe('Overdue by 1 day');
    expect(followUpLabel(null)).toBe('No follow-up set');
  });

  it('does not duplicate units in lab results', () => {
    expect(formatLabResult('7.4', '%')).toBe('7.4 %');
    expect(formatLabResult('TSH 2.6 µIU/mL', 'µIU/mL')).toBe('TSH 2.6 µIU/mL');
    expect(formatLabResult('Negative', '')).toBe('Negative');
    expect(formatLabResult(null, '%')).toBe('—');
  });

  it('produces patient meta and BMI safely', () => {
    expect(patientMeta(54, 'female')).toBe('54 yrs · Female');
    expect(genderLabel('other')).toBe('Other');
    expect(bmiLabel(72, 165)).toBe(26.4);
    expect(bmiLabel(null, 165)).toBeNull();
    expect(bmiLabel(72, 0)).toBeNull();
  });
});

describe('audit language helpers', () => {
  it('turns action codes into human labels and tones', () => {
    expect(auditActionLabel('visit.finalized')).toBe('Visit finalized');
    expect(auditActionLabel('user.created')).toBe('Staff member added');
    expect(auditActionLabel('something.new')).toBe('Something New');
    expect(auditTone('lab.result_released')).toBe('sky');
    expect(auditTone('user.deactivated')).toBe('sand');
    expect(auditIconName('pharmacy.dispensed')).toBe('pill');
  });

  it('filters empty metadata and keeps safe pairs', () => {
    const entries = auditMetadataEntries({
      visitId: 'visit-1',
      medicines: 2,
      notes: '',
      flag: null,
      role: 'doctor',
    });
    expect(entries).toEqual([
      { key: 'medicines', value: '2' },
      { key: 'role', value: 'doctor' },
    ]);
  });
});

describe('fix-round copy, seat and intake-vitals helpers', () => {
  it('uses diagnosis / diagnoses (not diagnosiss) and labels visit types', () => {
    expect(diagnosisCountLabel(1)).toBe('1 diagnosis');
    expect(diagnosisCountLabel(2)).toBe('2 diagnoses');
    expect(appointmentTypeLabel('opd')).toBe('OPD');
    expect(appointmentTypeLabel('daycare')).toBe('Day care');
    expect(appointmentTypeLabel('followup')).toBe('Follow-up');
  });

  it('explains seat overage and clamps the progressbar value to the plan total', () => {
    expect(seatOverage(16, 15)).toBe(1);
    expect(seatOverage(15, 15)).toBe(0);
    expect(seatProgressValue(16, 15)).toBe(15);
    expect(seatProgressValue(15, 15)).toBe(15);
    expect(seatProgressValue(9, 15)).toBe(9);
    expect(seatOverageMessage(16, 15)).toMatch(/over plan by 1 seat/i);
    expect(seatOverageMessage(16, 15)).toMatch(/overage/i);
    expect(seatOverageMessage(18, 15)).toMatch(/3 seats/i);
    expect(seatOverageMessage(15, 15)).toBe('');
  });

  it('only suggests patient search in the command palette when the role can search patients', () => {
    expect(commandEmptyHint(true)).toBe('Try a patient name, phone or screen name.');
    expect(commandEmptyHint(false)).toBe('Try a screen name.');
    expect(commandEmptyHint(false)).not.toMatch(/patient name/i);
  });

  it('copies non-null intake vitals into empty fields only and never overwrites doctor input', () => {
    const empty: VitalsForm = {
      temperatureC: '',
      bpSystolic: '',
      bpDiastolic: '',
      pulse: '',
      respRate: '',
      spo2: '',
      weightKg: '',
      heightCm: '',
    };
    const intake = {
      temperatureC: 36.8,
      bpSystolic: 148,
      bpDiastolic: 94,
      pulse: 88,
      spo2: 97,
      weightKg: 78,
      heightCm: 172,
    };
    const all = fillEmptyVitalsFromIntake(empty, intake);
    expect(all.changed).toBe(7);
    expect(all.vitals).toMatchObject({
      temperatureC: '36.8',
      bpSystolic: '148',
      bpDiastolic: '94',
      pulse: '88',
      spo2: '97',
      weightKg: '78',
      heightCm: '172',
      respRate: '',
    });

    const doctorTyped: VitalsForm = { ...empty, pulse: '65', temperatureC: '37.2' };
    const partial = fillEmptyVitalsFromIntake(doctorTyped, intake);
    expect(partial.changed).toBe(5);
    expect(partial.vitals.pulse).toBe('65');
    expect(partial.vitals.temperatureC).toBe('37.2');
    expect(partial.vitals.bpSystolic).toBe('148');

    const none = fillEmptyVitalsFromIntake(
      { ...all.vitals },
      { ...intake, weightKg: null, heightCm: null },
    );
    expect(none.changed).toBe(0);
    expect(none.vitals).toEqual(all.vitals);
  });
});
