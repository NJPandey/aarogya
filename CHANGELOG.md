# Changelog

All notable changes to AarogyaOS are recorded here. Versions follow
[Semantic Versioning](https://semver.org/); the root, `backend/` and `frontend/`
package versions stay aligned.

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
