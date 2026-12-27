# AarogyaOS — User stories and acceptance criteria

> Sections A–G are the original 1.0 product backlog and keep their historical wording. **1.3 replaces the fixed-role access model**: see section H for the capability-based role stories and [11-RBAC-AND-ROLE-GUIDE.md](11-RBAC-AND-ROLE-GUIDE.md) for the current authority matrix. Where older role wording conflicts with section H, section H and the guide win.

**Read with:** [01-PRD.md](01-PRD.md) · **Priority:** P0 = v1 must ship; P1 = v1 polish  
**Convention:** Each story maps to requirements IDs. P0 stories have explicit checks used in integration/E2E tests.

---

## A. Doctor

### D-1 · Today at a glance — P0 (APPT-5, SHELL-1)
**As a** doctor, **I want** to see my OPD queue, completed count, results ready, and follow-ups on landing, **so that** I know where to focus in the next second.

**Acceptance**
- [ ] Landing page shows greeting with doctor name, today's date, and at least: patients today, completed, waiting/checked in, results ready.
- [ ] Queue shows token, patient, reason/type, time, status, and the primary action for that state.
- [ ] The next waiting patient can be started in a single click; checked-in patients are visibly distinct from completed.
- [ ] A status filter toggle (e.g. hide completed) works without reload.
- [ ] Empty queue shows a helpful empty state, not a blank panel.

### D-2 · Find a patient — P0 (PAT-1, SHELL-2)
**As a** doctor, **I want** to search by name, phone, or patient ID, **so that** I can pull up anyone during a busy OPD.

**Acceptance**
- [ ] Patient list loads with search, count, and relevant identity details.
- [ ] Entering name, phone, or code filters results after debounce or submit.
- [ ] Selecting a result opens the patient profile; the global search overlay reaches the same record via `Ctrl/⌘ K`.
- [ ] No-result state suggests checking spelling or registering at reception.

### D-3 · Patient story in one place — P0 (PAT-3, PAT-4)
**As a** doctor, **I want** a patient profile with allergies/conditions up front and a chronological timeline, **so that** I can understand prior care before diagnosing.

**Acceptance**
- [ ] Header shows name, code, age/gender, phone, blood group, allergy and condition flags.
- [ ] Overview shows latest vitals, active problems, recent visit, and follow-up info.
- [ ] Timeline merges finalized visits, lab events and day-care sessions in reverse chronological order.
- [ ] Tabs expose Visits, Prescriptions and Labs; each entry links to the relevant detail.
- [ ] For a role without clinical access (reception) the clinical sections are absent.

### D-4 · Start consultation quickly — P0 (APPT-4, CONS-1)
**As a** doctor, **I want** "Start consult" on a checked-in patient to open a pre-filled workspace, **so that** I don't repeat registration data.

**Acceptance**
- [ ] Starting creates one draft visit for the appointment; calling it twice returns the same draft.
- [ ] Appointment moves to `in_consult`; patient name, age, allergies, conditions, vitals from nurse/pre-visit and last finalized visit are visible.
- [ ] The consult view survives a browser refresh (draft loaded from server).

### D-5 · Record the history — P0 (CONS-2)
**As a** doctor, **I want** to record complaint, duration, pain severity and vitals quickly, **so that** the clinical reasoning is documented.

**Acceptance**
- [ ] Chief complaint, duration and pain slider (1–10) are present.
- [ ] Vitals inputs support temperature, BP (systolic/diastolic), pulse, respiratory rate, SpO₂, weight, height.
- [ ] BMI calculates live (weight ÷ height²), and last-recorded vitals are available for reference.
- [ ] Inputs have visible labels/units and invalid numbers show clear validation.

### D-6 · Add a diagnosis — P0 (CONS-3)
**As a** doctor, **I want** to search ICD-10 suggestions or type a free-text diagnosis, **so that** the assessment is accurate and fast.

**Acceptance**
- [ ] Diagnosis search matches code and name; selecting adds it to the list.
- [ ] At least one diagnosis may be marked primary; removing/adding works.
- [ ] Duplicate diagnosis code is rejected with a clear message.
- [ ] Finalization is blocked until at least one diagnosis exists.

### D-7 · Prescribe medicines — P0 (CONS-4)
**As a** doctor, **I want** structured medicine lines with quick picks and a copy-from-last-visit helper, **so that** prescriptions are legible and complete.

