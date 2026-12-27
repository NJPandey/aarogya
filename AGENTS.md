# AarogyaOS — general agent guide

AarogyaOS is a multi-role OPD + day-care clinic workspace. The deliverable has
two runtimes built from one TypeScript codebase:

1. **Server app (the real clinic):** NestJS 12 API (`backend/`) + Next.js 16
   App Router (`frontend/`) + server SQLite via built-in `node:sqlite`.
   Auth is cookie-based; Docker image is published to GHCR.
2. **GitHub Pages demo:** Vite + HashRouter build (`frontend/src/demo/`) that
   reuses the real Next pages and Nest service classes against **sql.js in the
   browser** and **localStorage**. No server, no `/api` network calls. See
   [docs/09-PAGES-DEMO.md](docs/09-PAGES-DEMO.md).

## Start here

- Architecture: [docs/03-HLD.md](docs/03-HLD.md)
- Schema, state machines, API contract: [docs/04-LLD.md](docs/04-LLD.md)
- Verification matrix and counts: [docs/05-TEST-STRATEGY.md](docs/05-TEST-STRATEGY.md)
- Delivery/CI/Docker/Pages: [docs/07-DELIVERY-AND-OPERATIONS.md](docs/07-DELIVERY-AND-OPERATIONS.md)
- Pages demo internals: [docs/09-PAGES-DEMO.md](docs/09-PAGES-DEMO.md)
- Release history/version: [CHANGELOG.md](CHANGELOG.md), currently **1.4.0**
- Roles, permissions, delegation and custom roles: [docs/11-RBAC-AND-ROLE-GUIDE.md](docs/11-RBAC-AND-ROLE-GUIDE.md)
- Multi-agent hospital simulation (signup → approvals → complete care flow) and findings: [docs/12-HOSPITAL-SIMULATION-REPORT.md](docs/12-HOSPITAL-SIMULATION-REPORT.md)

## Non-negotiable invariants

- All patient data is **synthetic**; never add real patient details, real
  phone numbers or secrets to tests, seeds, docs or snapshots.
- Public `/signup` creates only an inactive `pending` account with no permissions.
  Never auto-activate it: a manager with `staff.manage` must assign an eligible
  role (level rule); admin role is never assignable. Pending accounts do not
  consume seats or receive notifications.
- The Next/Docker app must keep real cookie auth, server RBAC, SQLite and the
  `/api` contract. Never register the browser-local API bridge in `api.ts`'s
  Next path; only `frontend/src/demo/main.tsx` installs it.
- Controllers never touch SQL/filesystem/env. Services own business logic and
  persistence; use `AppError` and the error envelope `{error:{code,message,details?}}`.
- New body fields/endpoints get a typed `openapi.models.ts` model, Swagger
  summary permission docs and tests. Every private controller route declares
  `@RequirePermissions(...)` with a capability from `shared/permissions.ts`;
  never gate new code on a fixed role name. Use `@Public` only deliberately.
- The Pages demo is **not production** and never shared data. Do not weaken
  its “Local demo · saved in this browser” disclosure or reset path.
- Package versions in root, backend and frontend stay equal. Tags are
  `v<version>` and must match `package.json`.
- Local duplicate docs `docs/03-HLD 2.md` and `docs/05-TEST-STRATEGY 2.md` are
  untracked leftovers; never commit or delete them without the user asking.

## Layer map

| Layer | Location | Rule |
|---|---|---|
| HTTP controller | `backend/src/modules/*/*.controller.ts` | `@Controller`, HTTP decorators, guards, Swagger docs, typed `@Body()` models; no SQL |
| Service | `backend/src/modules/*/*.service.ts` | `@Injectable()`; use `@Inject(DB_TOKEN)`; transactions via `withTransaction`; permission + ownership/data-scope checks |
| Access | `backend/src/shared/permissions.ts`, `backend/src/modules/access/*`, `backend/src/shared/guards.ts` | 27 capabilities; levels + delegation ceiling; `@RequirePermissions` + `PermissionsGuard`; custom roles are DB rows |
| Module | `backend/src/modules/*/*.module.ts` | `@Module` wiring only |
| Models | `backend/src/shared/types.ts`, `backend/src/shared/openapi.models.ts` | Domain types + `@ApiProperty` request DTOs; use DTO classes in controller signatures |
| Config | `backend/src/config/app.config.ts` | Only place that parses startup env; typed `RuntimeConfig`; `main.ts` is the composition root |
| Data | `backend/src/database/*` | Schema/seed/path helpers; `node:sqlite` only here and services |
| Browser demo | `frontend/src/demo/`, `frontend/src/lib/demo/` | Vite entry, router/Nest/crypto shims, sql.js db adapter, local API router |

## Commands (Node 24)

```bash
npm ci
npm run lint && npm run typecheck
npm run test:api:coverage && npm run test:web:coverage
npm run build && npm run test:e2e          # 14 Next/Nest journeys
npm run build:pages && npm run test:e2e:pages  # 16 static Pages checks
npm run ci
npm run version:check
```

Expected counts in 1.4.0: backend **61** tests (13 files), frontend **34** tests
(4 files), **14** server E2E, **16** Pages demo E2E, 10 CI jobs. Update
README/docs/CHANGELOG when changing counts.

## Customizations

- Rules (always loaded by trigger): `.agents/rules/*.md`
- Multi-step workflows: `.agents/skills/<name>/SKILL.md`
- Keep skills under 500 lines; put deep tables/schemas into a `references/`
  folder and link it. This follows Antigravity’s `.agents/` discovery layout
  (rules require YAML `trigger`; skills require `name` + `description`).
