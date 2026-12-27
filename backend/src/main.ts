import 'reflect-metadata';
import './load-env';
import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp, configureSwagger } from './bootstrap';
import { hashPassword } from './shared/auth';
import { addDays, nowIso, openDb, todayInClinic } from './database/db';
import { defaultDbPath } from './database/paths';
import { seedDemo } from './database/seed';

const PORT = Number(process.env.API_PORT || process.env.PORT || 8787);
const HOST = process.env.API_HOST || process.env.HOST || '127.0.0.1';
const DB_PATH = defaultDbPath();
const SEED_DEMO = process.env.SEED_DEMO !== 'false';
const DEMO_MODE =
  process.env.DEMO_MODE !== undefined ? process.env.DEMO_MODE === 'true' : SEED_DEMO;
const PRODUCTION = process.env.NODE_ENV === 'production';

function bootstrapFirstAdmin(db: ReturnType<typeof openDb>): void {
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword || adminPassword.length < 8) {
    throw new Error(
      'No clinic exists. Set ADMIN_EMAIL and ADMIN_PASSWORD (min 8 chars) for first-run setup, or set SEED_DEMO=true.',
    );
  }
  const clinicId = randomUUID();
  const adminId = randomUUID();
  const at = nowIso();
  db.exec('BEGIN');
  try {
    db.prepare(
      `INSERT INTO clinics (id, name, city, address, phone, email, timezone, patient_prefix, next_patient_seq,
         plan_name, plan_price_inr, plan_renewal_date, plan_seats, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'Asia/Kolkata', 'A1', 1, 'Clinic Pro', 5999, ?, 15, ?)`,
    ).run(
      clinicId,
      process.env.CLINIC_NAME || 'My Clinic',
      process.env.CLINIC_CITY || 'India',
      process.env.CLINIC_ADDRESS || '',
      process.env.CLINIC_PHONE || '',
      adminEmail,
      addDays(todayInClinic(), 30),
      at,
    );
    db.prepare(
      `INSERT INTO users (id, clinic_id, full_name, email, password_hash, role, title, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, 'admin', 'Founder & Platform Admin', 1, ?)`,
    ).run(
      adminId,
      clinicId,
      process.env.ADMIN_NAME || 'Clinic Admin',
      adminEmail.trim().toLowerCase(),
      hashPassword(adminPassword),
      at,
    );
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  console.log(`[aarogya] Bootstrapped clinic and admin account for ${adminEmail}.`);
}

async function bootstrap(): Promise<void> {
  const db = openDb(DB_PATH);
  const count = Number(
    (db.prepare('SELECT COUNT(*) AS n FROM clinics').get() as { n: number }).n,
  );
  if (count === 0) {
    if (SEED_DEMO) {
      seedDemo(db);
      console.log('[aarogya] Seeded synthetic demo clinic (16 patients, 20 visits).');
    } else {
      bootstrapFirstAdmin(db);
    }
  }

  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.register(db, {
      demoMode: DEMO_MODE,
      secureCookies: process.env.COOKIE_SECURE === 'true',
      production: PRODUCTION,
    }),
    { logger: ['error', 'warn', 'log'] },
  );
  configureApp(app);
  configureSwagger(app);
  app.enableShutdownHooks();
  await app.listen(PORT, HOST);
  console.log(`[aarogya] NestJS API: http://${HOST}:${PORT}/api/health`);
  console.log(`[aarogya] Demo mode: ${DEMO_MODE ? 'ON' : 'off'} · Database: ${DB_PATH}`);
}

bootstrap().catch((error) => {
  console.error('[aarogya] Failed to start API:', error);
  process.exit(1);
});