**Acceptance**
- [ ] Medicine row includes drug, strength, form, dose, frequency, timing, duration days, quantity, instructions.
- [ ] Quick picks add a fully formed starter row that remains editable; user can add a blank row or remove a row.
- [ ] "Copy previous medicines" is explicit and only copies medicine lines, not diagnoses.
- [ ] Invalid quantity/duration is rejected client and server side.
- [ ] Medicine list persists in draft and final prescription.

### D-8 · Order investigations — P0 (CONS-5, LAB-1)
**As a** doctor, **I want** to order common tests with priority, **so that** diagnostics reach the lab immediately after finalization.

**Acceptance**
- [ ] Quick-pick tests and a custom test input exist; selected tests show as removable chips with priority.
- [ ] Duplicate test names in a draft are rejected or deduplicated.
- [ ] Finalizing creates `ordered` lab rows and notifies lab staff.
- [ ] Tests do not appear in lab worklist before finalization.

### D-9 · Lifestyle plan and follow-up — P0 (CONS-6)
**As a** doctor, **I want** advice, exercise and food plan items plus follow-up date and referral, **so that** the patient leaves with clear next steps.

**Acceptance**
- [ ] Add/remove items grouped as Advice, Exercise, Food.
- [ ] Follow-up date cannot be earlier than visit date; optional referral text.
- [ ] Plan items and follow-up appear on final prescription and timeline.

### D-10 · Draft autosave and safe finalization — P0 (CONS-7, CONS-8, CONS-9)
**As a** doctor, **I want** my edits saved automatically and a review step before finalization, **so that** I can work fast without losing data or finalizing an incomplete record.

**Acceptance**
- [ ] Changes after initial load debounce-save; header shows Saving / Saved / error state with timestamp.
- [ ] Manual "Save draft" works (`Ctrl/⌘ S` prevents browser save); refreshing restores latest draft.
- [ ] Review opens a summary modal with patient, complaint, vitals, diagnoses, medicines, labs, plan and follow-up; "Back to edit" returns with data intact.
- [ ] Confirm finalize is atomic, sets appointment completed, creates notifications, and shows a success state with Print and Back to Today.
- [ ] Finalized visit rejects draft edits (409).
- [ ] Each finalize click is idempotent or returns conflict; double click cannot create duplicates.

### D-11 · Read and print prescription — P0 (CONS-10)
**As a** doctor, **I want** a clean prescription view and print layout, **so that** the patient can carry or print it.

**Acceptance**
- [ ] Header includes clinic, doctor, patient, date, registration number.
- [ ] Doctor/nurse view shows vitals, diagnoses, medicines with instructions, labs, lifestyle plan, follow-up.
- [ ] Pharmacist view is a narrow prescription projection: diagnoses (names/codes), medicines, plan, allergies — no notes, vitals, lab results or contact details; the shared sheet hides absent sections.
- [ ] Print button invokes print; print CSS hides app chrome and produces readable A4 output.
- [ ] Route is accessible to doctor, nurse and pharmacist only.

### D-12 · Follow-up and previous visit context — P0 (J7)
**As a** doctor, **I want** the previous finalized visit available in the consult rail and follow-up due lists, **so that** continuity doesn't depend on memory.

**Acceptance**
- [ ] Previous visit diagnosis, medicines, plan and date are shown in consult rail or a side sheet.
- [ ] Previous vitals prefill only empty vitals (or are offered as a reference) and never overwrite doctor input.
- [ ] Due follow-ups appear on Today with patient and scheduled date; clicking opens the profile.

### D-13 · Results-ready awareness — P1 (LAB-4, NOTIF-1)
**As a** doctor, **I want** completed results to surface on my dashboard and via notification, **so that** I can act on them at the next visit.

**Acceptance**
- [ ] Completed lab orders for my patients appear in "Results ready"; link opens patient's Labs tab.
- [ ] Lab completion notification deep-links to the patient labs tab.

---

## B. Receptionist

### R-1 · Daily front-desk board — P0 (APPT-4, APPT-5, SHELL-1)
**As a** receptionist, **I want** to see today's registrations, checked-in/waiting patients, completed visits and available doctors at a glance.

**Acceptance**
- [ ] Stats reflect today's appointments by status.
- [ ] Today's list has patient, time, doctor, type, token, status and contextual action (Check in, Cancel, etc.).
- [ ] Toggle hides completed/cancelled entries.
- [ ] Clicking a phone number/copy affordance works; layout is usable at tablet width.

### R-2 · Register a new patient — P0 (PAT-2, PAT-5)
**As a** receptionist, **I want** a short registration form with duplicate detection, **so that** I can create the record in under a minute.

