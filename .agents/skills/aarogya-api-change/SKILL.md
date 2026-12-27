---
name: aarogya-api-change
description: "Add or change an AarogyaOS NestJS API endpoint using the MVC layers, typed DTO models, config, Swagger contract and tests. Use for controller, service, module, model, RBAC or OpenAPI changes, not for the Vite Pages-only build."
---

# Change the AarogyaOS API

1. Read `docs/04-LLD.md` state machine + response contract and
   `docs/05-TEST-STRATEGY.md`.
2. Model first: add/update a class in `backend/src/shared/openapi.models.ts`
   with `@ApiProperty` examples. Domain/shared types live in
   `backend/src/shared/types.ts`.
3. Service next: add the method to the feature
   `backend/src/modules/<domain>/<domain>.service.ts` with `@Injectable()`
   conventions, `AppError` and transactional writes. Never use raw SQL in the
   controller. Confirm permission + ownership/data-scope predicates cover cross-tenant and
   cross-level attempts. Do not gate new code on fixed role names; add a
   capability to `shared/permissions.ts` and document it in
   `docs/11-RBAC-AND-ROLE-GUIDE.md` if a new one is truly required.
4. Controller: `@Controller`, `@Get/@Post/@Put/@Patch`,
   `@RequirePermissions('capability')`, `@ApiOperation`, `@ApiBody({type: Model})`, `@ApiOkResponse`, `@ApiParam` /
   `@ApiQuery` as appropriate, and use the model class on the `@Body()` param.
   The controller only delegates.
5. Wire the provider only if you add a new service/module in its `.module.ts`
   and `app.module.ts`.
6. Mirror the route in `frontend/src/demo/local-api.ts` only if the Pages
   demo can call it, with the same `permit()` capability guard and service call. The central
   Swagger and API path lists must stay in sync (`openapi.test.ts`).
7. Tests: add/extend an integration suite in `backend/test/*.test.ts`
   (`makeWorld()`, `loginAs`), an OpenAPI contract test when paths/DTOs change,
   and a browser step in `e2e/aarogya.spec.ts` when it is user-visible.
8. Run from repo root:

```bash
npm run lint
npm run typecheck
npm run test:api
npm run test:web
npm run build
npm run test:e2e
npm run build:pages && npm run test:e2e:pages
```

9. Update the `docs/05` counts/architecture only when counts change. Do not
   change versions for ordinary features; releases use `CHANGELOG.md` +
   `npm run version:check` + tag `v<version>`.

Quick layer map: HTTP = `*.controller.ts`; business = `*.service.ts`; DI =
`*.module.ts` + `app.module.ts`; model = `shared/types.ts` and
`shared/openapi.models.ts`; config = `config/app.config.ts`; DB/seed =
`database/*`.
