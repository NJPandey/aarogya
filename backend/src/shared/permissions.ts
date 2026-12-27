/**
 * Capability catalogue and system role blueprints.
 *
 * Routes declare capabilities (not fixed role names). Roles are data rows with
 * a seniority level and a permission list; custom roles are just additional
 * rows created by a sufficiently senior actor. The admin `*` wildcard is the
 * only unconditional grant.
 */
export const ALL_PERMISSIONS = [
  'admin.overview',
  'admin.audit.read',
  'staff.read',
  'staff.manage',
  'roles.manage',
  'doctor.dashboard',
  'patients.read',
  'patients.create',
  'patients.clinical.read',
  'appointments.read',
  'appointments.manage',
  'appointments.consult',
  'intake.read',
  'intake.record',
  'visits.read',
  'visits.write',
  'labs.read',
  'labs.manage',
  'pharmacy.read',
  'pharmacy.dispense',
  'inventory.read',
  'inventory.manage',
  'care.read',
  'care.manage',
  'billing.read',
  'billing.manage',
  'patient.portal',
] as const;

export type Permission = (typeof ALL_PERMISSIONS)[number];

export const PERMISSION_INFO: Record<Permission, { label: string; group: string }> = {
  'admin.overview': { label: 'View platform overview', group: 'Administration' },
  'admin.audit.read': { label: 'Read audit trail', group: 'Administration' },
  'staff.read': { label: 'View team directory', group: 'Administration' },
  'staff.manage': { label: 'Create and manage lower accounts', group: 'Administration' },
  'roles.manage': { label: 'Create custom roles', group: 'Administration' },
  'doctor.dashboard': { label: 'Open doctor OPD dashboard', group: 'Clinical' },
  'patients.read': { label: 'View patients', group: 'Patients' },
  'patients.create': { label: 'Register patients', group: 'Patients' },
  'patients.clinical.read': { label: 'Read clinical notes, diagnoses, prescriptions', group: 'Clinical' },
  'appointments.read': { label: 'View OPD board / bookings', group: 'Reception' },
  'appointments.manage': { label: 'Book, check in and cancel appointments', group: 'Reception' },
  'appointments.consult': { label: 'Start a doctor consultation', group: 'Clinical' },
  'intake.read': { label: 'View pre-consult vitals', group: 'Reception' },
  'intake.record': { label: 'Record pre-consult vitals', group: 'Reception' },
  'visits.read': { label: 'Read finalized visits', group: 'Clinical' },
  'visits.write': { label: 'Save draft and finalize consultations', group: 'Clinical' },
  'labs.read': { label: 'View lab worklist and reports', group: 'Lab' },
  'labs.manage': { label: 'Collect, process and release lab results', group: 'Lab' },
  'pharmacy.read': { label: 'View prescription queue', group: 'Pharmacy' },
  'pharmacy.dispense': { label: 'Dispense prescriptions', group: 'Pharmacy' },
  'inventory.read': { label: 'View inventory', group: 'Pharmacy' },
  'inventory.manage': { label: 'Restock inventory', group: 'Pharmacy' },
  'care.read': { label: 'View day-care floor', group: 'Nursing' },
  'care.manage': { label: 'Record care observations and transitions', group: 'Nursing' },
  'billing.read': { label: 'View payment receipts', group: 'Billing' },
  'billing.manage': { label: 'Create payment receipts', group: 'Billing' },
  'patient.portal': { label: 'Use the patient portal', group: 'Patient' },
};

export interface SystemRoleDefinition {
  key: string;
  name: string;
  description: string;
  level: number;
  permissions: string[];
  homePath: string;
}

const ALL_OPERATIONAL = ALL_PERMISSIONS.filter((permission) => permission !== 'admin.overview');

