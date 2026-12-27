/**
 * Browser-local AarogyaOS API for the GitHub Pages demo.
 *
 * The real build talks to NestJS (cookie session + SQLite). This module boots
 * the SAME NestJS service classes against an sql.js SQLite database loaded
 * from the real seeded snapshot, and persists every change to localStorage.
 * There is no server process, cookie, network call or shared patient data.
 */
import initSqlJs from 'sql.js';
import sqlWasmUrl from 'sql.js/dist/sql-wasm.wasm?url';

import { AdminService } from '../../../backend/src/modules/admin/admin.service';
import { AccessService } from '../../../backend/src/modules/access/access.service';
import { BillingService } from '../../../backend/src/modules/billing/billing.service';
import { IntakeService } from '../../../backend/src/modules/intake/intake.service';
import { PortalService } from '../../../backend/src/modules/portal/portal.service';
import { AppointmentsService } from '../../../backend/src/modules/appointments/appointments.service';
import { CareService } from '../../../backend/src/modules/care/care.service';
import { DoctorService } from '../../../backend/src/modules/doctor/doctor.service';
import { LabService } from '../../../backend/src/modules/lab/lab.service';
import { NotificationsService } from '../../../backend/src/modules/notifications/notifications.service';
import { PatientsService } from '../../../backend/src/modules/patients/patients.service';
import { PharmacyService } from '../../../backend/src/modules/pharmacy/pharmacy.service';
import { VisitsService } from '../../../backend/src/modules/visits/visits.service';
import { AppError } from '../../../backend/src/shared/errors';
import { writeAudit } from '../../../backend/src/shared/domain';
import { ALL_ROLES, type AuthContext, type Role } from '../../../backend/src/shared/types';
import { hasPermission, type Permission } from '../../../backend/src/shared/permissions';
import { Validator, requireBody } from '../../../backend/src/shared/validation';

import { nowIso, wrapSqlJsDatabase, type Db } from '@/lib/demo/db';
import {
  hashPassword,
  loadUserByEmail,
  loadUserById,
  pickDemoUserId,
  publicUserFromRow,
  verifyPassword,
} from '@/lib/demo/auth-shim';
import {
  registerLocalApiHandler,
  type ApiOptions,
} from '@/lib/local-api-bridge';

const DB_KEY = 'aarogya-pages-demo-db-v2';
const SESSION_KEY = 'aarogya-pages-demo-session-v1';

const DEMO_ROLES: Array<{
  role: Role;
  label: string;
  description: string;
  icon: string;
}> = [
  { role: 'doctor', label: 'Doctor', description: 'Today’s OPD, consultations & patient stories', icon: 'stethoscope' },
  { role: 'assistant', label: 'Doctor Assistant', description: 'Delegate roles, manage the team & coordinate care', icon: 'clipboard-list' },
  { role: 'receptionist', label: 'Reception', description: 'Register, book slots & record initial vitals', icon: 'concierge-bell' },
  { role: 'nurse', label: 'Nurse', description: 'Care floor, vitals & observations', icon: 'heart-pulse' },
  { role: 'pharmacist', label: 'Pharmacist', description: 'Dispense prescriptions & watch stock', icon: 'pill' },
  { role: 'lab', label: 'Lab Technician', description: 'Patient details, tests & report waiting times', icon: 'flask-conical' },
  { role: 'admin', label: 'Platform admin', description: 'Full access — team, roles, billing & audit', icon: 'shield-check' },
  { role: 'patient', label: 'Patient', description: 'Own prescriptions, lab reports & payment receipts', icon: 'heart-pulse' },
];
const LOCAL_AUTH: Pick<AuthContext, 'tokenHash' | 'expiresAt'> = {
  tokenHash: 'browser-local-demo',
  expiresAt: '2099-12-31T23:59:59.000Z',
};

interface DemoEngine {
  sqlDb: { export(): Uint8Array };
  db: any;
  admin: AdminService;
  access: AccessService;
  billing: BillingService;
  intake: IntakeService;
  portal: PortalService;
  appointments: AppointmentsService;
  care: CareService;
  doctor: DoctorService;
  lab: LabService;
  notifications: NotificationsService;
  patients: PatientsService;
  pharmacy: PharmacyService;
  visits: VisitsService;
}

let enginePromise: Promise<DemoEngine> | null = null;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch (error) {
    console.warn('AarogyaOS local demo could not persist to localStorage.', error);
  }
}

