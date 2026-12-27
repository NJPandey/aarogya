# AarogyaOS — enterprise MVC and layer guide

This is the long-lived map for humans and coding agents. AarogyaOS uses NestJS —
the TypeScript/Node equivalent of a Spring Boot MVC/monolith service. “MVC” here
means HTTP controllers (C) returning JSON, domain models (M) and services
holding business rules; Next.js is the separate view/client tier.

## Layer map

| Layer | Spring Boot analogy | AarogyaOS file(s) | Responsibility |
|---|---|---|---|
| HTTP / routing | `@RestController`, `@RequestMapping` | `backend/src/modules/*/*.controller.ts` | HTTP verbs/paths, guards, Swagger, typed body DTOs, delegate to service. No SQL. |
| Business/service | `@Service` | `backend/src/modules/*/*.service.ts` | Business rules, permission/ownership/data-scope predicates, transactions, audit/notification side-effects. `@Injectable()`, DB via `@Inject(DB_TOKEN)`. |
| Feature wiring | `@Configuration` / Spring context | `*.module.ts`, `app.module.ts`, `core.module.ts` | Nest DI modules/providers. `CoreModule` supplies the single DB + config; `AppModule` registers guards/filter. |
| Models / DTOs | request/response DTOs, entities | `backend/src/shared/types.ts`, `backend/src/shared/openapi.models.ts` | Domain/shared types + `@ApiProperty` request models used in controller signatures and Swagger. |
| Config | `@ConfigurationProperties` | `backend/src/config/app.config.ts` (`loadRuntimeConfig`, `toAppConfig`) | The only place startup env is parsed; returns typed `RuntimeConfig`. `main.ts` is the composition root. |
| Data access | repository / JPA plus schema | `backend/src/database/db.ts` (schema + helpers), `database/paths.ts`, `database/seed.ts`, `shared/domain.ts` | `node:sqlite` (built-in, free, no external DB) + SQL helpers; mappers/projections keep API camelCase and privacy boundaries. |
| Security | Spring Security/filters | `backend/src/shared/guards.ts`, `shared/auth.ts`, `shared/permissions.ts`, `modules/access/*` | Cookie session, permission guard (`@RequirePermissions`), role catalogue/delegation, Helmet, rate-limited login, no-store auth. |
| Cross-cutting | exceptions/advice | `shared/errors.ts`, `bootstrap.ts` | `AppError` + `AllExceptionsFilter` → `{error:{code,message,details?}}`; global `api` prefix. |
| Contract docs | Springdoc/OpenAPI | `shared/openapi.models.ts`, `shared/openapi.decorators.ts`, `bootstrap.ts` | Swagger UI `/api/docs`; JSON `/api/openapi.json`; YAML `/api/openapi.yaml`; OpenAPI 3.1.0. |
| Browser demo | (not Spring) | `frontend/src/demo/`, `frontend/src/lib/demo/` | Vite + HashRouter front end reusing the same Nest service classes against sql.js + localStorage for GitHub Pages. |

Request path:

```
HTTP → Nest global prefix /api → AuthGuard → PermissionsGuard → Controller
     → Service (transaction) → Sqlite/domain helpers → response DTO
       error path → AllExceptionsFilter → { error: { code, message, details? } }
```

`backend/src/modules` domains: auth, access, patients, appointments (+reception),
doctor, visits, intake, lab, pharmacy, care, billing, portal, admin,
notifications, meta (health).
Every feature module has a `.module.ts`; all except the infrastructure health
module have a `.controller.ts` + `.service.ts`.

## Decorators used as annotations

- `@Module({ controllers, providers })` — registers the feature in the Nest
  container. Add new modules to `AppModule.register`.
- `@Controller('patients')` + `@Get`, `@Post`, `@Put`, `@Patch` — route methods.
- `@RequirePermissions('capability')`, `@Public()` — RBAC metadata read by `PermissionsGuard`; capabilities live in `shared/permissions.ts`. Never gate new code on a fixed role name. Admin `*` is the only wildcard; delegation is enforced in AccessService.
- `@Injectable()` — service provider; `@Inject(DB_TOKEN)` — explicit DI token.
- `@Body`, `@Param`, `@Query`, `@Req`, `@Res` — HTTP extraction. Controller
  bodies are typed DTO classes, not `unknown`; the service validates at runtime.