**Acceptance**
- [ ] Required: full name, phone (10-digit Indian mobile normalized), gender, DOB/age; optional: blood group, address, emergency contact, allergies, existing conditions.
- [ ] Duplicate phone with same/similar name returns a conflict/possible duplicate prompt with option to open existing patient.
- [ ] On success, patient code like `A1-0001` is generated, toast confirms, and the patient can immediately be booked.
- [ ] New patient appears in patient search immediately.

### R-3 · Book a slot — P0 (APPT-1, APPT-2)
**As a** receptionist, **I want** to choose doctor, date, slot, visit type and reason, **so that** the patient gets a confirmed appointment and token.

**Acceptance**
- [ ] Only 15-min slots are offered; booked slots are disabled/marked.
- [ ] Past dates cannot be chosen; future date and doctor selection work.
- [ ] On submit, token is generated and appointment appears in the chosen date's list; double-booking returns 409.
- [ ] Daycare appointments create a linked nurse session.

### R-4 · Walk-in / check-in flow — P0 (APPT-3, APPT-6)
**As a** receptionist, **I want** to check in an existing booked patient or create an immediate walk-in, **so that** the queue keeps moving.

**Acceptance**
- [ ] Check in moves `booked → checked_in` and stamps time; action is not offered for invalid states.
- [ ] Walk-in form selects a patient + doctor + reason and creates a checked-in appointment with next token.
- [ ] Cancel action is available only for booked/checked-in; cancelling removes from doctor's active queue.
- [ ] Doctor dashboard reflects changes on next fetch/refresh.

### R-5 · Patient lookup (demographics only) — P0 (PAT-4)
**As a** receptionist, **I want** to view contact details and appointment history for a patient, **without** seeing clinical notes, **so that** I can help without breaching privacy.

**Acceptance**
- [ ] Patient page in reception role shows demographics, contact, upcoming/recent appointments.
- [ ] Clinical tabs, diagnoses, prescriptions, and lab values are absent; API returns no clinical data.

---

## C. Lab reporter

### L-1 · Worklist — P0 (LAB-1)
**As a** lab reporter, **I want** a prioritized list of ordered tests and their status, **so that** I know what to collect/process next.

**Acceptance**
- [ ] New order appears immediately after doctor finalizes; before finalization it is absent.
- [ ] Card/row shows token, patient, age/gender, phone, ordering doctor, test, priority, ordered time, status.
- [ ] Filter tabs count All / To collect / Processing / Completed; urgent items visually marked.

### L-2 · Sample collection and processing — P0 (LAB-2)
**As a** lab reporter, **I want** one clear action to advance each order, **so that** the ordering doctor can see progress.

**Acceptance**
- [ ] Valid actions: ordered → sample_collected → processing → completed.
- [ ] Invalid transitions are rejected (client hides, server returns 409).
- [ ] Timestamps for collection/completion are recorded.

### L-3 · Enter and release result — P0 (LAB-3, LAB-4)
**As a** lab reporter, **I want** to enter a value, unit, reference range, flag and note, **so that** the result is useful and safe to release.

**Acceptance**
- [ ] Result modal requires non-empty value before completing.
- [ ] Flag is required and limited to normal/high/low/critical; critical flag is visually emphasized.
- [ ] On release, doctor notification is created with link to patient Labs tab.
- [ ] Completed result is shown read-only; role cannot see chat/clinical notes.

---

## D. Pharmacist / medicine staff

### P-1 · Pending prescriptions queue — P0 (PHARM-1, PHARM-2)
**As a** pharmacist, **I want** a queue of finalized prescriptions, **so that** I can prepare medicines while patients wait.

**Acceptance**
- [ ] Only finalized visits with at least one medicine appear; drafts never appear.
- [ ] Card shows patient, age/gender, doctor, finalized time, medicine count, pending status.
- [ ] Detail panel shows diagnosis, medicines with dose/instructions, stock state per item, and patient identity.
- [ ] Role cannot fetch full consult drafts or edit prescriptions.

### P-2 · Dispense with stock check — P0 (PHARM-3, PHARM-4)
**As a** pharmacist, **I want** dispensing to update stock atomically, **so that** inventory remains trustworthy.

**Acceptance**
- [ ] Dispense button is available for pending prescriptions; confirmation summary shown.
- [ ] Quantities are deducted for inventory items matched by name + strength; untracked items still dispense.
- [ ] If a tracked medicine has insufficient stock, API returns 409 and nothing changes; UI shows the shortage and restock hint.
- [ ] After success, prescription moves to dispensed history and cannot be dispensed twice.

