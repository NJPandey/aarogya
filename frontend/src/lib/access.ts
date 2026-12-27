import type { User } from './types';

/**
 * Permission-based navigation and route guards for the browser. The backend
 * always enforces the same capabilities; this mirror only hides UI that the
 * user cannot use. Role names are never the source of truth — custom roles and
 * future delegation levels work automatically.
 */

export const ROLE_HOME: Record<string, string> = {
  admin: '/admin',
  doctor: '/doctor',
  assistant: '/team',
  receptionist: '/reception',
  nurse: '/nurse',
  pharmacist: '/pharmacy',
  lab: '/lab',
  patient: '/patient',
};

export const ROLE_LABEL: Record<string, string> = {
  admin: 'Administrator',
  doctor: 'Doctor',
  assistant: 'Doctor Assistant',
  receptionist: 'Receptionist',
  nurse: 'Nurse',
  pharmacist: 'Pharmacist',
  lab: 'Lab Technician',
  patient: 'Patient',
};

export const ROLE_SHORT: Record<string, string> = {
  admin: 'Admin',
  doctor: 'Doctor',
  assistant: 'Assistant',
  receptionist: 'Front desk',
  nurse: 'Care floor',
  pharmacist: 'Pharmacy',
  lab: 'Diagnostics',
  patient: 'Patient',
};

export function homeForRole(role: string): string {
  return ROLE_HOME[role] ?? '/login';
}

export function homeForUser(user: Pick<User, 'homePath' | 'role'> | null | undefined): string {
  return user?.homePath || homeForRole(user?.role ?? '') || '/login';
}

export function roleLabel(roleOrName?: string | null, name?: string | null): string {
  if (name) return name;
  if (!roleOrName) return 'Team member';
  return ROLE_LABEL[roleOrName] ?? roleOrName.replace(/^custom-/, 'Custom · ');
}

export function hasPermission(
  user: Pick<User, 'permissions'> | { permissions?: readonly string[] } | null | undefined,
  permission: string,
): boolean {
  return Boolean(
    user?.permissions?.includes('*') || user?.permissions?.includes(permission),
  );
}

const ROUTE_ACCESS: Array<{ prefix: string; exact?: boolean; anyOf: string[] }> = [
  { prefix: '/admin/audit', anyOf: ['admin.audit.read'] },
  { prefix: '/admin/team', anyOf: ['staff.read', 'staff.manage'] },
  { prefix: '/admin', exact: true, anyOf: ['admin.overview'] },
  { prefix: '/doctor', anyOf: ['doctor.dashboard'] },
  { prefix: '/reception', anyOf: ['appointments.read', 'appointments.manage'] },
  { prefix: '/nurse', anyOf: ['care.read', 'care.manage'] },
  { prefix: '/lab', anyOf: ['labs.read', 'labs.manage'] },
  { prefix: '/pharmacy/inventory', anyOf: ['inventory.read', 'inventory.manage'] },
  { prefix: '/pharmacy', anyOf: ['pharmacy.read', 'pharmacy.dispense'] },
  { prefix: '/patients', anyOf: ['patients.read'] },
  { prefix: '/prescriptions', anyOf: ['visits.read'] },
  { prefix: '/team', anyOf: ['staff.read', 'roles.manage'] },
  { prefix: '/billing', anyOf: ['billing.read', 'billing.manage'] },
  { prefix: '/patient', anyOf: ['patient.portal'] },
];

export function canAccessPath(
  user: Pick<User, 'permissions' | 'patientId'>,
  pathname: string,
): boolean {
  const path = pathname.split('?')[0];
  if (path === '/' || path === '/login' || path === '/forbidden') return true;
  const match = ROUTE_ACCESS.find(
    (route) =>
      path === route.prefix ||
      (!route.exact && path.startsWith(`${route.prefix}/`)),
  );
  if (!match) return true;
  if (match.prefix === '/patient') return Boolean(user.patientId) && hasPermission(user, 'patient.portal');
  return match.anyOf.some((permission) => hasPermission(user, permission));
}

export interface NavItem {
  href: string;
  label: string;
  icon: string;
  exact?: boolean;
  anyOf: string[];
}

export const NAV_SPECS: NavItem[] = [
  { href: '/admin', label: 'Overview', icon: 'gauge', exact: true, anyOf: ['admin.overview'] },
  { href: '/doctor', label: 'Today', icon: 'stethoscope', exact: true, anyOf: ['doctor.dashboard'] },
  { href: '/reception', label: 'Front desk', icon: 'concierge-bell', exact: true, anyOf: ['appointments.read', 'appointments.manage'] },
  { href: '/nurse', label: 'Day care', icon: 'heart-pulse', exact: true, anyOf: ['care.read', 'care.manage'] },
  { href: '/lab', label: 'Lab worklist', icon: 'flask-conical', exact: true, anyOf: ['labs.read', 'labs.manage'] },
  { href: '/pharmacy', label: 'Prescriptions', icon: 'pill', exact: true, anyOf: ['pharmacy.read', 'pharmacy.dispense'] },
  { href: '/pharmacy/inventory', label: 'Inventory', icon: 'package', anyOf: ['inventory.read', 'inventory.manage'] },
  { href: '/patients', label: 'Patients', icon: 'users', anyOf: ['patients.read'] },
  { href: '/team', label: 'Team & roles', icon: 'user-round-cog', anyOf: ['staff.read', 'roles.manage'] },
  { href: '/billing', label: 'Receipts', icon: 'scroll-text', anyOf: ['billing.read', 'billing.manage'] },
  { href: '/admin/audit', label: 'Audit trail', icon: 'scroll-text', anyOf: ['admin.audit.read'] },
  { href: '/patient', label: 'My health', icon: 'heart-pulse', exact: true, anyOf: ['patient.portal'] },
];

export function navForUser(
  user: Pick<User, 'permissions' | 'patientId'> | null | undefined,
): NavItem[] {
  if (!user) return [];
  return NAV_SPECS.filter((item) => {
    if (!item.anyOf.some((permission) => hasPermission(user, permission))) return false;
    if (item.href === '/patient' && !user.patientId) return false;
    return true;
  });
}

export function isNavActive(item: NavItem, pathname: string): boolean {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
