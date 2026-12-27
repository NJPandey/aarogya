---
trigger: glob
globs: "package.json, backend/package.json, frontend/package.json, CHANGELOG.md, .github/workflows/*.yml, README.md"
description: "Keep versioning, CI, deliverables and test-count documentation aligned when changing build/release metadata."
---

# Versioning, CI and release verification

- Root/backend/frontend versions are equal; `npm run version:check` is part of
  the CI build job. Bump all three + `backend/src/version.ts` for a release and
  add a dated CHANGELOG section. A tag must be `v<root version>`; the Release
  workflow refuses mismatches.
- CI `.github/workflows/ci-cd.yml` has exactly **10 jobs**: lint, typecheck,
  security/secret scan, backend coverage tests, frontend coverage tests,
  build+Pages Docker bundle, Playwright (13 Next/Nest + 15 static Pages),
  GHCR image+smoke, deploy-pages, post-deploy smoke.
- Coverage thresholds (both packages): 70% statements, 60% branches, 70%
  functions, 70% lines. `npm run ci` runs coverage-gated tests.
- After any test/coverage change, update `README.md`, `docs/03-HLD.md`,
  `docs/05-TEST-STRATEGY.md`, `docs/07-DELIVERY-AND-OPERATIONS.md` and
  `docs/09-PAGES-DEMO.md` and `docs/11-RBAC-AND-ROLE-GUIDE.md` if counts/
  architecture moved. Current: **56** backend tests, **29** frontend tests,
  **13** server E2E, **15** Pages E2E.
- Do not commit: `docs/03-HLD 2.md`, `docs/05-TEST-STRATEGY 2.md`,
  `frontend/dist-pages/`, the generated snapshot `.db`, coverage, .next,
  node_modules, real data or `.env` files. The generated files are gitignored;
  keep it that way.
- Standard finish: lint → typecheck → API coverage → web coverage → Next build
  → server E2E → Pages build → Pages E2E → `version:check` → commit/push →
  wait for all 10 CI jobs → verify Pages URL, snapshot + app assets, GHCR
  manifest; only then tag/release if releasing. For live persistence, hard-refresh
  the deployed URL, login, edit a draft, reload and confirm the value; check the
  “saved in this browser” bar and Reset demo, and ensure no `/api` network call.