### P-3 · Inventory — P1 (PHARM-5)
**As a** pharmacist, **I want** to view inventory and restock low items, **so that** the clinic doesn't run out.

**Acceptance**
- [ ] Inventory shows medicine, stock, reorder level, expiry, price, status.
- [ ] Low-stock items are clearly called out; search filters inventory.
- [ ] Restock dialog increases quantity and records audit.

---

## E. Nurse / day-care staff

### N-1 · Day-care floor — P0 (NURSE-1, NURSE-2, NURSE-3)
**As a** nurse, **I want** today's day-care patients with their instructions and a quick observations form, **so that** I can care for them safely.

**Acceptance**
- [ ] Sessions list shows scheduled time, patient, doctor, procedure, status; filter by date.
- [ ] Session detail shows linked doctor's diagnosis, medicines, advice/exercise/food where finalized.
- [ ] Nurse can record BP, pulse, temperature, SpO₂, weight and notes, and change status scheduled → in_progress → completed.
- [ ] Completed sessions show lock/complete state; actions are audit-logged.
- [ ] Only nurse/admin-created session data is editable; nurse cannot alter doctor's prescription fields.

---

## F. Platform Admin (founder only)

### A-1 · Platform overview — P0 (ADMIN-1)
**As the** founder, **I want** a live operational snapshot of the clinic account, **so that** I can run the business side without seeing private clinical notes.

**Acceptance**
- [ ] Shows active staff by role, total patients, 7-day appointment volume, dispensed count, pending lab count, plan seats and renewal.
- [ ] Recent audit list shows actor, action, entity and time without clinical note bodies.
- [ ] Admin overview keeps patient count aggregation only (no patient names); admin’s full-access clinical screens are covered by H-1.

### A-2 · Manage team — P0 (ADMIN-2)
**As the** founder, **I want** to add staff and deactivate ex-employees, **so that** access stays current.

**Acceptance**
- [ ] Add-user modal validates name, unique email, role, password ≥ 8 chars; created user can log in immediately.
- [ ] Active toggle instantly disables login and API access for deactivated users; current sessions become invalid.
- [ ] Admin cannot deactivate their own account; server enforces this.
- [ ] Actions appear toasts + audit log.

### A-3 · Audit trail — P0 (ADMIN-3)
**As the** founder, **I want** a readable audit log, **so that** I can see sensitive activity.

**Acceptance**
- [ ] Shows recent events newest-first with actor, role, action, entity, time, and safe metadata.
- [ ] Filter by category/action or actor search works client-side/server-side.
- [ ] Passwords never appear in audit entries.

### A-4 · Plan and seats — P1 (ADMIN-4)
**As the** founder, **I want** to see current subscription usage, **so that** I can discuss upgrades with a clinic.

**Acceptance**
- [ ] Plan name, monthly price, renewal date, seat usage bar; add-seat overage is explained.
- [ ] Clearly labelled demo billing; no payment action is faked.

---

## G. Cross-role quality stories

### X-1 · Session and role guard — P0 (AUTH-1…5)
- [ ] Logged-out visit to a protected route redirects to `/login`. After login, user lands on their role home.
- [ ] Visiting another role's page shows a friendly access screen with a route home; API denies data.
- [ ] Deactivated user session returns 401 at next request.
- [ ] Logout clears session; Back button does not expose protected cached data.

### X-2 · Notifications — P0 (NOTIF-1…3)
- [ ] Top-bar bell shows unread count, opens latest notifications; mark one/all read updates count.
- [ ] Clicking a notification navigates to its link and marks it read.
- [ ] New handoff events appear after refresh/poll; users never see another user's notifications.

### X-3 · Command palette — P0 (SHELL-2)
- [ ] `⌘K` / `Ctrl K` opens; `Esc` closes; Escape/backdrop returns focus; arrow navigation + Enter opens selected result.
- [ ] Navigation shortcuts are role-appropriate; patient results only appear for roles allowed to see patients.
- [ ] Empty query shows suggested destinations; non-empty finds matching patients.

### X-4 · Visual system & responsiveness — P0/P1 (SHELL-3, SHELL-4)
- [ ] Light/dark theme switches all surfaces and persists after reload.
- [ ] At 390px width, sidebar becomes drawer/bottom navigation; tables remain usable; primary actions still reachable.
- [ ] Toasts confirm successful action and explain errors; buttons show pending/disabled state to prevent duplicates.
- [ ] Focus is visible on all interactive controls; dialogs have labels and close by Escape.
- [ ] Reduced motion is respected.