function seedUrl(): string {
  const url = new URL(window.location.href);
  url.hash = '';
  url.search = '';
  url.pathname = url.pathname.replace(/index\.html$/, '');
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return new URL('demo/aarogya-demo.db', url).toString();
}

async function loadSeedBytes(): Promise<Uint8Array> {
  const saved = readStorage(DB_KEY);
  if (saved) {
    try {
      const parsed = base64ToBytes(saved);
      if (parsed.byteLength > 0) return parsed;
    } catch {
      // Corrupt or old browser state: fall back to the fresh seeded snapshot.
      writeStorage(DB_KEY, null);
    }
  }
  const response = await fetch(seedUrl(), { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`The local demo snapshot could not be loaded (${response.status}).`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  writeStorage(DB_KEY, bytesToBase64(bytes));
  return bytes;
}

async function createEngine(): Promise<DemoEngine> {
  const SQL = await initSqlJs({ locateFile: () => sqlWasmUrl });
  const sqlDb = new SQL.Database(await loadSeedBytes());
  sqlDb.exec('PRAGMA foreign_keys = ON;');
  const db = wrapSqlJsDatabase(sqlDb) as unknown as Db;
  return {
    sqlDb,
    db,
    admin: new AdminService(db as never),
    access: new AccessService(db as never),
    billing: new BillingService(db as never),
    intake: new IntakeService(db as never),
    portal: new PortalService(db as never, new BillingService(db as never)),
    appointments: new AppointmentsService(db as never),
    care: new CareService(db as never),
    doctor: new DoctorService(db as never),
    lab: new LabService(db as never),
    notifications: new NotificationsService(db as never),
    patients: new PatientsService(db as never),
    pharmacy: new PharmacyService(db as never),
    visits: new VisitsService(db as never),
  };
}

async function getEngine(): Promise<DemoEngine> {
  if (!enginePromise) enginePromise = createEngine();
  return enginePromise;
}

function persist(engine: DemoEngine): void {
  writeStorage(DB_KEY, bytesToBase64(engine.sqlDb.export()));
}

function currentAuth(engine: DemoEngine): AuthContext | null {
  const userId = readStorage(SESSION_KEY);
  if (!userId) return null;
  const row = loadUserById(engine.db, userId);
  if (!row || Number(row.is_active) !== 1) {
    writeStorage(SESSION_KEY, null);
    return null;
  }
  return { ...LOCAL_AUTH, user: publicUserFromRow(row) };
}

function requireAuth(auth: AuthContext | null): AuthContext {
  if (!auth) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
  }
  return auth;
}

function permit(auth: AuthContext | null, permission: Permission): AuthContext {
  const present = requireAuth(auth);
  if (!hasPermission(present.user, permission)) {
    throw new AppError(403, 'FORBIDDEN', 'Your role does not have access to this area.', {
      required: permission,
      actualRole: present.user.role,
    });
  }
  return present;
}

function setSignedIn(userId: string | null): void {
  writeStorage(SESSION_KEY, userId);
}

interface RouteContext {
  engine: DemoEngine;
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
  auth: AuthContext | null;
}

function auditAuth(
  engine: DemoEngine,
  row: any,
  action: 'auth.login' | 'auth.demo_login',
): void {
  writeAudit(
    engine.db,
    { clinicId: row.clinic_id, userId: row.id, role: row.role },
    action,
    'user',
    row.id,
    { role: row.role },
  );
}

function authConfig(c: RouteContext) {
  const clinic = c.engine.db
    .prepare('SELECT name, city FROM clinics ORDER BY rowid LIMIT 1')
    .get() as { name?: string } | undefined;
  return {
    demoMode: true,
    clinicName: clinic?.name ?? 'AarogyaOS',
    tagline: 'The calm OPD workspace',
    demoRoles: DEMO_ROLES,
  };
}

function authSignup(c: RouteContext) {
  const body = requireBody(c.body);
  const v = new Validator();
  const fullName = v.str(body.fullName, 'fullName', { min: 2, max: 120 });
  const email = v.email(body.email);
  const phone = v.phone(body.phone, 'phone');
  const password = v.str(body.password, 'password', { min: 8, max: 200 });
  v.assert();
  const clinic = c.engine.db
    .prepare('SELECT id FROM clinics ORDER BY rowid LIMIT 1')
    .get() as { id?: string } | undefined;
  if (!clinic?.id) throw new AppError(503, 'CLINIC_NOT_READY', 'Clinic setup is not complete yet.');
  const existing = c.engine.db
    .prepare('SELECT id FROM users WHERE lower(email) = lower(?)')
    .get(email);
  if (existing) {
    throw new AppError(
      409,
      'EMAIL_TAKEN',
      'An account with this email already exists. Sign in or use another email.',
    );
  }
  const id = crypto.randomUUID();
  c.engine.db
    .prepare(
      `INSERT INTO users
         (id, clinic_id, full_name, email, password_hash, role, phone, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, 'pending', ?, 0, ?)`,
    )
    .run(id, clinic.id, fullName, email, hashPassword(password), phone, nowIso());
  writeAudit(
    c.engine.db,
    { clinicId: clinic.id, userId: null, role: null },
    'auth.signup_requested',
    'user',
    id,
    { email, fullName },
  );
  return {
    status: 'pending',
    email,
    message: 'Signup received. A clinic manager must assign your role before you can sign in.',
  };
}

function authLogin(c: RouteContext) {
  const body = requireBody(c.body);
  const v = new Validator();
  const email = v.email(body.email);
  const password = v.str(body.password, 'password', { max: 200 });
  v.assert();
  const row = loadUserByEmail(c.engine.db, email);
  if (!row || !verifyPassword(password, row.password_hash)) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
  }
  if (Number(row.is_active) !== 1) {
    if (row.role === 'pending') {
      throw new AppError(
        403,
        'SIGNUP_PENDING',
        'Your signup is waiting for a clinic manager to assign your role.',
      );
    }
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
  }
  c.engine.db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(nowIso(), row.id);
  auditAuth(c.engine, row, 'auth.login');
  setSignedIn(row.id);
  return { user: publicUserFromRow(row) };
}

