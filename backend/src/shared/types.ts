/** Role is a role-key string: built-in keys plus any admin-defined custom key. */
export type Role = string;

export const ALL_ROLES: Role[] = [
  'admin',
  'doctor',
  'assistant',
  'receptionist',
  'nurse',
  'pharmacist',
  'lab',
  'patient',
];

export interface ClinicInfo {
  id: string;
  name: string;
  city: string;
  address: string;
  phone: string;
  email: string;
  timezone: string;
  patientPrefix: string;
  planName: string;
  planPriceInr: number;
  planRenewalDate: string;
  planSeats: number;
}

export interface PublicUser {
  id: string;
  clinicId: string;
  fullName: string;
  email: string;
  title: string | null;
  specialization: string | null;
  registrationNo: string | null;
  phone: string | null;
  /** Role key (built-in or custom), role display name + seniority. */
  role: Role;
  roleId: string;
  roleName: string;
  level: number;
  permissions: string[];
  homePath: string;
  managerId: string | null;
  patientId: string | null;
  clinic: ClinicInfo;
}

export interface AuthContext {
  user: PublicUser;
  tokenHash: string;
  expiresAt: string;
}

export interface AppConfig {
  demoMode: boolean;
  secureCookies: boolean;
  production?: boolean;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}
