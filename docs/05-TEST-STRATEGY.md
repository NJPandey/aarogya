# AarogyaOS — Test strategy and TDD log

**Test pyramid:** fast NestJS domain/unit tests and API integration tests form the core; React Testing Library component/UI tests protect shared controls, login and the printable record; frontend logic tests cover formatting/route rules; a Playwright browser suite proves the cross-role human journey; manual browser + screenshot review covers visual and usability quality.

**Final verified state (27 Dec 2026):**

| Gate | Result |
|---|---|
| Backend tests (`npm run test:api`) | **61 passed** across 13 files — 44 API integration/migration, 7 domain unit, 4 config, 3 MVC architecture checks, 3 OpenAPI contract |
| Frontend tests (`npm run test:web`) | **34 passed** across 4 files — 17 React Testing Library component/UI + 17 logic |
| Coverage (`npm run test:api:coverage` · `test:web:coverage`) | backend **91.2% statements / 77.3% branches / 96.5% functions / 93.5% lines**; frontend **71.3% / 65.0% / 85.7% / 78.8%** (V8, enforced thresholds) |
| Playwright E2E (`npm run test:e2e`) | **14 passed**, 0 skipped, 1 worker, ~47 s (RBAC hierarchy, custom roles, intake, billing, portal) |
| Static Pages demo E2E (`npm run test:e2e:pages`) | **16 passed**, 0 skipped, ~45 s — same 14 journeys + 2 email-login/persistence/reset checks |
| TypeScript (`npm run typecheck`) | passed (API + web) |
| ESLint (`npm run lint`) | passed, 0 warnings |
| Production build (`npm run build`) | passed — 19 Next routes, Nest `dist/main.js` |
| Manual Chrome review | desktop 1440×1000, dark theme, 390×844 mobile — see [USABILITY-REVIEW.md](USABILITY-REVIEW.md) |

All seeded patient data is synthetic. Tests never call paid or external services.

---

## 1. Tooling

| Layer | Tool | Location |
|---|---|---|
| Backend unit + integration + contract | Vitest + Supertest; pure helpers, real Nest app via `makeWorld()` on an isolated in-memory `node:sqlite` DB, generated OpenAPI 3.1 | `backend/test/*.test.ts` |
| Frontend logic | Vitest for access/path rules, date/Qty/BMI formatting, audit-language helpers, lab result formatting | `frontend/tests/logic.test.ts` |
| Frontend component/UI | Vitest + jsdom + React Testing Library + `@testing-library/jest-dom` | `frontend/tests/{ui,login,prescription-sheet}.test.tsx` |
| Type safety | `tsc --noEmit` (API + web) | `npm run typecheck` |
| Browser E2E | Playwright Chromium; fresh seeded `data/e2e.db`; API `:8787` and built Next `:3100` | `e2e/aarogya.spec.ts` |
| Static Pages E2E | Playwright Chromium; `npm run build:pages` → Vite bundle + local sql.js DB; `scripts/static-demo-server.mjs` at `:4174` | `playwright.demo.config.ts` · `e2e/pages-demo.spec.ts` |
| Build | `tsc -p tsconfig.build.json` then `next build` (Turbopack) | `npm run build` |
| Manual review | Chrome; 1440×1000 desktop, 390×844 mobile, light + dark | `docs/screenshots/` · [USABILITY-REVIEW.md](USABILITY-REVIEW.md) |

Node **24.24.0** is required. The API test helper opens fresh SQLite per test, builds schema, seeds deterministic demo data for today's clinic date (Asia/Kolkata), and returns signed role agents through `loginAs(app, role)`. Tests use relative dates (`today`, `+1 day`), never hard-coded calendar dates.

Useful commands:

```bash
npm run test:api          # 61 backend tests (integration, unit, config, architecture, OpenAPI)
npm run test:web          # 34 frontend tests (logic + RTL component/UI)
npm test                  # both
npm run test:api:coverage # V8 coverage with thresholds (backend)
npm run test:web:coverage # V8 coverage with thresholds (frontend)
npm run test:e2e          # needs `npm run build` first (14 server-backed journeys)
npm run build:pages       # seed snapshot + Vite static Pages bundle
npm run test:e2e:pages    # 16 checks against the static Pages bundle
npm run ci                # lint → typecheck → coverage tests → build
```