- Swagger decorators `@ApiOperation`, `@ApiBody`, `@ApiOkResponse`, `@ApiParam`,
  `@ApiQuery`, `@ApiTags`, `@ApiSecurity` — contract documentation generated
  from the live routes.

## Models and validation

- `shared/types.ts` defines the fundamental domain types (`Role` = role key string,
  `AuthContext`, `PublicUser` incl. level/permissions/homePath, clinic/profile).
  `shared/permissions.ts` is the capability + system-role blueprint; `roles`
  rows are runtime data.
- `shared/openapi.models.ts` defines request DTOs (`VisitDraftRequest`,
  `CreatePatientRequest`, `BookAppointmentRequest`, `LoginRequest`, …) as
  classes with `@ApiProperty` examples. Controllers use these classes on
  `@Body()` so Swagger and TypeScript share one model.
- Runtime validation stays in `shared/validation.ts` (`Validator`) and
  `shared/visit-payload.ts`. This deliberately allows lenient draft autosave
  while finalization is strict. Do not delete that boundary in a “tidy-up”.
- Response shapes are built in `shared/domain.ts`; privacy projections are
  server-enforced and must never be moved to the browser.

## Configuration and SQLite

- `loadRuntimeConfig(env)` centralises port/host/seed/demo/production/cookie/
  admin/clinic env parsing. `toAppConfig()` creates the small object injected
  into `AuthService`; no controller or service reads `process.env`.
- **Server persistence is free:** `node:sqlite` (`DatabaseSync`) is built into
  Node 24 and writes `data/aarogya.db` (volume `/app/data` in Docker).
- **Pages persistence is free:** sql.js (WASM SQLite) loads a seeded snapshot;
  after each local API call the full DB image is stored in localStorage. This
  is a browser demo, not the clinic server.
- Every DB connection is supplied explicitly (`DB_TOKEN`) so `makeWorld()` in
  tests boots an isolated in-memory clinic and there is no global DB singleton.

## Tests by layer

| Concern | Test file | Pattern |
|---|---|---|
| API contract/behaviour | `backend/test/{auth-rbac,signup,access-hierarchy,role-lanes,role-migration,patients-appointments,clinical-flow,closed-loops,admin-notifications}.test.ts` | real Nest app + Supertest + in-memory SQLite (`makeWorld`, role agents) — 44 integration/migration tests |
| Domain validation helpers | `backend/test/unit-validation.test.ts` | pure Validator/date/payload tests — 7 |
| Config layer | `backend/test/app-config.test.ts` | typed env parsing + app config — 4 |
| MVC boundaries | `backend/test/architecture.test.ts` | decorated module/controller/service, no SQL in controllers, typed body DTOs — 3 |
| Swagger/OpenAPI | `backend/test/openapi.test.ts` | OpenAPI 3.1 doc, DTO refs, cookie auth, error schemas — 3 |
| Frontend logic + UI | `frontend/tests/*.test.tsx` and `logic.test.ts` | Vitest + RTL + jsdom — 34 |
| Server E2E | `e2e/aarogya.spec.ts` | Playwright, eight built-in roles + custom delegated role — 14 |
| Pages E2E | `e2e/pages-demo.spec.ts` + same 14 journeys | Playwright static build, localStorage persistence — 16 |

See [05-TEST-STRATEGY.md](05-TEST-STRATEGY.md) for the current totals/coverage.

## How to extend safely

1. Read the domain state machine/API table in [04-LLD.md](04-LLD.md).
2. Add/adjust the model class in `shared/openapi.models.ts`; use it in the
   controller body.
3. Put business logic in the service; use `withTransaction` for multi-row
   changes, `AppError` for domain errors, `writeAudit` for sensitive actions.
4. Decorate the controller endpoint with `@RequirePermissions(capability)` +
   Swagger + HTTP status decorators. No DB calls in controllers. Add a
   capability to `shared/permissions.ts` + the guide if truly required.
5. If the Pages demo can call the route, mirror the `permit()` capability guard
   + service call in `frontend/src/demo/local-api.ts`; it reuses the same service code.
6. Add integration + contract tests (and E2E for user-visible flows), then run
   the gates in `.agents/skills/aarogya-release-verify/SKILL.md`.

This guide is part of the repo’s Antigravity customisation; the short,
always-loaded rules are in [AGENTS.md](../AGENTS.md) and `.agents/rules/`.
