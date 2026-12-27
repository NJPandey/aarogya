# AarogyaOS — Usability & visual review

> **Historical record — 1.1/1.2 six-role UI.** Screens in the 1.3.0 RBAC
> release add `Team & roles`, `/billing`, `/patient`, intake vitals and lab
> waiting badges. Current role guide: [11-RBAC-AND-ROLE-GUIDE.md](11-RBAC-AND-ROLE-GUIDE.md).

**Method.** The production build was opened in Chrome by a human-style operator
(not only asserting test IDs). Screens were inspected at **1440×1000**, in
**dark theme**, and at **390×844** mobile. Every role home, the full consultation
workspace, patient timeline, prescription paper, reception board, nurse care
floor, pharmacy drawer/inventory, lab worklist/result modal, admin overview,
team and audit were reviewed. The browser E2E run then re-walked every flow on
a fresh seeded database and captured the final screenshots in `docs/screenshots/`.

**Verdict.** The interface reads as a calm, premium clinical product rather than
a generic admin template: strong serif headings, warm paper surfaces, pine and
marigold accents, meaningful category tones, clear token/queue hierarchy, and a
prescription that looks like something a clinic would actually print. All six
roles can complete their main task without training beyond the on-screen copy.

---

## 1. Screen-by-screen observations

### Login (desktop + mobile)

- Split story panel answers “what is this?” in five seconds; role tiles make the
  multi-role demo legible without a credentials spreadsheet.
- Demo password hint is visible and the footer is honest about synthetic data and
  server-hosted records.
- Mobile keeps the brand statement compact, hides the preview card and stacks the
  sign-in form above a single-column role list. Theme toggle is reachable.

### Doctor Today

- Greeting, date, four stat cards and the queue answer “how busy am I and who is
  next?” at a glance. Token numbers are the strongest element on each row.
- Allergy / condition flags use text plus colour, and the action column never
  crowds the patient name. Completed rows show **View Rx**; booked rows say
  **Awaiting check-in**.
- Right rail (Results ready, Follow-ups, Recently seen) surfaces the next
  decision without opening another page. A quiet “Queue refreshes every 30
  seconds” line sets expectations.

### Consultation workspace

- Patient identity, token, allergies and conditions sit in a banner that never
  scrolls out of context. The previous-visit rail shows diagnoses, medicines and
  lifestyle from last time with explicit **Copy medicines / Copy lifestyle**
  actions — nothing is silently pre-filled.
- Four clearly numbered sections read as a story: “What brings them in?” → “What
  do you think is going on?” → “What will help, and what will you give?” → “What
  happens after they leave?”.
- Quick picks reduce typing, while every medicine still requires an explicit
  dose/frequency/timing/duration. BMI computes live; the severity slider shows
  “Not scored” when untouched.
- Autosave status is quietly visible (“Saving… / Saved 11:18 am / Couldn't
  save · Retry”) without stealing focus. The review modal shows the real
  prescription sheet and blocks with plain-language reasons.
- The finalized state is a clear full-width success hero with print, patient
  timeline and back-to-Today actions.

### Prescription paper

- White paper is intentionally independent of the app theme; legible serif
  headings, clinic/doctor masthead, highlighted allergy strip, diagnosis codes,
  vitals, medicine table, investigations, three-column lifestyle plan, follow-up
  and signature block.
- Printing hides the entire app chrome. The page includes an honest print hint
  and a “Finalized clinical record” footer.

### Patient profile / timeline

- Patient code, age/sex, phone, allergy and problem flags are scannable; actions
  adapt by role and active appointment.
- URL tabs (Overview, Timeline, Visits, Prescriptions, Labs) keep the back button
  meaningful. The reception projection is visibly different: contact details +
  appointments only, a privacy note, and no clinical tabs.

### Reception

- The board is ordered by time, with a 30-second refresh line. Token, type and
  doctor are all visible; primary actions (`Check in`) stand out while
  `Cancel` stays quiet with a confirmation modal.
- Quick book paths (New OPD / Follow-up / Day care), doctors-on-duty counts and
  the patient-in-front-of-you note match the front-desk mental model.
- Booking modal gives a 6-column 15-minute slot grid with taken slots clearly
  disabled; newly registered patients arrive preselected. “Check in now” is on
  by default for today and is an explicit switch.

### Nurse care floor

- Left list handles “who is on the floor?”; detail is a single calm panel with
  planned procedure, doctor, clinical plan from the finalized visit, vitals,
  notes and the right primary action.
- “The doctor's plan will appear here once the consultation is finalized…” copy
  sets the dependency clearly. Save observations does not change state; Start care
  → Complete care is a legible two-step transition. Completed field lock and
  “Care complete” banner prevent accidental edits.

### Pharmacy & inventory

- Queue card shows token, patient, diagnosis, doctor and item count. The drawer
  repeats patient context, lists stock badges per item, and warns when a line
  cannot be dispensed. One **Dispense** action does stock + history atomically.
- Inventory’s low-stock row uses a red bar + “Low” text and a single obvious
  Restock button. Stock bar scale links the number to reorder level.

### Lab worklist

- Ordered → processing → completed is visible per card; urgent rows have a red
  accent and label. Buttons change per state, so “what next?” never needs
  inference. Result values are large and flagged with the range beside them.
