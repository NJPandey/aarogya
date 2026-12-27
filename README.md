# AarogyaOS

### The calm, connected OPD workspace for modern clinics.

AarogyaOS is a premium, multi-role outpatient department (OPD) and day-care
workspace designed for Tier-2/3 Indian clinics. One patient story flows from
reception to the doctor's room, lab, pharmacy and nursing floor — with clear
handoffs, role-scoped privacy and a record that is ready to print.

**Stack:** NestJS 12 API · Next.js 16 (React 19) web app · SQLite (built-in
`node:sqlite`) · TypeScript · TanStack Query · zero paid services.
The web app is responsive and installable as a PWA; it is **not** a React Native
app. The API-first design leaves room for a future native client.

- **GitHub Pages interactive demo:** https://njpandey.github.io/aarogya/ — the full app with a browser-local SQLite demo database, persistent sign-in and all eight built-in roles plus custom roles (no server needed; [how it works](docs/09-PAGES-DEMO.md)).
- **Legacy static tour:** https://njpandey.github.io/aarogya/tour/ — the earlier screenshot walkthrough, still available.
- **Repository:** https://github.com/NJPandey/aarogya
- **Container image:** `ghcr.io/njpandey/aarogya:latest`

[![Doctor Today](docs/screenshots/20-doctor-today.png)](docs/screenshots/20-doctor-today.png)