## 2. Test-driven workflow actually used

1. **Contract first.** Product/HLD/LLD/API shape and acceptance criteria were written before implementation. API tests were added as each domain module landed and kept green as the Express prototype was ported to NestJS.
2. **Red → Green → Refactor.** For each module: write failing integration assertions, add schema/service/route, then tighten shared validators/mappers. After the NestJS port every API test was re-run against the real Nest app; the first green Nest run was **32/32**.
3. **Frontend verification loop.** Frontend logic + access rules were split into pure modules and covered by Vitest; after the 1.1.0 module split, React Testing Library + jsdom tests were added for the shared UI primitives, login page and printable prescription sheet. Clinical UI was then exercised in a real browser. Visual and UX defects found by screenshots were fixed and locked by E2E assertions.
4. **Full-journey regression.** One serial Playwright run starts from a clean DB and follows the story: reception → doctor → lab → doctor inbox → pharmacy/inventory → nurse → admin → theme/mobile. Tests are ordered because they are a real narrative (the lab result depends on the finalized visit).

Test-first was strongest at the API/domain layer. Presentational polish was iterated through browser screenshots and E2E rather than pre-written CSS snapshots; after the 1.1.0 module split, the shared UI, login and printable record are now locked by 17 React Testing Library component tests too.

## 3. Backend test matrix — 61 passing

| File | # | Coverage |
|---|---:|---|
| `auth-rbac.test.ts` | 7 | health/config; email+password login + hardened cookie; logout invalidation; all demo roles; unauth/cross-role blocks; search restriction; JSON error envelope + security headers |
| `patients-appointments.test.ts` | 9 | role-projected patient list; patient 360; reception never receives clinical arrays; registration with `A1-0001` code, age, duplicate phone + force; reception board has no clinical fields; 15-min slots, token allocation, conflicts, check-in/cancel; walk-ins + day-care session creation; validation edges |
| `clinical-flow.test.ts` | 5 | doctor Today queue/flags/results/follow-ups; idempotent start-consult + assignment/state checks; complete draft save with BMI and invalid-draft rejection; atomic finalize → handoffs → completed appointment → locked record; draft vs finalized projection by capability (nurse/pharmacist/assistant/admin paths) |
| `closed-loops.test.ts` | 7 | lab ordered→collected→processing→released with doctor notification + locked result; permission-based lab/clinical boundaries (doctor is operational, lab patient view allowed); transactional dispense + stock deduction; stock-short rollback + restock + retry; custom untracked medicine; nurse sees finalized plan, records vitals/observations, start→complete lock; invalid transition + cancelled session hidden |
| `admin-notifications.test.ts` | 6 | founder aggregates + plan usage + no clinical records; permission-scoped staff listing; add/duplicate/role rules, deactivate/restore and session invalidation; own notifications/read/read-all; notification cap + limit validation |
| `access-hierarchy.test.ts` | 3 | role hierarchy/assignable flags; admin → doctor → two assistants → custom role delegation; level/permission-ceiling/self/admin guards; patient link + duplicate portal guard; password-free responses |
| `role-lanes.test.ts` | 3 | intake vitals + BMI + doctor notification; receipts + numbering + totals; patient portal own-final-prescriptions/completed-labs/receipts + cross-patient isolation |
| `role-migration.test.ts` | 1 | 1.2.0 fixed-role CHECK → users table rebuild preserving a doctor account, removing the CHECK, backfilling system roles + permissions |
| `signup.test.ts` | 3 | public pending signup + strict 403 until approval; admin doctor approval; doctor/assistant level boundaries; duplicate email + field validation |

