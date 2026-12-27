import { Inject, Injectable } from '@nestjs/common';
import type { Response } from 'express';
import type { Db } from '../../database/db';
import { nowIso } from '../../database/db';
import {
  createSession,
  destroySession,
  loadUserByEmail,
  loadUserById,
  pickDemoUserId,
  publicUserFromRow,
  verifyPassword,
} from '../../shared/auth';
import { writeAudit } from '../../shared/domain';
import { AppError } from '../../shared/errors';
import { CONFIG_TOKEN, DB_TOKEN } from '../../shared/tokens';
import { ALL_ROLES, type AppConfig, type AuthContext, type Role } from '../../shared/types';
import { Validator, requireBody } from '../../shared/validation';

const DEMO_ROLES: Array<{
  role: Role;
  label: string;
  description: string;
  icon: string;
}> = [
  { role: 'doctor', label: 'Doctor', description: 'Today’s OPD, consultations & patient stories', icon: 'stethoscope' },
  { role: 'assistant', label: 'Doctor Assistant', description: 'Delegate access and coordinate the team', icon: 'clipboard-list' },
  { role: 'receptionist', label: 'Reception', description: 'Register, book slots & keep the queue moving', icon: 'concierge-bell' },
  { role: 'nurse', label: 'Day-care nurse', description: 'Care floor, vitals & observations', icon: 'heart-pulse' },
  { role: 'pharmacist', label: 'Pharmacist', description: 'Dispense prescriptions & watch stock', icon: 'pill' },
  { role: 'lab', label: 'Lab reporter', description: 'Collect samples, enter & release results', icon: 'flask-conical' },
  { role: 'admin', label: 'Platform admin', description: 'Founder console — team, plan & audit', icon: 'shield-check' },
  { role: 'patient', label: 'Patient', description: 'Prescriptions, lab reports & payment receipts', icon: 'heart-pulse' },
];

interface Attempt {
  count: number;
  resetAt: number;
}

@Injectable()
export class AuthService {
  private readonly attempts = new Map<string, Attempt>();
  private readonly windowMs = 5 * 60 * 1000;
  private readonly maxAttempts = 20;

  constructor(
    @Inject(DB_TOKEN) private readonly db: Db,
    @Inject(CONFIG_TOKEN) private readonly config: AppConfig,
  ) {}

  private throttle(key: string): void {
    const now = Date.now();
    const entry = this.attempts.get(key);
    if (entry && entry.resetAt <= now) {
      this.attempts.delete(key);
      return;
    }
    if (entry && entry.count >= this.maxAttempts) {
      throw new AppError(
        429,
        'RATE_LIMITED',
        'Too many sign-in attempts. Please wait a few minutes and try again.',
      );
    }
  }

  private noteFailure(key: string): void {
    const now = Date.now();
    const entry = this.attempts.get(key);
    if (!entry || entry.resetAt <= now) this.attempts.set(key, { count: 1, resetAt: now + this.windowMs });
    else entry.count += 1;
  }

  getConfig() {
    const clinic = this.db.prepare('SELECT name, city FROM clinics ORDER BY rowid LIMIT 1').get() as any;
    const present = new Set(
      (
        this.db
          .prepare(
            `SELECT DISTINCT role FROM users WHERE is_active = 1
             AND clinic_id = (SELECT id FROM clinics ORDER BY rowid LIMIT 1)`,
          )
          .all() as Array<{ role: string }>
      ).map((row) => row.role),
    );
    return {
      demoMode: this.config.demoMode,
      clinicName: clinic?.name ?? 'AarogyaOS',
      tagline: 'The calm OPD workspace',
      // Upgrade-safe: an old local DB has no new assistant/patient demo account
      // yet, so don't advertise a tile that would 404. Fresh seeds show all 8.
      demoRoles: this.config.demoMode ? DEMO_ROLES.filter((role) => present.has(role.role)) : [],
    };
  }

  login(rawBody: unknown, res: Response, ip: string) {
    const body = requireBody(rawBody);
    const v = new Validator();
    const email = v.email(body.email);
    const password = v.str(body.password, 'password', { max: 200 });
    v.assert();

    const key = `${ip}:${email}`;
    this.throttle(key);
    const row = loadUserByEmail(this.db, email);
    if (!row || row.is_active !== 1 || !verifyPassword(password, row.password_hash)) {
      this.noteFailure(key);
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
    }
    this.attempts.delete(key);
    this.db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(nowIso(), row.id);
    createSession(this.db, res, row.id, this.config.secureCookies);
    writeAudit(
      this.db,
      { clinicId: row.clinic_id, userId: row.id, role: row.role },
      'auth.login',
      'user',
      row.id,
      { role: row.role },
    );
    return { user: publicUserFromRow(row) };
  }

  demoLogin(rawBody: unknown, res: Response) {
    if (!this.config.demoMode) {
      throw new AppError(403, 'DEMO_DISABLED', 'Demo access is turned off for this clinic.');
    }
    const body = requireBody(rawBody);
    if (typeof body.role !== 'string' || !ALL_ROLES.includes(body.role as Role)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Choose a valid demo role.', [
        { field: 'role', message: 'Choose one of the demo roles.' },
      ]);
    }
    const role = body.role as Role;
    const userId = pickDemoUserId(this.db, role);
    if (!userId) {
      throw new AppError(404, 'DEMO_USER_NOT_FOUND', 'No active demo user exists for this role.');
    }
    const row = loadUserById(this.db, userId);
    this.db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(nowIso(), row.id);
    createSession(this.db, res, row.id, this.config.secureCookies);
    writeAudit(
      this.db,
      { clinicId: row.clinic_id, userId: row.id, role: row.role },
      'auth.demo_login',
      'user',
      row.id,
      { role: row.role },
    );
    return { user: publicUserFromRow(row) };
  }

  logout(auth: AuthContext, res: Response): void {
    destroySession(this.db, auth.tokenHash, res);
  }
}