> **Local demo:** [http://127.0.0.1:3000](http://127.0.0.1:3000) when the
> production server is running (`npm run build && npm start`). All synthetic demo
> accounts use password **`Aarogya@2026`**; the login page has one-click role
> tiles. The full-stack remote deployment hook is ready for a container host —
> see [Delivery status](docs/07-DELIVERY-AND-OPERATIONS.md#1-delivery-status-27-dec-2026).
> **Swagger UI:** http://127.0.0.1:3000/api/docs · **OpenAPI 3.1 JSON:**
> http://127.0.0.1:3000/api/openapi.json (also YAML at `/api/openapi.yaml`).
> The GitHub Pages demo keeps its SQLite data in this browser and has a
> **Reset demo** control at the bottom of the screen.

---

## What’s inside

| Role (level) | What they can do |
|---|---|
| **Admin / founder (100)** | Full access to every module: clinical workspace, team, roles, billing and audit; assign doctors and manage everything below |
| **Doctor (80)** | Every operational permission below admin — OPD, patients, intake, visits, labs, pharmacy, care, team, billing, audit; create assistants/lower roles; cannot open the admin overview |
| **Doctor Assistant (60)** | Delegates reception, nurse, pharmacist, lab, patient and custom roles below level 60; can view/coordinate front desk, intake, clinical records and billing |
| **Reception (40)** | Front desk board; 15-minute slot booking; check-in / cancel; register patient with duplicate-phone handling; **record initial vitals instantly** (weight, BP, oxygen, sugar…); issue payment receipts; no clinical notes |
| **Nurse (40)** | Today's care floor; read the finalized doctor plan; record vitals & observations; start/complete & lock the session; view labs |
| **Pharmacist (40)** | Pending / dispensed prescription queue; diagnosis + stock-aware detail; transactional dispense; inventory + restock; no patient chart/labs |
| **Lab Technician (40)** | Patient details + doctor-prescribed tests; urgent-aware worklist; collect → process → upload result → release; live waiting + turnaround time |
| **Patient (10)** | Own portal only: finalized prescriptions, released lab reports, own payment receipts |
| **Custom roles** | Managers with `roles.manage` can create roles below their level, within their delegation ceiling; system roles stay immutable |
| **New account request (`pending`)** | `/signup` creates an inactive pending account; manager assigns a role in Team & roles before sign-in |
| **Everyone** | Capability-driven navigation / route guard, command palette (`⌘K` / `Ctrl+K`), notifications, light/dark theme, responsive PWA shell |

Permissions + delegation rules: [Role & access guide](docs/11-RBAC-AND-ROLE-GUIDE.md).

### A look inside

| Consultation in one workspace | Print-ready prescription |
|---|---|
| [![Consultation](docs/screenshots/21-consult-filled.png)](docs/screenshots/21-consult-filled.png) | [![Prescription](docs/screenshots/24-prescription-view.png)](docs/screenshots/24-prescription-view.png) |

| Front desk | Lab worklist |
|---|---|
| [![Reception](docs/screenshots/06-reception.png)](docs/screenshots/06-reception.png) | [![Lab](docs/screenshots/12-lab.png)](docs/screenshots/12-lab.png) |

| Team & roles (delegation) | Patient portal |
|---|---|
| [![Team and roles](docs/screenshots/35-assistant-custom-role.png)](docs/screenshots/35-assistant-custom-role.png) | [![Patient portal](docs/screenshots/37-patient-portal.png)](docs/screenshots/37-patient-portal.png) |

| Billing receipts | Admin audit trail |
|---|---|
| [![Billing receipts](docs/screenshots/36-billing-receipts.png)](docs/screenshots/36-billing-receipts.png) | [![Audit trail](docs/screenshots/31-admin-audit.png)](docs/screenshots/31-admin-audit.png) |

More screenshots in [`docs/screenshots/`](docs/screenshots/), including dark
theme, mobile, pharmacy drawer, nurse completion, admin team/audit.

## Try the demo (local)

Requires **Node.js 24** (built-in SQLite needs ≥22.5; project is tested on 24).

```bash
npm ci
cp .env.example .env       # demo defaults are already selected
npm run build
npm start                  # API on :8787, web on :3000
```

Open **http://127.0.0.1:3000/login** → click any role tile, or sign in with an
email below. All seeded accounts share the password **`Aarogya@2026`**.

| Role | Name | Email |
|---|---|---|
| Doctor (demo tile) | Dr. Ananya Sharma | `ananya@aarogya.health` |
| Doctor Assistant | Meera Joshi | `meera@aarogya.health` |
| Reception | Pooja Sahu | `pooja@aarogya.health` |
| Nurse | Sister Lata Yadav | `lata@aarogya.health` |
| Pharmacist | Rakesh Gupta | `rakesh@aarogya.health` |
| Lab Technician | Imran Qureshi | `imran@aarogya.health` |
| Admin / founder | Kabir Mehta | `admin@aarogya.health` |
| Patient portal | Sunita Verma | `sunita@aarogya.health` |

Also seeded: Dr. Rohan Deshmukh (`rohan@…`), Dr. Sneha Kulkarni (`sneha@…`),
and the patient portal is linked to `pat-01`. All names, phone numbers and
clinical records are synthetic. Anyone can request an account from the
**Create an account** link on the login page (`/signup`). The request stays
pending until a manager with `staff.manage` assigns its role in **Team &
roles**; the new account can then sign in.

**A short loop to try:** log in as **Doctor** → open Sunita Verma's consult,
fill complaint/diagnosis/medicine/lab, finalize → **Lab** releases HbA1c →
Doctor sees the result notification → **Pharmacy** dispenses → **Nurse** handles
Devendra's day-care session → **Reception** comes back to book a patient.

For development with hot reload: `npm run dev` (API `tsx watch` + `next dev`).

## Configuration

Copy [`.env.example`](.env.example) → `.env` at repo root. The API loads that
root file regardless of workspace cwd. Read the full table in
[Delivery & operations](docs/07-DELIVERY-AND-OPERATIONS.md#3-environment-variables).

- **Demo (default):** `SEED_DEMO=true`, `DEMO_MODE=true`, `COOKIE_SECURE=false`.
- **Real clinic:** `SEED_DEMO=false`, `DEMO_MODE=false`, `NODE_ENV=production`,
  `COOKIE_SECURE=true` (behind HTTPS) plus `ADMIN_EMAIL` / `ADMIN_PASSWORD` for
  the first-boot founder account. Demo tiles and `/api/auth/demo` disappear.
- Database defaults to `data/aarogya.db`; set `DB_PATH` to a persistent volume
  path in production. `npm run backup` writes a WAL-safe SQLite copy to
  `backups/aarogya-<timestamp>.db`.
- `npm run db:reset` is destructive and for demo/dev only.

## Architecture

```
Browser (desktop / installable PWA)
   │  same-origin HTML + /api
   ▼
frontend — Next.js 16 App Router (React 19, TanStack Query, custom CSS tokens)
   │  next.config.mjs rewrite /api/:path* → API_ORIGIN (127.0.0.1:8787)
   ▼
backend — NestJS 12 (Express adapter)
   global AuthGuard → PermissionsGuard → feature controllers → services
   shared validation · projections · audit · notifications · visit-payload
   │  prepared SQL, BIF/transactions
   ▼
SQLite  data/aarogya.db  (WAL, foreign keys, single-file backups)
```

- **NestJS feature modules:** auth, meta, access, patients, appointments, doctor,
  visits, intake, lab, pharmacy, care, billing, portal, admin, notifications.
  `AppModule.register(db, config)` boots the real app with an in-memory DB.
- **RBAC:** `roles` rows carry a clinic-scoped permission list + seniority
  level; controllers use `@RequirePermissions(...)`, `PermissionsGuard` checks
  capability (`*` only for admin), and services add ownership/data-scope checks.
  `AccessService` handles delegation, custom roles and team accounts. Read
  [docs/11-RBAC-AND-ROLE-GUIDE.md](docs/11-RBAC-AND-ROLE-GUIDE.md).
- **Key transactions:** booking (token/slot/day-care session), draft save,
  **atomic finalize** (validation + child rows + appointment completion +
  pharmacy/lab/nurse notifications + audit), lab transitions, and dispense
  (stock deduction + dispense row). Double finalize/dispense cannot duplicate.
- **Security:** scrypt password hashes, revocable hashed sessions in HttpOnly
  SameSite cookies, global AuthGuard + permission guard, service-level
  ownership checks, reception patient projections with no clinical fields,
  session-bound patient portal isolation, login throttling, Helmet headers,
  audit trail without sensitive narrative. Admin is intentionally wildcard;
  doctor holds every operational grant; delegation is level + capability
  ceiling checked. See [HLD §6](docs/03-HLD.md#6-security-architecture).
- **Mobile:** responsive breakpoints (sidebar → off-canvas drawer, stacked cards,
  bottom-sheet modals), theme persistence, installable manifest/icons. Native
  store apps and offline sync are explicitly **not** in this release.
- API-first contracts in [`backend/src/shared/types.ts`](backend/src/shared/types.ts)
  and frontend types in [`frontend/src/lib/types.ts`](frontend/src/lib/types.ts).

## Project map

```
backend/            NestJS API; src/{modules,config,shared,database,scripts}; test/ (13 files)
frontend/           Next.js App Router; src/{app,components,lib}; tests/ (4 files incl. RTL)
  src/demo/          Vite Pages entry, HashRouter shims, browser-local API
  vite.config.mts    static Pages build config
e2e/                14 Next/Nest cross-role journeys + 2 static-Pages demo checks
playwright.demo.config.ts · scripts/export-demo-db.ts · scripts/static-demo-server.mjs
scripts/            e2e-api.ts · start-prod.mjs · smoke.mjs · check-versions.mjs
docs/               PRD, stories, HLD, LLD, test strategy, design system, operations, screenshots
.github/workflows/  ci-cd.yml · deploy.yml · release.yml
.agents/            Antigravity rules + skills (API/MVC, Pages demo, release verification)
pages/              legacy static product tour (now served at /tour/)
Dockerfile · docker-compose.yml · .env.example · SECURITY.md · CHANGELOG.md
data/ · backups/    gitignored runtime DB and backup copies
```

## Quality & verification

```bash
npm run lint         # ESLint (0 errors, 0 warnings)
npm run typecheck    # Nest API + Next web
npm run test:api     # 61 backend tests (44 integration/migration + 7 unit + 3 OpenAPI + 4 config + 3 layer checks)
npm run test:web     # 34 frontend tests (17 logic + 17 RTL component/UI)
npm test             # both
npm run test:api:coverage   # V8 coverage with backend thresholds
npm run test:web:coverage   # V8 coverage with frontend thresholds
npm run test:e2e     # 14 Playwright browser journeys — build first
npm run build:pages  # seed snapshot + Vite static Pages demo build
npm run test:e2e:pages # 16 Playwright checks against the static Pages demo
npm run ci           # lint → typecheck → coverage tests → build
npm run smoke        # zero-dep health/auth smoke against a running server
```

**Verified 27 Dec 2026 (release 1.4.0):** backend **61/61**, frontend **34/34**,
Playwright **14/14** (~47 s, fresh `data/e2e.db`, built API + built Next,
Chromium) **plus 16/16 against the static GitHub Pages bundle** (the same 14
journeys + 2 demo auth/persistence checks). Lint & typecheck clean, production
build green (19 Next routes). Backend coverage is **91.2% statements / 77.3%
branches / 96.5% functions / 93.5% lines**; frontend coverage is **71.3% /
65.0% / 85.7% / 78.8%**. Both coverage commands enforce thresholds (70% stats,
60% branches, 70% functions, 70% lines). E2E now covers the previous closed
loop plus admin full access → create doctor, assistant custom-role delegation,
reception vitals entry → doctor display, billing receipt issuance and the
patient portal's own-record isolation. A separate **eight-agent hospital simulation**
ran signup → admin approval → OPD/day-care → lab/pharmacy → receipts → patient
portal, found four real gaps and re-tested every fix: see
[the simulation report](docs/12-HOSPITAL-SIMULATION-REPORT.md).

The follow-up **live Chrome role audit** (27 Dec) added regression checks for
in-progress autosave (blank medicine row / half-entered BP) and command-palette
cancel state, and repaired three real bugs it found — full reproduction and
coverage in [docs/08-ROLE-AUDIT.md](docs/08-ROLE-AUDIT.md).

The full matrix, actual failures found during visual QA, and fixes are recorded
in [docs/05-TEST-STRATEGY.md](docs/05-TEST-STRATEGY.md) and
[docs/USABILITY-REVIEW.md](docs/USABILITY-REVIEW.md).

### CI/CD

[`.github/workflows/ci-cd.yml`](.github/workflows/ci-cd.yml) has **10 jobs**,
modelled on Spendwise: lint, typecheck, production dependency audit + tracked
secret/database check, backend unit/integration/OpenAPI tests with coverage,
frontend logic + React Testing Library tests with coverage, Nest+Next build,
Playwright E2E on a fresh DB (14 journeys) **and against the static Pages demo
(16 tests)**, Docker image build/push to `ghcr.io/njpandey/aarogya:latest` +
`:sha` with a container smoke test, then on `main` the Docker-built Vite demo
is deployed to **GitHub Pages** and smoke-checked. The Pages demo reuses the
real pages and Nest service classes with browser-local sql.js + localStorage;
the secure multi-user server app still runs from the Docker image.

[`deploy.yml`](.github/workflows/deploy.yml) is the optional environment-scoped
host deploy hook (validates `DEPLOY_HOOK_URL` + `PRODUCTION_URL`, waits for
health, runs authenticated smoke; fails loudly if not configured).
[`release.yml`](.github/workflows/release.yml) creates tagged source releases
with checksums. CI also enforces `npm run version:check`; the release workflow
refuses a tag that does not equal `v<package.json version>`. Current release:
**[1.4.0](CHANGELOG.md)**. Dependabot is enabled.

See [Delivery & operations](docs/07-DELIVERY-AND-OPERATIONS.md) for Docker, GHCR,
Pages, deploy steps, rollback, backups, production checklist and troubleshooting.

## Docs

| Document | Contents |
|---|---|
| [PRD](docs/01-PRD.md) · [User stories](docs/02-USER-STORIES.md) | problem, users, scope, acceptance |
| [HLD](docs/03-HLD.md) | architecture, module map, key flows, security, ADRs |
| [LLD](docs/04-LLD.md) | schema, state machines, API contract, validation, frontend design |
| [Test strategy](docs/05-TEST-STRATEGY.md) | test matrix, results, actual TDD/iteration log, exit criteria |
| [Design system](docs/06-DESIGN-SYSTEM.md) | tokens, type, components, accessibility, print |
| [Delivery & operations](docs/07-DELIVERY-AND-OPERATIONS.md) | env, Docker, CI/CD, GHCR, deploy hook, backups, runbook |
| [Usability review](docs/USABILITY-REVIEW.md) | what was inspected, what was fixed, what remains |
| [RBAC & role guide](docs/11-RBAC-AND-ROLE-GUIDE.md) | eight built-in roles, 27 capabilities, delegation ceiling, custom roles, intake / receipts / portal, test map |
| [Hospital simulation report](docs/12-HOSPITAL-SIMULATION-REPORT.md) | eight role-playing agents, full hospital shift, findings/fixes, re-test evidence, go-live read |
| [Role audit — 27 Dec](docs/08-ROLE-AUDIT.md) | historical 1.1 live-browser audit (six-role era), three bugs fixed, regression evidence |
| [Pages demo architecture](docs/09-PAGES-DEMO.md) | Vite build, sql.js adapter, localStorage lifecycle, demo auth boundary |
| [Enterprise MVC guide](docs/10-ENTERPRISE-MVC.md) | Spring-Boot-style layer map, models/DTOs, config, SQLite choice, tests |
| [Changelog](CHANGELOG.md) | semantic version history; current release **1.4.0** |

**Agent customisations:** [AGENTS.md](AGENTS.md) is the always-loaded guide;
`.agents/rules/` holds triggered architecture/Pages/release invariants and
`.agents/skills/` holds step-by-step skills for API changes, the Pages demo and
release verification (official Antigravity `.agents/` layout).

## Scope & non-claims

This is a v1.4 clinic MVP, not a certified medical device or compliance package.
Not included: ABHA/ABDM, SMS/WhatsApp, online payments,
insurance, e-signature certification, drug interaction checking, multi-branch
SaaS control plane, native mobile apps, offline sync, real clinical decision
support, or load/penetration testing. **The doctor remains the decision-maker.**
SQLite is single-node; multi-replica requires a Postgres adapter. See
[PRD non-goals](docs/01-PRD.md#3-goals-and-non-goals) and the honest deferred list
in [Test strategy §8](docs/05-TEST-STRATEGY.md#8-exit-criteria).

## License

Proprietary, all rights reserved. `license: UNLICENSED` in the root package.
No part may be redistributed without permission from the repository owner.
