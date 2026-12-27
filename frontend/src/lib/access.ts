import type { Role } from './types';

export const ROLE_HOME: Record<Role, string> = {
  admin: '/admin',
  doctor: '/doctor',
  receptionist: '/reception',
  nurse: '/nurse',
  pharmacist: '/pharmacy',
  lab: '/lab',
};

export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Platform Admin',
  doctor: 'Doctor',
  receptionist: 'Reception',
  nurse: 'Nurse',
  pharmacist: 'Pharmacist',
  lab: 'Lab Reporter',
};

export const ROLE_SHORT: Record<Role, string> = {
  admin: 'Admin',
  doctor: 'Doctor',
  receptionist: 'Front desk',
  nurse: 'Care floor',
  pharmacist: 'Pharmacy',
  lab: 'Diagnostics',
};

export function homeForRole(role: Role): string {
  return ROLE_HOME[role] ?? '/login';
}

/**
 * Client-side route guard mirroring server-side RBAC. The API remains the
 * authority; this just keeps people out of screens that are not their lane.
 */
export function canAccessPath(role: Role, pathname: string): boolean {
  const path = pathname.split('?')[0];
  if (path === '/' || path === '/forbidden') return true;
  if (path === '/doctor' || path.startsWith('/doctor/')) return role === 'doctor';
  if (path === '/reception' || path.startsWith('/reception/')) return role === 'receptionist';
  if (path === '/nurse' || path.startsWith('/nurse/')) return role === 'nurse';
  if (path === '/pharmacy' || path.startsWith('/pharmacy/')) return role === 'pharmacist';
  if (path === '/lab' || path.startsWith('/lab/')) return role === 'lab';
  if (path === '/admin' || path.startsWith('/admin/')) return role === 'admin';
  if (path === '/patients' || path.startsWith('/patients/')) {
    return role === 'doctor' || role === 'receptionist' || role === 'nurse';
  }
  if (path.startsWith('/prescriptions/')) {
    return role === 'doctor' || role === 'nurse' || role === 'pharmacist';
  }
  return true;
}

export interface NavItem {
  href: string;
  label: string;
  icon: string;
  exact?: boolean;
}

export const NAV_BY_ROLE: Record<Role, NavItem[]> = {
  doctor: [
    { href: '/doctor', label: 'Today', icon: 'stethoscope', exact: true },
    { href: '/patients', label: 'Patients', icon: 'users' },
  ],
  receptionist: [
    { href: '/reception', label: 'Front desk', icon: 'concierge-bell', exact: true },
    { href: '/patients', label: 'Patients', icon: 'users' },
  ],
  nurse: [
    { href: '/nurse', label: 'Day care', icon: 'heart-pulse', exact: true },
    { href: '/patients', label: 'Patients', icon: 'users' },
  ],
  pharmacist: [
    { href: '/pharmacy', label: 'Prescriptions', icon: 'pill', exact: true },
    { href: '/pharmacy/inventory', label: 'Inventory', icon: 'package' },
  ],
  lab: [{ href: '/lab', label: 'Worklist', icon: 'flask-conical', exact: true }],
  admin: [
    { href: '/admin', label: 'Overview', icon: 'gauge', exact: true },
    { href: '/admin/team', label: 'Team & access', icon: 'user-round-cog' },
    { href: '/admin/audit', label: 'Audit trail', icon: 'scroll-text' },
  ],
};

export function isNavActive(item: NavItem, pathname: string): boolean {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
