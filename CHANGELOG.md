# Changelog

All notable changes to AarogyaOS are recorded here. Versions follow
[Semantic Versioning](https://semver.org/); the root, `backend/` and `frontend/`
package versions stay aligned.

## [1.4.0] — 2026-12-27

### Added

- **Real public signup page at `/signup`** with a visible “Create an account”
  link from the login page. Collects full name, work email, mobile number,
  password + confirmation, validates the same rules as the API, and shows a
  clear pending state after submission.
- **`POST /api/auth/signup`** creates a clinic-scoped, inactive account with
  role `pending` and no capabilities. Duplicate email → 409 `EMAIL_TAKEN`;
  unknown / invalid fields → 400; passwords use the normal scrypt hash.
- **Pending-approval workflow.** Signing in before approval now returns a
  specific 403 `SIGNUP_PENDING` message instead of looking like a wrong
  password. Admin/doctor/assistant (within level rules) see pending signups
  first in **Team & roles**, open **Assign role**, choose an eligible role and
  approve. Approval activates the account, sets `manager_id` to the approver,
  applies `user.approved` audit, and the new user signs in normally.
- Pending signups are excluded from staff seat/overview counts until approved.
  `AdminUser`/`Team` expose `isPending`; the approval modal explains that the
  signup has no access yet. A pending account cannot be silently activated or
  assigned an admin/same-level role.
- **Tests:** `backend/test/signup.test.ts` (3 tests) covers the happy path,
  role-level limits for doctor/assistant approval and validation/duplicates.
  Totals after the role-simulation fix cycle are backend **61** tests (13 files),
  frontend **34**, Next/Nest E2E **14**, static Pages E2E **16**; OpenAPI has
  **42 paths / 49 operations**.
- E2E browser journey: login link → signup form → pending confirmation →
  blocked pending sign-in → admin approval → new doctor signs in; screenshot
  `docs/screenshots/38-signup-approved.png`.

### Fixed

- Team role cell stacks the role badge and level/approval hint instead of
  letting “Pending signup” and “Choose a role to approve” collide in one line.
- Pending accounts are included in the scoped team directory for non-wildcard
  managers (they can approve below-level roles) and sorted first.

### Fixed after the multi-agent hospital simulation

Seven role agents signed up, the admin approved them, and they ran a whole OPD,
lab, pharmacy, day-care, billing and patient-portal shift. Their reports led to:

- **Pharmacist privacy (High):** `visits.read` no longer returns the full
  clinical record to a caller without `patients.clinical.read`. A narrow
  prescription projection keeps patient identity/allergy alerts, diagnosis
  name/code/type, medicines, plan and follow-up only — notes, vitals, labs,
  previous visit, appointment reason and contact/emergency fields are omitted.
  The prescription page hides absent sections.
- **Lab privacy (High):** built-in lab role loses `patients.clinical.read`; it
  keeps `patients.read` + `labs.read/labs.manage`. Patient detail is
  demographics-only and appointment history now requires `appointments.read`;
  the lab worklist still shows patient name/phone + prescribed tests.
- **Intake vitals (Medium):** consultation now has **Use reception vitals**,
  which fills only empty visit-vital fields from the intake (7 fields, no
  overwrite; second click is a no-op); a reply path re-tested it in a browser.
- **Seat plan/accessibility:** an overage note explains that 16 active staff on
  15 seats is allowed and charged as an add-on; progressbar ARIA is clamped and
  uses an accurate text value. Custom-role staff now roll into the `other`
  bucket so admin role chips sum to the active total.
- **Patient polish:** “diagnosiss” plural fixed, OPD/Day-care badges added to
  same-date portal visits, and the command-palette empty-state hint is now
  permission-aware.
- Deferred product decisions: blood-sugar is intake-only (no VisitVitals
  field), UI slot range is narrower than API (documented), and residual
  `patient.stats` summary dates/counts remain on lab patient detail (no chart).
- Full narrative, findings table, affected-role re-tests and launch read:
  [docs/12-HOSPITAL-SIMULATION-REPORT.md](docs/12-HOSPITAL-SIMULATION-REPORT.md).

### Notes

- The login page keeps the demo role tiles when `DEMO_MODE=true`; they are
  hidden by the server flag in production. `/signup` is always a real account
  request path, not a demo bypass. Public accounts must still be approved by a
  manager with `staff.manage`; there is no automatic privilege grant.

## [1.3.0] — 2026-12-27

### Added

- **Permission-based hierarchical RBAC.** New `roles` table (clinic-scoped
  permission list + seniority level + home path); 27 capabilities in
  `backend/src/shared/permissions.ts`; `@RequirePermissions` +
  `PermissionsGuard` replace fixed `@Roles`. Eight seeded roles: admin (100,
  `*` wildcard), doctor (80), assistant (60), receptionist/nurse/pharmacist/lab
  (40) and patient (10).
- **Delegated account management + custom roles.** `AccessModule` / `/access/*`
  APIs build custom roles below the actor level (delegation ceiling = own grants
  plus lower-role grants), create/move accounts, link patient portal accounts,
  pause/restore, and scope team lists to self + lower levels. Admin cannot
  create another admin or change own access. `/team` combines Team and Roles &
  capabilities; legacy `/admin/team` redirects.
- **Reception intake vitals.** `intake_vitals` + `/api/intake` (read by
  `intake.read`, upsert by `intake.record`): weight, height, derived BMI, BP
  pair, pulse, temperature, SpO₂, blood sugar, notes. The reception board gets a
  Record vitals button and instant summary; the doctor consultation displays the
  reception panel and receives a pre-consult notification on first save.
- **Billing receipts + ledger.** `payment_receipts` + `/api/billing/receipts`
  (clinic sequence R-00001…; patient filter; totals; audit); receptionist/
  assistant/doctor/admin views, `/billing` ledger + New receipt modal.
- **Patient portal.** `/api/portal/overview` and `/patient`: own final
  prescriptions, completed lab reports and receipts only; patient identity is
  always server-session `users.patient_id`. Seeded `sunita@aarogya.health`
  portal login; 3 seeded receipts.
- **Lab waiting time.** Lab orders now expose `waitingMinutes` (live for open)
  and `turnaroundMinutes` (ordered→completed), shown on each lab worklist card.
- **Migration + seed.** `migrateRoleSchema` rebuilds the 1.2 users table without
  the fixed CHECK, preserves rows, adds manager/patient/created_by columns and
  backfills system roles; seeded assistant Meera Joshi + patient Sunita, intake
  for `apt-today-1`, demo roles now include assistant and patient.
- **Tests:** 56 backend (12 files; new hierarchy/delegation, role lanes and
  migration suites), 29 frontend, 13 Next/Nest E2E, 15 static Pages E2E.
- **Docs:** new [role & access guide](docs/11-RBAC-AND-ROLE-GUIDE.md) with the
  eight role runbooks, capability catalogue, delegation boundary and test map;
  README/HLD/LLD/PRD/test strategy/delivery/MVC docs and agent rules updated.

### Changed

- **Authorization semantics (intentional):** admin is now full-access (`*`)
  wildcard and doctor holds every operational permission except
  `admin.overview`; previous admin clinical denials are replaced. Receptionist
  still cannot see clinical fields; portal/staff scopes remain narrow.
- Capability-based notifications: visit/intake handoffs go to users whose role
  carries the matching permission (custom roles included), not fixed role names.
- Pages demo storage key is now `aarogya-pages-demo-db-v2` (new tables/schema);
  local API router mirrors all 41 paths / 48 operations, including new modules.
- App version aligned to **1.3.0** (root/backend/frontend/APP_VERSION).



### Fixed

- Corrected `repoRoot()` off-by-one path resolution so default DB, backup and
  `.env` locations resolve inside this repository instead of the workspace
  parent; locked by an app-config assertion.
- Login config now shows only demo-role tiles that have an active account, so
  a migrated 1.2 demo database does not advertise newly seeded assistant or
  patient tiles until those accounts exist (fresh seeds still show all 8).
### Migration notes

- Existing local SQLite DBs are upgraded on `openDb` (schema_version 2);
  `ensureSystemRolesForAllClinics` backfills built-in roles. No manual seed
  reset needed for the server app.
- GitHub Pages visitors may keep old v1 browser state at the old key; the app
  now uses the v2 key and will load the fresh 1.3 snapshot.
- `CHANGELOG.md` / `version:check` enforce the aligned version. Tag `v1.3.0`.

## [1.2.0] — 2026-12-27

### Added

- **Interactive GitHub Pages demo** at https://njpandey.github.io/aarogya/: the
  real AarogyaOS pages and Nest service classes, bundled by Vite for static
  hosting with a browser-local sql.js SQLite database.
- Browser-local **sign-in and persistent clinic data**: demo-role login,
  seeded email/password login, new staff accounts via the admin console, and
  all clinic flows (consult finalize, lab, pharmacy, day care, reception,
  notifications, audit) work in the browser. Every change is saved in
  `localStorage` and survives reloads; the “Local demo · Reset demo” bar makes
  the boundary explicit and restores the seed snapshot.
- Static-demo architecture: `frontend/src/demo/` Vite entry, HashRouter
  adapters for `next/navigation`/`next/link`, browser shims for Node-only
  helpers, real-seed snapshot generator (`scripts/export-demo-db.ts`) and a
  local static server for verification.
- **11 static-Pages E2E checks** (the original 9 cross-role journeys plus
  2 Pages-specific auth/persistence/reset tests) wired into CI; the previous
  static product tour remains available at `/tour/`.
- Enterprise MVC guardrails: typed startup config
  (`backend/src/config/app.config.ts`), typed `@Body()` DTO model parameters in
  controllers, and 7 new checks for config and controller/service/model layer
  boundaries (`49` backend tests across 9 files).
- Antigravity workspace customisations: root `AGENTS.md`, three rules in
  `.agents/rules/` and three skills in `.agents/skills/` covering API/MVC
  changes, the browser-local Pages demo, and release verification.
- [Enterprise MVC guide](docs/10-ENTERPRISE-MVC.md) documenting controller →
  service → SQLite layers, config composition root, models/DTOs and test map.

### Changed

- `pages-artifact` now ships the **interactive Vite app**, not just the static
  screenshots tour. The NestJS + Next.js server app and Docker/GHCR runtime
  remain the production architecture and are unchanged.
- GitHub Actions E2E job now builds and tests the static Pages bundle as well.
  Release version is `1.2.0` (root, backend, frontend, APP_VERSION).

### Notes

- The Pages demo uses browser-local SQLite, localStorage sessions and simple
  demo-only password hashing. It is **not** the secure multi-user clinic app:
  no server, no shared clinical data, no real patient data. Use Docker for the
  real API/cookie session/SQLite deployment.
- AarogyaOS is staff-workspace software with no public self-sign-up by design;
  the demo exposes the existing six role logins and admin-created staff
  accounts. Its persistent-store pattern matches SpendWise’s Pages demo.

## [1.1.0] — 2026-12-27

### Added

- `frontend/` and `backend/` workspace modules (the previous `apps/api` and
  `apps/web` split), with updated workspace, Docker, Playwright and CI paths.
- **Swagger UI + OpenAPI 3.1** at `/api/docs`, `/api/openapi.json` and
  `/api/openapi.yaml`: tagged operations, cookie-auth scheme, request DTOs,
  validation/conflict/not-found error schemas and per-endpoint summaries.
- React Testing Library + jsdom component suite (`28` frontend tests total) and
  explicit backend domain unit tests (`42` backend tests total), both with V8
  coverage and thresholds.
- Docker-built static GitHub Pages product tour
  (https://njpandey.github.io/aarogya/) plus a 10-job CI/CD pipeline with
  Pages deployment and live smoke check.
- Release version guard (`scripts/check-versions.mjs`), release-workflow tag
  validation, changelog and semantic release version `1.1.0`.

### Fixed

- Appointment **Add medicine** and half-entered BP no longer produce false
  “Couldn't save” errors while drafting; finalize still validates both.
- Command palette now clears its previous cancelled query when reopened.
- Lab results no longer duplicate units; admin overview results count matches
  the returned list (earlier 1.0.x fixes).

### Changed

- CI/CD follows the Spendwise deployment pattern: build → test → Playwright E2E
  → GHCR image + container smoke → GitHub Pages static tour → Pages smoke.
- README, HLD, LLD, test strategy, live role audit and operations runbook updated
  for the final repo layout and release.

## [1.0.1] — 2026-12-27

- Live-browser role audit fixes: in-progress consult autosave and command
  palette reset; regression coverage added.

## [1.0.0] — 2026-12-27

- Initial multi-role OPD + day-care workspace: doctor, reception, nurse,
  pharmacy, lab and founder-only admin; SQLite API, responsive Next.js PWA,
  print-ready prescription, Docker, GHCR and tests.
