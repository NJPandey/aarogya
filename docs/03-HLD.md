# AarogyaOS — High-Level Design (HLD)

**Version:** 1.1 (NestJS + Next.js delivery)  
**Companions:** [PRD](01-PRD.md) · [User stories](02-USER-STORIES.md) · [LLD](04-LLD.md) · [Test strategy](05-TEST-STRATEGY.md) · [Design system](06-DESIGN-SYSTEM.md) · [Delivery & CI/CD](07-DELIVERY-AND-OPERATIONS.md) · [Role & access guide](11-RBAC-AND-ROLE-GUIDE.md) · [Role audit](08-ROLE-AUDIT.md)

---

## 1. Architectural context

AarogyaOS is a **modular monolith delivered as two cooperating Node.js processes** in one repository:

- **`backend` — NestJS 12** (TypeScript, Express adapter) with feature modules, controllers, services, guards, a global exception filter and an embedded SQLite database via Node's built-in `node:sqlite`.
- **`frontend` — Next.js 16 App Router** (React 19 + TypeScript). Server components own route shells and dynamic params; client components own clinical workflows. Next.js rewrites `/api/*` to the NestJS service, so browsers use one origin.

This is deliberately chosen over microservices and a separate mobile backend:

- **NestJS** gives Spring-Boot-style structure: modules, dependency injection, guards, providers and testable application factories. The clinical core stays cohesive and easy to extend.
- **Next.js** gives a production web shell with file-system routing, server-side route shells for dynamic pages, self-hosted fonts, PWA metadata and a single deployable web tier. It is the **web + installable mobile-ready surface**; it is not React Native. The API-first design and typed contracts keep a future Expo/React Native client additive (see §8.4).
- **SQLite** keeps a clinic's data on its own server, removes managed-database cost for Tier 3 pilots, and makes backups a single file. One transaction covers finalize → pharmacy/lab/nurse handoffs.
- The schema carries `clinic_id` on tenant-owned rows; v1 runs one clinic per instance and is ready for a shared Postgres deployment later.

### Runtime & toolchain

| Layer | Choice | Why |
|---|---|---|
| Package manager | npm workspaces (`backend`, `frontend`) | zero extra tooling, one lockfile, simple CI |
| API runtime | Node.js 24 LTS (engines ≥22.5) | `node:sqlite` built in, no native build step; CI uses Node 24 |
| API framework | NestJS 12 + `@nestjs/platform-express` | explicit modules/DI/guards; Spring Boot-like developer ergonomics |
| Database | SQLite (WAL, foreign keys, `busy_timeout`) | free, local-first, transactional, single-file backups |
| Web framework | Next.js 16 App Router, React 19, TypeScript 5.9 | responsive + installable PWA; route-level server shells |
| Server state | TanStack Query 5 | caching, polling, invalidation, optimistic-friendly mutations |
| Styling | bespoke CSS tokens (Manrope + Newsreader, self-hosted) | full control of the Aarogya design language; no runtime CSS-in-JS |
| Validation | small shared `Validator` helper | explicit, testable field-level issues, no hidden magic |
| Tests | Vitest + Supertest (API), Vitest (web logic), Playwright (E2E) | speed for domain loops, Chrome parity for human journeys |

## 2. System architecture

```mermaid
flowchart LR
    subgraph Browser["Staff browser (desktop / PWA on mobile)"]
        UI["Next.js App Router UI<br/>React 19 · TanStack Query · CSS tokens"]
    end

    subgraph WebTier["frontend — Node.js :3000"]
        NEXT["Next.js server<br/>RSC shells · static assets<br/>/api/* rewrite"]
    end

    subgraph ApiTier["backend — NestJS :8787"]
        GUARDS["Global guards<br/>AuthGuard · PermissionsGuard"]
        ROLES["Role catalogue<br/>roles table · levels · permissions\ndelegation ceiling · patient link"]
        CTRL["Controllers<br/>/api/auth · /api/access · /api/patients · /api/appointments<br/>/api/doctor · /api/visits · /api/intake · /api/lab · /api/pharmacy<br/>/api/nurse · /api/billing · /api/portal · /api/admin · /api/notifications"]
        SVC["Feature services<br/>Auth · Access · Patients · Appointments · Doctor · Visits<br/>Intake · Lab · Pharmacy · Care · Billing · Portal · Admin · Notifications"]
        DOMAIN["Shared core<br/>permission catalogue · projections · validation · audit · notifications<br/>visit-payload · errors"]
        FILTER["AllExceptionsFilter<br/>uniform JSON errors"]
    end

    DB[("SQLite<br/>data/aarogya.db<br/>WAL · FKs · transactions")]

    UI -- "same-origin fetch /api" --> NEXT
    UI -- "HTML / RSC / assets" --> NEXT
    NEXT -- "rewrite /api/:path*" --> GUARDS
    GUARDS --> CTRL --> SVC --> DOMAIN
    SVC -- "prepared statements · withTransaction" --> DB
    DOMAIN --> DB
    CTRL -. "throws AppError" .-> FILTER
```

