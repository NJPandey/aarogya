import path from 'node:path';
import { defaultDbPath } from '../database/paths';
import type { AppConfig } from '../shared/types';

/**
 * Typed startup configuration (the NestJS/TypeScript analogue of a Spring
 * Boot @ConfigurationProperties class). main.ts is the only composition root
 * that turns environment variables into runtime settings.
 */
export interface RuntimeConfig {
  port: number;
  host: string;
  dbPath: string;
  seedDemo: boolean;
  demoMode: boolean;
  production: boolean;
  secureCookies: boolean;
  adminEmail?: string;
  adminPassword?: string;
  adminName: string;
  clinicName: string;
  clinicCity: string;
  clinicAddress: string;
  clinicPhone: string;
}

export function loadRuntimeConfig(env: NodeJS.ProcessEnv = process.env): RuntimeConfig {
  const seedDemo = env.SEED_DEMO !== 'false';
  const demoMode = env.DEMO_MODE !== undefined ? env.DEMO_MODE === 'true' : seedDemo;
  return {
    port: Number(env.API_PORT || env.PORT || 8787),
    host: env.API_HOST || env.HOST || '127.0.0.1',
    dbPath: env.DB_PATH ? path.resolve(env.DB_PATH) : defaultDbPath(env),
    seedDemo,
    demoMode,
    production: env.NODE_ENV === 'production',
    secureCookies: env.COOKIE_SECURE === 'true',
    adminEmail: env.ADMIN_EMAIL,
    adminPassword: env.ADMIN_PASSWORD,
    adminName: env.ADMIN_NAME || 'Clinic Admin',
    clinicName: env.CLINIC_NAME || 'My Clinic',
    clinicCity: env.CLINIC_CITY || 'India',
    clinicAddress: env.CLINIC_ADDRESS || '',
    clinicPhone: env.CLINIC_PHONE || '',
  };
}

/** Only the values injected into Nest's dynamic modules. */
export function toAppConfig(config: RuntimeConfig): AppConfig {
  return {
    demoMode: config.demoMode,
    secureCookies: config.secureCookies,
    production: config.production,
  };
}