export const SYSTEM_ROLES: SystemRoleDefinition[] = [
  {
    key: 'admin',
    name: 'Administrator',
    description: 'Founder/owner. Full access to every module, team, role, audit and billing surface.',
    level: 100,
    permissions: ['*'],
    homePath: '/admin',
  },
  {
    key: 'doctor',
    name: 'Doctor',
    description:
      'Senior clinical owner. Runs consultations, can create assistants/lower roles, manage the team and see every operational surface.',
    level: 80,
    permissions: [...ALL_OPERATIONAL],
    homePath: '/doctor',
  },
  {
    key: 'assistant',
    name: 'Doctor Assistant',
    description:
      'Direct report to a doctor. Creates and manages reception, pharmacy, nursing, lab, patient and custom roles below them; can view clinical records and coordinate the front desk.',
    level: 60,
    permissions: [
      'staff.read',
      'staff.manage',
      'roles.manage',
      'patients.read',
      'patients.create',
      'patients.clinical.read',
      'appointments.read',
      'appointments.manage',
      'intake.read',
      'intake.record',
      'visits.read',
      'labs.read',
      'care.read',
      'billing.read',
      'billing.manage',
    ],
    homePath: '/team',
  },
  {
    key: 'receptionist',
    name: 'Receptionist',
    description:
      'Front desk. Registers patients, books/checks in/cancels OPD slots, records initial vitals (weight, BP, oxygen, sugar etc.) and creates payment receipts. No clinical notes.',
    level: 40,
    permissions: [
      'patients.read',
      'patients.create',
      'appointments.read',
      'appointments.manage',
      'intake.read',
      'intake.record',
      'billing.read',
      'billing.manage',
    ],
    homePath: '/reception',
  },
  {
    key: 'nurse',
    name: 'Nurse',
    description:
      'Day-care care floor. Sees the finalized plan, records observations and vitals, starts/completes day care. Can view patient records and lab reports.',
    level: 40,
    permissions: [
      'patients.read',
      'patients.clinical.read',
      'appointments.read',
      'intake.read',
      'intake.record',
      'visits.read',
      'labs.read',
      'care.read',
      'care.manage',
    ],
    homePath: '/nurse',
  },
  {
    key: 'pharmacist',
    name: 'Pharmacist',
    description:
      'Restricted pharmacy lane: sees finalized prescriptions only, dispenses atomically and manages medicine stock. No patient chart, notes or lab access.',
    level: 40,
    permissions: ['pharmacy.read', 'pharmacy.dispense', 'inventory.read', 'inventory.manage', 'visits.read'],
    homePath: '/pharmacy',
  },
  {
    key: 'lab',
    name: 'Lab Technician',
    description:
      'Diagnostics lane. Views patient details and doctor-prescribed tests, collects/processes samples, uploads released results and sees waiting/turnaround time.',
    level: 40,
    permissions: ['patients.read', 'patients.clinical.read', 'labs.read', 'labs.manage'],
    homePath: '/lab',
  },
  {
    key: 'patient',
    name: 'Patient',
    description: 'Own-record portal only: final prescriptions, released lab reports and payment receipts.',
    level: 10,
    permissions: ['patient.portal'],
    homePath: '/patient',
  },
];

export const SYSTEM_ROLE_KEYS = SYSTEM_ROLES.map((role) => role.key);

export function hasPermission(
  principal: { permissions?: readonly string[] } | null | undefined,
  permission: Permission,
): boolean {
  return Boolean(
    principal?.permissions?.includes('*') || principal?.permissions?.includes(permission),
  );
}

export function isPermission(value: unknown): value is Permission {
  return typeof value === 'string' && (ALL_PERMISSIONS as readonly string[]).includes(value);
}

/** A custom role lands on the first useful workspace its grants can open. */
export function homePathForPermissions(permissions: readonly string[]): string {
  const has = (permission: Permission) => permissions.includes('*') || permissions.includes(permission);
  if (has('admin.overview')) return '/admin';
  if (has('doctor.dashboard')) return '/doctor';
  if (has('care.manage')) return '/nurse';
  if (has('labs.manage')) return '/lab';
  if (has('pharmacy.dispense')) return '/pharmacy';
  if (has('appointments.manage') || has('intake.record')) return '/reception';
  if (has('staff.manage') || has('roles.manage')) return '/team';
  if (has('billing.manage')) return '/billing';
  if (has('patient.portal')) return '/patient';
  return '/patients';
}

export const MANAGED_ROLE_KEYS = SYSTEM_ROLE_KEYS.filter((key) => key !== 'admin');

/**
 * Level comparison is the delegation rule: only strictly lower roles can be
 * assigned/edited, except the `*` admin which may reach every non-admin role.
 */
export function canManageLevel(
  actor: { permissions?: readonly string[]; level?: number },
  targetLevel: number,
): boolean {
  if (actor.permissions?.includes('*')) return true;
  return typeof actor.level === 'number' && actor.level > targetLevel;
}
