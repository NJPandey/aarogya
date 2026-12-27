---
name: aarogya-pages-demo
description: "Work on the interactive GitHub Pages AarogyaOS demo: Vite build, HashRouter shims, sql.js database adapter, localStorage persistence, reset flow and static-demo Playwright tests. Use for demo-runtime or Pages changes, not production server changes."
---

# AarogyaOS Pages local demo

The GitHub Pages URL is a real static SPA, not a screenshot gallery. Full design
and limitations: `docs/09-PAGES-DEMO.md`; constraints:
`.agents/rules/pages-local-demo.md`.

## Mental model

`frontend/src/demo/main.tsx` → HashRouter → `Providers` → same Next page
components (`frontend/src/app/**`) → `api()` bridge →
`frontend/src/demo/local-api.ts` → same Nest service classes in
`backend/src/modules/**` → sql.js DB loaded from the generated snapshot.
Writes go back to localStorage after every local API request.

## Workflow

1. Edit the real page/service/shared code whenever possible so server and
   Pages stay in parity; add adapters only for infrastructure differences.
2. If schema/seed changes: update `backend/src/database/*`, then run
   `npm run build:pages` (calls `scripts/export-demo-db.ts`).
3. If adding a route used by the demo: add it to
   `frontend/src/demo/routes.tsx` and handle it in `local-api.ts`, with the
   same capability (`permit`) guard as the Nest controller. Keep route paths hash-compatible.
4. Do not import Node-only modules into the demo graph. Current Vite aliases:
   `node:crypto`, `@nestjs/common`, `next/link`, `next/navigation`,
   `backend/src/database/db`, `backend/src/shared/auth` (see
   `frontend/vite.config.mts`).
5. Data keys: `aarogya-pages-demo-db-v2` (base64 sql.js image) and
   `aarogya-pages-demo-session-v1` (user id). `Reset demo` clears both;
   never drop/alter the fixed disclosure bar.
6. Run:

```bash
npm run build:pages
E2E_STATIC_DEMO=1 E2E_SHOTS_DIR=/tmp/aarogya-pages-shots \
  npx playwright test -c playwright.demo.config.ts
```

Expected: 15 passed (13 journeys + 2 demo auth/persistence). Then also
run `npm run test:e2e` (13) to prove the server app still works.

## Gotchas

- `loginAs` navigates via `appUrl()` which prepends `/#` in static mode. For
  a same-context role switch, clear only the session key and reload — hash
  navigation alone doesn’t remount `AuthProvider`.
- The static E2E shares one browser context (worker-scoped) to persist the DB.
  Its `page` fixture removes the session key after each test.
- `E2E_STATIC_DEMO` is set by `playwright.demo.config.ts`; normal
  `playwright.config.ts` excludes the Pages-only spec with `testMatch`.
- Never put `aarogya-demo.db` or `frontend/dist-pages/` in git.
