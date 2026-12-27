# AarogyaOS — interactive GitHub Pages demo

**Live:** https://njpandey.github.io/aarogya/

The Pages site is the **actual AarogyaOS interface**, not a screenshot tour. It
uses the same page components and the same NestJS service classes as the Docker
app, with their infrastructure dependencies swapped for browser-safe code:

- **Vite + HashRouter** build of the Next App Router screens
  (`frontend/src/demo/`, `frontend/vite.config.mts`, `frontend/index.html`).
  Small adapters replace `next/link`, `next/navigation`, Nest DI decorators,
  `node:crypto` and `node:sqlite`.
- **sql.js** (SQLite compiled to WebAssembly) holds a clinic database seeded
  from the real `seedDemo()` output. `scripts/export-demo-db.ts` generates that
  snapshot during the Pages build so “today’s OPD” is fresh on every deploy.
- A browser-local API router maps the same **42 API paths / 49 operations** to the
  same service methods, including `AccessService`, `IntakeService`,
  `BillingService` and `PortalService`. Validation, permission (`permit()`)
  checks, transactional handoffs, capability-based notifications and audit
  logging run exactly as in the server.
- Public signup (`/signup`) also works in the browser: the local API creates the
  same inactive `pending` account, and **Team & roles** approval activates it.
- The initial clinic is written to `localStorage` on first load. Every local API
  request saves the latest SQLite bytes back to
  `aarogya-pages-demo-db-v2`; the signed-in user id is stored in
  `aarogya-pages-demo-session-v1`.
- The fixed **Local demo · saved in this browser · synthetic data** bar offers
  **Reset demo**, which clears both keys and reloads the seeded clinic.

## Try it

1. Open https://njpandey.github.io/aarogya/
2. Choose any of the **eight** demo role tiles (admin, doctor, assistant,
   receptionist, nurse, pharmacist, lab technician, patient), sign in with a
   seeded account (`ananya@aarogya.health` / `Aarogya@2026`), or use **Create
   an account** → `/signup`. A signup stays pending until an admin/doctor/
   assistant assigns its role in **Team & roles**.
3. Start a consultation, finalize a visit, collect a lab sample, dispense a
   prescription, record reception intake vitals, issue a billing receipt,
   build a custom role and delegate an account via **Team & roles**, or sign in
   as the patient to see Sunita’s own prescriptions, labs and receipts.
4. Reload the page or close/reopen the tab: the changes are still there (same
   browser profile). **Reset demo** restores the seed snapshot.

The **Team & roles** screen creates staff accounts and custom roles at
permission levels below the signed-in manager. Those accounts can then use
email/password login (including a custom role such as the E2E Sample Collector
which lands on `/lab`). AarogyaOS has no public self-sign-up; the demo mirrors
that admin-delegated onboarding model.

## What is different from production

This is a **demo**, not a second production backend:

| Concern | Docker/Next runtime | GitHub Pages demo |
|---|---|---|
| API + SQLite | NestJS process + `node:sqlite` file | Same Nest service classes + sql.js in the tab |
| Sessions | Hashed token in HttpOnly cookie | User id in localStorage |
| Passwords | scrypt hashes | Demo-only hash for new users; seeded password for seeded users |
| Data sharing | One clinic database on the server | Isolated to the visitor’s browser profile |
| Network | `/api/*` → Nest | No `/api` network calls |
| Production use | Intended | **Never** — use Docker/GHCR for real clinic data |

No real patient data is in the snapshot: it is the same synthetic demo clinic
used by the local app and docs. Clearing site data removes the demo database.
Multiple tabs share the same browser session and database.

## Build and verify

```bash
npm run build:pages       # seeds snapshot + Vite build → frontend/dist-pages
npm run preview:pages     # local static preview (Vite)
npm run test:e2e:pages    # 16 Playwright tests against the static bundle
npm run test:e2e          # 14 Playwright tests against Next + Nest (Docker shape)
```

The static config (`playwright.demo.config.ts`) uses
`scripts/static-demo-server.mjs` on port 4174. Because localStorage is
per-browser-context, the serial Pages journey shares one context across its
14 capability journeys while clearing only the session id between tests. Two
additional tests cover email/password login, draft persistence across reload,
reset-to-seed, invalid-password handling and session persistence after reload.
The capability journeys include admin full access, assistant role building,
custom-role login, reception vitals, billing receipts, the patient portal and
public signup → pending login → admin approval → new doctor login.

CI's E2E job runs both suites. The Docker build's `pages-artifact` target runs
`npm run build:pages` inside the same reproducible container and uploads
`frontend/dist-pages/`; the older static product tour remains under `/tour/`.

## Files

| File | Purpose |
|---|---|
| `frontend/src/demo/main.tsx` | Vite entry: HashRouter, providers, demo bar |
| `frontend/src/demo/routes.tsx` | Renders the real Next pages + dynamic-route wrappers, including `/team`, `/billing` and `/patient` |
| `frontend/src/demo/next-navigation.ts`, `next-link.tsx` | Router API shims for `next/navigation` / `next/link` |
| `frontend/src/demo/local-api.ts` | Browser-local API router, sql.js boot, session, persistence, `permit()` capability guards, new modules |
| `frontend/src/lib/demo/db.ts` | sql.js adapter implementing backend `Db` + date helpers |
| `frontend/src/lib/demo/auth-shim.ts` | Browser auth helpers and demo password verification |
| `frontend/src/lib/demo/nest-shim.ts` | No-op ` Injectable`/`Inject` for direct service construction |
| `frontend/src/lib/demo/crypto-shim.ts` | Browser `randomUUID` for service code |
| `frontend/src/lib/local-api-bridge.ts` | `api()` switch used only when the Vite entry registers it |
| `scripts/export-demo-db.ts` | Build-time seed snapshot from `backend/src/database/seed.ts` |
| `scripts/static-demo-server.mjs` | Zero-dependency static test/preview server |
| `e2e/pages-demo.spec.ts` | Static-demo auth/persistence/reset checks |