Coverage also includes: malformed JSON → `INVALID_JSON` 400, unknown API route 404, deactivated-user denial, password hashes never serialized, no-store auth responses, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`.

Additional backend files:

| File | # | Coverage |
|---|---:|---|
| `openapi.test.ts` | 3 | OpenAPI 3.1 version/title/tags/security scheme; DTO refs and parameters; Swagger UI + YAML routes; protected paths still return 401 |
| `unit-validation.test.ts` | 7 | Indian phone normalisation, email/slot edge cases, date/leap-year/birthday helpers, Validator issue collection, draft-vs-finalize payload boundaries, severity ranges and duplicate diagnoses |
| `app-config.test.ts` | 4 | safe defaults, production/security env parsing, demo-mode inheritance, DB path resolution, `toAppConfig` |
| `architecture.test.ts` | 3 | `@Module`/`@Controller`/`@Injectable` presence per domain, controllers contain no SQL/fs/env/DB token leaks (meta health exempt), typed `@Body()` models + DTO classes exist |

The 44 integration/migration tests remain the behavioural core; the 7 domain, 4 config, 3 MVC architecture and 3 contract tests add fast feedback, lock startup parsing, stop controllers drifting into SQL, and keep Swagger tied to the real routes. The 1.4 role-simulation fix cycle added patient-detail scope assertions (lab demographics only), pharmacist narrow prescription assertions, seat-overage math, intake-vitals fill logic, and patient copy/type badges.

## 4. Frontend logic matrix — 13 passing

`frontend/tests/logic.test.ts`:

- home mapping for the eight built-in roles + unknown custom fallback; `*` admin can open every operational area but `/patient` still needs a linked patient identity; doctor is operational everywhere except `/admin`; assistant, reception, nurse, pharmacist, lab and patient stay in their capability lanes; a brand-new custom role gets only its own capability nav; `navForUser`/`canAccessPath` agree; exact-vs-prefix nav active logic;
- date-only formatting without timezone drift; 12-hour slot labels; initials/short names; date arithmetic and follow-up language (Today/Tomorrow/Overdue); patient metadata + BMI null-safety; lab result unit de-duplication;
- audit action labels, tone, icon mapping; metadata filtering (empty/null removed).

### 4.1 Frontend component/UI matrix — 16 passing

Setup: `frontend/tests/setup.ts` (`@testing-library/jest-dom/vitest` + RTL cleanup),
Vitest `jsdom` environment, `@` alias to `frontend/src`.

| File | # | What it locks |
|---|---:|---|
| `ui.test.tsx` | 8 | Toggle switch semantics + disabled safety; Segmented pressed state + counts; StatusBadge status→label mapping; Modal labelled dialog, Esc/overlay/close, scroll lock; Drawer close; EmptyState/ErrorState retry; Banner roles; PageHeader/StatCard/LoadingBlock |
| `login.test.tsx` | 6 | Brand/login form, demo tile rendering from `/auth/config`, demo login → role home, email/password submit + friendly 401 error, password reveal, theme persistence, already-signed-in redirect, demo-mode off hides tiles |
| `prescription-sheet.test.tsx` | 2 | Complete finalized printable record (clinic, patient, diagnosis, vitals, meds, labs, plan, follow-up, signature), draft disclosure and graceful empty states |

Frontend coverage includes `src/lib/{format,access,audit}.ts`,
`src/components/{ui,prescription-sheet}.tsx` and `src/app/login/page.tsx`.
Thresholds: **70% statements, 60% branches, 70% functions, 70% lines** —
enforced in both local `test:web:coverage` and CI.

## 5. Browser E2E journey — 14 passing

Spec: `e2e/aarogya.spec.ts` (serial, one worker, viewport 1440×1000 except mobile test). Playwright `webServer` starts:

1. `node scripts/e2e-api.ts` → deletes `data/e2e.db*` then spawns the **built** Nest entry `backend/dist/main.js` with `API_PORT=8787`, `DB_PATH=<repo>/data/e2e.db`, `SEED_DEMO=true`, `COOKIE_SECURE=false`.
2. `next start -p 3100` (rewrites `/api` → `:8787`). `npm run build` must run before E2E.

The fourteen tests:

1. **Auth gate** — unauthenticated `/doctor` redirects to `/login`; all eight built-in demo tiles + brand hero visible.
2. **Doctor — Sunita** — Today queue; **reception intake panel shows seed vitals (sugar 142 mg/dL)**; previous-visit rail; **click Add medicine → blank in-progress row autosaves without error → remove**; complaint/duration/severity slider; 8 vitals + BMI; **BP systolic alone autosaves; review shows “Enter both systolic and diastolic blood pressure” blocker and disables finalize**; history/exam/reasoning notes; two diagnoses (primary + secondary); quick HbA1c investigation; quick Metformin with changed duration 14 / quantity 28; 3 lifestyle suggestions; 2-week follow-up; wait for Saved; **reload** and verify draft persisted; review modal prescription preview & no blockers; finalize → success; print-ready prescription page contains patient/doctor/medicine/test/advice/allergy.
3. **Doctor — Devendra** — finalize a second consultation with diagnosis E11.5 + Paracetamol + advice + 1-week follow-up so the day-care nurse can read a real plan.
4. **Lab + doctor inbox** — collect → process → enter 7.8 % / high / reference range / notes → release → completed row shows value; new doctor session sees “Lab result ready · Sunita Verma”, clicks it → deep links `/patients/pat-01?tab=labs` with active Labs tab + new record.
5. **Pharmacy + inventory** — open Sunita Rx drawer, verify diagnosis + medicine → dispense 1 → removed from pending; Metformin stock **240 → 212** (28 dispensed); Azithromycin shows Low → restock +10 → 16 and Low removed.
6. **Nurse** — Devendra's doctor plan visible (E11.5, Paracetamol, advice); enter systolic/diastolic/pulse/temp/SpO₂/weight + notes; Save; Start care; Complete care; fields disabled, “Care complete” banner.
7. **Reception** — check in Ramesh → Waiting; cancel via confirmation modal → Cancelled; register **Asha E2E** (DOB 1992-04-10, O+, phone) → booking modal auto-opens with patient picked; select first doctor, slot 3:00 pm, check-in toggle true by default, reason → Confirm → toast token 08, board row shows Waiting/Token 08; **open Record vitals → fill 54 kg/158 cm/118-76 BP/pulse/temp/SpO₂/sugar 104 + notes → Save → toast and board row shows BP/Sugar without refresh**; patient list → Sunita profile shows **privacy note, no tabs**, and no diagnosis/medicine text.
8. **Admin** — overview has Clinic Pro plan, 7-day chart; Team & access → add **Dr. Nisha E2E** (doctor, password) → pause access → restore; Audit trail filtered to Nisha shows added/paused/restored; now/admin can open the clinical patient profile (full `*` access) and sees the diagnosis — the old “admin has no clinical access” assertion is deliberately replaced.
9. **Command palette + theme + mobile** — Ctrl+K type a no-match query → Esc → reopen palette confirms query was cleared → search Sunita → patient profile; toggle dark theme → persists across reload; back to light; set viewport 390×844 → no horizontal overflow on doctor/patient list; mobile menu opens sidebar, navigation closes it; screenshot recorded.
10. **Assistant → custom role → delegate account** — assistant lands `/team`; opens role builder, creates **E2E Sample Collector** at level 30 with `patients.read`, `labs.read`, `labs.manage`, sees it in the role catalogue; Team → Add person selects the custom role → creates **Rekha E2E**.
11. **Custom role account** — email/password login for Rekha lands `/lab`; nav has lab + patients but not Team; navigating to `/team` shows the Forbidden panel.
12. **Billing receipt** — receptionist opens `/billing`, sees seeded R-00001, opens New receipt (Sunita, INR 300, procedure, cash), gets **R-00004** and sees it in the ledger.
13. **Patient portal** — seeded patient lands `/patient` with only `My health` in nav, sees Sunita only, HbA1c 7.8, receipt R-00004; opens the latest prescription modal (Metformin, type 2 diabetes) and `/patients` is forbidden.
14. **Public signup → admin approval → doctor lane** — login page “Create an account” → signup form → pending confirmation → pending sign-in shows a clear approval message (not invalid credentials) → admin sees signup first in Team & roles, opens Assign role, chooses Doctor, approves → signs out → the new doctor signs in and lands `/doctor`.


Screenshots: `docs/screenshots/20-doctor-today.png` … `38-signup-approved.png` (fresh 1.4.0 E2E run), plus `01`–`16` from the manual visual pass.

### 5.1 Static GitHub Pages demo E2E — 16 passing

`playwright.demo.config.ts` builds nothing itself: run `npm run build:pages` first
(CI does). It then starts `scripts/static-demo-server.mjs` and runs the **same
14 capability journeys from `aarogya.spec.ts`**, with hash routes and a shared
browser context so localStorage behaves like the server DB. Between tests the
fixture clears only the session key; the database persists.

`e2e/pages-demo.spec.ts` adds two Pages-only checks:

- email/password login → draft edit → reload proves localStorage persistence →
  Reset demo → login again proves the seed is restored; zero `/api` requests are
  recorded;
- wrong password is rejected, demo-role nurse login works, and the session
  survives a page reload.

The static run uses `E2E_SHOTS_DIR=/tmp/...` in CI/local verification so it does
not overwrite the normal docs screenshots. The Next/Docker config explicitly
excludes the Pages-only spec; the demo config includes both files.

## 6. Manual human-style review

Performed in real Chrome against the production build; findings and fixes are in [USABILITY-REVIEW.md](USABILITY-REVIEW.md). Heuristics applied:

- **5-second test:** what is this screen for and what do I do next?
- **Click budget:** main task ≤3 clicks from role home; finalizing requires review + one confirm.
- **Density:** white space balanced against OPD speed; no decorative card without a decision.
- **Trust:** dates, doctor/staff names, allergy flags and finalized state never ambiguous.
- **Visual defects:** overflow, clipped labels, low contrast, misaligned badges, layout collisions in light/dark/mobile.

## 7. TDD / iteration log (actual failures → fixes)

| # | Cycle | Red evidence / finding | Green / change | Verified by |
|---|---|---|---|---|
| 1 | Auth & sessions | Email/password login failed after Nest port because the session user query didn't select `password_hash` | added `u.password_hash` to the auth lookup; hardened cookie tests pass | `auth-rbac.test.ts` |
| 2 | Error consistency | body-parser malformed JSON produced an uncontrolled 500 shape | `AllExceptionsFilter` maps parse errors to `400 INVALID_JSON` | auth-rbac error-envelope test |
| 3 | Day-care transitions | skipping `scheduled → completed` returned 400 instead of conflict semantics | invalid status transitions return `409 INVALID_TRANSITION` | closed-loops nurse test |
| 4 | CSS architecture | Visual review: admin membership `.plan-card` rules collided with consult plan columns, turning Advice/Exercise/Food dark & low contrast | renamed admin block to `membership-*` and its CSS | screenshot review + subsequent E2E |
| 5 | Doctor overview consistency | Stat card said 9 results ready while the list returned 6 (API sliced list but counted all) | `stats.resultsReady = resultsReady.length` | API tests remain green; visual count consistent |
| 6 | Lab display | Result rows duplicated units when the seeded value already included them (“TSH 2.6 µIU/mL µIU/mL”) | added `formatLabResult()` guard + unit tests; applied in lab page and patient profile/labs timeline | 12 web tests + screenshot |
| 7 | E2E boot | Playwright API webserver imported TS main via `tsx`; root tsconfig lacks experimental decorators → transform failing on controller decorators | `scripts/e2e-api.ts` now spawns built `backend/dist/main.js`; `npm run build` is a documented prerequisite | E2E run 1 started |
| 8 | E2E locator hygiene | `getByLabel('Search inventory')` matched both the labelled search **region** and the text box (strict-mode violation) | query `getByRole('textbox', { name: 'Search inventory' })` | 4 passed → continued |
| 9 | E2E copy assertion | Expected privacy copy “Clinical notes, diagnoses and prescriptions stay…” but UI's real reception copy is “Clinical notes are restricted to the treating team.” | asserted the real user-visible copy | 7 passed → continued |
| 10 | Screenshot + drawer timing | Full-page shots captured sticky sidebar mid-scroll; mobile screenshot taken during the 260 ms drawer-close transition | `snap()` scrolls to top + waits; mobile test waits for `.sidebar.is-open` to disappear before capture | all **9 passed (30.6 s)** |
| 11 | Post-build hygiene | ESLint 3 errors because disable comments referenced an unloaded `react-hooks/exhaustive-deps` rule; 40 unused-import warnings | removed the directives and dead imports/types; tightened lazy tabs props | lint 0 warnings, typecheck clean |
| 12 | Follow-up live-browser audit — command palette | A no-match query survived Esc/backdrop close; reopening the palette showed the stale query and “No patients match”. State was only cleared on successful navigation (`go()`), not on cancel. | reset `q` and `selected` when the palette closes (`useEffect` on `open`); reopening is a clean search. | extended Playwright step 9 (empty value asserted after reopen) |
| 13 | Follow-up live-browser audit — medicine autosave | Clicking **Add medicine** creates an empty row; 900 ms later autosave returned 400 and the header showed “Couldn’t save · Retry” before the doctor had typed anything. Draft validation required complete drug strings; the DB can hold empty text. | draft parsing now allows empty/in-progress medicine text fields (`optional`, min 0); finalization requires drug name (2+), strength, dose and frequency (1+) again. API tests assert both sides. | API `clinical-flow` assertions; E2E step 2 adds/removes a blank medicine and waits for **Saved** with no error. |
| 14 | Follow-up live-browser audit — partial BP autosave | Entering systolic then pausing before diastolic produced the same “Couldn’t save” failure. The BP-pair rule also prevented legitimate mid-typing drafts. | BP pair is enforced at **finalization** only; client review blockers now explain “Enter both systolic and diastolic blood pressure.” and disable finalize until complete. Draft save accepts the half pair. | API draft-accept/finalize-reject assertions; E2E fills systolic-only → Saved, then asserts the review blocker before completing the pair. |

> The API module work was contract/test-first; items 4–10 were found by the deliberate visual/E2E verification loop after the first green build. Items 12–14 came from the **27 Dec follow-up audit in the live Chrome session** — see [08-ROLE-AUDIT.md](08-ROLE-AUDIT.md) for reproduction steps, coverage and screenshots. They are recorded here rather than presented as pure red-phase work.

### 7.1 1.4 multi-agent hospital simulation

A founder/admin agent and seven role agents signed up through `/signup`, were approved, and ran a complete clinic shift (OPD → lab → pharmacy → day-care → receipts → patient portal). It surfaced two high-severity clinical over-exposure paths (pharmacist full VisitFull; lab full patient chart), missing intake-vitals auto-fill, a seat-overage/ARIA/breakdown gap and patient copy errors. The admin fixed them; the affected agents re-tested after restart. Full transcript summary, fixes and launch read: [12-HOSPITAL-SIMULATION-REPORT.md](12-HOSPITAL-SIMULATION-REPORT.md).

## 8. Exit criteria

- [x] Backend: **61/61** (44 integration/migration + 7 unit + 4 config + 3 architecture + 3 OpenAPI), 0 skipped.
- [x] Frontend: **34/34** (17 RTL component/UI + 17 logic), 0 skipped.
- [x] V8 coverage thresholds pass for backend and frontend; CI uploads coverage artifacts.
- [x] Browser E2E: **14/14**, 0 skipped, fresh DB.
- [x] Static Pages demo E2E: **16/16**, 0 skipped (same 14 + 2 auth/persistence/reset checks).
- [x] `npm run build`, `npm run typecheck`, `npm run lint` clean.
- [x] Desktop screenshots, dark theme and 390px mobile overflow check.
- [x] README, HLD, LLD, operations/CI docs, RBAC guide and agent rules updated to the 1.4 capability + signup model.
- [x] GitHub Pages interactive demo live at https://njpandey.github.io/aarogya/ (Vite + browser-local sql.js/localStorage, built via Docker, deployed + smoke-tested by CI; legacy tour at `/tour/`).
- [ ] Full-stack public URL: requires a container host account/secret not available in this environment. CI publishes the deployable GHCR image and ships an optional deploy workflow; the working local production demo is on `http://127.0.0.1:3000`.

**Deliberately deferred (not claimed):** load/soak testing, formal WCAG/VPAT audit, penetration test, multi-clinic tenant switching, real SMS/WhatsApp delivery, offline-first conflict resolution, and native store apps. These are roadmap items, not present-day claims.