function authDemo(c: RouteContext) {
  const body = requireBody(c.body);
  if (typeof body.role !== 'string' || !ALL_ROLES.includes(body.role as Role)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Choose a valid demo role.', [
      { field: 'role', message: 'Choose one of the demo roles.' },
    ]);
  }
  const role = body.role as Role;
  const userId = pickDemoUserId(c.engine.db, role);
  if (!userId) {
    throw new AppError(404, 'DEMO_USER_NOT_FOUND', 'No active demo user exists for this role.');
  }
  const row = loadUserById(c.engine.db, userId);
  c.engine.db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(nowIso(), row.id);
  auditAuth(c.engine, row, 'auth.demo_login');
  setSignedIn(row.id);
  return { user: publicUserFromRow(row) };
}

function authLogout(c: RouteContext) {
  requireAuth(c.auth);
  setSignedIn(null);
  return { ok: true };
}

/**
 * The switch below mirrors the controllers 1:1 (paths, roles, service calls).
 * It is deliberately explicit: easier to audit than a magic decorator loader.
 */
function dispatch(c: RouteContext): unknown {
  const { engine: e, method, path, query: q, body, auth } = c;
  const parts = path.split('/').filter(Boolean);

  if (method === 'GET' && path === '/health') {
    e.db.prepare('SELECT 1 AS ok').get();
    return { status: 'ok', db: 'ok', time: nowIso(), service: 'aarogya-os' };
  }
  if (method === 'GET' && path === '/auth/config') return authConfig(c);
  if (method === 'POST' && path === '/auth/signup') return authSignup(c);
  if (method === 'POST' && path === '/auth/login') return authLogin(c);
  if (method === 'POST' && path === '/auth/demo') return authDemo(c);
  if (method === 'GET' && path === '/auth/me') return { user: requireAuth(auth).user };
  if (method === 'POST' && path === '/auth/logout') return authLogout(c);

  if (method === 'GET' && path === '/patients') {
    permit(auth, 'patients.read');
    return e.patients.list(requireAuth(auth), q.get('q') ?? undefined);
  }
  if (method === 'POST' && path === '/patients') {
    permit(auth, 'patients.create');
    return e.patients.create(requireAuth(auth), body);
  }
  if (method === 'GET' && parts.length === 2 && parts[0] === 'patients') {
    permit(auth, 'patients.read');
    return e.patients.get(requireAuth(auth), decodeURIComponent(parts[1]));
  }
  if (method === 'GET' && path === '/search') {
    permit(auth, 'patients.read');
    return e.patients.search(requireAuth(auth), q.get('q') ?? undefined);
  }

  if (method === 'GET' && path === '/reception/overview') {
    permit(auth, 'appointments.read');
    return e.appointments.receptionOverview(requireAuth(auth), q.get('date') ?? undefined);
  }
  if (method === 'POST' && path === '/appointments') {
    permit(auth, 'appointments.manage');
    return e.appointments.book(requireAuth(auth), body);
  }
  if (method === 'POST' && parts.length === 3 && parts[0] === 'appointments' && parts[2] === 'check-in') {
    permit(auth, 'appointments.manage');
    return e.appointments.checkIn(requireAuth(auth), decodeURIComponent(parts[1]));
  }
  if (method === 'POST' && parts.length === 3 && parts[0] === 'appointments' && parts[2] === 'cancel') {
    permit(auth, 'appointments.manage');
    return e.appointments.cancel(requireAuth(auth), decodeURIComponent(parts[1]), body);
  }
  if (method === 'POST' && parts.length === 3 && parts[0] === 'appointments' && parts[2] === 'start-consult') {
    permit(auth, 'appointments.consult');
    return e.appointments.startConsult(requireAuth(auth), decodeURIComponent(parts[1]));
  }
  if (method === 'GET' && path === '/doctor/overview') {
    permit(auth, 'doctor.dashboard');
    return e.doctor.overview(requireAuth(auth));
  }

  if (method === 'GET' && parts.length === 2 && parts[0] === 'visits') {
    permit(auth, 'visits.read');
    return e.visits.get(requireAuth(auth), decodeURIComponent(parts[1]));
  }
  if (method === 'PUT' && parts.length === 2 && parts[0] === 'visits') {
    permit(auth, 'visits.write');
    return e.visits.saveDraft(requireAuth(auth), decodeURIComponent(parts[1]), body);
  }
  if (method === 'POST' && parts.length === 3 && parts[0] === 'visits' && parts[2] === 'finalize') {
    permit(auth, 'visits.write');
    return e.visits.finalize(requireAuth(auth), decodeURIComponent(parts[1]), body);
  }

  if (method === 'GET' && path === '/lab/orders') {
    permit(auth, 'labs.read');
    return e.lab.list(requireAuth(auth), q.get('status') ?? undefined);
  }
  if (method === 'PATCH' && parts.length === 3 && parts[0] === 'lab' && parts[1] === 'orders') {
    permit(auth, 'labs.manage');
    return e.lab.update(requireAuth(auth), decodeURIComponent(parts[2]), body);
  }

  if (method === 'GET' && path === '/pharmacy/prescriptions') {
    permit(auth, 'pharmacy.read');
    return e.pharmacy.prescriptions(requireAuth(auth));
  }
  if (method === 'POST' && parts.length === 4 && parts[0] === 'pharmacy' && parts[1] === 'prescriptions' && parts[3] === 'dispense') {
    permit(auth, 'pharmacy.dispense');
    return e.pharmacy.dispense(requireAuth(auth), decodeURIComponent(parts[2]), body);
  }
  if (method === 'GET' && path === '/pharmacy/inventory') {
    permit(auth, 'inventory.read');
    return e.pharmacy.inventory(requireAuth(auth), q.get('q') ?? undefined);
  }
  if (method === 'POST' && parts.length === 4 && parts[0] === 'pharmacy' && parts[1] === 'inventory' && parts[3] === 'restock') {
    permit(auth, 'inventory.manage');
    return e.pharmacy.restock(requireAuth(auth), decodeURIComponent(parts[2]), body);
  }

  if (method === 'GET' && path === '/nurse/daycare') {
    permit(auth, 'care.read');
    return e.care.list(requireAuth(auth), q.get('date') ?? undefined);
  }
  if (method === 'PATCH' && parts.length === 3 && parts[0] === 'nurse' && parts[1] === 'daycare') {
    permit(auth, 'care.manage');
    return e.care.update(requireAuth(auth), decodeURIComponent(parts[2]), body);
  }

  if (method === 'GET' && path === '/intake') {
    permit(auth, 'intake.read');
    return e.intake.list(requireAuth(auth), q.get('date') ?? undefined);
  }
  if (method === 'GET' && parts.length === 3 && parts[0] === 'intake' && parts[1] === 'appointment') {
    permit(auth, 'intake.read');
    return e.intake.get(requireAuth(auth), decodeURIComponent(parts[2]));
  }
  if (method === 'PUT' && parts.length === 3 && parts[0] === 'intake' && parts[1] === 'appointment') {
    permit(auth, 'intake.record');
    return e.intake.record(requireAuth(auth), decodeURIComponent(parts[2]), body);
  }

  if (method === 'GET' && path === '/billing/receipts') {
    permit(auth, 'billing.read');
    return e.billing.list(requireAuth(auth), q.get('patientId') ?? undefined);
  }
  if (method === 'POST' && path === '/billing/receipts') {
    permit(auth, 'billing.manage');
    return e.billing.create(requireAuth(auth), body);
  }
  if (method === 'GET' && parts.length === 3 && parts[0] === 'billing' && parts[1] === 'receipts') {
    permit(auth, 'billing.read');
    return e.billing.get(requireAuth(auth), decodeURIComponent(parts[2]));
  }

  if (method === 'GET' && path === '/portal/overview') {
    permit(auth, 'patient.portal');
    return e.portal.overview(requireAuth(auth));
  }

  if (method === 'GET' && path === '/access/roles') {
    permit(auth, 'staff.read');
    return e.access.roles(requireAuth(auth));
  }
  if (method === 'POST' && path === '/access/roles') {
    permit(auth, 'roles.manage');
    return e.access.createRole(requireAuth(auth), body);
  }
  if (method === 'PATCH' && parts.length === 3 && parts[0] === 'access' && parts[1] === 'roles') {
    permit(auth, 'roles.manage');
    return e.access.updateRole(requireAuth(auth), decodeURIComponent(parts[2]), body);
  }
  if (method === 'GET' && path === '/access/users') {
    permit(auth, 'staff.read');
    return e.access.users(requireAuth(auth));
  }
  if (method === 'POST' && path === '/access/users') {
    permit(auth, 'staff.manage');
    return e.access.createUser(requireAuth(auth), body);
  }
  if (method === 'PATCH' && parts.length === 3 && parts[0] === 'access' && parts[1] === 'users') {
    permit(auth, 'staff.manage');
    return e.access.updateUser(requireAuth(auth), decodeURIComponent(parts[2]), body);
  }

  if (method === 'GET' && path === '/admin/overview') {
    permit(auth, 'admin.overview');
    return e.admin.overview(requireAuth(auth));
  }
  if (method === 'GET' && path === '/admin/users') {
    permit(auth, 'staff.read');
    return e.access.users(requireAuth(auth));
  }
  if (method === 'POST' && path === '/admin/users') {
    permit(auth, 'staff.manage');
    return e.access.createUser(requireAuth(auth), body);
  }
  if (method === 'PATCH' && parts.length === 3 && parts[0] === 'admin' && parts[1] === 'users') {
    permit(auth, 'staff.manage');
    return e.access.updateUser(requireAuth(auth), decodeURIComponent(parts[2]), body);
  }
  if (method === 'GET' && path === '/admin/audit') {
    permit(auth, 'admin.audit.read');
    return e.admin.audit(requireAuth(auth), q.get('limit') ?? undefined);
  }

  if (method === 'GET' && path === '/notifications') {
    requireAuth(auth);
    return e.notifications.list(requireAuth(auth), q.get('limit') ?? undefined);
  }
  if (method === 'PATCH' && parts.length === 3 && parts[0] === 'notifications' && parts[2] === 'read') {
    requireAuth(auth);
    return e.notifications.markRead(requireAuth(auth), decodeURIComponent(parts[1]));
  }
  if (method === 'POST' && path === '/notifications/read-all') {
    requireAuth(auth);
    return e.notifications.readAll(requireAuth(auth));
  }

  throw new AppError(404, 'NOT_FOUND', 'API route not found.');
}

export async function localApiRequest<T>(
  path: string,
  options: ApiOptions = {},
): Promise<T> {
  const engine = await getEngine();
  const url = new URL(path, 'https://aarogya.local');
  const context: RouteContext = {
    engine,
    method: (options.method ?? 'GET').toUpperCase(),
    path: url.pathname,
    query: url.searchParams,
    body: options.body,
    auth: currentAuth(engine),
  };
  try {
    return dispatch(context) as T;
  } finally {
    // Writes happen synchronously inside the service methods; even a rolled-
    // back transaction is safe to re-save. This makes reloads lossless.
    persist(engine);
  }
}

export function resetLocalDemo(): void {
  writeStorage(DB_KEY, null);
  writeStorage(SESSION_KEY, null);
  enginePromise = null;
  window.location.hash = '#/login';
  window.location.reload();
}

export function installLocalDemoApi(): void {
  registerLocalApiHandler(localApiRequest);
  (window as unknown as { __aarogyaLocalDemo?: unknown }).__aarogyaLocalDemo = {
    reset: resetLocalDemo,
  };
}
