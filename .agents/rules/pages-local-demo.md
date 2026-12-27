---
trigger: model_decision
description: "Use when touching the GitHub Pages demo, Vite build, HashRouter shims, SQLite browser adapter, localStorage persistence, reset flow or Playwright demo setup."
---

# GitHub Pages browser-local demo rules

The Pages site is a real interactive app, not a screenshot tour:

- Entry: `frontend/src/demo/main.tsx` + `frontend/src/demo/routes.tsx`.
  It renders the real Next page components through a `HashRouter`.
- Vite config: `frontend/vite.config.mts`. Its plugin redirects only:
  `next/link` → `src/demo/next-link.tsx`, `next/navigation` →
  `src/demo/next-navigation.ts`, `@nestjs/common` → no-op decorators,
  `node:crypto` → Web Crypto `randomUUID`, and backend
  `database/db` / `shared/auth` → browser adapters.
- Browser data: `frontend/src/demo/local-api.ts` maps the same API paths to the
  **same Nest service classes**, including `AccessService`, `IntakeService`,
  `BillingService`, `PortalService`. Its `permit()` helper mirrors
  `@RequirePermissions`; update it whenever a new capability is introduced. The DB is sql.js loaded from
  `frontend/public/demo/aarogya-demo.db` (generated, gitignored, built by
  `scripts/export-demo-db.ts` via real `seedDemo()`). Writes persist the full
  SQLite image to localStorage key `aarogya-pages-demo-db-v2`.
- Session user id lives in `aarogya-pages-demo-session-v1`. The bridge is
  empty in the Next app and only the Vite entry registers the local handler.
  `frontend/src/lib/local-api-bridge.ts` is empty until
  `installLocalDemoApi()` runs from the Vite entry only. Keep it that way.
- Auth is demo-only: seeded accounts use password `Aarogya@2026`, new staff
  accounts use local password hashes from `auth-shim.ts` (not production).
  Never switch server auth to this mechanism.
- Do not add Node imports to the demo graph. If a service starts needing
  another Node builtin, add an explicit Vite shim and a comment explaining why.
- Routes use hashes (`/#/doctor`), including queries
  (`/#/patients/pat-01?tab=labs`). E2E `appUrl()` knows this; the server E2E
  still uses path URLs. `e2e/static-demo-test.ts` shares one worker context to
  persist localStorage across the serial journey and clears only the session
  key after each test. `e2e/pages-demo.spec.ts` covers email login,
  draft persistence, reset, invalid password and session refresh.
- The fixed “Local demo · saved in this browser · synthetic data” bar and
  **Reset demo** are mandatory disclosures. `Reset demo` clears both keys and
  reloads seed. The legacy screenshot tour stays at `/tour/`.
- Build path: `npm run build:pages` (export snapshot + Vite). Docker build runs
  it in the `build` stage; `pages-artifact` copies `frontend/dist-pages/` and
  `/tour`. Do not reintroduce a copy of only `pages/` at the site root.

Validation loop for any Pages change:

```bash
npm run build:pages
E2E_STATIC_DEMO=1 E2E_SHOTS_DIR=/tmp/aarogya-pages-shots \
  npx playwright test -c playwright.demo.config.ts
```

Expected: 16 passed. Then verify a fresh browser context can login, edit a
draft, reload and see the change; click Reset demo and confirm the seed text is
back; ensure no request to `/api`. Never call the browser demo “production” —
use Docker/GHCR for the secure multi-user clinic.
