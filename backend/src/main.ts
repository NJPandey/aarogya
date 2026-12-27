import 'reflect-metadata';
import './load-env';
import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp, configureSwagger } from './bootstrap';
import { loadRuntimeConfig, toAppConfig, type RuntimeConfig } from './config/app.config';
import { hashPassword } from './shared/auth';
import { addDays, nowIso, openDb, todayInClinic } from './database/db';
import { seedDemo } from './database/seed';
import { ensureSystemRolesForAllClinics } from './shared/roles';

const config = loadRuntimeConfig();

function bootstrapFirstAdmin(db: ReturnType<typeof openDb>, settings: RuntimeConfig): void {
  const adminEmail = settings.adminEmail;
  const adminPassword = settings.adminPassword;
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
      settings.clinicName,
      settings.clinicCity,
      settings.clinicAddress,
      settings.clinicPhone,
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
      settings.adminName,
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
  const db = openDb(config.dbPath);
  const count = Number(
    (db.prepare('SELECT COUNT(*) AS n FROM clinics').get() as { n: number }).n,
  );
  if (count === 0) {
    if (config.seedDemo) {
      seedDemo(db);
      console.log('[aarogya] Seeded synthetic demo clinic (16 patients, 20 visits).');
    } else {
      bootstrapFirstAdmin(db, config);
    }
  }
  // Backfills built-in role rows for existing clinics upgraded from 1.2.0.
  ensureSystemRolesForAllClinics(db);

  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.register(db, toAppConfig(config)),
    { logger: ['error', 'warn', 'log'] },
  );
  configureApp(app);
  configureSwagger(app);
  app.enableShutdownHooks();
  await app.listen(config.port, config.host);
  console.log(`[aarogya] NestJS API: http://${config.host}:${config.port}/api/health`);
  console.log(`[aarogya] Demo mode: ${config.demoMode ? 'ON' : 'off'} · Database: ${config.dbPath}`);
}

bootstrap().catch((error) => {
  console.error('[aarogya] Failed to start API:', error);
  process.exit(1);
});
