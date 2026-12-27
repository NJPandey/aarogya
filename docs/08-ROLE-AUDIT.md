# AarogyaOS — Live Chrome role audit (27 Dec 2026)

> **Historical record — 1.1/1.2 six-role model.** The fixed-role access model
> was replaced in **1.3.0** by permission-based roles, hierarchy and custom
> delegation. For the current per-role guide and test map use
> [11-RBAC-AND-ROLE-GUIDE.md](11-RBAC-AND-ROLE-GUIDE.md). The bug-fix evidence
> below remains valid for its era.

**Trigger:** the user asked to open the running app in the browser, control it,
audit every role's functionality end-to-end, fix any functional bugs found, and
then re-test all roles again.

**Result:** all six roles were exercised in the live app (visible Chrome window +
scripted Chrome for edge cases). **Three functional defects were found and
fixed**, each with an API/E2E regression. After the fixes the full suite was
green again (32 API, 12 web, 9 Playwright at audit time). Local production
server was restarted with the fixed build and the demo DB reseeded. The later
1.1.0 backend/frontend split and added unit/RTL/OpenAPI tests grew the suite to
42 backend + 28 frontend tests without removing any of these 9 E2E regressions.

---

## 1. How this audit differed from the original E2E suite

The original Playwright suite (see [05-TEST-STRATEGY.md](05-TEST-STRATEGY.md))
already walked the happy path and the core handoffs. This pass deliberately
acted like a human QA reviewer:

- **In visible Chrome** (`http://127.0.0.1:3000`): opened the app window, signed
  in via the **Doctor** demo tile, loaded the live Today screen, and inspected
  the rendered page and accessibility tree at desktop width.
- **Scripted Chrome** for repeatable edge-case probes: invalid/blank login,
  password reveal, email/password sign-in (not just demo tile), notification
  deep links and mark-all, every role boundary, modal validation messages,
  date/filter/toggle combinations, duplicate-phone branches, audit filters,
  print-media output and PWA assets.
- Recorded console/page errors. The only console noise was the expected `401`
  from the initial `/api/auth/me` probe on the logged-out login page (handled by
  AuthProvider) and intentional 400/409 responses to invalid form input.
- After fixes: rebuilt, reran typecheck/lint/API tests/Playwright and manually
  rechecked the three corrected interactions on a fresh reseeded database.

## 2. Functional coverage actually exercised

### Authentication & access control

- Blank submit, invalid email, wrong password → visible error banner; valid
  `ananya@aarogya.health` / `Aarogya@2026` email login works; Show/Hide password
  toggles and its label changes; Sign out returns to `/login`; guarded route
  after logout redirects to `/login`.
- Cross-role blocks with ForbiddenPanel and **zero** patient rows:
  receptionist → `/admin`, `/doctor`, `/prescriptions/...`; nurse → `/admin`;
  pharmacist → `/patients`; lab → `/doctor`; admin → `/patients`.

### Doctor

- Queue states after starting consults: `In consult → Continue consult` link,
  completed → `View Rx`, booked → awaiting check-in. Hide-completed toggle.