### 2.1 Request lifecycle

1. Browser calls same-origin `/api/*` with the HttpOnly `aarogya_session` cookie.
2. Next.js rewrite forwards to `http://127.0.0.1:8787/api/*` (build-time `API_ORIGIN`, default local API).
3. NestJS global `AuthGuard` loads the hashed session, checks expiry and `users.is_active`, and attaches `req.auth` for non-`@Public` routes.
4. Global `PermissionsGuard` enforces `@RequirePermissions('capability')` (or `@RequirePermissions(...)` per controller method). `*` is admin-only; any-authenticated routes declare no capability metadata. The user object carries permissions loaded fresh from the clinic `roles` row on every session lookup.
5. Controllers delegate to feature services, which validate input with explicit tokens and call shared domain helpers.
6. Writes that touch more than one table use `withTransaction()` (`BEGIN IMMEDIATE` → work → `COMMIT`; rollback on error).
7. `AllExceptionsFilter` converts `AppError` and Nest exceptions to `{error:{code,message,details?}}`.

### 2.2 Runtime topology

| Mode | Web | API + DB | Command |
|---|---|---|---|
| Development | Next dev `:3000` | `tsx watch` Nest source `:8787` | `npm run dev` |
| Local production / demo | `next start -p 3000` | compiled `node backend/dist/main.js :8787` | `npm run build && npm start` |
| E2E | `next start -p 3100` | built API `:8787`, fresh `data/e2e.db` | `npm run test:e2e` |
| Container | next start in same image | Node dist in same image, SQLite on `/app/data` volume | `docker compose up --build` |
| Free/basic VPS | reverse proxy Caddy/Nginx → `:3000` | API bound to loopback `:8787` | systemd / Docker |
| Future scale | static/CDN frontend | Node replicas + PostgreSQL | replace DB adapter, keep API contracts |

In production, place Caddy/Nginx in front of `:3000` for HTTPS and set `COOKIE_SECURE=true`. The browser never needs to reach `:8787` directly.

## 3. NestJS module map

`AppModule.register(db, config)` composes a **dynamic module** so tests boot the real app with an isolated in-memory database. `CoreModule.register(db, config)` is a `@Global()` infrastructure module exporting `DB_TOKEN` and `CONFIG_TOKEN`. Feature modules inject those tokens explicitly — every constructor dependency is visible in code and works under both `tsc` and Vitest transforms.

| Module | Controller(s) | Service | Responsibility |
|---|---|---|---|
| `CoreModule` | — | — | global DB + config tokens |
| `MetaModule` | `MetaController` | — | public `/api/health` |
| `AuthModule` | `AuthController` | `AuthService` | signup request (pending account), login, demo login, config, me, logout; scrypt, sessions, login throttle |
| `AccessModule` | `AccessController` | `AccessService` | capability catalogue, custom roles, hierarchy-scoped team list, delegated account creation/role change |
| `PatientsModule` | `PatientsController`, `SearchController` | `PatientsService` | patient registration, duplicate guard, permission-projected list/detail/360°, global search |
| `AppointmentsModule` | `ReceptionController`, `AppointmentsController` | `AppointmentsService` | reception board, booking slots/tokens, check-in/cancel, start-consult (idempotent draft creation) |
| `DoctorModule` | `DoctorController` | `DoctorService` | doctor Today overview: queue, stats, results ready, follow-ups, recently seen |
| `VisitsModule` | `VisitsController` | `VisitsService` | read visit, draft save, atomic finalize with handoff fan-out |
| `IntakeModule` | `IntakeController` | `IntakeService` | reception pre-consult vitals + BMI, upsert, doctor notification |
| `LabModule` | `LabController` | `LabService` | lab worklist with waiting/turnaround minutes, guarded transitions, result release notification |
| `PharmacyModule` | `PharmacyController` | `PharmacyService` | prescription queue, transactional dispense, inventory, restock |
| `BillingModule` | `BillingController` | `BillingService` | numbered payment receipts, patient filter, totals, audit |
| `CareModule` | `CareController` | `CareService` | day-care floor, vitals/observations, status transitions, lock |
| `PortalModule` | `PortalController` | `PortalService` | session-bound patient's own final prescriptions, completed labs, receipts |
| `AdminModule` | `AdminController` | `AdminService` | admin overview + audit; legacy `/admin/users` aliases delegate to AccessService |
| `NotificationsModule` | `NotificationsController` | `NotificationsService` | own notifications, read/read-all |