### X-5 · Reliability & data safety — P0
- [ ] Finalize and dispense use database transactions.
- [ ] `npm test` covers RBAC negatives and core transactions.
- [ ] API is validated; malformed IDs, missing required fields, invalid dates, and cross-role access return 4xx with consistent JSON error shape.
- [ ] Seed data is entirely synthetic and documented as such.

---

## H. 1.3 capability stories

### H-1 · Admin has full access — P0
**As the** founder, **I want** every operational area (including clinical screens) and the ability to appoint doctors, **so that** I can run the clinic without a second super-user.

- [ ] Admin has wildcard permission and can open `/patients`, `/doctor`, `/team`, `/billing` and `/admin/audit`.
- [ ] Admin can create a doctor account, assign a role and deactivate/restore access with audit.
- [ ] Admin cannot create another admin or change own access; patient portal still requires a patient link.

### H-2 · Delegation chain and custom roles — P0
**As a** doctor or assistant, **I want** to delegate to roles below my level, **so that** the clinic can grow without sharing my login.

- [ ] Admin → doctor → multiple assistants → lower roles works via `/team`.
- [ ] `canManageLevel` requires a strictly lower level; self, admin and same/higher-level accounts are refused.
- [ ] A custom role can be named, given a level and a permission subset from the delegable ceiling; built-in roles are immutable.
- [ ] A custom role user receives only its capability nav/API; a `role` change takes effect on the next request and is audited.
- [ ] Team lists for non-admin only include self + lower levels.

### H-3 · Reception records initial check-up vitals — P0
**As a** receptionist, **I want** one-button vitals entry, **so that** the doctor sees weight, BP, oxygen, sugar and notes immediately.

- [ ] `Record vitals` is on every eligible appointment row; no page reload needed.
- [ ] Supports weight, height, BP pair, pulse, temperature, SpO₂, blood sugar (mg/dL), notes; validates ranges and computes BMI.
- [ ] First save creates a doctor “Pre-consult vitals ready” notification; doctor consultation shows the intake panel.
- [ ] Receptionist cannot record clinical diagnosis/medicine fields.

### H-4 · Lab results carry a waiting-time promise — P0
- [ ] Each worklist card shows live **Waiting** time for open orders and **Turnaround** after release.
- [ ] API exposes `waitingMinutes` (null when complete) and `turnaroundMinutes` (ordered→completed).
- [ ] Lab technician can see patient details + doctor-prescribed tests but not the consultation/prescription or other lanes.

### H-5 · Billing receipts — P0
- [ ] Receptionist/assistant/doctor/admin with `billing.read` see the ledger and totals; only `billing.manage` can create.
- [ ] New receipt picks a patient, whole-rupee amount, category, method and notes; returns the next `R-000xx`.
- [ ] `GET /billing/receipts?patientId=` filters without leaking other patients; `receipt.issued` is audited.

### H-6 · Patient portal is strictly own-record — P0
- [ ] Patient `sunita@aarogya.health` signs in to `/patient` and sees only My health in nav.
- [ ] Overview returns final prescriptions only, completed lab reports only, and own payment receipts.
- [ ] The patient id always comes from the server session; a second patient account cannot see Sunita’s rows.
- [ ] Patient cannot open `/patients`, `/lab/orders`, `/billing/receipts`, `/team` or staff API paths.

### H-7 · Public signup with manager role approval — P0
**As a** new clinic team member, **I want** to request an account from `/signup`, **so that** a manager can assign the right role without sharing someone else’s login.

- [ ] Login page has a visible **Create an account** link; `/signup` collects full name, work email, phone, password + confirmation and validates client/server errors.
- [ ] Signup creates an inactive `pending` account with no permissions and no session; duplicate email → 409 `EMAIL_TAKEN`.
- [ ] Pending sign-in shows a clear “waiting for a clinic manager to assign your role” message (403 `SIGNUP_PENDING`), not wrong-password.
- [ ] Admin/doctor/assistant see pending signups first in **Team & roles**, choose an assignable role and approve; the account activates, sets `manager_id`, writes `user.approved` audit and can then sign in.
- [ ] Approval obeys the existing level rules: admin can approve doctor; doctor can approve assistant/lower; assistant only below 60; admin role is never assignable.
