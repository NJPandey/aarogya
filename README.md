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

- **GitHub Pages interactive demo:** https://njpandey.github.io/aarogya/ — the full app with a browser-local SQLite demo database, persistent sign-in and all six roles (no server needed; [how it works](docs/09-PAGES-DEMO.md)).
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

| Role | What they can do |
|---|---|
| **Doctor** | Today queue with tokens/flags; start a consultation; history & exam; vitals with BMI; diagnosis search; investigations; medicines; lifestyle plan; follow-up; autosaved draft; review & atomic finalize; print-ready prescription; notification deep links |
| **Reception** | Front desk board for any date; 15-minute slot booking; multi-doctor availability; token issuance; walk-ins; check-in / cancel; register patient with duplicate-phone handling; link to patients (demographics + appointments only) |
| **Nurse (day care)** | Today's care floor; read the finalized doctor plan; record vitals & observations; save; start care; complete & lock the session |
| **Pharmacist** | Pending / dispensed prescription queue; diagnosis + stock-aware detail; transactional dispense; inventory with low-stock watch; restock |
| **Lab reporter** | Urgent-aware worklist; collect → process → enter result (value, unit, range, flag, notes) → release; doctor notification; locked results |
| **Admin / founder** | Clinic plan & seats, 7-day appointment rhythm, safely aggregated stats; invite staff; pause/restore access; plain-language audit trail — **no patient-level clinical access** |
| **Everyone** | Role-aware navigation and route guard, command palette (`⌘K` / `Ctrl+K`) for allowed patient search, notification inbox, light/dark theme, responsive mobile layout, PWA manifest & icons |

### A look inside

| Consultation in one workspace | Print-ready prescription |
|---|---|
| [![Consultation](docs/screenshots/21-consult-filled.png)](docs/screenshots/21-consult-filled.png) | [![Prescription](docs/screenshots/24-prescription-view.png)](docs/screenshots/24-prescription-view.png) |

| Front desk | Lab worklist |
|---|---|
| [![Reception](docs/screenshots/06-reception.png)](docs/screenshots/06-reception.png) | [![Lab](docs/screenshots/12-lab.png)](docs/screenshots/12-lab.png) |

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
| Reception | Pooja Sahu | `pooja@aarogya.health` |
| Nurse | Sister Lata Yadav | `lata@aarogya.health` |
| Pharmacist | Rakesh Gupta | `rakesh@aarogya.health` |
| Lab reporter | Imran Qureshi | `imran@aarogya.health` |
| Admin / founder | Kabir Mehta | `admin@aarogya.health` |

Also seeded: Dr. Rohan Deshmukh (`rohan@…`) and Dr. Sneha Kulkarni (`sneha@…`).
All names, phone numbers and clinical records are synthetic.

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
   global AuthGuard → RolesGuard → feature controllers → services
   shared validation · projections · audit · notifications · visit-payload
   │  prepared SQL, BIF/transactions
   ▼
SQLite  data/aarogya.db  (WAL, foreign keys, single-file backups)
```

- **NestJS feature modules:** auth, meta, patients, appointments, doctor, visits,
  lab, pharmacy, care, admin, notifications. `AppModule.register(db, config)`
  makes tests boot the real app with an in-memory DB.
- **Key transactions:** booking (token/slot/day-care session), draft save,
  **atomic finalize** (validation + child rows + appointment completion +
  pharmacy/lab/nurse notifications + audit), lab transitions, and dispense
  (stock deduction + dispense row). Double finalize/dispense cannot duplicate.
- **Security:** scrypt password hashes, revocable hashed sessions in HttpOnly
  SameSite cookies, global role guards, service-level ownership checks,
  reception patient projections with no clinical fields, admin never gets
  patient names/clinical text, login throttling, Helmet headers, audit trail
  without sensitive narrative. See [HLD §6](docs/03-HLD.md#6-security-architecture).
- **Mobile:** responsive breakpoints (sidebar → off-canvas drawer, stacked cards,
  bottom-sheet modals), theme persistence, installable manifest/icons. Native
  store apps and offline sync are explicitly **not** in this release.
- API-first contracts in [`backend/src/shared/types.ts`](backend/src/shared/types.ts)
  and frontend types in [`frontend/src/lib/types.ts`](frontend/src/lib/types.ts).

## Project map

```
backend/            NestJS API; src/{modules,config,shared,database,scripts}; test/ (9 files)
frontend/           Next.js App Router; src/{app,components,lib}; tests/ (4 files incl. RTL)
  src/demo/          Vite Pages entry, HashRouter shims, browser-local API
  vite.config.mts    static Pages build config