Cross-cutting code lives in `backend/src/shared/`: `types.ts`, `auth.ts` (password/session primitives), `permissions.ts` (27 capabilities + system role blueprints + delegation helpers), `roles.ts` (backfill), `guards.ts` (AuthGuard, PermissionsGuard, filter), `validation.ts`, `errors.ts`, `domain.ts` (mappers/projections/audit/permission-notifications), `visit-payload.ts` (draft validation + child-table persistence). Database schema/seed live in `backend/src/database/`.

### Frontend map (App Router)

```
frontend/src/app/
  layout.tsx                 root layout, fonts, metadata, theme bootstrap
  page.tsx                   role redirect / splash
  login/page.tsx             sign-in + demo role tiles
  (app)/layout.tsx           AuthGate → AppShell + client route guard
  (app)/doctor/page.tsx      Doctor Today
  (app)/doctor/consult/[appointmentId]/  server wrapper → ConsultClient
  (app)/patients/page.tsx    patient search/list
  (app)/patients/[id]/       server wrapper (tab param) → PatientProfileClient
  (app)/prescriptions/[visitId]/          server wrapper → PrescriptionClient
  (app)/reception/page.tsx   front desk, register + booking modals
  (app)/nurse/page.tsx       care floor
  (app)/pharmacy/page.tsx    Rx queue + dispense drawer
  (app)/pharmacy/inventory/page.tsx
  (app)/lab/page.tsx         lab worklist + result modal
  (app)/team/page.tsx        team, role builder, custom-role catalogue
  (app)/billing/page.tsx     receipt ledger + new-receipt modal
  (app)/patient/page.tsx     patient portal (own records only)
  (app)/admin/{page,team/page,audit/page}.tsx   /admin/team redirects to /team
  not-found.tsx
```

`components/app-shell.tsx` owns sidebar, sticky top bar, breadcrumbs, theme toggle, command palette, notification popover, mobile drawer. `components/ui.tsx` + `globals.css` encode the design system; `components/prescription-sheet.tsx` is the single source for review, screen and print prescription output.

## 4. Key flows and transactions

### 4.1 Finalize consultation

```mermaid
sequenceDiagram
    actor D as Doctor
    participant UI as Consult client
    participant API as VisitsService
    participant DB as SQLite

    D->>UI: Review & finalize
    UI->>UI: Client blockers + PrescriptionSheet preview
    D->>UI: Confirm
    UI->>API: POST /api/visits/:id/finalize (full DraftPayload)
    API->>API: AuthGuard → PermissionsGuard → ownership → parseDraftPayload(finalize)
    API->>DB: BEGIN IMMEDIATE
    API->>DB: UPDATE visit fields; DELETE/INSERT diagnoses, meds, labs, plan
    API->>DB: visit finalized; appointment completed
    API->>DB: notifications (pharmacy / lab / nurse as relevant) + audit
    API->>DB: COMMIT
    API-->>UI: { visit }
    UI-->>D: finalized screen + print link
```

The full draft payload is validated and persisted **inside finalize**, not just autosave. This closes the lost-last-edit race and makes the review modal truthful. Finalized visits reject `PUT /visits/:id` and further finalize calls with `409 VISIT_LOCKED`. A double-click cannot create duplicates because the first request flips status and the second sees it locked.