- Consultation: prefilled complaint, previous-visit rail, **Add medicine → blank
  row → wait for autosave** (bug #2), **BP systolic only → wait for autosave**
  (bug #3), Use last vitals preserves an already-entered temperature and fills
  the other empty fields from the previous visit, Copy from last visit twice is
  idempotent (3 medicines, no duplicates), review with no diagnosis shows a
  plain-language blocker and disables Finalize.
- Follow-up after the fixes: full E2E finalize → print page; lab result
  notification deep link; overview PDF/print preview.

### Notifications & command palette

- Bell label shows unread count; clicking an unread “Lab result ready · Ramesh
  Tiwari” marks it read and navigates to `/patients/pat-03?tab=labs`; Mark all
  read clears the badge and survives reload.
- Ctrl+K opens palette, no-match copy appears, Escape closes; **reopening after
  Esc/backdrop previously retained the old query** (bug #1, fixed). Actions and
  patient results can be navigated by click; keyboard Arrow/Enter path was also
  exercised (after clearing stale state).

### Reception

- Board date change (0 rows on empty date), Hide finished appointments reduces
  rows, New appointment without a patient shows “Choose the patient you're
  booking for.”; selecting a doctor enables slots; changing date/doctor clears
  the selected slot; Escape closes the dialog.
- Duplicate phone registration shows “This phone number is already registered”
  with three branches: **Open record** routes to the existing patient;
  **Register anyway** creates `A1-0017` and opens Booking with the patient
  pre-picked; duplicate phone error leaves dialog usable.
- Completed consults auto-check-in, E2E privacy projection (no clinical tabs /
  no diagnosis text) and slot booking (Token 08) remain green.

### Admin

- Add-staff validations: empty → required-name/email/role; short password → at
  least 8; bad email → valid email; duplicate email → “An account with this
  email already exists.”; valid doctor account created.
- Pause/restore access toggles labels and `aria-checked`, produces toast and
  both events appear in the audit trail.
- Audit action filter includes dynamic actions (`user.deactivated`, `visit.finalized`,
  `lab.result_released`, …), filtering to one event, search count line (“1 of N”),
  no-match EmptyState, and Clear filters resets rows/search. Admin clinical
  routes show forbidden.

### Lab

- All/To collect/In lab/Completed filters: 14 → 4 → 1 → 9 → 14 cards; urgent-only
  switch leaves the one urgent CBC; Enter result opens for processing HbA1c.
- Releasing with empty value → “Enter the result value before releasing.”;
  adding value but no flag → “Choose a result flag so the doctor can scan it at a
  glance.”; Cancel leaves the card and counts unchanged. Full release → doctor
  notification path stays green in E2E.

### Nurse

- Status filters All/Scheduled/In care/Done; date change to an empty day shows
  zero sessions and no stale detail; back to today restores Devendra's session.
  (Plan after finalize, vitals/observations save, start and complete lock are
  covered in the E2E run.)

### Pharmacy & inventory

- Pending/Dispensed/All filters → 1 / 19 / 20 cards; opening Fatima's pending Rx
  shows diagnosis, item, stock, dose/frequency, note; Escape closes drawer.
- Inventory search to 0 rows → EmptyState; Low stock only → 1 row; Restock modal
  opens for Azithromycin with live `6 + adding = new stock` summary; cancel
  leaves stock unchanged. Zero/negative stock values are rejected (invalid
  number).
- Transactional dispense, stock 240 → 212, restock 6 → 16 remain green in E2E.

### Print, PWA, responsive, browser health

- `@media print`: sidebar/topbar display none, content padding 0, prescription
  sheet visible full width; A4 PDF generated (278 KB) and print-preview reviewed.
- `/manifest.webmanifest` is served as `application/manifest+json`; icon 192 /
  512 / apple-touch / favicon all 200. Chrome's address bar offered
  “Install AarogyaOS — OPD workspace”.
- 390 px overflow scan across 19 role pages (all six roles, consult, profile
  tabs, prescription, reception, pharmacy/inventory, lab, admin team/audit):
  **zero horizontal overflow**. Dark theme still persists after reload.
- No uncaught page errors on any page inspected.

## 3. Bugs found and fixed

### Bug 1 — Command palette reopened with the previous cancelled query

**Severity:** low/medium (trust/usability).

**Repro (before):** Doctor → `Ctrl+K` → type `zzzz` → Esc → `Ctrl+K`. The input
still contains `zzzz` and shows “No patients match “zzzz”…” from the cancelled
search. Same after clicking the backdrop. The query was cleared only inside
`go()` on successful navigation.

**Fix:** `CommandPalette` now resets `q` and `selected` when `open` becomes false
([`app-shell.tsx`](../frontend/src/components/app-shell.tsx)). Successful
navigation still clears via `go()`.

**Regression:** E2E step 9 opens the palette, types a no-match query, presses
Escape, reopens and asserts the input is empty before searching Sunita.

### Bug 2 — Clicking “Add medicine” immediately produced “Couldn’t save”

**Severity:** medium (blocks normal custom-medicine entry / erodes trust).

**Repro (before):** Fresh consultation → click **Add medicine** → wait ~1 sec.
The header switches to **“Couldn’t save · Retry”** and the action bar to
“Changes not saved” before the doctor types anything. Network shows `PUT
/api/visits/:id` 400 with validation issues for `medicines[0].drugName`,
`.strength`, `.dose`, `.frequency`. The blank row defaults are valid for
quantity/duration but those text fields were required even in draft parsing.

**Fix:** [`visit-payload.ts`](../backend/src/shared/visit-payload.ts) now treats
medicine text fields as optional with min 0 **while `finalize` is false** so an
in-progress row can be autosaved. With `finalize: true`, tight rules return:
drug name min 2, strength/dose/frequency min 1. DB has no `CHECK` against empty
text for these columns, so the partial draft stores correctly. Empty numeric
quantity/duration still fail (they are not a valid in-progress default and DB
has strict checks).

**Regression:** API test saves an in-progress draft with an empty medicine row
(HTTP 200) and finalize rejects one with an empty dose (400 VALIDATION_ERROR).
E2E step 2 clicks Add medicine, waits for **Saved** with no error, then removes
the row and continues.

### Bug 3 — Entering systolic before diastolic produced the same save error

**Severity:** medium (very normal BP entry order; false error in the busiest
screen).

**Repro (before):** Fresh consultation → BP systolic `120` → wait >900 ms.
Autosave returns 400 “Enter both systolic and diastolic blood pressure”; header
flashes “Couldn’t save”. The server enforced BP pairing on drafts even though
systolic/diastolic are naturally entered sequentially.

**Fix:** pairing is enforced only when `opts.finalize` is true in
`visit-payload.ts`. The review modal now adds the client blocker “Enter both
systolic and diastolic blood pressure.” so the doctor cannot submit an
incomplete pair (and Finalize is disabled). Draft save accepts the half pair,
and the DB allows one-sided nullable columns.

**Regression:** API test saves a draft with systolic 132 / diastolic null (200)
and finalize rejects the same pair (400 VALIDATION_ERROR). E2E fills systolic,
waits for **Saved**, continues/finishes, then clears diastolic after reload,
opens Review and asserts the blocker + disabled Finalize; closes, refills 84,
waits for Saved, and finalizes normally.

## 4. Re-test after fixes

| Gate (at audit time, before the 1.1.0 split) | Result |
|---|---|
| `npm run typecheck` | pass (API + web) |
| `npm run lint` | pass, 0 errors / 0 warnings |
| `npm run test:api` | **32/32** (same test count; extra assertions inside clinical-flow tests for draft leniency and finalize rejection) |
| `npm run test:web` | **12/12** |
| `npm run test:e2e` | **9/9**, 41.1 s, fresh `data/e2e.db`, built API + Next; now includes the three regression checks |
| `npm run build` | pass (Nest `tsc` + Next 14 routes) |
| Live Chrome restart + smoke | server restarted with fixed build; smoke health/auth/demo doctor/overview/logout passing |

The regression suite catches all three defects: reverting any fix would make the
extended `clinical-flow.test.ts` assertions or E2E step 2/9 fail.

## 5. Observations that are not product bugs

- The logged-out login page logs one expected `401` for `/auth/me`; AuthProvider
  handles it as “no session” and the page renders normally. No uncaught errors.
- `Restock` 0/negative values are blocked by native number-input validity
  (`min=1`); that is deliberate browser validation.
- “Results ready” lists previously released results, so the global worklist's
  completed section is long in the seeded demo. This is a data-scale UX note,
  not a functional failure; filters exist and were exercised.
- Native Windows/Android app not present; mobile is the responsive PWA with
  Chrome install prompt confirmed. Offline sync is out of scope.

## 6. Remaining non-functional limits

No load/soak, formal accessibility audit or penetration test was performed in
this pass. No external hosting credentials were available, so the public URL
step remains a configured deploy workflow rather than a live site. These are
documented limitations, not hidden claims.
