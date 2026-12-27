import { describe, expect, it } from 'vitest';
import {
  NAV_BY_ROLE,
  ROLE_HOME,
  canAccessPath,
  homeForRole,
  isNavActive,
} from '../src/lib/access';
import {
  addDaysISO,
  bmiLabel,
  dayDelta,
  followUpLabel,
  formatDate,
  formatLabResult,
  formatTime,
  genderLabel,
  initials,
  patientMeta,
  shortName,
} from '../src/lib/format';
import {
  auditActionLabel,
  auditIconName,
  auditMetadataEntries,
  auditTone,
} from '../src/lib/audit';
import type { Role } from '../src/lib/types';

describe('role routing and route guards', () => {
  it('maps every role to its own home', () => {
    expect(homeForRole('doctor')).toBe('/doctor');
    expect(homeForRole('receptionist')).toBe('/reception');
    expect(homeForRole('nurse')).toBe('/nurse');
    expect(homeForRole('pharmacist')).toBe('/pharmacy');
    expect(homeForRole('lab')).toBe('/lab');
    expect(homeForRole('admin')).toBe('/admin');
    expect(ROLE_HOME.admin).toBe('/admin');
  });

  it('keeps admin out of every clinical route', () => {
    expect(canAccessPath('admin', '/admin')).toBe(true);
    expect(canAccessPath('admin', '/admin/team')).toBe(true);
    expect(canAccessPath('admin', '/admin/audit')).toBe(true);
    expect(canAccessPath('admin', '/patients')).toBe(false);
    expect(canAccessPath('admin', '/patients/pat-01')).toBe(false);
    expect(canAccessPath('admin', '/nurse')).toBe(false);
    expect(canAccessPath('admin', '/prescriptions/v1')).toBe(false);
    expect(canAccessPath('admin', '/lab')).toBe(false);
    expect(canAccessPath('admin', '/doctor/consult/apt-today-1')).toBe(false);
  });

  it('allows each staff role only into its lane', () => {
    expect(canAccessPath('doctor', '/doctor')).toBe(true);
    expect(canAccessPath('doctor', '/doctor/consult/apt-today-1')).toBe(true);
    expect(canAccessPath('doctor', '/patients/pat-01')).toBe(true);
    expect(canAccessPath('doctor', '/prescriptions/visit-1')).toBe(true);
    expect(canAccessPath('doctor', '/admin')).toBe(false);
    expect(canAccessPath('doctor', '/pharmacy')).toBe(false);

    expect(canAccessPath('receptionist', '/reception')).toBe(true);
    expect(canAccessPath('receptionist', '/patients')).toBe(true);
    expect(canAccessPath('receptionist', '/patients/pat-01')).toBe(true);
    expect(canAccessPath('receptionist', '/prescriptions/visit-1')).toBe(false);
    expect(canAccessPath('receptionist', '/doctor')).toBe(false);
    expect(canAccessPath('receptionist', '/nurse')).toBe(false);

    expect(canAccessPath('nurse', '/nurse')).toBe(true);
    expect(canAccessPath('nurse', '/patients/pat-01')).toBe(true);
    expect(canAccessPath('nurse', '/prescriptions/visit-1')).toBe(true);
    expect(canAccessPath('nurse', '/pharmacy')).toBe(false);

    expect(canAccessPath('pharmacist', '/pharmacy')).toBe(true);
    expect(canAccessPath('pharmacist', '/pharmacy/inventory')).toBe(true);
    expect(canAccessPath('pharmacist', '/prescriptions/visit-1')).toBe(true);
    expect(canAccessPath('pharmacist', '/patients')).toBe(false);
    expect(canAccessPath('pharmacist', '/lab')).toBe(false);

    expect(canAccessPath('lab', '/lab')).toBe(true);
    expect(canAccessPath('lab', '/patients')).toBe(false);
    expect(canAccessPath('lab', '/prescriptions/visit-1')).toBe(false);
  });

  it('marks every role navigation entry as accessible to that role', () => {
    for (const [role, items] of Object.entries(NAV_BY_ROLE)) {
      for (const item of items) {
        expect(canAccessPath(role as Role, item.href), `${role} → ${item.href}`).toBe(true);
      }
    }
    expect(isNavActive({ href: '/doctor', label: 'Today', icon: 'stethoscope', exact: true }, '/doctor')).toBe(true);
    expect(isNavActive({ href: '/doctor', label: 'Today', icon: 'stethoscope', exact: true }, '/doctor/consult/1')).toBe(false);
    expect(isNavActive({ href: '/patients', label: 'Patients', icon: 'users' }, '/patients/1')).toBe(true);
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