- Completed history can make the “All” view long during a demo; users can switch
  to To collect / In lab / Completed and toggle Urgent only. This is an
  appropriate tradeoff for a worklist that should not hide released results.

### Admin console

- Clinician-proof: no patient names or clinical text. Plan/seat card uses a deep
  pine gradient, the usage bar is labelled with numbers as well as colour, the
  7-day chart has per-column values and a text legend.
- Team page is a directory with role pills and plain-language switches; the
  founder is locked with “Founder-protected”. Paused/active toast copy confirms
  exactly what happened. Audit rows translate action codes into full sentences
  and show metadata chips in small uppercase labels.

### Dark theme & mobile shell

- Dark theme keeps hierarchy and contrast; semantic tones (danger, success, lab
  sky, pharmacy marigold) remain distinguishable; prescription stays light.
- At 390px the menu becomes an off-canvas drawer that slides away after
  navigation; topbar reduces to menu + breadcrumb + search icon + bell + theme.
  Cards stack, tables become card rows, modals become bottom sheets and the
  booking slot grid reduces to four columns. Tested with zero horizontal page
  overflow on doctor and patient-list screens.

## 2. Issues found during review — fixed

| # | Finding | Why it mattered | Fix | Evidence |
|---|---|---|---|---|
| 1 | **Admin “Clinic Pro” plan card CSS collided with the consultation Advice/Exercise/Food plan columns.** The later admin rules won; those three cards became dark green while text stayed dark. | Unreadable/looks broken in the most-used clinical screen. | Renamed the admin plan block to `membership-*` classes (JSX + CSS), leaving consultation `plan-*` untouched. | `21-consult-filled.png` now shows light, readable plan cards; admin still shows its dark plan card (`14-admin.png`). |
| 2 | Doctor stat said **Results ready 9**, while the rail returned **6** results. | Shakes trust in counts; one of them was wrong. | `DoctorService` now sets `stats.resultsReady = resultsReady.length`, so the stat and list agree. | API suite + doctor Today screenshot show the same value. |
| 3 | Lab result rows showed repeated units: “TSH 2.6 µIU/mL µIU/mL”, “7.4 % %”. | Looks machine-generated and can confuse clinical reading. | Added `formatLabResult(value, unit)` that does not append a unit already present; used in lab worklist and patient profile/timeline; unit-tested. | 12 web tests; lab screenshot. |
| 4 | Empty/initial pages could look unstyled before the second half of the token/component CSS landed. | First visual QA would have been a broken page, not a review. | Completed the component, page, responsive, print and reduced-motion CSS layers; validated by build + Chrome screenshots. | All final screenshots. |

Additional engineering findings from the same loop (E2E boot transform,
selector ambiguity, copy mismatch, sticky screenshot capture) are recorded in
the TDD log in [05-TEST-STRATEGY.md](05-TEST-STRATEGY.md#7-tdd--iteration-log-actual-failures--fixes).

## 3. Things noticed but intentionally left for a later iteration

- **Mobile stat cards are a single column below 560px.** This keeps text and
  category art from colliding at 360–390px and gives large touch targets; the
  trade-off is a longer scroll before the queue. A future collapsible metric
  strip could shorten it after usability testing with actual doctors.
- **All-results lab history is long** on a demo database (14 rows today). Status
  filters and the urgent-only toggle are present; production usage will mostly
  use To collect / In lab.
- **Formal accessibility certification, screen-reader session, performance
  profiling and load testing are not claimed.** Labels, focus rings, switch/tab
  roles, toast live regions, reduced-motion handling and contrast were designed
  and visually checked, but no third-party audit has been run.
- **No real SMS/WhatsApp, ABDM, payments or e-signature.** See PRD non-goals.
- **No live cloud URL.** The build environment had no hosting credentials; the
  deploy hook workflow and runbook are ready. The local production demo is the
  verified surface.

## 4. Reviewer checklist (final run)

- [x] Login reads clearly in light/dark; all six role tiles work.
- [x] Doctor: find next patient → complete history/vitals/diagnosis → meds/lab/
      plan → follow-up → review → finalize → print. Previous visit, allergies,
      autosave and blockers behave.
- [x] Lab: action changes correctly per state; result requires values, shows
      flags, releases and notifies doctor; doctor deep link lands on Labs tab.
- [x] Pharmacy: drawer context, dispense, stock decrement 240 → 212, low stock
      6 → 16 restock.
- [x] Nurse: reads finalized plan, saves observations, start → complete →
      fields disabled.
- [x] Reception: check-in/cancel with confirmation, register + auto-open booking,
      slot conflict logic, token 08, privacy projection.
- [x] Admin: aggregate-only overview, add staff, pause/restore, audit trail,
      forbidden on `/patients`.
- [x] Command palette patient search; theme persistence; mobile drawer and
      overflow check.
- [x] All 9 E2E tests pass in one serial run against a fresh DB.

**Screens reviewed:** `01,02,03,04,05,06,08,10,11,12,14,15,16` (manual first
pass) and `20–34` (fresh final E2E run). `20`–`34` are the authoritative set
referenced by the README and test strategy.
