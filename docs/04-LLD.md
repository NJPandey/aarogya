# AarogyaOS — Low-Level Design (LLD)

**Version:** 1.3.0 (permission-based RBAC, intake vitals, receipts, patient portal + interactive Pages demo) · **Implements:** [PRD](01-PRD.md) / [HLD](03-HLD.md)

Contents: [1. Conventions](#1-conventions) · [2. Database design](#2-database-design) · [3. Server modules](#3-server-modules) · [4. State machines](#4-state-machines) · [5. API contract](#5-api-contract) · [6. Frontend design](#6-frontend-design) · [7. Validation rules](#7-validation-rules) · [8. Seed data](#8-seed-data) · [9. Test seams](#9-test-seams)

---

## 1. Conventions

- **Language/runtime:** TypeScript strict mode; Node.js ≥ 22.5 (built-in `node:sqlite`) — development and CI use Node **24**. API code is CommonJS (NestJS `tsc` build); Next/React code is ESM via Next's bundler.
- **API entry:** `backend/src/main.ts` opens the DB, registers `AppModule.register(db, config)` and `CoreModule.register(db, config)`, then runs `bootstrap()` (global `/api` prefix, Helmet). Tests call the same dynamic modules with an isolated in-memory DB through `makeWorld()`; there is no global DB singleton.
- **Web entry:** Next.js 16 App Router. Server components await `params`/`searchParams` and wrap client workflows; `next.config.mjs` rewrites `/api/:path*` to `API_ORIGIN` (default `http://127.0.0.1:8787`).
- **Time:** `nowIso()` = UTC ISO string; `todayInClinic(tz)` = `YYYY-MM-DD` in `CLINIC_TZ` (default `Asia/Kolkata`). Dates in forms use local date strings.
- **camelCase boundary:** DB columns are snake_case; API responses are camelCase; explicit mapper functions (`mapVisit`, `mapPatient`, …) in `shared/domain.ts` keep this consistent.
- **IDs:** UUID v4 from `crypto.randomUUID()`.
- **Error class:** `AppError(status, code, message, details?)`; global `AllExceptionsFilter` (registered in `bootstrap.ts`) sends `{error:{code,message,details}}` for both `AppError` and Nest exceptions.
- **Transactions:** `withTransaction(db, fn)` issues `BEGIN IMMEDIATE` … `COMMIT`, `ROLLBACK` on error. Used for create patient, create appointment, draft save, finalize, dispense, lab result completion.
- **Auth context:** Nest global guards run in order: `AuthGuard` reads the `aarogya_session` cookie, resolves the hashed session (joins active user + its clinic role row) and sets `req.auth = {user, tokenHash, expiresAt}`; `PermissionsGuard` enforces `@RequirePermissions('capability')` metadata (admin `*` wildcard). Decorators: `@Public()`, `@RequirePermissions(...)`. `PublicUser` carries `roleId, roleName, level, permissions[], homePath, managerId, patientId`. All DB queries include `clinic_id`/ownership predicates.
- **Password hashing:** `scrypt(password, salt, 64)`; stored as `scrypt$<saltHex>$<hashHex>`; `timingSafeEqual`.
- **Session token:** 32 random bytes base64url sent in cookie; DB stores SHA-256 hex. Expiry 7 days. Deactivation deletes sessions and the guard JOIN checks `u.is_active`.
- **Clinic roles:** built-in `admin` (100), `doctor` (80), `assistant` (60), `receptionist`/`nurse`/`pharmacist`/`lab` (40), `patient` (10); plus custom clinic roles. Roles are `roles` rows with a permission list; see [RBAC guide](11-RBAC-AND-ROLE-GUIDE.md).
- **Database location:** repo-root `data/aarogya.db` by default (`database/paths.ts` resolves from module location, so workspace cwd does not matter); `DB_PATH` overrides it; Docker uses `/app/data/aarogya.db`.

### Folder structure

```
backend/src/
  main.ts / bootstrap.ts / app.module.ts / core.module.ts
  config/           app.config.ts (typed env → RuntimeConfig → AppConfig)
  shared/           auth.ts  guards.ts  errors.ts  validation.ts  domain.ts
                    permissions.ts  roles.ts  visit-payload.ts  types.ts  tokens.ts
                    openapi.models.ts  openapi.decorators.ts
  version.ts        APP_VERSION shared with Swagger info
  database/         db.ts  seed.ts  paths.ts
  modules/          auth/ meta/ access/ patients/ appointments/ doctor/ visits/
                    intake/ lab/ pharmacy/ care/ billing/ portal/ admin/ notifications/
                    <name>.module.ts  <name>.controller.ts  <name>.service.ts
  scripts/          reset-db.ts  backup-db.ts  create-admin.ts
backend/test/      auth-rbac, access-hierarchy, role-lanes, role-migration,
                    patients-appointments, clinical-flow, closed-loops,
                    admin-notifications, openapi, unit-validation, app-config,
                    architecture, helpers.ts  (13 files)
backend/vitest.config.mts  tsconfig.json  tsconfig.build.json

frontend/src/app/   layout.tsx  page.tsx  login/  not-found.tsx
  (app)/layout.tsx  (app)/doctor/{page,consult/[appointmentId]/...}
  (app)/patients/{page,[id]/...}  (app)/prescriptions/[visitId]/...
  (app)/reception  (app)/nurse  (app)/pharmacy[/inventory]  (app)/lab
  (app)/team  (app)/billing  (app)/patient
  (app)/admin/{page,team/page,audit/page} (legacy team page redirects to /team)
frontend/src/components/  app-shell.tsx  ui.tsx  prescription-sheet.tsx
  register-patient-modal.tsx  intake-vitals-modal.tsx  providers.tsx  toast.tsx  art.tsx
frontend/src/lib/   api.ts auth.tsx types.ts format.ts access.ts catalog.ts
                    audit.ts hooks.ts
frontend/public/    manifest.webmanifest favicon.svg icon-192.png icon-512.png apple-touch-icon.png
frontend/tests/   logic.test.ts · ui.test.tsx · login.test.tsx ·
                    prescription-sheet.test.tsx · setup.ts
frontend/src/demo/  main.tsx  routes.tsx  local-api.ts
                    next-navigation.ts  next-link.tsx  local-demo-bar.tsx
frontend/src/lib/demo/  db.ts  auth-shim.ts  nest-shim.ts  crypto-shim.ts
frontend/vite.config.mts · frontend/index.html · playwright.demo.config.ts
e2e/aarogya.spec.ts   playwright.config.ts   scripts/e2e-api.ts
docs/ · data/ (gitignored DB) · backups/ (gitignored)
```

---

## 2. Database design

SQLite, `PRAGMA foreign_keys=ON`, `PRAGMA journal_mode=WAL`, `PRAGMA busy_timeout=5000`.
All timestamp columns are TEXT ISO-8601 UTC. All date columns are TEXT `YYYY-MM-DD`. Boolean columns are INTEGER 0/1.

### 2.1 `clinics`
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| name | TEXT NOT NULL | display brand |
| city, address, phone, email | TEXT NOT NULL | |
| timezone | TEXT NOT NULL DEFAULT 'Asia/Kolkata' | |
| patient_prefix | TEXT NOT NULL DEFAULT 'A1' | e.g. `A1-0001` |
| next_patient_seq | INTEGER NOT NULL DEFAULT 1 | incremented transactionally |
| plan_name | TEXT NOT NULL DEFAULT 'Clinic Pro' | |
| plan_price_inr | INTEGER NOT NULL DEFAULT 5999 | paise not needed, whole rupees |
| plan_renewal_date | TEXT NOT NULL | YYYY-MM-DD |
| plan_seats | INTEGER NOT NULL DEFAULT 15 | |
| created_at | TEXT NOT NULL | |

### 2.2 `users`
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| clinic_id | TEXT NOT NULL FK clinics(id) | |
| full_name | TEXT NOT NULL | |
| email | TEXT NOT NULL UNIQUE | stored lowercase |
| password_hash | TEXT NOT NULL | never serialized |
| role | TEXT NOT NULL | key in `roles` (clinic, key); `pending` is allowed while a signup awaits manager approval; no fixed CHECK after 1.3 migration |
| title | TEXT | e.g. "General Physician" |
| specialization | TEXT | e.g. "Internal Medicine" |
| registration_no | TEXT | medical council reg. |
| phone | TEXT | |
| is_active | INTEGER NOT NULL DEFAULT 1 | |
| created_at | TEXT NOT NULL | |
| last_login_at | TEXT | |
| manager_id | TEXT FK users(id) | creator/manager set by delegated account creation |
| patient_id | TEXT | patient record linked to a patient-portal account |
| created_by | TEXT FK users(id) | creating actor |

Indexes: `users(clinic_id, role, is_active)`, `users(manager_id)`, `users(patient_id)`.

### 2.2.1 `roles`
`id` TEXT PK · `clinic_id` TEXT NOT NULL FK clinics(id) · `key` TEXT NOT NULL · `name` TEXT NOT NULL · `description` TEXT NOT NULL default '' · `level` INTEGER NOT NULL CHECK 1–100 · `permissions` TEXT NOT NULL default '[]' (JSON array of capability keys; admin is `["*"]`) · `home_path` TEXT NOT NULL · `is_system` INTEGER default 0 · `is_active` INTEGER default 1 · `created_by` TEXT FK users(id) · `created_at`, `updated_at` TEXT NOT NULL. UNIQUE(clinic_id, key). Index `roles(clinic_id, level)`. Seeded by `ensureSystemRoles`; custom keys are `custom-<8hex>`.

### 2.2.2 `intake_vitals`
`id` PK · `clinic_id` NOT NULL · `appointment_id` NOT NULL UNIQUE FK appointments(id) · `patient_id` NOT NULL FK patients(id) · `recorded_by` TEXT FK users(id) · `recorded_at`, `updated_at` TEXT NOT NULL · `weight_kg` REAL · `height_cm` REAL · `bp_systolic`, `bp_diastolic`, `pulse` INTEGER · `temperature_c` REAL · `spo2` INTEGER · `blood_sugar_mg_dl` REAL · `notes` TEXT default ''. Indexes: clinic/date + patient. BMI is derived, never stored. One row per appointment (upsert).

### 2.2.3 `payment_receipts`
`id` PK · `clinic_id` NOT NULL · `patient_id` NOT NULL FK patients(id) · `visit_id` TEXT FK visits(id) nullable · `receipt_no` TEXT NOT NULL (clinic sequence `R-00001…`) · `amount_inr` INTEGER CHECK > 0 · `category` CHECK in consultation/lab/pharmacy/daycare/procedure/other · `method` CHECK in cash/upi/card/bank/other · `notes` TEXT default '' · `issued_by` TEXT FK users(id) · `issued_at` TEXT NOT NULL. UNIQUE(clinic_id, receipt_no); indexes clinic/date + patient.


### 2.3 `sessions`
`token_hash` TEXT PK · `user_id` TEXT NOT NULL FK users(id) ON DELETE CASCADE · `created_at` TEXT NOT NULL · `expires_at` TEXT NOT NULL.
Index: `sessions(user_id)`, `sessions(expires_at)`.

### 2.4 `patients`
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| clinic_id | TEXT NOT NULL FK clinics(id) | |
| code | TEXT NOT NULL | `A1-0001`; UNIQUE(clinic_id, code) |
| full_name | TEXT NOT NULL | |
| phone | TEXT NOT NULL | normalised 10 digits |
| gender | TEXT NOT NULL CHECK ('female','male','other') | |
| date_of_birth | TEXT NOT NULL | age derived |
| blood_group | TEXT | A+, A−, B+, … nullable |
| address, city | TEXT | |
| emergency_contact_name, emergency_contact_phone | TEXT | |
| created_by | TEXT FK users(id) | |
| created_at, updated_at | TEXT NOT NULL | |

Indexes: `patients(clinic_id, phone)`, `patients(clinic_id, full_name)`, `patients(clinic_id, created_at)`.

### 2.5 `patient_allergies` / `patient_conditions`
Allergy: `id` PK · `patient_id` FK ON DELETE CASCADE · `allergen` NOT NULL · `reaction` TEXT · `severity` CHECK ('mild','moderate','severe') default 'moderate' · `created_at`.
Condition: `id` PK · `patient_id` FK ON DELETE CASCADE · `name` NOT NULL · `since_year` INTEGER · `notes` TEXT · `created_at`.
Indexes on `patient_id`.

### 2.6 `appointments`
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| clinic_id | TEXT NOT NULL | |
| patient_id | TEXT NOT NULL FK patients(id) | |
| doctor_id | TEXT NOT NULL FK users(id) | must be an active doctor |
| appointment_date | TEXT NOT NULL | YYYY-MM-DD |
| slot_time | TEXT NOT NULL | HH:MM, 15-min boundary |
| appointment_type | TEXT NOT NULL CHECK ('opd','followup','daycare') | |
| token_no | INTEGER NOT NULL | sequence per doctor/day, never reused |
| status | TEXT NOT NULL CHECK ('booked','checked_in','in_consult','completed','cancelled') | default booked |
| reason | TEXT | |
| created_by | TEXT FK users(id) | |
| created_at, checked_in_at, started_at, completed_at, cancelled_at | TEXT | |

Indexes:
- `UNIQUE(doctor_id, appointment_date, token_no)`
- `CREATE UNIQUE INDEX uq_active_slot ON appointments(doctor_id, appointment_date, slot_time) WHERE status != 'cancelled'`
- `appointments(clinic_id, appointment_date)`, `appointments(patient_id)`, `appointments(doctor_id, appointment_date, status)`

### 2.7 `visits`
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| clinic_id | TEXT NOT NULL | |
| appointment_id | TEXT NOT NULL UNIQUE FK appointments(id) | one draft/visit per appointment |
| patient_id | TEXT NOT NULL FK patients(id) | |
| doctor_id | TEXT NOT NULL FK users(id) | |
| visit_date | TEXT NOT NULL | appointment date |
| status | TEXT NOT NULL CHECK ('draft','finalized') | default draft |
| chief_complaint | TEXT NOT NULL DEFAULT '' | |
| duration | TEXT NOT NULL DEFAULT '' | e.g. "3 days" |
| severity | INTEGER | 1–10 nullable |
| history_notes, examination_notes, clinical_notes | TEXT NOT NULL DEFAULT '' | |
| temperature_c | REAL | 30–45 |
| bp_systolic, bp_diastolic | INTEGER | |
| pulse | INTEGER | |
| resp_rate | INTEGER | |
| spo2 | INTEGER | |
| weight_kg | REAL | |
| height_cm | REAL | |
| follow_up_date | TEXT | optional, >= visit_date |
| referred_to | TEXT NOT NULL DEFAULT '' | |
| created_at, updated_at | TEXT NOT NULL | |
| finalized_at | TEXT | |
| finalized_by | TEXT FK users(id) | |

Indexes: `visits(patient_id, visit_date)`, `visits(doctor_id, visit_date)`, `visits(clinic_id, status)`.

### 2.8 `visit_diagnoses`
`id` PK · `visit_id` FK ON DELETE CASCADE · `code` NOT NULL · `name` NOT NULL · `type` CHECK ('primary','secondary') default 'primary' · `notes` TEXT default '' · `position` INTEGER default 0.  
Index: `visit_diagnoses(visit_id)`; UNIQUE(visit_id, code).

### 2.9 `prescription_items`
`id` PK · `visit_id` FK ON DELETE CASCADE · `drug_name` NOT NULL · `strength` NOT NULL · `form` NOT NULL default 'Tablet' · `dose` NOT NULL · `frequency` NOT NULL · `timing` TEXT default '' · `duration_days` INTEGER NOT NULL CHECK > 0 · `quantity` INTEGER NOT NULL CHECK > 0 · `instructions` TEXT default '' · `position` INTEGER default 0.
Index: `prescription_items(visit_id)`.

### 2.10 `lab_orders`
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| clinic_id, visit_id, patient_id, doctor_id | TEXT NOT NULL | FK; visit ON DELETE CASCADE |
| test_name | TEXT NOT NULL | |
| test_code | TEXT | optional |
| priority | TEXT NOT NULL CHECK ('routine','urgent') | default routine |
| clinical_note | TEXT NOT NULL DEFAULT '' | |
| status | TEXT NOT NULL CHECK ('ordered','sample_collected','processing','completed') | default ordered |
| result_value | TEXT | nullable |
| result_unit, reference_range | TEXT | nullable |
| result_flag | TEXT CHECK ('normal','high','low','critical') | nullable |
| result_notes | TEXT | nullable |
| performed_by | TEXT FK users(id) | |
| ordered_at | TEXT NOT NULL | |
| sample_collected_at, processing_at, completed_at | TEXT | |

Index: `lab_orders(clinic_id, status)`, `lab_orders(patient_id)`, `lab_orders(doctor_id, completed_at)`; UNIQUE index `(visit_id, test_name COLLATE NOCASE)`.
Status fields `result_value` only settable on completion; after completion no further PATCH (immutable).

### 2.11 `plan_items`
`id` PK · `visit_id` FK ON DELETE CASCADE · `category` CHECK ('advice','exercise','food') · `text` NOT NULL · `position` INTEGER default 0. Index: `plan_items(visit_id)`.

### 2.12 `medicines` (inventory)
`id` PK · `clinic_id` NOT NULL · `name` NOT NULL · `strength` NOT NULL default '' · `form` NOT NULL default 'Tablet' · `unit` NOT NULL default 'tablet' · `stock_qty` INTEGER NOT NULL default 0 · `reorder_level` INTEGER NOT NULL default 10 · `price_inr` REAL NOT NULL default 0 · `batch_no` TEXT · `expiry_date` TEXT · `updated_at` TEXT NOT NULL.
UNIQUE(clinic_id, name, strength, form). Match key for dispensing: `lower(trim(name)) + '|' + lower(trim(strength)) + '|' + lower(trim(form))`.

### 2.13 `pharmacy_dispenses`
`id` PK · `visit_id` TEXT NOT NULL UNIQUE FK visits(id) · `clinic_id` NOT NULL · `dispensed_by` TEXT NOT NULL FK users(id) · `dispensed_at` TEXT NOT NULL · `notes` TEXT default ''.

### 2.14 `daycare_sessions`
`id` PK · `clinic_id` NOT NULL · `appointment_id` NOT NULL UNIQUE FK appointments(id) · `patient_id`, `doctor_id` NOT NULL · `session_date` TEXT NOT NULL · `scheduled_time` TEXT NOT NULL · `planned_procedure` TEXT NOT NULL · `status` CHECK ('scheduled','in_progress','completed','cancelled') default scheduled · `bp_systolic`, `bp_diastolic`, `pulse`, `spo2` INTEGER · `temperature_c` REAL · `weight_kg` REAL · `notes` TEXT NOT NULL default '' · `recorded_by` TEXT FK users(id) · `recorded_at` TEXT · `started_at`, `completed_at`, `created_at`, `updated_at` TEXT.
Index: `daycare_sessions(clinic_id, session_date, status)`.

### 2.15 `notifications`
`id` PK · `clinic_id` NOT NULL · `user_id` NOT NULL FK users(id) ON DELETE CASCADE · `title` NOT NULL · `body` NOT NULL · `kind` CHECK ('info','urgent','lab','pharmacy','appointment','care') default 'info' · `link` TEXT · `is_read` INTEGER default 0 · `created_at` NOT NULL.
Index: `notifications(user_id, is_read, created_at)`.

### 2.16 `audit_logs`
`id` PK · `clinic_id` NOT NULL · `actor_id` TEXT FK users(id) nullable · `actor_role` TEXT · `action` TEXT NOT NULL · `entity_type` TEXT NOT NULL · `entity_id` TEXT · `metadata` TEXT NOT NULL default '{}' · `created_at` TEXT NOT NULL.
Index: `audit_logs(clinic_id, created_at)`; never stores passwords, notes/fields with clinical narrative. Metadata is small, structured and safe (counts, ids, test name, changed keys).

### 2.17 Schema initialization
`db.exec(SCHEMA_SQL)` with `CREATE TABLE IF NOT EXISTS` and `CREATE INDEX IF NOT EXISTS`, then `migrateRoleSchema(db)` in `openDb`. On a 1.2.0 DB it removes the legacy `users.role` CHECK by rebuilding the users table (preserving rows, adding `manager_id`, `patient_id`, `created_by`) with FKs temporarily off; `schema_meta.schema_version` becomes `2`. `main.ts` then calls `ensureSystemRolesForAllClinics(db)` to backfill the eight built-in roles for existing clinics. Demo reset still removes the DB file.

---

## 3. Server modules (NestJS)

`AppModule.register(db, config)` builds the dynamic root module; `CoreModule.register(db, config)` is a `@Global()` infrastructure module providing `DB_TOKEN`/`CONFIG_TOKEN`. Feature modules inject those tokens explicitly, so no decorator-metadata reflection is required at runtime and the app boots under both `tsc` and Vitest/esbuild. `bootstrap.ts` sets the global `/api` prefix and Helmet headers; global guards and `AllExceptionsFilter` are registered there.

| Path | Responsibility |
|---|---|
| `src/shared/guards.ts` | `AuthGuard`, `PermissionsGuard`, `AllExceptionsFilter`, `@Public`, `@RequirePermissions` |
| `src/shared/auth.ts` | `hashPassword`, `verifyPassword`, session creation/lookup with role join, cookie parsing/writing, public user mapper |
| `src/shared/permissions.ts` · `roles.ts` | 27 capability catalogue, system role blueprints, `hasPermission`, `canManageLevel`, `homePathForPermissions`; role-row backfill |
| `src/shared/errors.ts` | `AppError`, `validationError`, error helpers |
| `src/shared/validation.ts` | `Validator`: trimmed text, regex, int/range, enum, dates, phone normalisation, field issues |
| `src/shared/domain.ts` | shared projections (`publicUser`, clinic, appointments, patients), `writeAudit`, notification fan-out, `mapVisit` |
| `src/shared/visit-payload.ts` | `parseDraftPayload(db, visit, input, {finalize})`, child-table persistence, cross-field checks |
| `src/database/db.ts` | `openDb`, schema, pragmas, `withTransaction`, date helpers, row types |
| `src/database/paths.ts` | repo-root-relative `defaultDbPath()` / `defaultBackupDir()` |
| `src/database/seed.ts` | `seedDemo(db)` deterministic synthetic clinic |
| `src/modules/*/*.service.ts` | all domain operations, SQL and transactions |
| `src/modules/*/*.controller.ts` | thin HTTP layer: decorators (`@RequirePermissions`, `@Public`), param/body extraction, service calls |
| `src/scripts/{reset-db,backup-db,create-admin}` | CLI operations; run via npm scripts |
| `backend/test/helpers.ts` | `makeWorld()` → in-memory DB + Nest app + `loginAs(app, role)` cookie agents |

### Auth guard details

```ts
type Permission = string; // keys of ALL_PERMISSIONS in shared/permissions.ts
interface SessionUser {
  id; clinicId; fullName; email; role; roleId; roleName; level: number;
  permissions: Permission[]; homePath; managerId: string | null; patientId: string | null;
  title?; specialization?; registrationNo?; phone?; clinic: ClinicInfo;
}

// AuthGuard.canActivate()
isPublic = Reflect.getMetadata(PUBLIC_KEY, handler) || Reflect.getMetadata(PUBLIC_KEY, class);
if (!isPublic) {
  token = parseCookieHeader(req.headers.cookie)[COOKIE_NAME];
  row = sessionFromToken(db, token);   // JOIN users u, clinics c, roles r (u.role = r.key)
  if (!row) { clear cookie if token present; throw 401 UNAUTHENTICATED; }
  req.auth = { user: publicUserFromRow(row), tokenHash: sha256(token), expiresAt: row.expires_at };
}

// PermissionsGuard.canActivate()
required = Reflect.getAllAndOverride<Permission[]>(PERMISSIONS_KEY, [handler, class]);
if (required?.length) {
  missing = required.filter(p => !hasPermission(req.auth.user, p)); // permissions.includes('*') || includes(p)
  if (missing.length) throw new AppError(403,'FORBIDDEN','…',{required,missing,actualRole:user.role});
}
```

Delegation is not a route guard: `AccessService` checks `canManageLevel(actor, targetLevel)` and, for custom-role grants, the delegation ceiling (`actor.permissions ∪ permissions of roles below actor`). All team/role writes are audited. A `patient.portal` route additionally requires a session-linked `patientId`; data is selected by that id only.
Session cookie options: `httpOnly:true, sameSite:'lax', path:'/', secure:config.secureCookies, maxAge: 7*24*3600*1000`. Cookie name `aarogya_session`.

---

## 4. State machines

### Appointment
```
booked ──check-in──▶ checked_in ──start-consult──▶ in_consult ──finalize──▶ completed
   │                     │
   └──── cancel ─────────┴──▶ cancelled
```
- `check-in` only from `booked`; `cancel` only from `booked|checked_in`; `start-consult` only from `checked_in|in_consult` (idempotent for in_consult); finalize only from in_consult.
- Token numbers are allocated at creation and not reused after cancellation.

### Visit
`draft` (autosave allowed by owning doctor) → `finalized` (read-only). Finalize requires ≥1 diagnosis and chief complaint. Visit is created only via start-consult; GET by appointment is not a creator path.

### Lab order
`ordered → sample_collected → processing → completed`. Each `PATCH` action must match the current state; otherwise 409 `INVALID_TRANSITION`. Completion accepts result fields once; afterwards PATCH returns 409 `LOCKED`.

### Dispense
No row = pending → one row = dispensed (insert-once, UNIQUE visit_id). Second attempt 409 `ALREADY_DISPENSED`.

### Day-care session
`scheduled → in_progress → completed`; optional `cancelled` via appointment cancel when still scheduled. Vitals/notes editable in scheduled/in_progress; locked at completed. Starting sets `started_at`; completion sets `completed_at`. Current state stored; transitions validated.

### Notification
`unread → read` (idempotent). Own user only.

---

## 5. API contract

All paths below are prefixed by `/api`. JSON bodies unless noted. Errors follow `{error:{code,message,details?}}`. All routes except `health`, `auth/config`, `auth/login`, `auth/demo` require a valid session.

### 5.0 OpenAPI 3.1 contract & Swagger UI

The machine-readable contract is generated at runtime by `@nestjs/swagger` from
the controllers and the OpenAPI-only DTOs in `backend/src/shared/openapi.models.ts`
(`ApiErrorResponse`, request DTOs such as `VisitDraftRequest`,
`CreatePatientRequest`, `AdminCreateUserRequest`, …). `configureSwagger()` in
`backend/src/bootstrap.ts` serves:

| Route | Contents |
|---|---|
| `GET /api/docs` | Swagger UI (persisted authorization, request duration, filter) |
| `GET /api/openapi.json` | OpenAPI **3.1.0** JSON |
| `GET /api/openapi.yaml` | The same contract as YAML |

Operations are tagged by clinical lane, grouped with summaries, path/query
parameters, request bodies and the cookie security scheme
`aarogya_session` (session cookie set by `POST /api/auth/login` or `/auth/demo`).
Protected routes document the standard `ApiErrorResponse` envelope for 400 /
401 / 403 / 404 / 409 as applicable. The docs are public metadata, never clinic
rows; all patient/clinical routes still require the session + permission guard.
`openapi.test.ts` locks the generated contract (spec, UI, DTOs, security, error
responses) in CI. The Swagger page is also reachable through the web origin at
`http://127.0.0.1:3000/api/docs` because Next rewrites `/api/*` to Nest.

### 5.1 Meta / auth

| Method & path | Access | Request | Response |
|---|---|---|---|
| `GET /health` | public | — | `{status:'ok', db:'ok', time}` |
| `GET /auth/config` | public | — | `{demoMode, clinicName, tagline, demoRoles:[{role,label,description,icon}]}` |
| `POST /auth/signup` | public | `{fullName,email,phone,password}` | `201 {status:'pending',email,message}` — inserts inactive role `pending`, no cookie; 400 validation; 409 `EMAIL_TAKEN` |
| `POST /auth/login` | public | `{email,password}` | `{user}` + Set-Cookie; 401 `INVALID_CREDENTIALS`; 429 `RATE_LIMITED`; 403 `SIGNUP_PENDING` when password matches a pending signup |
| `POST /auth/demo` | public (if demoMode) | `{role}` | `{user}` + cookie; 403 if demo disabled; picks active seeded user of role (doctor: first active doctor) |
| `GET /auth/me` | auth | — | `{user}` |
| `POST /auth/logout` | auth | — | `{ok:true}`, clears cookie + deletes session |

`user` shape: `{id, clinicId, fullName, email, role, roleId, roleName, level, permissions:[...], homePath, managerId, patientId, title, specialization, registrationNo, phone, clinic:{id,name,city,address,phone,email,timezone,planName,planPriceInr,planRenewalDate,planSeats,patientPrefix}}`. No `password_hash`. `role` is a key (built-in or `custom-xxxxxxxx`). A signup request has `role='pending'`, `is_active=0`, no permissions and no session; it must be approved via `PATCH /access/users/:id {role}` (or legacy `/admin/users/:id`). Approval sets active + manager and writes `user.approved`.

### 5.2 Notifications & search

| Method & path | Access | Request | Response |
|---|---|---|---|
| `GET /notifications?limit=20` | auth (own) | — | `{items:[{id,title,body,kind,link,isRead,createdAt}], unreadCount}` |
| `PATCH /notifications/:id/read` | auth own | — | `{ok:true, unreadCount}` |
| `POST /notifications/read-all` | auth | — | `{ok:true, unreadCount:0}` |
| `GET /search?q=` | `patients.read` | q ≥ 1 | `{patients:[PatientListItem]}` (limit 5) |

### 5.3 Patients

| Method & path | Access | Request | Response |
|---|---|---|---|
| `GET /patients?q=` | `patients.read` | optional q | `{items:[PatientListItem]}`; role-projected flags |
| `POST /patients` | `patients.create` | `{fullName,phone,gender,dateOfBirth,bloodGroup?,address?,city?,emergencyContactName?,emergencyContactPhone?,allergies?:[{allergen,reaction?,severity?}],conditions?:[{name,sinceYear?,notes?}],force?}` | `201 {patient}`; 409 `DUPLICATE_PHONE` details.existing; honoring `force:true` bypasses conflict |
| `GET /patients/:id` | `patients.read` | — | `{patient, appointments?, visits?, labs?, daycareSessions?}` role-projected; appointments only with `appointments.read`, clinical arrays only with `patients.clinical.read`. Lab gets demographics/base patient only. |

`PatientListItem`: `{id, code, fullName, phone, gender, dateOfBirth, age, bloodGroup, city, lastVisitDate, nextAppointmentDate, allergies?: [{allergen,severity}], conditions?: [{name}]}`. For receptionist, `allergies` and `conditions` are omitted.

`patient` in detail: base fields + `allergies`, `conditions` (only doctor/nurse), `stats:{totalVisits,lastVisitDate,followUpDate}`, `clinicalAccess:boolean`. Doctor/nurse also get `visits` (doctor: draft+finalized; nurse: finalized only), `labs`, `daycareSessions`. Receptionist gets none of those arrays except `appointments`.

### 5.4 Reception / appointments

| Method & path | Access | Request | Response |
|---|---|---|---|
| `GET /reception/overview?date=YYYY-MM-DD` | `appointments.read` | date default today | `{date, stats:{total,booked,checkedIn,inConsult,completed,cancelled}, appointments:[AppointmentEnriched], doctors:[DoctorSummary]}` |
| `POST /appointments` | `appointments.manage` | `{patientId,doctorId,date,slot,type,reason?,checkIn?}` | `201 {appointment:AppointmentEnriched}`; 409 `SLOT_TAKEN` / `INVALID_STATE`; 400 validation; 201 side-effects: daycare session |
| `POST /appointments/:id/check-in` | `appointments.manage` | — | `{appointment}`; 409 invalid state |
| `POST /appointments/:id/cancel` | `appointments.manage` | `{reason?}` | `{appointment}`; 409 invalid state |

`AppointmentEnriched`: `{id, patientId, doctorId, date, slot, type, tokenNo, status, reason, createdAt, checkedInAt, startedAt, completedAt, patient:{id,code,fullName,age,gender,phone,allergies?,conditions?}, doctor:{id,fullName,title,specialization}, visitId?}`.

`DoctorSummary`: `{id, fullName, title, specialization, todayCount}`.
Reception overview never includes clinical arrays (only patient flags omitted).
Creating a `daycare` appointment inserts a `daycare_sessions` row (`scheduled`, planned_procedure = reason || "Day care") and notifies active nurses (`kind:'care'`, link `/nurse`). `checkIn:true` sets `checked_in` and timestamp immediately. Token = max(token_no)+1 for doctor/date within the transaction.

### 5.5 Doctor

| Method & path | Access | Request | Response |
|---|---|---|---|
| `GET /doctor/overview` | `doctor.dashboard` | — | `{date, stats:{total,booked,checkedIn,inConsult,completed,resultsReady}, queue:[AppointmentEnriched + visitId], followUps:[{patientId,patientName,age,gender,visitId,visitDate,followUpDate,chiefComplaint}], resultsReady:[{orderId,patientId,patientName,testName,flag,completedAt,visitId}], recentPatients:[{id,fullName,age,gender,code,lastVisitId,lastVisitDate,diagnosis}]}` |
| `POST /appointments/:id/start-consult` | `appointments.consult` | — | `{visit: VisitFull}`; 409 if not checked_in/in_consult; repeat returns existing draft |
| `GET /visits/:id` | `visits.read` | — | `{visit: VisitFull}` for clinical readers; with `visits.read` but no `patients.clinical.read` (pharmacist) returns a narrow prescription projection (no notes/complaint/vitals/labOrders/previous/contact details; meds/dx/allergies kept). 403/404 role-projected |
| `PUT /visits/:id` | `visits.write` (owner draft) | DraftPayload | `{visit: VisitFull, savedAt}`; 409 `VISIT_LOCKED` if finalized |
| `POST /visits/:id/finalize` | `visits.write` (owner draft) | DraftPayload | `{visit: VisitFull}`; 409 if finalized; 400 validation; side-effects: notifications, audit |

`DraftPayload`:
```json
{
  "chiefComplaint": "string", "duration": "string", "severity": 1,
  "historyNotes": "", "examinationNotes": "", "clinicalNotes": "",
  "vitals": {"temperatureC": null, "bpSystolic": null, "bpDiastolic": null,
             "pulse": null, "respRate": null, "spo2": null, "weightKg": null, "heightCm": null},
  "diagnoses": [{"code":"E11.9","name":"Type 2 diabetes mellitus","type":"primary","notes":""}],
  "medicines": [{"drugName":"Metformin","strength":"500 mg","form":"Tablet","dose":"1 tablet",
                 "frequency":"Twice daily","timing":"After food","durationDays":30,"quantity":60,
                 "instructions":""}],
  "labOrders": [{"testName":"HbA1c","testCode":"","priority":"routine","clinicalNote":""}],
  "planItems": [{"category":"exercise","text":"Walk 30 minutes daily"}],
  "followUpDate": "2027-01-25", "referredTo": ""
}
```

`VisitFull`:
```json
{
  "id":"…","appointmentId":"…","patientId":"…","doctorId":"…","doctorName":"…",
  "visitDate":"2026-12-26","status":"draft|finalized",
  "chiefComplaint":"…","duration":"…","severity":6,
  "historyNotes":"…","examinationNotes":"…","clinicalNotes":"…",
  "vitals":{"temperatureC":98.6,"bpSystolic":130,"bpDiastolic":84,"pulse":78,"respRate":16,"spo2":98,"weightKg":72,"heightCm":165,"bmi":26.4},
  "diagnoses":[{"id":"…","code":"…","name":"…","type":"primary","notes":""}],
  "medicines":[{"id":"…","drugName":"…","strength":"…","form":"…","dose":"…","frequency":"…","timing":"…","durationDays":30,"quantity":60,"instructions":""}],
  "labOrders":[{"id":"…","testName":"…","testCode":"","priority":"routine","clinicalNote":"","status":"ordered","resultValue":null,"resultUnit":null,"referenceRange":null,"resultFlag":null,"resultNotes":null,"orderedAt":"…","completedAt":null}],
  "planItems":[{"id":"…","category":"advice","text":"…"}],
  "followUpDate":"…","referredTo":"","createdAt":"…","updatedAt":"…","finalizedAt":null,
  "appointment":{"id":"…","tokenNo":4,"slotTime":"10:00","appointmentType":"opd","status":"in_consult"},
  "patient":{"id":"…","code":"A1-0004","fullName":"…","age":39,"gender":"female","phone":"…","bloodGroup":"B+","dateOfBirth":"…","allergies":[…],"conditions":[…]},
  "clinic":{"name":"…","address":"…","city":"…","phone":"…","email":"…"},
  "doctor":{"id":"…","fullName":"…","title":"…","specialization":"…","registrationNo":"…"},
  "previousVisit":{ "id":"…","visitDate":"…","chiefComplaint":"…","diagnoses":[…],"medicines":[…],"planItems":[…],"vitals":{…},"followUpDate":"…","doctorName":"…" }
}
```
`previousVisit` present only for doctors, latest finalized visit of the same patient before this visit (excluding itself), or `null`.

**Finalize side effects (single transaction):**
1. Save payload exactly like draft-save.
2. Set visit finalized + finalizedAt/by; appointment completed + completedAt.
3. If medicines > 0: notify active `pharmacy.dispense` capability holders (excluding the actor), kind `pharmacy`, link `/pharmacy`.
4. If labOrders > 0: notify active `labs.manage` holders (excluding the actor), kind `lab` (or urgent), link `/lab`.
5. If appointment type = daycare: notify active `care.manage` holders (excluding the actor), kind `care`, link `/nurse`.
6. Audit `visit.finalized` with `{visitId, diagnoses: count, medicines: count, labs: count}`.
7. Return full visit.

### 5.6 Lab

| Method & path | Access | Request | Response |
|---|---|---|---|
| `GET /lab/orders?status=` | `labs.read` | status optional: `active` (not completed) or exact state | `{items:[LabOrderFull]}` |
| `PATCH /lab/orders/:id` | `labs.manage` | `{action:'collect'|'process'|'complete', resultValue?, resultUnit?, referenceRange?, resultFlag?, resultNotes?}` | `{order:LabOrderFull}`; 400 validation; 409 `INVALID_TRANSITION` / `LOCKED` |

`LabOrderFull`: `{id,testName,testCode,priority,clinicalNote,status,resultValue,resultUnit,referenceRange,resultFlag,resultNotes,orderedAt,sampleCollectedAt,processingAt,completedAt,visitId,patient:{id,code,fullName,age,gender,phone},doctorName,appointment:{tokenNo,visitDate,type}}`.

On `complete`: requires non-empty `resultValue` (≤2000 chars) and `resultFlag` in enum. Sets `completedAt`, `performedBy`; inserts notification to ordering doctor (`kind:'lab'`, link `/patients/{patientId}?tab=labs`). Audit `lab.result_released` with `{testName, flag}`.
`GET` sort: active first (`ordered`,`sample_collected`,`processing`,`completed`), urgent before routine, then ordered_at ascending within active; completed newest first. Implement via two ordered lists or CASE in SQL.

### 5.7 Pharmacy

| Method & path | Access | Request | Response |
|---|---|---|---|
| `GET /pharmacy/prescriptions` | `pharmacy.read` | — | `{items:[PharmacyRx]}` (pending first then dispensed newest) |
| `POST /pharmacy/prescriptions/:visitId/dispense` | `pharmacy.dispense` | `{notes?}` | `{ok:true, dispensedAt, visitId}`; 409 `ALREADY_DISPENSED` / `INSUFFICIENT_STOCK` details.shortages |
| `GET /pharmacy/inventory?q=` | `inventory.read` | optional q | `{items:[InventoryItem]}` |
| `POST /pharmacy/inventory/:id/restock` | `inventory.manage` | `{quantity}` (1–100000) | `{item:InventoryItem}` |

`PharmacyRx`: `{visitId, visitDate, finalizedAt, tokenNo, patient:{id,code,fullName,age,gender}, doctorName, diagnoses:[{code,name,type}], status:'pending'|'dispensed', dispensedAt?, dispensedBy?, items:[{id,drugName,strength,form,dose,frequency,timing,durationDays,quantity,instructions,stock:number|null,tracked:boolean,sufficient:boolean}]}`.
`InventoryItem`: `{id,name,strength,form,unit,stockQty,reorderLevel,priceInr,batchNo,expiryDate,updatedAt,lowStock}`.
Stock matching key as in §2.12; `tracked` means an inventory row matches; untracked items don't block dispensing. Shortages list `{drugName,strength,needed,available}`. Audit `pharmacy.dispensed` (`{visitId,itemCount}`), `inventory.restocked` (`{medicineId,added}`).

### 5.8 Nurse / day care

| Method & path | Access | Request | Response |
|---|---|---|---|
| `GET /nurse/daycare?date=YYYY-MM-DD` | `care.read` | date default today | `{date, items:[DaycareFull]}` |
| `PATCH /nurse/daycare/:id` | `care.manage` | `{bpSystolic?,bpDiastolic?,pulse?,temperatureC?,spo2?,weightKg?,notes?,status?}` | `{session:DaycareFull}`; 409 `INVALID_TRANSITION` or `SESSION_LOCKED` |

`DaycareFull`: `{id,appointmentId,sessionDate,scheduledTime,plannedProcedure,status,tokenNo,patient:{id,code,fullName,age,gender,phone},doctor:{id,fullName,title,specialization},vitals:{bpSystolic,bpDiastolic,pulse,temperatureC,spo2,weightKg},notes,recordedAt,startedAt,completedAt,clinical:{visitId,diagnoses,medicines,planItems,advice?,finalized:boolean}|null}`.
`status` transitions as §4. PATCH without status edits observations. Cannot edit observations after completed (409 `SESSION_LOCKED`). Validation ranges from §7. Audit `daycare.updated` for status changes and `daycare.observed` when vitals/notes are saved.

### 5.9 Admin

| Method & path | Access | Request | Response |
|---|---|---|---|
| `GET /admin/overview` | `admin.overview` | — | `{clinic:{name,city,planName,planPriceInr,planRenewalDate,planSeats}, staff:{total,active,doctors,assistants,receptionists,nurses,pharmacists,lab,admins,other}, totalPatients, last7Days:{appointments,completedVisits,dispenses,labOrdersCompleted}, pendingLabOrders, appointmentsSeries:[{date,count,completed}], planUsage:{seatsUsed,seatsTotal,utilizationPct,renewalDate}, recentAudit:[AuditRow]}` |
| `GET /admin/users` | `staff.read` | — | `{items:[AdminUser]}` — legacy alias to AccessService.users |
| `POST /admin/users` | `staff.manage` | `{fullName,email,role,password,title?,specialization?,registrationNo?,phone?,patientId?}` | `201 {user:AdminUser}` — legacy alias to AccessService.createUser |
| `PATCH /admin/users/:id` | `staff.manage` | `{isActive?:boolean,role?:string,patientId?:string}` | `{user:AdminUser}` — legacy alias to AccessService.updateUser; revokes sessions on deactivate |
| `GET /admin/audit?limit=100` | `admin.audit.read` | — | `{items:[AuditRow]}` max 200 new→old |

`AdminUser`: `{id,fullName,email,role,roleName,roleLevel,title,specialization,registrationNo,phone,isActive,createdAt,lastLoginAt,managerId,managerName,patientId,patientName,manageable?}`. Lists are scoped to self + lower levels for non-admin actors.
`AuditRow`: `{id,actorName,actorRole,action,entityType,entityId,metadata,createdAt}`. Metadata parsed JSON or `{}`. No clinical narrative.
Assignable roles are **data-driven**: any active role strictly below the actor’s level (admin is never assignable). `staff.manage` is required; role changes validate level and patient-role linkage. Self/admin changes → `SELF_ACTION_NOT_ALLOWED` / `ROLE_NOT_ALLOWED`; escalation → `ROLE_LEVEL_TOO_HIGH` / `PERMISSION_ESCALATION`. Built-in system roles are immutable.
Overview `appointmentsSeries` = last 7 clinic days ascending, counts by appointment_date, completed count. `last7Days` totals derived.


### 5.10 Access — roles and team (`/access`)

All routes require auth + capability. `staff.read` (read roles/users) · `roles.manage` (create/edit custom role) · `staff.manage` (create/pause/role-change account).

| Method & path | Permission | Request | Response |
|---|---|---|---|
| `GET /access/roles` | staff.read | — | `{items:[RoleDefinition], permissionCatalog:[{key,label,group,allowed,delegable}]}` |
| `POST /access/roles` | roles.manage | `{name,description?,level,permissions:string[]}` | `201 {role:RoleDefinition}` |
| `PATCH /access/roles/:id` | roles.manage | same optional fields | `{role:RoleDefinition}`; built-ins 400 `SYSTEM_ROLE_IMMUTABLE` |
| `GET /access/users` | staff.read | — | `{items:[AdminUser]}` scoped to self + lower levels; admin wildcard sees all |
| `POST /access/users` | staff.manage | `AdminCreateUserRequest` incl optional `patientId` | `201 {user:AdminUser}`; creator becomes `manager_id` |
| `PATCH /access/users/:id` | staff.manage | `{isActive?:boolean,role?:string,patientId?:string}` | `{user:AdminUser}`; role/patient link change is immediate + audited |

`RoleDefinition`: `{id,key,name,description,level,permissions,homePath,isSystem,isActive,userCount,assignable,editable,createdAt,updatedAt}`. New role key = `custom-<8hex>`, system roles = is_system=1, immutable. `AdminUser` also has `isPending`; non-wildcard team queries include role `pending` (sorted first) so a manager can approve within their level. `PATCH /access/users/:id` with a role for a pending account auto-activates it, sets `manager_id`, and audits `user.approved`; an `isActive`-only mutation of a pending signup returns 400 `ROLE_REQUIRED`. Non-admin custom role rules: target level < actor level; every permission must be in the delegation ceiling; `admin.overview` can never be granted by non-wildcard. A role’s home path is computed from its grants by `homePathForPermissions` (admin overview → doctor dashboard → care/lab/pharmacy/reception/team/billing/patient → `/patients`). `POST/PATCH /admin/users` are legacy aliases to these methods.

### 5.11 Intake vitals (`/intake`)

| Method & path | Permission | Request | Response |
|---|---|---|---|
| `GET /intake?date=YYYY-MM-DD` | intake.read | date optional (today) | `{date, items:[IntakeVitals]}` joined with appointment/patient/recorder |
| `GET /intake/appointment/:appointmentId` | intake.read | — | `{record:IntakeVitals\|null}` |
| `PUT /intake/appointment/:appointmentId` | intake.record | `{weightKg?,heightCm?,bpSystolic?,bpDiastolic?,pulse?,temperatureC?,spo2?,bloodSugarMgDl?,notes?}` | `{record:IntakeVitals}` upsert; computed `bmi`; 400 validation; 409 cancelled/completed |

`IntakeVitals`: `{id,appointmentId,patientId,patientName,appointmentDate,slotTime,tokenNo,recordedById,recordedByName,recordedAt,updatedAt,weightKg,heightCm,bmi,bpSystolic,bpDiastolic,pulse,temperatureC,spo2,bloodSugarMgDl,notes}`. Ranges: weight 0.5–400 kg, height 20–250 cm, BP 50–300/30–200 and both-or-neither, pulse 20–250, temperature 30–45 °C, SpO₂ 50–100, blood sugar 20–800 mg/dL; at least one vital or note. First save notifies the appointment’s doctor (`Pre-consult vitals ready`, link `/doctor/consult/:id`) and writes safe audit metadata.

### 5.12 Billing receipts (`/billing`)

| Method & path | Permission | Request | Response |
|---|---|---|---|
| `GET /billing/receipts?patientId=` | billing.read | optional patientId | `{items:[PaymentReceipt], totalAmountInr}` |
| `GET /billing/receipts/:id` | billing.read | — | `{receipt:PaymentReceipt}` |
| `POST /billing/receipts` | billing.manage | `{patientId,visitId?,amountInr,category,method,notes?}` | `201 {receipt}`; `R-0000x` generated per clinic |

`PaymentReceipt`: `{id,receiptNo,patientId,patientName,patientCode,visitId,amountInr,category,method,notes,issuedById,issuedByName,issuedAt}`. Amount integer 1–10,000,000; category enum + method enum in §7. Optional visit must exist in clinic and belong to the patient. Audit `receipt.issued` stores safe metadata only. `/billing` UI shows total and searchable ledger; patient portal returns only the caller’s receipts.

### 5.13 Patient portal (`/portal`)

| Method & path | Permission | Request | Response |
|---|---|---|---|
| `GET /portal/overview` | patient.portal + linked `patientId` | — | `{patient:{...base,allergies,conditions}, clinic:{name,city,phone,email,address}, prescriptions:[VisitFull final], labReports:[LabOrder completed], receipts:[PaymentReceipt own], generatedAt}` |

The patient id is always `req.auth.user.patientId` (from `users.patient_id`), never a query/path parameter. Query filters: finalized visits only, completed lab orders only, receipts for that patient only. A non-linked account gets 403 `PORTAL_NOT_LINKED`; every other staff route denies `patient.portal` accounts.

---

## 6. Frontend design

### 6.1 Routes

| Path | App Router module → client workflow | Guard / allowed roles |
|---|---|---|
| `/login` | `app/login/page.tsx` | public; AuthProvider redirects to `user.homePath` if already signed in |
| `/signup` | `app/signup/page.tsx` | public; collects a signup request, validates, shows pending confirmation |
| `/` | `app/page.tsx` | auth → `user.homePath` (built-ins e.g. `/admin`, `/doctor`, `/team`, `/reception`, `/nurse`, `/pharmacy`, `/lab`, `/patient`) |
| `/doctor` | `(app)/doctor/page.tsx` — DoctorToday | doctor.dashboard |
| `/doctor/consult/[appointmentId]` | server wrapper → `ConsultClient` | doctor.dashboard |
| `/patients` | `(app)/patients/page.tsx` | patients.read |
| `/patients/[id]` | server wrapper → `PatientProfileClient` (`?tab=`) | patients.read |
| `/prescriptions/[visitId]` | server wrapper → `PrescriptionClient` (screen + print) | visits.read |
| `/reception` | `(app)/reception/page.tsx` | appointments.read |
| `/nurse` | `(app)/nurse/page.tsx` | care.read |
| `/pharmacy` | `(app)/pharmacy/page.tsx` (Rx detail drawer) | pharmacy.read |
| `/pharmacy/inventory` | Inventory | inventory.read |
| `/lab` | LabWorklist | labs.read |
| `/admin` | `(app)/admin/page.tsx` | admin.overview |
| `/admin/team` | `(app)/admin/team/page.tsx` | staff.read (legacy redirect → /team) |
| `/admin/audit` | `(app)/admin/audit/page.tsx` | admin.audit.read |
| `/team` | `(app)/team/page.tsx` — team, role builder, custom-role catalogue | staff.read (actions need staff.manage / roles.manage) |
| `/billing` | `(app)/billing/page.tsx` — receipt ledger, new-receipt modal | billing.read (create needs billing.manage) |
| `/patient` | `(app)/patient/page.tsx` — patient portal | patient.portal + linked `patientId` only |
| — | no dedicated URL: `ForbiddenPanel` renders inside `(app)` shell when `canAccessPath` fails | auth |
| `*` | `app/not-found.tsx` | public |

`(app)/layout.tsx` gates authentication via `AuthProvider`; `AppShell` calls `navForUser(user)` for the sidebar/palette and `canAccessPath(user, pathname)` for the calm ForbiddenPanel; both check the user’s permission array (never a role name). `/admin/team` is a legacy redirect to `/team`. Unauthenticated users are sent to `/login`.

### 6.2 Query keys & invalidations

- `['me']`, `['notifications']`, `['doctor','overview']`, `['reception','overview',date]`, `['patients',q]`, `['patient',id]`, `['visit',id]`, `['visit',visitId,'previous']` (included in visit), `['lab','orders']`, `['pharmacy','rx']`, `['pharmacy','inventory']`, `['nurse','daycare',date]`, `['admin','overview']`, `['admin','audit']`, `['access','roles']`, `['access','users']`, `['intake',date]`, `['billing','receipts']`, `['portal','overview',user.id]`.
- After mutations, invalidate relevant keys and `notifications`; async `onSuccess` closes modals and shows toast. Pending states disable action buttons with spinner label.
- Polling: notifications every 30s; current worklists (`doctor overview`, `lab orders`, `pharmacy rx`, `nurse daycare`) every 30s with `refetchInterval`, plus refetch on window focus.
- Components call `useQuery`/`useMutation` directly with `api<T>()`; a 401 dispatch event so AuthProvider clears user (except on login). Invalidation also targets `notifications` after mutations.

### 6.3 Consult page state

`Draft` local state initialized from `VisitFull` returned by `POST /appointments/:id/start-consult`; fields mirror `DraftPayload` plus client-only row keys `_key`. 
- Dirty flag set on user edits; debounce 900ms → `PUT /visits/:id` with payload; status badge `Saving…` → `Saved HH:MM` or `Couldn't save · Retry`. Autosave is suspended while finalize request in flight and after finalize.
- Manual save (button or Ctrl/⌘+S) flushes immediately and resets timer. On a 409 `VISIT_LOCKED`, show locked banner and reload view.
- `beforeunload` warning and serialised autosave queue while edits are pending; manual Save draft button + Ctrl/⌘+S.
- Step navigation: left section nav anchors (History, Assessment, Orders, Plan) with click `scrollIntoView`; shows simple dot indicators, not a blocking wizard.
- Finalize: client validation (chief complaint, ≥1 diagnosis, medicine rows complete, follow-up ≥ visit date) → Review modal (PrescriptionSheet preview) → confirm `POST /finalize` with payload → success screen with "Print prescription", "Back to Today", "Open patient timeline".
- Finalized visit: same page renders read-only summary/prescription sheet with print button; no editable inputs.
- Previous visit rail: diagnoses, medicines, plan; buttons `Copy medicines` and `Copy lifestyle` — append/replace explicitly by doctor click; never auto-copy diagnoses. Vitals hint `Use last vitals` fills only empty vital fields (not overwrite existing).

### 6.4 API client & types

`src/lib/api.ts`: `api<T>(path, {method, body, signal})` adds `Content-Type: application/json` when body; parses JSON; throws `ApiError{status,code,message,details}`; on 401 (when not `/auth/login|demo`) emits `window` event `aarogya:unauthorized`. 
`src/lib/types.ts` defines `User, Role, PatientListItem, PatientDetail, VisitFull, DraftPayload, AppointmentEnriched, LabOrder, PharmacyRx, InventoryItem, DaycareSession, Notification, AdminOverview, AuditRow` mirroring this contract.
`src/lib/auth.tsx`: loads `/auth/me` on mount; exposes `user, loading, login, demoLogin, logout, refresh`. `login` routes to role home handled by caller/route.
`src/lib/format.ts`: `formatDate`, `formatTime`, `ageFromDob` (server provides age), `initials`, `relativeDay`, `currencyINR`, `greeting(time)`.

### 6.5 App shell

- Sidebar width 256px, deep-pine `#123B34`-family surface in light mode; brand mark; clinic chip; role-specific nav; bottom user card + theme switch. On `≤ 960px` sidebar becomes off-canvas drawer with backdrop; top bar has menu button. On narrow widths cards stack and tables become scrollable or stacked cards.
- Top bar sticky (backdrop blur): mobile menu, breadcrumbs (derived from route metadata: e.g. `Today / Consultation`, `Patients / Sunita Verma`), search button with `⌘K`, notification bell + popover (unread dot/count, mark all, item click→mark read+navigate), theme toggle, avatar.
- Command palette modal: input auto-focus, debounced `/search?q=` for allowed roles, local actions list (role nav shortcuts), keyboard ArrowUp/Down/Enter/Escape; accessible combobox/listbox roles. Focus trap basics.
- Toast system (`ToastProvider`): top/bottom-right stack, `success/info/error` with auto-dismiss 3.5s, aria-live; `useToast()`.
- Global CSS tokens (see [design system](06-DESIGN-SYSTEM.md)) and component classes: `.card`, `.btn` variants, `.input`, `.select`, `.textarea`, `.badge`, `.table`, `.tabs`, `.toggle`, `.range`, `.modal`, `.drawer`, `.skeleton`, `.empty`, `.avatar`, `.stat-card`, `.segmented`, `.field`, etc. 

### 6.6 Main pages (composition)

- **DoctorToday:** PageHeader (serif greeting + date), stats grid (Patients today, Waiting now, Completed, Results ready); two-column board: queue card list (token badge, patient, age/gender, flags, reason, time, status badge; action Start consult / Continue consultation / View Rx; completed rows link to prescription; switch `Hide completed`) and right rail (Results ready, Follow-ups, Recently seen). Auto-refresh 30s. Empty state if no patients.
- **PatientProfile:** header identity card (avatar, name, code, chips, contact) + for doctor “Start consult” when active appointment exists, otherwise hint/“Book at reception”; Tabs via URL `?tab=overview|timeline|visits|prescriptions|labs` (default overview). Overview: vitals tiles, problems, allergies, latest visit card snapshot, follow-up; Timeline merged; Visits list cards with links to PrescriptionView; Prescriptions list; Labs list with results and flags. Reception variant: demographics + appointment history only, explicit privacy note. Nurse/doctor clinical view. 
- **ReceptionDesk:** Date picker, primary CTA “New appointment”, secondary “Register patient”; 4 stat cards; board rows include a compact vitals summary and a **Record vitals / Edit vitals** button; `IntakeVitalsModal` captures weight, height, BP pair, pulse, temperature, SpO₂, blood sugar and notes. All other registration/booking modal behaviour is unchanged; duplicate-phone banner offers existing record or register anyway.
- **NurseFloor:** date picker, session cards with patient, procedure, status, time, doctor; detail drawer/modal for selected session: clinical summary (diagnoses, meds, plans), vitals input grid, notes, Save observations, Start care, Complete care. Filters All/Scheduled/In progress/Completed. Completed read-only.
- **PharmacyQueue:** segmented Pending / Dispensed; cards for each Rx with patient, doctor, time, medicine count, status, stock warnings; side detail drawer with diagnosis, item table with stock badges, Dispense button + confirmation, notes input; success toast + invalidation. Link to inventory. 
- **Inventory:** search input, low-stock summary, rows with stock/reorder/expiry/price, low stock badge and Restock modal.
- **LabWorklist:** status filter segments with counts, urgent toggle/indicator; rows/cards show Waiting time for open orders and Turnaround after completion; action per status: Collect sample, Start processing, Enter result (opens modal with value, unit, range, flag segmented/select, notes; required validation); completed shows result card read-only; refresh/poll.
- **AdminOverview:** greeting, plan card with seat-usage bar, staff stat cards, patient count, 7-day volume mini bar chart (CSS/SVG, no chart library), last7Days metrics, recent audit list, quick links to Team/Audit.
- **TeamAccess (`/team`):** Team tab scoped to self + lower levels, role badge/level, manager, patient link, status switch and role-change modal; Roles & capabilities tab lists built-ins/custom roles with permission chips and edit control for custom roles. Member modal options are the API’s assignable roles; custom-role builder checks `delegable` capabilities and enforces level. `/admin/team` redirects here.
- **BillingPage (`/billing`):** receipt ledger with searchable rows, amount total, category/method badges and New receipt modal (patient picker, integer amount, category, method, notes).
- **PatientPortal (`/patient`):** own summary, stats, final prescriptions (opens the shared PrescriptionSheet modal), released lab cards and own receipt cards; only My health in nav.
- **AdminAudit:** searchable filter by action/actor text, list with timestamp, actor, action label, entity, metadata compact JSON chips; pagination not needed (limit 200).
- **Login:** split layout with brand narrative left + sign-in card right; on mobile stacked. Email/password form, show/hide password, error alert. “Explore a role” demo tiles rendered when `/auth/config.demoMode` (eight built-in roles with icon + description, including assistant and patient); clicking logs in. Password helper text for demo: demo password shown. No credentials in production (tiles hidden when server says false).

### 6.1 Static GitHub Pages build (same pages, browser-local SQLite)

The same Next page components and Nest service classes are also built by Vite
(`frontend/vite.config.mts`, entry `frontend/src/demo/main.tsx`) for static
hosting. Vite resolves `next/link` and `next/navigation` to HashRouter adapters;
`@nestjs/common` to no-op DI decorators; `node:crypto` to a `randomUUID` shim;
and `backend/src/{database/db,shared/auth}` to browser equivalents. The browser
API router reuses the 49 operations (42 paths) against an sql.js database seeded from the
real `seedDemo()` output, persists to localStorage after every request, and
keeps the user id in a separate localStorage session key. The local demo bar
shows this boundary and can reset the DB to seed. Full details and limitations:
[09-PAGES-DEMO.md](09-PAGES-DEMO.md). The Next/Docker app does not register the
local API bridge, so its `api()` calls still fetch `/api/*` with cookie auth.

---

## 7. Validation rules

| Field | Rule |
|---|---|
| Email | trimmed lowercase, regex basic, ≤ 254 |
| Password | ≥ 8 chars, ≤ 200 |
| Phone | strip spaces/hyphens/+91/0 prefix; final exactly 10 digits starting 6–9 (Indian mobile). Store 10 digits |
| Name | trimmed, 2–120 chars |
| DOB | valid date, not future, age ≤ 120 |
| Gender | enum |
| Date (appointment/follow-up) | `YYYY-MM-DD` valid calendar date; appointment ≥ today; follow-up ≥ visit date |
| Slot | `HH:MM`, minute in 0/15/30/45, 08:00–20:00 (UI offers 09:00–13:00, 14:00–17:45) |
| Appointment type | enum `opd|followup|daycare` |
| Severity | integer 1–10 or null |
| Vitals | temperatureC 30–45; bpSystolic 50–300; bpDiastolic 30–200; pulse 20–250; respRate 5–80; spo2 50–100; weightKg 0.5–400; heightCm 20–250; numeric fields may be null; BP pair: both or neither |
| Diagnosis | code 1–20 chars, name 2–160; type enum; duplicate code rejected; max 20 |
| Medicine | drugName 2–120, strength 1–60, dose 1–80, frequency 1–80, durationDays int 1–365, quantity int 1–10000, form ≤ 30, instructions ≤ 500; max 25 rows |
| Lab order | testName 2–120, priority enum; duplicate case-insensitive rejected; max 20 |
| Plan item | category enum, text 2–500; max 30 |
| Result | resultValue 1–2000; flag enum; others ≤ 300; complete only from processing |
| Intake vitals | weight 0.5–400 kg; height 20–250 cm; BP 50–300/30–200 both-or-neither; pulse 20–250; temperature 30–45 °C; SpO₂ 50–100; blood sugar 20–800 mg/dL; at least one value or note; BMI derived |
| Receipt | integer amount 1–10,000,000; patient required/in clinic; optional visit same patient; category/method enums |
| Notes | chief complaint 1–2000 required for finalize; other text caps 5000; history/exam/clinical optional |
| Restock quantity | integer 1–100000 |
| Notification read | ownership by user_id |

Validation helper returns `details:[{field,message}]`; UI shows a toast plus inline form errors where practical.

---

## 8. Seed data

`backend/src/database/seed.ts` builds deterministic synthetic data relative to the clinic's current date (timezone-aware) so the demo always has a “today”. All names, phone numbers, emails and clinical data are fictional. Seed runs only when `clinics` is empty and config allows it.

- **Clinic:** “Aarogya OPD & Day Care”, Civil Lines, Jabalpur (Madhya Pradesh), phone 0761-4002200, plan “Clinic Pro” ₹5,999/month, 15 seats, renewal + 24 days, prefix `A1`, next seq 17.
- **Users (password `Aarogya@2026`):**
  - Admin: Kabir Mehta — admin@aarogya.health — “Founder & Platform Admin”
  - Meera Joshi — meera@aarogya.health — Doctor Assistant (manager: Dr. Ananya Sharma)
  - Sunita Verma — sunita@aarogya.health — Patient portal account linked to `pat-01`
  - Dr. Ananya Sharma — ananya@aarogya.health — General Physician, MD (Internal Medicine), reg MPMC/2012/44121 (first doctor -> demo doctor)
  - Dr. Rohan Deshmukh — rohan@aarogya.health — Consultant Cardiologist
  - Dr. Sneha Kulkarni — sneha@aarogya.health — Paediatrician
  - Pooja Sahu — pooja@aarogya.health — Front Desk Executive
  - Sister Lata Yadav — lata@aarogya.health — Day Care In-charge
  - Rakesh Gupta — rakesh@aarogya.health — Pharmacist
  - Imran Qureshi — imran@aarogya.health — Lab Technologist
- **16 patients** (Sunita Verma 54F diabetes+hypertension penicillin allergy; Arjun Patel 8M asthma/dust allergy; Ramesh Tiwari 62M hypertension; Fatima Begum 39F iron-deficiency anaemia; Mohan Lal 67M COPD; Kavita Jain 45F hypothyroidism; Devendra Singh 58M T2DM for day-care dressing; Priya Nair 29F migraine; Vishal Kumar 34M acute gastroenteritis; Shabana Parveen 42F knee osteoarthritis; Harish Chaudhary 51M fatty liver; Meena Sahu 36F URTI; Rahul Kushwaha 25M dengue evaluation; Nandini Rathore 60F osteoporosis; Imtiaz Ali 48M hypertension; Chhaya Patel 31F allergic rhinitis). Details synthetic; phone numbers use fictional 98xxxxxxxx patterns.
- **Visit history:** 20 seeded visits (historical finalised visits plus today's visit) spread over the previous 8 months: Sunita has 3 prior diabetes reviews with falling/stable HbA1c and meds; Arjun has 2 paediatric asthma reviews; Ramesh has 2 cardiac reviews; Fatima has one finalised visit today with CBC + ferritin ordered and iron/folate prescription pending at pharmacy; plus single historical visits for Mohan, Kavita, Devendra, Priya, etc. Every historical visit has vitals, 1–2 diagnoses, 1–3 meds, plan items, occasional lab orders (some completed with values/flags, some ordered). At least one lab order is **completed** recently and surfaces as “results ready” for Dr. Sharma; at least one order remains **ordered** for the lab queue and one is **processing**. 
- **Today's appointments** for Dr. Sharma (ordered by token): 
  1. 09:00 Sunita Verma — follow-up — token 1 — `checked_in` (no visit yet)
  2. 09:15 Arjun Patel — follow-up — token 2 — `checked_in` (no visit yet)
  3. 09:30 Ramesh Tiwari — follow-up — token 3 — `booked`
  4. 10:00 Fatima Begum — opd — token 4 — `completed` with finalized visit today + pending pharmacy + labs ordered
  5. 10:30 Mohan Lal — review — token 5 — `booked`
  6. 11:00 Kavita Jain — follow-up — token 6 — `booked`
  7. 12:00 Devendra Singh — daycare — token 7 — `checked_in`; linked daycare session `scheduled`, procedure “Diabetic foot dressing & observation”
  Plus 2–3 appointments for other doctors so reception shows a multi-doctor board. A couple of earlier completed appointments with finalized visits on yesterday/previous days exist.
- **Lab queue seed:** Fatima's today CBC (ordered), Serum Ferritin (ordered), Devendra's HbA1c (processing) and Meena Sahu's urgent CBC (ordered); 9 completed result records exist across history. Notifications regarding ready results are seeded for Dr. Sharma. 
- **Pharmacy seed:** Fatima's today prescription pending; historical dispensed records for history; stock for 15 medicines (Metformin 500mg, Glimepiride 1mg, Telmisartan 40mg, Amlodipine 5mg, Atorvastatin 10mg, Azithromycin 500mg [low stock, 6 vs reorder 10], Paracetamol 650mg, Pantoprazole 40mg, Cetirizine 10mg, Amoxicillin 500mg, Ferrous Ascorbate + Folic Acid, Calcium + Vitamin D3, ORS 20.5g, Montelukast 10mg, Levocetirizine 5mg). Quantities enough for seeded pending Rx except low-stock item not used in pending Rx (shortage can be tested by adding a custom Rx or restocking). 
- **Day care seed:** Devendra scheduled today; one completed session yesterday with vitals/notes.
- **Intake + receipts seed (1.3):** `apt-today-1` (Sunita) has a reception intake record (72 kg, 165 cm, BP 138/86, pulse 78, 36.8 °C, SpO₂ 98, fasting sugar 142 mg/dL) and `pat-01` has three seeded payment receipts `R-00001`–`R-00003` (₹700 consultation, ₹450 lab, ₹180 pharmacy).
- **Notifications seed:** role-specific seed rows; unread results-ready rows for Dr. Sharma with links to patient labs; some read examples. Mark counts.
- **Audit seed:** seed a handful of plausible entries dated prior days/today.
- **Known fake emails:** all emails end with `@aarogya.health`; UI footer/demo banner says synthetic demo data.

Seed insert order respects FKs and sets `next_patient_seq = 17`. Seed functions accept date helpers so tests can run at any date.

---

## 9. Test seams

- `makeWorld()` opens a fresh in-memory DB (`openDb(':memory:')`), seeds it and compiles the real dynamic `AppModule.register(db, config)` with `Test.createTestingModule(...).compile()`; `app.init()` boots Nest without listening. `loginAs(app, role)` uses Supertest agents to retain cookies per role. No real ports.
- `openDb` returns a synchronous `DatabaseSync`. Routes are synchronous DB operations; no async race inside transaction.
- Deterministic timestamps from DB for assertions; date-relative seed. `seedDemo(db, date)` supports a fixed date where needed; today's clinic date is used by default.
- Tests span 13 files: auth/RBAC, signup, access hierarchy, role lanes, role migration, patient registration/booking, consultation draft/finalize, closed loops (lab/pharmacy/nurse), admin/notifications, OpenAPI, validation, config and architecture. Actual TDD + verification log is in [05-TEST-STRATEGY.md](05-TEST-STRATEGY.md).
- Browser tests start a fresh E2E DB (`data/e2e.db`) and spawn the **built** API (`scripts/e2e-api.ts`) on `:8787` plus `next start -p 3100`; selectors rely on `data-testid` only for demo-role tiles where text is dynamic. `npm run build` is a prerequisite.
- Manual review: use real Chrome at desktop and mobile widths, walk the cross-role journey with screenshots; improve hierarchy/flow after inspection.
