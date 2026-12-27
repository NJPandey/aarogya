import type { Request } from 'express';

export type Role = 'admin' | 'doctor' | 'receptionist' | 'nurse' | 'pharmacist' | 'lab';

export const ALL_ROLES: Role[] = ['admin', 'doctor', 'receptionist', 'nurse', 'pharmacist', 'lab'];
export const STAFF_ROLES: Role[] = ['doctor', 'receptionist', 'nurse', 'pharmacist', 'lab'];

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
  role: Role;
  title: string | null;
  specialization: string | null;
  registrationNo: string | null;
  phone: string | null;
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

// Keeps the discovered express Request augmentation in this compilation unit.
export type AarogyaRequest = Request;