e2e/                9 Next/Nest cross-role journeys + 2 static-Pages demo checks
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
npm run test:api     # 49 backend tests (32 integration + 7 unit + 3 OpenAPI + 4 config + 3 layer checks)
npm run test:web     # 28 frontend tests (12 logic + 16 RTL component/UI)
npm test             # both
npm run test:api:coverage   # V8 coverage with backend thresholds
npm run test:web:coverage   # V8 coverage with frontend thresholds
npm run test:e2e     # 9 Playwright browser journeys — build first
npm run build:pages  # seed snapshot + Vite static Pages demo build
npm run test:e2e:pages # 11 Playwright checks against the static Pages demo
npm run ci           # lint → typecheck → coverage tests → build
npm run smoke        # zero-dep health/auth smoke against a running server
```

**Verified 27 Dec 2026:** backend **49/49**, frontend **28/28**, Playwright
**9/9** (~41 s, fresh `data/e2e.db`, built API + built Next, Chromium) **plus
11/11 against the static GitHub Pages bundle** (the same 9 journeys + 2 demo
auth/persistence checks). Lint & typecheck clean, production build green
(14 Next routes). Backend coverage is
**93.1% statements / 79.0% branches / 99.2% functions / 94.9% lines**; frontend
coverage (logic, shared UI, login, prescription sheet) is **73.9% / 68.9% /
85.2% / 80.2%**. Both `test:*:coverage` commands enforce Spendwise-style
thresholds (70% statements, 60% branches, 70% functions, 70% lines) and fail
CI below them. E2E covers all six roles and the
closed loop: doctor finalize → lab collect/process/release → doctor notification
→ patient labs, pharmacy dispense + stock math + restock, nurse plan/vitals/
start/complete, reception check-in/cancel/registration/slot booking + privacy,
admin staff add/pause/restore/audit + forbidden clinical route, command palette,
dark theme persistence, and 390×844 mobile with no horizontal overflow.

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
Playwright E2E on a fresh DB (9 journeys) **and against the static Pages demo
(11 tests)**, Docker image build/push to `ghcr.io/njpandey/aarogya:latest` +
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
**[1.2.0](CHANGELOG.md)**. Dependabot is enabled.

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
| [Role audit — 27 Dec](docs/08-ROLE-AUDIT.md) | live-browser audit across all roles, three bugs fixed, regression evidence |
| [Pages demo architecture](docs/09-PAGES-DEMO.md) | Vite build, sql.js adapter, localStorage lifecycle, demo auth boundary |
| [Enterprise MVC guide](docs/10-ENTERPRISE-MVC.md) | Spring-Boot-style layer map, models/DTOs, config, SQLite choice, tests |
| [Changelog](CHANGELOG.md) | semantic version history; current release **1.2.0** |

**Agent customisations:** [AGENTS.md](AGENTS.md) is the always-loaded guide;
`.agents/rules/` holds triggered architecture/Pages/release invariants and
`.agents/skills/` holds step-by-step skills for API changes, the Pages demo and
release verification (official Antigravity `.agents/` layout).

## Scope & non-claims

This is a v1 clinic MVP, not a certified medical device or compliance package.
Not included: patient-facing app/login, ABHA/ABDM, SMS/WhatsApp, online payments,
insurance, e-signature certification, drug interaction checking, multi-branch
SaaS control plane, native mobile apps, offline sync, real clinical decision
support, or load/penetration testing. **The doctor remains the decision-maker.**
SQLite is single-node; multi-replica requires a Postgres adapter. See
[PRD non-goals](docs/01-PRD.md#3-goals-and-non-goals) and the honest deferred list
in [Test strategy §8](docs/05-TEST-STRATEGY.md#8-exit-criteria).

## License

Proprietary, all rights reserved. `license: UNLICENSED` in the root package.
No part may be redistributed without permission from the repository owner.