### 4.2 Lab loop
Finalize inserts `lab_orders(status='ordered')` rows; lab worklist queries are role-gated. `PATCH /lab/orders/:id` accepts only the next valid action (`collect` → `process` → `complete`). Completion validates result value/flag, timestamps, inserts a doctor notification with deep link `/patients/:id?tab=labs`, and makes the order read-only (409 `LOCKED`).

### 4.3 Dispense
`POST /pharmacy/prescriptions/:visitId/dispense` validates finalized visit + items + no existing dispense, then inside one transaction matches inventory by `lower(name)|lower(strength)|lower(form)`. Tracked lines with insufficient stock return `409 INSUFFICIENT_STOCK` with `shortages` and roll back; untracked custom lines dispense without stock movement. On success stock decrements atomically and `pharmacy_dispenses` is inserted once (UNIQUE visit).

### 4.4 Day care
Reception `POST /appointments` with `type=daycare` inserts a linked `daycare_sessions` row and notifies nurses. Nurse PATCH updates vitals/notes and validates transitions (`scheduled → in_progress → completed`); completed sessions are locked. Nurses can read only **finalized** linked clinical plans, projected through the care API.

### 4.5 Patient autosave
`ConsultClient` keeps a local `DraftForm`, serialises `DraftPayload`, debounces PUTs (900 ms), indicates `Saving… / Saved hh:mm / Couldn't save`, supports Ctrl/⌘+S, guards reload with `beforeunload`, and serialises overlapping saves (one in-flight + one pending). Reload re-POSTs idempotent `start-consult` and restores the latest server draft.

## 5. Data architecture

SQLite file at repo root `data/aarogya.db` by default (overridable with `DB_PATH`; Docker uses `/app/data/aarogya.db`). `PRAGMA journal_mode=WAL`, `foreign_keys=ON`, `busy_timeout=5000`.

```mermaid
erDiagram
    CLINICS ||--o{ USERS : employs
    CLINICS ||--o{ PATIENTS : registers
    PATIENTS ||--o{ PATIENT_ALLERGIES : has
    PATIENTS ||--o{ PATIENT_CONDITIONS : has
    PATIENTS ||--o{ APPOINTMENTS : books
    USERS ||--o{ APPOINTMENTS : doctor
    APPOINTMENTS ||--o| VISITS : generates
    PATIENTS ||--o{ VISITS : attends
    USERS ||--o{ VISITS : authors
    VISITS ||--o{ VISIT_DIAGNOSES : assesses
    VISITS ||--o{ PRESCRIPTION_ITEMS : prescribes
    VISITS ||--o{ LAB_ORDERS : orders
    VISITS ||--o{ PLAN_ITEMS : advises
    VISITS ||--o| PHARMACY_DISPENSES : dispenses
    APPOINTMENTS ||--o| DAYCARE_SESSIONS : daycare
    USERS ||--o{ NOTIFICATIONS : receives
    USERS ||--o{ AUDIT_LOGS : acts
    USERS ||--o{ SESSIONS : owns
    CLINICS ||--o{ MEDICINES : stocks
```

