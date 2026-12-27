---
trigger: model_decision
description: "Use when adding or changing NestJS controllers, services, modules, models/DTOs, config, SQLite schema, RBAC or Swagger/OpenAPI contract tests in AarogyaOS."
---

# API MVC, models, config and SQLite rules

The backend is NestJS — the TypeScript equivalent of a Spring Boot MVC service.
Its decorators are the annotations:

- `@Controller('patients')`, `@Get`, `@Post`, `@Put`, `@Patch`, `@Param`,
  `@Query`, `@Body`, `@RequirePermissions` live in `*.controller.ts`. A controller may only
  route, guard, attach Swagger docs and delegate. Never import SQL into it or
  call `db.prepare` there. The single deliberate exception is the infrastructure
  `meta.controller.ts` health probe.
- `@Injectable()` services in `*.service.ts` own business rules and
  persistence. Obtain the DB through `@Inject(DB_TOKEN) private db`. Use
  `withTransaction` for multi-write operations, throw `AppError(status, code,
  message, details)` and write audit rows through shared domain helpers.
- `@Module({controllers, providers})` files only wire the feature. Register a
  module in `backend/src/app.module.ts`.
- Request DTO model classes live in `backend/src/shared/openapi.models.ts`
  (`@ApiProperty`/`@ApiPropertyOptional`), and controller body parameters use
  those classes, never `@Body() body: unknown`. Domain/row types live in
  `backend/src/shared/types.ts`. Add example values but never real patient data.
- All startup env parsing belongs in `backend/src/config/app.config.ts`
  (`loadRuntimeConfig`, `toAppConfig`). Services/controllers must not read
  `process.env`; pass config through Nest injection. Tests for config are in
  `backend/test/app-config.test.ts`.
- SQLite is free and embedded: `node:sqlite` (`DatabaseSync`) in the server;
  `sql.js` (WASM) in the Pages demo. Persist with a DB file / localStorage,
  never by adding a paid database dependency. Schema SQL lives in
  `backend/src/database/db.ts`; demo snapshot generation in
  `scripts/export-demo-db.ts`.

## Adding an endpoint checklist

1. Read `docs/04-LLD.md` for state machine and response shape.
2. Define/refresh the model class in `shared/openapi.models.ts`.
3. Add/extend service logic with permission/ownership checks and transactions.
4. Add the `@Controller` route with `@RequirePermissions('capability')`,
   `@ApiOperation`, `@ApiParam` / `@ApiQuery` / `@ApiBody`, `@ApiOkResponse`
   and error response decorators. Capability keys live in
   `shared/permissions.ts` (27 total); see `docs/11-RBAC-AND-ROLE-GUIDE.md`.
5. Update the browser-local branch in `frontend/src/demo/local-api.ts` if the
   frontend may call the route on Pages (same service call and `permit()` check).
6. Add API integration/contract assertions and (if user-visible) E2E steps.
7. Run `npm run lint`, `npm run typecheck`, `npm run test:api`,
   `npm run build`, `npm run test:e2e`, `npm run build:pages`,
   `npm run test:e2e:pages`.

Never change a role/capability or privacy projection without updating the
Swagger summary, the RBAC/API tests and `docs/11-RBAC-AND-ROLE-GUIDE.md`.
Reception must never receive clinical fields. Admin is intentionally `*`
(full access, release 1.3); do not copy the old admin-clinical-denial model.
Roles are data rows: check capabilities, levels and `data-scope`, not fixed
role names. Custom role grants must respect the delegation ceiling. The patient
portal always derives `patientId` from the session, never a request parameter.
