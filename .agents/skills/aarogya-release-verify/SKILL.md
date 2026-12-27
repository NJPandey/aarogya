---
name: aarogya-release-verify
description: "Run AarogyaOS release verification and deployment: lint, typecheck, coverage, Next build, server E2E, Vite Pages build, 15 static demo tests, git push, CI/GHCR/Pages checks, version bump and tagged release."
---

# AarogyaOS release verification

Use for release preparation, deployment verification, or before claiming a
change is green. Environment: Node 24. Repo cwd = repository root.

## 1. Local gates (do not skip)

```bash
npm run lint
npm run typecheck
npm run test:api:coverage
npm run test:web:coverage
npm run build
npm run test:e2e         # 13 Next/Nest journeys (needs port 8787/3100 free)
npm run build:pages
E2E_STATIC_DEMO=1 E2E_SHOTS_DIR=/tmp/aarogya-pages-shots \
  npx playwright test -c playwright.demo.config.ts   # 15
npm run version:check
```

If an old local production server (port 8787) is running, stop it before
`test:e2e`; use a fresh headless browser context for Pages checks. Expected
1.3.0 counts: backend 56, frontend 29, server E2E 13, Pages E2E 15. Revert
incidental `docs/screenshots` churn from local E2E unless intentionally updating.

## 2. Commit and push

Review `git status` and do not stage the two local untracked duplicate docs
(`docs/03-HLD 2.md`, `docs/05-TEST-STRATEGY 2.md`), `.env`, DBs, coverage or
`frontend/dist-pages`. Commit and push `main`. Wait for the
`CI / CD Pipeline` run; all **10** jobs must pass:
lint · typecheck · security · backend coverage · frontend coverage ·
build+Pages Docker artifact · Playwright (13+15) · GHCR image+smoke ·
deploy-pages · post-deploy smoke.

```bash
gh run list --workflow 'CI / CD Pipeline' --limit 5
gh run view <id> --json status,conclusion,jobs
```

## 3. Verify deployed surface

- `https://njpandey.github.io/aarogya/` → 200, new hash app `/…/#/login`
- `curl` the page and `/tour/` (legacy), `/demo/aarogya-demo.db` (snapshot)
- Open the live app in a **fresh browser context**, login via a demo role or
  `ananya@aarogya.health` / `Aarogya@2026`, edit a draft, wait Saved, reload
  and confirm the change persisted; check `Local demo · saved in this browser`
  and Reset demo restore; assert no network request to `/api`.
- `ghcr.io/njpandey/aarogya:latest` manifest exists and (if public) anonymous.
- Only then create/point tag `v1.3.0` → Release workflow → verify release
  assets + SHA-256. `version:check` and the tag guard enforce alignment.

Report what was tested, URLs, CI run, release, and any unverified limitations.