Full column/index definitions are in [LLD §2](04-LLD.md#2-database-design). Patient codes are `A1-0001` style (prefix + transactional sequence from `clinics.next_patient_seq`). Dates are clinic-local `YYYY-MM-DD`; timestamps are UTC ISO. Active appointment slots are protected by a partial unique index `WHERE status != 'cancelled'`, allowing a cancelled slot to be rebooked; token numbers never get reused. Lab test names are unique per visit (case-insensitive); stock is tracked in `medicines` and movement recorded in `pharmacy_dispenses`.

Seed data is deterministic and synthetic (16 patients, 20 visits, 10 appointments today across 3 doctors, stock, labs, care sessions, notifications, audit rows) and is built relative to today's clinic date.

## 6. Security architecture

| Control | Implementation |
|---|---|
| Passwords | Node `scrypt` (random salt, 64-byte derived key), timing-safe compare; hashes never serialized; min 8 chars for new accounts |
| Sessions | 256-bit random token in HttpOnly, SameSite=Lax cookie (`Secure` when `COOKIE_SECURE=true`), SHA-256 hash stored server-side, 7-day expiry; logout deletes; deactivation deletes sessions and lookup joins `is_active=1` |
| Authorization | Global Nest guards: `AuthGuard` for session (skips `@Public()`), `PermissionsGuard` for `@RequirePermissions(capability)`; 27 capabilities across eight built-in roles + custom roles; `*` only for admin; levels enforce strict delegation; service ownership checks (doctor edits only own draft, portal uses session `patient_id`, team scope self+lower) |
| Projection safety | Reception patient payload omits allergies/conditions/visits/labs; only `patients.clinical.read` holders get clinical chart data. Lab loses clinical read and appointments (demographics only; tests come from `/lab/orders`); pharmacist `visits.read` is a narrow prescription projection (no notes/vitals/labs). Patient portal is session-bound to own final records; admin is wildcard; admin overview aggregate-only. Notifications go to capability holders (`notifyPermission`). |
| Input validation | field-level `Validator` collectors (types, ranges, enum, dates, phone, slots, duplicate detection), limits on arrays/notes; consistent error envelope |
| SQL injection | all SQL via prepared statements / bound params; no dynamic untrusted SQL |
| CSRF/XSS | SameSite=Lax cookies; JSON-only writes; no CORS wildcard; React escaping; Helmet security headers; `X-Frame-Options: DENY` |
| Brute-force | in-memory fixed-window login throttle keyed IP+email (5 min / 20 attempts) |
| Audit | append-only `audit_logs` for login, patient creation, appointments, visit start/finalize, lab transitions/result release, dispense/restock, day-care updates, staff actions; structured safe metadata only (never passwords or clinical narrative) |
| Secrets/config | env only; `.env` ignored; `.env.example` has demo values; production mode flag hides demo login and disables default seeding via documented settings |
| Privacy | no analytics SDK/tracker; fonts self-hosted; synthetic demo data only; no patient data sent to third parties |

Demo-mode safeguards: `DEMO_MODE=false` hides tiles and rejects `/auth/demo`; `SEED_DEMO=false` + `ADMIN_EMAIL`/`ADMIN_PASSWORD` bootstraps a single founder account. Production deploy checklist is in [07-DELIVERY-AND-OPERATIONS.md](07-DELIVERY-AND-OPERATIONS.md).

### Public signup & approval

`/signup` is public and writes an inactive account with role `pending` and no
permissions. Login stays denied with a specific `SIGNUP_PENDING` response. An
admin/doctor/assistant with `staff.manage` sees pending requests first in
**Team & roles**, opens **Assign role**, and chooses a role below their level;
approval sets `is_active=1`, `manager_id` and an audited `user.approved`
event. Pending accounts are excluded from staff/seat counts until approved.

### RBAC matrix (enforced by API guards + client route guard for UX)

**1.3 change:** the old six-role map is gone. Roles are rows in `roles`
(permission list + level + home path). The full 27-capability × eight-role
matrix, custom-role rules and per-role runbooks are in
[11-RBAC-AND-ROLE-GUIDE.md](11-RBAC-AND-ROLE-GUIDE.md). Summary:

| Capability group | Built-in holders (plus admin `*` / custom equivalent) |
|---|---|
| Admin overview | Admin only |
| Audit read | Admin, Doctor |
| Team read/manage + role builder | Admin, Doctor, Assistant |
| Doctor OPD dashboard | Doctor |
| Patients read (identity/registration) | Doctor, Assistant, Receptionist, Nurse, Lab |
| Patients create | Doctor, Assistant, Receptionist |
| Clinical notes/allergies/prescriptions (`patients.clinical.read`) | Doctor, Assistant, Nurse |
| Appointments read | Doctor, Assistant, Receptionist, Nurse |
| Appointments manage (book/check-in/cancel) | Doctor, Assistant, Receptionist |
| Start a consultation (`appointments.consult`) | Doctor (plus admin wildcard) |
| Intake vitals read/record | Doctor, Assistant, Receptionist, Nurse |
| Visits read | Doctor, Assistant, Nurse (full for permitted roles); Pharmacist gets a narrow finalized-prescription projection |
| Visits write / finalize | Doctor (own draft) |
| Lab worklist / result release | Doctor, Lab |
| Pharmacy / inventory | Doctor, Pharmacist |
| Day-care floor | Doctor, Nurse; read for Assistant |
| Billing receipts | Doctor, Assistant, Receptionist |
| Patient portal | Patient, via session-linked `patient_id` only |

`canAccessPath(user, pathname)` + `navForUser(user)` in `frontend/src/lib/access.ts`
check the user’s permission array (never a hard-coded role); a direct URL also
shows the calm Forbidden panel. The API is always authoritative.

### Verification and delivery

- **This repo:** npm workspaces `backend/` + `frontend/` (release **1.4.0**). `npm run ci` = lint → typecheck → tests → build. Tests: **61** backend (44 integration/migration + 7 domain unit + 4 config + 3 architecture checks + 3 OpenAPI contract), **34** frontend (17 logic + 17 React Testing Library component/UI), **14** Playwright browser journeys across the eight built-in roles and custom delegation, plus **16** static GitHub Pages demo E2E checks. V8 coverage thresholds: 70% statements, 60% branches, 70% functions, 70% lines. Full matrix in [05-TEST-STRATEGY.md](05-TEST-STRATEGY.md); multi-agent simulation and fix cycle in [12-HOSPITAL-SIMULATION-REPORT.md](12-HOSPITAL-SIMULATION-REPORT.md).
- **GitHub Actions** (`.github/workflows/ci-cd.yml`, modelled on Spendwise CI/CD): 10 jobs — lint, typecheck, dependency/security checks, backend unit/integration tests with coverage, frontend logic + RTL component tests with coverage, full build + Pages bundle, Playwright E2E (14 Next/Nest journeys + 16 static Pages checks), then on `main`: GHCR image push with container smoke, **GitHub Pages deploy** (`deploy-pages@v5`) of the Docker-built Vite app, and a live Pages smoke curl. The **Pages demo is fully interactive** but uses browser-local sql.js + localStorage (reusing the Next pages and Nest services); it is not the multi-user server. The runnable clinic image goes to `ghcr.io/<owner>/<repo>`. See [09-PAGES-DEMO.md](09-PAGES-DEMO.md). Swagger/OpenAPI 3.1 is served at `/api/docs` and `/api/openapi.json`.
- **Local demo:** `npm run build && npm start` → web `http://127.0.0.1:3000`; login page demo tiles or seeded email/password (`Aarogya@2026`). 
- **Data ops:** `npm run db:reset` (removes and reseeds demo DB via `VACUUM`-safe reset) and `npm run backup` (SQLite `VACUUM INTO backups/aarogya-<timestamp>.db`). Document daily cron/backup retention and off-host copy for production.
- **Observability:** `/api/health`; Nest startup route table logs; request bodies/passwords are never logged; `audit_logs` is the clinic-side activity ledger; external telemetry is intentionally absent.

## 9. Architecture decision records

| # | Decision | Alternative | Why |
|---|---|---|---|
| ADR-1 | NestJS API + Next.js web in an npm-workspaces monorepo | Express + Vite SPA | requested stack; stronger module/DI boundaries and a real server-rendered web tier |
| ADR-2 | SQLite via built-in `node:sqlite` | Postgres/Supabase, better-sqlite3 | zero external service/native build; transactional; easy single-file backup; Postgres-ready schema |
| ADR-3 | Next.js rewrite proxies `/api` to NestJS | browser CORS + separate API origin | one origin/cookie; no CORS surface; preview/production parity |
| ADR-4 | HttpOnly session cookie, hashed server-side sessions | JWT in localStorage | revocable on deactivation, safer against XSS, role freshness on each request |
| ADR-5 | Explicit Nest tokens + dynamic `AppModule.register(db, config)` | env-only module singletons | tests boot the real app with isolated in-memory DB; no hidden global state |
| ADR-6 | Full draft payload on finalize + atomic child replace | rely on last autosave | validates and persists last edits together; immutability after finalize |
| ADR-7 | Next.js responsive PWA for mobile | separate React Native app now | one codebase for v1 clinics; API-first enables Expo later; honest about scope |
| ADR-8 | Plain CSS token system | MUI/Ant/Tailwind kit | bespoke calm visual language, full theme control, minimal bundle |
| ADR-9 | Demo mode is an explicit server flag + env bootstrap admin | permanent demo credentials | safe path to paid clinic deployments |
| ADR-10 | Permission-driven roles with numeric levels, delegation ceiling and custom roles; admin is the only `*` wildcard | fixed six-role ACL (old 1.2) | founders need full operational access, doctors must delegate to assistants/lower roles, and clinics need extensible roles without a code deploy |
