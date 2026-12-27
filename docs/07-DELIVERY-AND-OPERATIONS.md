# AarogyaOS — Delivery, CI/CD & operations

**Audience:** the person shipping and running AarogyaOS.  
**Companion docs:** [README](../README.md) · [HLD](03-HLD.md) · [Test strategy](05-TEST-STRATEGY.md) · [LLD](04-LLD.md)

---

## 1. Delivery status (27 Dec 2026)

| Surface | Status |
|---|---|
| Local production build | **Running and verified** — `http://127.0.0.1:3000` (Next + Nest, seeded demo DB) |
| Server typecheck / lint / unit + API tests / browser E2E | **Green** — 61 backend + 34 frontend + 14 Next/Nest Playwright + 16 static-Pages Playwright checks; coverage thresholds pass |
| Source repo + GitHub Actions | Public [NJPandey/aarogya](https://github.com/NJPandey/aarogya) · [Actions](https://github.com/NJPandey/aarogya/actions) — **10-job** CI/CD pipeline (lint → tests → build → E2E → Docker/GHCR → Pages) |
| GHCR container image | `ghcr.io/njpandey/aarogya:latest` + `:<git-sha>`; built and container-smoke-tested by the workflow |
| GitHub Pages interactive demo | **Live:** https://njpandey.github.io/aarogya/ — full Vite app with browser-local sql.js SQLite + localStorage; built in Docker `pages-artifact`, deployed by `deploy-pages`; legacy tour at `/tour/` |
| Full-stack public URL | **Not provisioned.** A GitHub Pages site cannot run the NestJS API or SQLite; the optional deploy workflow waits for `DEPLOY_HOOK_URL` + `PRODUCTION_URL` on a container host. Local production build is verified at `:3000`. |

**The Pages demo is interactive, but browser-local.** Like Spendwise, it reuses
the real frontend pages and Nest service classes against an sql.js SQLite
database and localStorage sessions; it is not the multi-user server backend.
CI builds this reproducible Docker Pages artifact for the public demo while
the runnable NestJS + Next.js + SQLite image goes to GHCR. Turning the
`deploy.yml` host hook on is the one remaining step for a full-stack public
URL; no hosting account credentials were available in the build environment.
Current release: **1.4.0** (`CHANGELOG.md`; all three package manifests aligned,
enforced by `npm run version:check`). Full demo architecture and limits:
[09-PAGES-DEMO.md](09-PAGES-DEMO.md).

## 2. Runtime

One Node.js runtime, two processes:

| Process | Default bind | Start | Serves |
|---|---|---|---|
| NestJS API (`backend/dist/main.js`) | `127.0.0.1:8787` (`API_HOST`/`API_PORT`) | `node dist/main.js` | `/api/*`, SQLite access, guards, transactions |
| Next.js (`frontend`) | `0.0.0.0:3000` (`PORT` in container; local config uses 3000) | `next start -p 3000` | UI, static assets, `/api/*` rewrite to API |

Browsers only talk to the web port. In Docker both are started by
`scripts/start-prod.mjs`, which supervises both children and forwards
`SIGTERM` for graceful shutdown.

The API publishes its contract at `/api/docs` (Swagger UI), `/api/openapi.json`
(OpenAPI 3.1.0) and `/api/openapi.yaml`. These are served by NestJS in every
runtime (local and Docker); the docs describe the cookie-auth `aarogya_session`
scheme and never bypass the permission guards. If nothing is listening on `:8787`,
use the Next rewrite at `http://127.0.0.1:3000/api/docs`.

Node **24** is required (engines ≥22.5 for built-in `node:sqlite`, but CI/dev
use Node 24). SQLite lives in a single file; the default repo-root path is
`data/aarogya.db` regardless of workspace cwd. Set `DB_PATH` to an absolute
path on a persistent volume in production.

## 3. Environment variables

Copy [`.env.example`](../.env.example) to `.env` at repo root for local use. The
API loads that root file even when npm sets cwd to `backend`. Real environment
variables override `.env`.

| Variable | Default | Notes |
|---|---|---|
| `NODE_ENV` | development | `production` disables dev-only niceties; set `COOKIE_SECURE=true` with HTTPS |
| `API_PORT` / `API_HOST` | `8787` / `127.0.0.1` | Docker sets host `0.0.0.0`; never publish 8787 publicly |
| `DB_PATH` | `<repo>/data/aarogya.db` | Docker: `/app/data/aarogya.db`; must be writable |
| `CLINIC_TZ` | `Asia/Kolkata` | clinic-local date keys and “today” |
| `SEED_DEMO` | `true` | first-boot only (when `clinics` is empty); set `false` for real clinics |
| `DEMO_MODE` | equals seed flag unless set | gates login-page demo tiles and `POST /api/auth/demo` |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | — | required first-run bootstrap when `SEED_DEMO=false`; password ≥ 8 chars (use 16+ random for real clinics) |
| `CLINIC_NAME`, `CLINIC_CITY`, `CLINIC_ADDRESS`, `CLINIC_PHONE` | `My Clinic`, … | first-run clinic profile with a real admin |
| `COOKIE_SECURE` | `false` | **true** behind HTTPS/reverse proxy |
| `API_ORIGIN` | `http://127.0.0.1:8787` | build-time rewrite target (Next config); rebuild web after changing; not needed for standard container |
| `PORT` | `3000` | container web port only (`scripts/start-prod.mjs`) |
| `NEXT_TELEMETRY_DISABLED` | unset | set to `1` in CI/Docker to avoid telemetry |
| `BACKUP_DIR` | `<repo>/backups` | backup destination |

### 3.1 Demo mode (default)

First boot with `SEED_DEMO=true` seeds “Aarogya OPD & Day Care” with 16 synthetic
patients, 20 visits, 10 appointments today and demo staff. The login page shows
eight role tiles; **all demo accounts use password `Aarogya@2026`**. The seeded doctor assistant and patient portal accounts are in [11-RBAC-AND-ROLE-GUIDE.md](11-RBAC-AND-ROLE-GUIDE.md#5-seeded-access-accounts).

### 3.2 Production (real clinic) first boot

```bash
SEED_DEMO=false
DEMO_MODE=false
NODE_ENV=production
COOKIE_SECURE=true
ADMIN_EMAIL=owner@yourclinic.example
ADMIN_PASSWORD='<long-random-secret>'
CLINIC_NAME='Your Clinic'
```

With an empty DB the API creates the clinic + one founder/admin account. There
are **no demo accounts** when seed/demo are false. The founder invites doctors,
reception, nurse, pharmacy and lab staff from **Team & access**. Role tiles are
hidden. On later boots with an existing DB, the bootstrap block is skipped and
`ADMIN_*` is not needed.

> Keep `SEED_DEMO=true` in `.env` only for local sales demos. Do not combine a
> demo database and real patient data. The demo password is public.

## 4. Local run

```bash
nvm use 24            # or put Node 24 first in PATH (Node 24.24.0 used here)
npm ci
cp .env.example .env
npm run build
npm start             # API :8787 + web :3000
```

`npm run dev` runs `tsx watch` + `next dev`. API: `http://127.0.0.1:8787/api/health`;
web/demo: `http://127.0.0.1:3000`.

Useful data commands (run from repo root):

```bash
npm run db:reset      # destructive dev/demo reset → fresh seeded data/aarogya.db
npm run backup        # SQLite VACUUM INTO backups/aarogya-<timestamp>.db
npm run create:admin  # bootstrap an admin via ADMIN_EMAIL/PASSWORD when no clinic exists
```

For development-only reset, stop the API first to avoid a stale connection.
`db:reset` deletes the DB/WAL files and reseeds. **Never run it on production.**

## 5. Docker

### 5.1 Local demo with Compose

```bash
docker compose up --build -d
curl -fsS http://127.0.0.1:3000/api/health
node scripts/smoke.mjs http://127.0.0.1:3000
docker compose logs -f
```

`docker-compose.yml` defaults to demo seeding on a named volume and maps
`3000:3000`. Data survives container recreation in `aarogya-data`.
To run it against a real clinic, override `SEED_DEMO=false DEMO_MODE=false
ADMIN_EMAIL=… ADMIN_PASSWORD=… COOKIE_SECURE=true`. Do not expose port 3000
without TLS; place Caddy/Nginx (or the host's TLS proxy) in front.

### 5.2 Image details

`Dockerfile` is a three-target build:

1. `node:24-bookworm-slim` + `npm ci` + `npm run build` (Nest `tsc` + Next build)
   + `npm run build:pages` (fresh seed snapshot + Vite static Pages app);
2. same base + production deps only + built API/Next/public assets + scripts;
   non-root `node` user, writable `/app/data` volume, `EXPOSE 3000`,
   `HEALTHCHECK` using Node's built-in `fetch` on `/api/health`.
3. `pages-artifact` (from `scratch`) copies `frontend/dist-pages/` — the
   **interactive Vite demo**, not the old screenshots tour (that remains at
   `/tour/`); CI builds this via Buildx and uploads it with `upload-pages-artifact`.

Runtime defaults are production-safe (`NODE_ENV=production`, `SEED_DEMO=false`,
`DEMO_MODE=false`, `API_HOST=0.0.0.0`, `DB_PATH=/app/data/aarogya.db`). Compose
explicitly opts into demo for local exploration. The runtime does **not** need
TypeScript/tsx; `next.config.mjs` is plain ESM to avoid a dev-only config loader.

The image name built locally is `aarogya-os:local`. CI publishes
`ghcr.io/njpandey/aarogya:latest` and `:<git-sha>` on `main`.

### 5.3 Hosting notes (Render, Railway, Fly.io, VPS, ECS)

Any container host that can run a single Node 24 image with a persistent disk
works:

- **Port:** let the platform set `PORT` (the image's runtime script uses it) or use 3000.
  The API's internal port is always 8787 and does not need to be exposed.
- **Volume:** mount persistent storage at `/app/data`, set `DB_PATH=/app/data/aarogya.db`.
- **Health check path:** `/api/health` on the public web port.
- **HTTPS:** terminate at the host/proxy and set `COOKIE_SECURE=true`.
- **Real clinic env:** `DEMO_MODE=false`, `SEED_DEMO=false`, bootstrap admin variables for first boot.
- **Replicas:** run **one** replica with SQLite. Multi-replica requires moving to
  Postgres (the schema is `clinic_id`-ready, but no Postgres adapter is included in v1).
- **Start command:** the image default (`node scripts/start-prod.mjs`) — no custom shell needed.
- **Do not use static hosting** for the full server app (API, cookies, SQLite all
  need a server). The separate GitHub Pages site is an interactive but
  browser-local demo — it is not the secure multi-user clinic application.

No provider account credentials existed in the build environment, so a public
full-stack URL is not claimed. The optional deploy workflow is the hook for
whichever container host you choose.

### 5.4 GitHub Pages interactive demo (browser-local SQLite)

**Live app:** https://njpandey.github.io/aarogya/ · **legacy tour:** https://njpandey.github.io/aarogya/tour/

GitHub Pages cannot execute Node.js, Next.js SSR or the server SQLite process.
The public site is nonetheless the **full AarogyaOS app**: a Vite + HashRouter
bundle of the real Next pages and the same Nest service classes
(`frontend/src/demo/`, `frontend/vite.config.mts`). Instead of `node:sqlite`,
the browser loads a snapshot of the real seeded clinic into sql.js; the local
API router persists every change to `localStorage` (`aarogya-pages-demo-db-v2`)
and keeps the signed-in user id in `aarogya-pages-demo-session-v1`.

Try it: choose a demo role or use `ananya@aarogya.health` / `Aarogya@2026`.
Consultations, lab releases, dispensing, day care, reception, admin accounts and
notifications all work and survive reload. The fixed **Local demo · saved in
this browser** bar includes **Reset demo** to restore the seed. It is explicitly
a demo: no server, no shared clinic data, no real patient data, demo-only
password hashing. See [09-PAGES-DEMO.md](09-PAGES-DEMO.md) for the threat
boundary and file map.

CI builds the static demo inside the same Dockerfile:

```bash
docker buildx build --target pages-artifact --output type=local,dest=pages-out .
```

The build stage runs `npm run build:pages`: `scripts/export-demo-db.ts` seeds a
fresh SQLite snapshot for today, then Vite builds `frontend/dist-pages` from the
real pages/service classes. The workflow uploads `pages-out` with
`actions/upload-pages-artifact@v5`, then `deploy-pages@v5` publishes it with
`pages: write`/`id-token: write`; a final job curls the public URL and checks
`AarogyaOS`. The build uses relative asset URLs so it works under `/aarogya/`.
The legacy static tour is copied to `/tour/`. Pages source is **GitHub Actions**.

For the secure multi-user clinic, run the Docker image or the local commands in
§5.1. Never enter real patient data in the browser-local Pages demo.

## 6. CI/CD (GitHub Actions)

Workflows in `.github/workflows/`:

| Workflow | Trigger | What it does |
|---|---|---|
| `ci-cd.yml` | PR / push to `main` / manual | 1 lint → 2 typecheck → 3 production dependency audit + tracked-secret/db check → 4 backend unit + integration + OpenAPI tests with V8 coverage → 5 frontend logic + RTL component/UI tests with V8 coverage → 6 Nest+Next production build + Pages bundle in Docker (version check) → 7 Playwright E2E against a freshly seeded server DB (14 journeys) **and a Vite Pages build (16 checks, Chromium)** → 8 on `main`: GHCR build/push `latest` + `<sha>` and smoke-test the published container → 9 deploy the Docker-built interactive GitHub Pages demo → 10 curl-smoke the live Pages URL |
| `deploy.yml` | manual `workflow_dispatch` | environment `production`: validates `DEPLOY_HOOK_URL` + `PRODUCTION_URL`, calls the host deploy hook, polls `/api/health` up to 10 min, runs `scripts/smoke.mjs` |
| `release.yml` | tag `v*` | lint/typecheck/tests/build, source tarball + SHA-256, GitHub Release notes |

Plus `.github/dependabot.yml` (npm + actions weekly, Docker monthly). CI uses
Node 24, npm cache, concurrency cancel-in-progress, least-privilege permissions;
the Docker job is the only one with `packages: write`.

CI artifacts: `fullstack-build` (API dist, Next `.next`, public), Playwright
report/screens and test-results (always). Artifacts expire in 3–14 days.

### 6.1 What the E2E job actually runs

1. `npm ci`, download `fullstack-build`, `npx playwright install --with-deps chromium`.
2. `npm run test:e2e` starts two webservers:
   - `npm run e2e:api` → resets `data/e2e.db*` then spawns built
     `backend/dist/main.js` on `:8787` with `SEED_DEMO=true`, `DEMO_MODE=true`,
     `COOKIE_SECURE=false`;
   - `next start -p 3100` → `/api` rewrites to `:8787`.
3. The serial journey (eight built-in roles + a custom delegated role) runs in ~47 s. Server logs are piped on failure.
4. `npm run build:pages` then builds the static Vite demo; `npm run test:e2e:pages`
   runs the same 14 journeys plus 2 auth/persistence/reset checks (16 total, ~45 s)
   against `scripts/static-demo-server.mjs` on `:4174`.

`npm run build` must precede server E2E because its webserver uses compiled API + `.next`.

### 6.2 Deploy with a host hook (optional)

1. Run **CI / CD Pipeline** on `main`; confirm Docker job + container smoke are green.
2. In GitHub: **Settings → Environments → New environment: `production`**.
3. Add **secret** `DEPLOY_HOOK_URL` — a provider deploy hook (Render/Railway/Fly)
   or a tiny authenticated script on a VPS that pulls
   `ghcr.io/<owner>/<repo>:latest` and restarts the container.
4. Add **variable** `PRODUCTION_URL` — e.g. `https://aarogya.example.com`.
   If the host uses GitHub Environments, set it there; repository-level works too.
5. Run **Deploy Production (optional host hook)** → `production`.
   It fails loudly when either value is missing or health never returns.

Security note: if the GHCR package is private, the host must authenticate when
pulling (Render registry credentials / `docker login ghcr.io` with a read-only
PAT). A public package simplifies this. Never put registry tokens in the repo.

### 6.3 Rollback

- Container hosts: redeploy the previous immutable `:<git-sha>` image tag
  from GHCR (CI pushes every main commit). With Compose: change image tag and
  `docker compose up -d`.
- Database: **codes and schema migrations are coupled** — v1 has no destructive
  migrations. To roll back data, stop the app, replace the DB with the latest
  verified backup (see §7), start the prior image. Test restores quarterly.
- Release source archive + SHA-256 are attached to each `v*` GitHub Release.

## 7. Backup, restore and retention

The API uses SQLite WAL. `npm run backup` runs:

```sql
VACUUM INTO 'backups/aarogya-<timestamp>.db'
```

which produces a consistent single-file copy even while running (WAL-safe).
Schedule it on the host (cron/systemd timer/sidecar), copy off-host with
encryption, and retain at least 7 daily + 4 weekly copies for a clinic pilot.
Example daily cron on a VPS (paths adjusted):

```cron
15 2 * * * cd /srv/aarogya && npm run backup && find backups -name 'aarogya-*.db' -mtime +30 -delete
```

Restore drill:

1. Stop the API (or the container).
2. Copy the chosen `aarogya-*.db` to `DB_PATH` (e.g. `/app/data/aarogya.db`).
3. Remove stale `aarogya.db-wal` and `aarogya.db-shm` next to it.
4. Start the app; verify `/api/health`, sign in, open a patient timeline.

Backups contain PHI. Restrict filesystem access, encrypt at rest/off-site, and do
not paste them into issues or CI artifacts. Dump/restore with `sqlite3` is an
alternative; avoid copying a live DB while WAL writes are happening.

## 8. Production hardening checklist

- [ ] `NODE_ENV=production`, HTTPS-only public URL, `COOKIE_SECURE=true`.
- [ ] `DEMO_MODE=false`, `SEED_DEMO=false`; no demo accounts in DB.
- [ ] Bootstrap admin uses a unique long password (not `Aarogya@2026`).
- [ ] API port 8787 bound to loopback/container network only (default).
- [ ] Persistent volume `/app/data` mounted, encrypted, access limited, backups
      off-host and tested.
- [ ] Staff invited with least-privilege roles; founder account unshared;
      deactivation tested when someone leaves.
- [ ] GitHub repo private; branch protection on `main` requires CI; Actions
      secrets scoped to `production` environment; deploy hook protected.
- [ ] Review `/admin/audit` for sensitive actions after rollout.
- [ ] Rate limiting / WAF at the proxy if public; monitoring of `/api/health`
      and disk space. Current login throttle is in-memory (per process).
- [ ] Legal/regulatory review (data residency, retention, clinical record
      requirements, DPDP Act obligations) before real patient use; this build is
      an MVP and not certified.
- [ ] Disable demo login tiles confirmed (`/auth/config` returns
      `demoMode:false`); `/api/auth/demo` rejects.

## 9. Monitoring & troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `EADDRINUSE 8787/3000` | old server still running | stop it (`lsof -nP -iTCP:8787 -sTCP:LISTEN`) or change API_PORT and rebuild API_ORIGIN |
| `No clinic exists` on boot | DB empty, `SEED_DEMO=false`, ADMIN_* missing | set ADMIN_EMAIL + ADMIN_PASSWORD (≥8) for first boot, or seed demo in a disposable env |
| Login says invalid credentials in demo | wrong email/password | use demo tile or any seeded account with `Aarogya@2026` |
| Cookies not set behind HTTPS | proxy + cookie settings | set `COOKIE_SECURE=true`, ensure X-Forwarded-Proto handled; access via HTTPS |
| CORS/404 on `/api` in built web | `API_ORIGIN` wrong at build time | rebuild web with correct `API_ORIGIN` (Docker default loopback is right) |
| Styles missing | stale `.next` | `npm run build` again; restart |
| PWA icon 404 | `frontend/public` not served | rebuild/copy `icon-192.png`, `icon-512.png`, `manifest.webmanifest` |
| Docker `exec format`/native errors | non-Node24 image | use the built image/tag; run on Linux amd64/arm64 as built |
| Database locked | two replicas sharing one SQLite file | run one replica; backup/export before maintenance |
| `npm run build` web fails after changed env | rewrite baked at build | rebuild with intended `API_ORIGIN` |

Health: `GET /api/health` → `{status:'ok',db:'ok',time,service:'aarogya-os'}`.
Logs: Nest route table at startup without bodies; avoid logging patient data.
The clinic's activity trail is `/admin/audit` (admin.audit.read; admin + doctor + custom grantees; no clinical narrative in metadata).

## 10. Scaling path (explicitly future)

- One clinic = single instance today. `clinic_id` columns and permission
  guards are already in place; a shared Postgres adapter + tenant resolver is the main change
  for multi-tenant. Add opaque tenant slug to login + sessions before this.
- Postgres runtime and connection pool via a DB adapter; keep prepared/SQL
  semantics behind repository methods in services.
- Move pharmacy stock and lab transitions to Postgres transactions; add optimistic
  locking if multi-replica writes become necessary.
- Object storage for future document/scan attachments; outbox for real
  SMS/WhatsApp; background worker for backups/messaging.
- Expo/React Native client can reuse `/api` contracts + signed sessions; today's
  mobile experience is the installable responsive PWA, not a native store app.
