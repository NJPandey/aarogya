# Changelog

All notable changes to AarogyaOS are recorded here. Versions follow
[Semantic Versioning](https://semver.org/); the root, `backend/` and `frontend/`
package versions stay aligned.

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
