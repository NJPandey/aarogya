# AarogyaOS — Product Requirements Document

**Version:** 1.0 · **Status:** Built MVP baseline  
**Owner:** Founder / Platform Admin · **Primary market:** Single-doctor and small multi-doctor OPD clinics in Tier 2/3 India  
**Document date:** 26 December 2026

---

## 1. Product vision

> **AarogyaOS is the calm, connected OPD workspace for doctors who see a hundred patients a day.**

It gives every doctor a patient's complete clinical story in one glance, turns a consultation into a structured and legible record, and passes the right information to the right person — reception, day-care nurse, lab, and pharmacy — without paper files, WhatsApp forwards, or memory.

The product is designed for clinics where the doctor is the bottleneck, the front desk is chaotic, internet can be unreliable, and software must feel obvious on the first click. It is sold to clinics as a subscription. The platform owner (admin, full access) can delegate: doctors create assistants and lower roles, assistants can assign reception/nurse/pharmacist/lab/patient and custom roles below their level, and every grant is server-enforced.

## 2. The problem

| Today | Consequence |
|---|---|
| Patient history lives in paper files, old prescriptions, and the doctor's memory | Repeated tests, missed allergies, unsafe medicine continuation, poor follow-up |
| Lab requests are handwritten or sent on WhatsApp | Lost requests, delayed results, no link to the visit |
| Prescription is legible only to the doctor | Pharmacy misreads dose; nurse cannot safely support day care |
| Reception maintains a separate register | Queue confusion, duplicate patient records, no-shows |
| Doctor sees 60–120 patients per day | A 30-second context switch is the difference between good and rushed care |

## 3. Goals and non-goals

### Goals (v1)

1. **One patient, one timeline.** Every finalized visit, diagnosis, medicine, lifestyle plan, lab order/result, and day-care note is attached to the patient.
2. **A consultation in one workspace.** History, vitals, diagnoses, investigations, medicines, lifestyle plan, and follow-up are completed and finalized from one screen.
3. **Capability-based lanes.** Reception registers, books and records intake vitals; doctor documents; nurse supports day care; lab reports with waiting times; pharmacy dispenses; patient sees only own records; admin runs with full access. Roles are clinic-scoped permission rows at levels, including custom roles — with server-enforced least privilege.
4. **Closed-loop handoffs.** Finalizing a visit delivers prescriptions to pharmacy, lab orders to diagnostics, and day-care instructions to nursing, with notifications sent to capability holders (custom roles included).
5. **Calm, premium, accessible UI.** Strong hierarchy, warm surfaces, restrained colour, keyboard-friendly actions, useful empty/loading/error states, and responsive layouts.
6. **Low-cost and locally runnable.** NestJS + TypeScript API, a Next.js 16 responsive web app (installable PWA), and an embedded SQLite database. No paid third-party services are required to run the demo. Native store apps are not in this release (API-first contracts leave room for a future mobile client).

### Non-goals for this release (designed for, not implemented)

- Patient-facing app or patient login
- ABHA/ABDM integration, SMS/WhatsApp delivery, online payments, insurance claims
- e-Signature, scheduled auto-refills, drug interaction database, e-prescription legal certification
- Multi-branch / multi-tenant SaaS control plane (schema is `clinic_id`-ready)
- Offline sync, native mobile apps, voice-to-text
- Real clinical decision support or automated diagnosis. **The doctor remains the decision-maker.**

## 4. Principles

1. **Glanceable > feature-rich.** The next action is always visible; no hunting through menus during a consultation.
2. **Write once, use everywhere.** Data captured once becomes timeline history, handoff payload, print output, and analytics.
3. **Every action is attributable.** Who changed what, and when, is recorded for sensitive operations.
4. **The record is the source of truth.** Draft data can be edited; finalized clinical records are immutable in v1.
5. **Quiet software.** No noisy counters, gamification, or alarmist red everywhere. Semantic colour has meaning.

## 5. Personas and access model

**1.3 is permission-based.** Roles are rows with a seniority `level`, a permission list and a landing path; the eight built-ins are seed blueprints along with clinic-created custom roles. The authoritative catalogue, per-role detail and delegation rules are in [11-RBAC-AND-ROLE-GUIDE.md](11-RBAC-AND-ROLE-GUIDE.md).

| Role (level) | Primary job | Can access | Cannot access |
|---|---|---|---|
| **Administrator (100)** | Run the clinic with full access and delegate | Every module: clinical, team, roles, billing, audit | Creating another admin; changing own access; patient portal without a patient link |
| **Doctor (80)** | See the queue, diagnose, order, prescribe, follow up | Every operational capability below admin; create assistants/lower roles, team, billing, audit | Admin overview only |
| **Doctor Assistant (60)** | Delegate front desk and lower clinical roles | Manage staff/roles below 60: reception, nurse, pharmacist, lab, patient, custom; view clinical record/intake/labs/billing | Finalizing consults, dispensing, lab result release, care write, admin overview, same-level managers |
| **Receptionist (40)** | Register, book, check in, initial check-up, receipts | Patient demographics/registration; appointments; intake read/record (weight, BP, SpO₂, sugar); billing read/manage | Clinical notes, prescriptions, lab values, pharmacy, team |
| **Nurse (40)** | Run day care | Finalized patient plan, care floor observations/status, intake, labs read | Editing consultations, pharmacy stock, admin/team, billing |
| **Pharmacist (40)** | Dispense against finalized prescriptions | Prescription queue, medicine lines, inventory/restock, finalized prescription sheet | Patient chart, labs, appointments, team, billing |
| **Lab Technician (40)** | Collect samples, upload/release results | Patient details + doctor-prescribed tests, worklist, waiting/turnaround, result entry | Consultations, pharmacy, appointments, team, billing |
| **Patient (10)** | See own records | Session-bound own final prescriptions, completed lab reports, payment receipts | Every staff screen or any other patient |

All restrictions are enforced by the API permission guard and service-level ownership/data-scope checks, not just hidden in the UI. The browser route guard mirrors `@RequirePermissions` for a calm UX. Admins are deliberately `*` wildcard in 1.3; admin overview remains aggregate-only by design (not because admin lacks clinical access).

## 6. Core journeys

### J1 — Front desk to doctor (happy path)
Reception finds or registers a patient → books a slot with the assigned doctor (or creates an immediate walk-in) → assigns a token → patient checks in → doctor sees the checked-in patient in Today → starts consultation.

### J2 — A 100-patient OPD consultation
Doctor starts consult → sees patient banner (age, allergies, key conditions, last visit) → records complaint, duration, pain score, vitals → adds diagnosis from searchable ICD-10 suggestions → adds lab tests → adds medicines with dose/frequency/duration → adds exercise/food/advice → sets follow-up → reviews and finalizes.

**Critical detail:** the form autosaves and the "Finalize" action accepts the current payload atomically. A network drop cannot silently lose the doctor's last edits.

### J3 — Lab loop
Finalize visit with lab orders → lab sees new orders → marks sample collected → enters result with unit, reference range, flag → releases report → ordering doctor receives a notification and sees the result on the patient timeline.

### J4 — Pharmacy loop
Finalize visit with medicines → pharmacist opens the prescription from their queue → verifies patient, diagnosis, doctor, and items → dispenses → tracked stock decreases and the low-stock indicator updates → stored dispense record.

### J5 — Day care loop
Reception books a `daycare` appointment → a care session is created → nurse sees it on the Care Floor, reviews diagnosis/prescription, records vitals and observations → marks completed.

### J6 — Admin control
Founder sees usage, seats, plan, and recent audit activity → invites a staff member → can deactivate a staff member → sensitive actions are visible in the audit log.

### J7 — Follow-up continuity
Doctor sets a follow-up date → patient appears in follow-up lists when due → next visit shows previous vitals, diagnosis, medicines, advice, and “copy medicines/lifestyle” helpers. No automatic diagnosis copy — the doctor re-assesses.

## 7. Functional requirements

IDs are used in user stories, tests, and implementation.

### AUTH — identity and session
- **AUTH-1** Email/password login with server-side session cookie; passwords hashed with scrypt and never returned by APIs.
- **AUTH-2** Session endpoint returns current user, role, clinic and permissions context. Unauthorized API access returns `401`; forbidden access returns `403`.
- **AUTH-3** Demo mode offers one-click role entry on the login page; demo mode is a server flag and can be disabled. Production bootstrap is via environment-provided admin credentials.
- **AUTH-4** Logout invalidates the session server-side.
- **AUTH-5** Login attempts are rate limited per email/IP; failed attempts receive a generic error.

### PAT — patients
- **PAT-1** Search by name, phone, or patient code; list shows identity, age/gender, phone, last visit and key flags depending on role.
- **PAT-2** Register patient with full name, phone, gender, DOB, blood group, address, emergency contact, allergies, and existing conditions. Server generates a human-friendly patient code.
- **PAT-3** Patient profile header shows identity, age, phone, blood group, allergies (with severity/reaction) and conditions.
- **PAT-4** Clinical roles see: overview, merged chronological timeline, visits, prescriptions, and labs. Reception sees demographics and appointment context only.
- **PAT-5** Duplicate guard: server warns/blocks exact phone + name collisions and exposes possible duplicates during registration.

### APPT — appointments and queue
- **APPT-1** Reception books an appointment: patient, doctor, date, 15-minute slot, type (`opd`, `followup`, `daycare`), reason. Server assigns the next token per doctor/day.
- **APPT-2** Prevent double-booking an occupied doctor/date/slot and booking in the past.
- **APPT-3** Check in / cancel transitions; walk-in creation can check in immediately.
- **APPT-4** Today's queue sorted by token/time with status, patient flags, waiting time. Doctor start consult changes status to `in_consult` and creates a draft visit idempotently.
- **APPT-5** Doctor dashboard shows today's counts, waiting queue, results-ready, follow-ups, and recently seen patients.
- **APPT-6** Booking a `daycare` appointment creates a linked day-care session.

### CONS — consultation and clinical record
- **CONS-1** Consultation workspace sections: history/vitals, assessment/diagnosis, investigations & medicines, lifestyle & follow-up, with sticky patient context, prior visit rail, autosave status and finalize review.
- **CONS-2** Chief complaint and duration are required. Vitals support temperature, BP, pulse, respiratory rate, SpO₂, weight, height, pain score (slider 1–10). BMI is computed when weight/height exist.
- **CONS-3** Diagnoses store ICD-10 code, name, type (`primary`/`secondary`), optional notes; quick-pick plus free text with code search.
- **CONS-4** Medicine lines: drug, strength, form, dose, frequency, timing, duration, quantity, instructions. Add/remove/edit; quick picks populate a starter row for doctor review. Copy prior medicines into a draft.
- **CONS-5** Lab orders: quick-pick or custom test, priority (`routine`/`urgent`), clinical note. Duplicate tests in a visit are rejected.
- **CONS-6** Lifestyle plan: structured items in `advice`, `exercise`, `food` categories; follow-up date, referral.
- **CONS-7** Autosave draft (debounced) for doctor; draft is editable. Finalization is atomic, requires at least one diagnosis, sets finalized timestamps, marks appointment completed, and creates handoff notifications.
- **CONS-8** Finalized records are immutable through consultation APIs; preserved in timeline and printing.
- **CONS-9** Finalize review modal shows the complete prescription summary before commitment.
- **CONS-10** Prescription view is clean and print-ready (A4 print CSS) for doctor, nurse and pharmacist.

### LAB — diagnostics
- **LAB-1** Role worklist with statuses and quick filters; shows patient, ordering doctor, test, priority, ordered time.
- **LAB-2** Status flow: `ordered → sample_collected → processing → completed`; actions only allowed through valid transitions.
- **LAB-3** Result entry: value, unit, reference range, flag (`normal`, `high`, `low`, `critical`), notes. Completion requires a non-empty result value.
- **LAB-4** Completing an order notifies the ordering doctor with a deep link to the patient's labs tab.
- **LAB-5** Results appear on the patient's clinical timeline and consultation context.

### PHARM — pharmacy and inventory
- **PHARM-1** Queue of finalized visits with medicines and no dispense record, plus dispensed history.
- **PHARM-2** Detail shows patient identity, doctor, diagnoses, medicine lines, and stock availability per line.
- **PHARM-3** Dispense action is transactional: validates stock for tracked medicines, reduces stock, records dispense. Does not block untracked custom medicines.
- **PHARM-4** Insufficient stock returns a clear `409` and nothing is mutated.
- **PHARM-5** Inventory list with stock, reorder level, low-stock state, price and expiry; restock action adjusts stock and audit log.

### NURSE — day care
- **NURSE-1** Today's day-care sessions with status, patient, doctor, planned procedure and scheduled time.
- **NURSE-2** Nurse can view the linked visit's finalized diagnoses, medicine lines, and lifestyle plan as part of the session detail.
- **NURSE-3** Record vitals and notes; status transitions `scheduled → in_progress → completed`; completion timestamp stored.
- **NURSE-4** Nurse actions are audit logged.

### NOTIF — notifications
- **NOTIF-1** Capability-targeted in-app notifications; unread count in top bar; popover lists latest; mark one/all read; deep link navigates to the relevant work surface. Custom roles with the matching capability receive them too.
- **NOTIF-2** Visit finalization notifies (only when relevant) `pharmacy.dispense`, `labs.manage` and `care.manage` holders (including custom roles); first intake vitals save notifies the treating doctor; lab completion notifies the ordering doctor.
- **NOTIF-3** Polling/refresh keeps the unread count current without a page reload.

### ADMIN — platform access and delegation
- **ADMIN-1** Overview: active staff, patients, appointments in last 7 days, prescriptions/dispenses, pending lab orders, plan/seats, recent audit.
- **ADMIN-2** Team directory with add-account modal, data-driven role assignment, active toggle and role change; add custom-role builder (level, permission delegable rules). Cannot change own admin account. New users get hashed passwords.
- **ADMIN-3** Audit log viewer for sensitive operations across roles.
- **ADMIN-4** Plan panel: current plan, seats used, renewal date; clearly marked as demo billing (no payment processing).
- **ADMIN-5** Admin has full (`*`) capability (clinical surfaces included). API always enforces permissions/levels; team scope for non-admin is self + lower levels, admin role is never assignable, patient portal is session-linked.

### SHELL — cross-cutting UI
- **SHELL-1** Responsive app shell with role navigation, collapsible mobile menu, breadcrumbs, command/search palette (`⌘K`/`Ctrl K`), top-bar notifications, user menu and theme toggle.
- **SHELL-2** Permission-aware global patient search (`patients.read`) and capability-driven navigation; consistent empty, loading, error states and toast feedback.
- **SHELL-3** Light default and a dark theme using shared tokens; theme choice persists locally.
- **SHELL-4** No patient data is sent to third-party analytics or hosted fonts; assets are bundled.

## 8. Non-functional requirements

| Area | Requirement |
|---|---|
| Performance | First contentful render under 2s on a mid-range laptop/local network; API p95 < 250ms for local demo; list pages use one aggregate fetch where practical |
| Reliability | SQLite in WAL mode with foreign keys; finalization and dispense are atomic transactions; server validates every mutation |
| Security | HttpOnly, SameSite=Lax cookie; scrypt password hashing; RBAC server-side; parameterized SQL; output escaping by React; security headers; audit log; no secrets in client bundle |
| Privacy | Clinical data stays in the local database; permission- and ownership-scoped APIs (session-bound patient portal); admin full access is intentional and audited; logs exclude passwords and clinical note bodies |
| Accessibility | Semantic landmarks, labelled controls, visible focus rings, keyboard-operable modal/palette, 4.5:1 text contrast, reduced-motion support |
| Scale assumption | v1 single clinic; 1–10 doctors; ~100–500 OPD visits/day; 5–20 concurrent staff. Multi-clinic isolation is prepared via `clinic_id` |
| Browser support | Current Chrome, Edge, Safari (desktop); responsive down to 360px width |
| Observability | Structured request log, `/api/health`, audit table; no external telemetry |
| Maintainability | Typed shared contracts, database layer isolated, seed factory, docs, tests, one command to run |

## 9. Design direction

The visual language is **“warm clinical calm”** — the airy, premium confidence of modern productivity software, made human for an Indian clinic. Editorial serif headlines (Newsreader) meet a precise UI sans (Manrope); warm ivory paper surfaces replace sterile white; deep pine green carries trust and primary action; a restrained marigold accent adds human warmth; soft mint and sand tints separate categories without becoming decorative noise. A subtle liquid gradient/halo appears only in brand moments. Detailed tokens and rationale live in [06-DESIGN-SYSTEM.md](06-DESIGN-SYSTEM.md).

## 10. Success metrics (pilot)

| Metric | Target |
|---|---|
| Time from start-consult to finalize for a returning patient | < 4 minutes with templates/quick picks |
| Consultations requiring record re-entry | 0 |
| Undocumented handoffs (Rx/lab not visible to receiving role) | 0 |
| Median clicks to start a checked-in patient's consult | ≤ 2 |
| Role-based access violations in tests | 0 |
| Front-desk booking time for an existing patient | < 45 seconds |
| Lab order → result completion on the same working day | Tracked for every order |
| Accessibility critical violations (automated + manual) | 0 known |

## 11. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Generic demo credentials accidentally used in production | `DEMO_MODE=false`; env-bootstrap admin; prominent demo banner; deployment checklist |
| Clinical safety: wrong copied data | Never auto-copy diagnoses; copy helpers are explicit and reviewed before finalize; review modal; record immutability |
| Data loss on single-node SQLite | WAL, transactional writes, documented backup script, optional nightly copy |
| Doctor feels slowed down by form | Single scrolling consult workspace, prior-visit rail, quick picks, keyboard save, no mandatory excessive fields |
| Role confusion / privacy leak | Server-side permission matrix + hierarchy tests; projected API responses; session-bound patient portal; delegation ceiling/level checks |
| Low digital literacy at front desk | Large targets, plain labels, obvious primary action, empty-state guidance |

## 12. Release plan

- **R0 — Foundations:** PRD, stories, HLD, LLD, design tokens, schema, auth, seed.
- **R1 — Clinical core:** patients, appointments, queue, consultation, finalization, timeline, print.
- **R2 — Closed loops:** lab, pharmacy/inventory, day care, notifications, admin/audit.
- **R3 — Delight & hardening:** command palette, dark theme, responsive polish, human E2E review, accessibility, performance, backups.
- **R4 — Role graph + patient-facing lanes (1.3):** permission-based hierarchical roles, assistant delegation, custom roles, reception intake vitals, payment receipts, lab waiting times, patient portal, migration.
- **R5 — Public signup request + manager role approval (1.4):** `/signup` creates an inactive pending account; admin/doctor/assistant approve within level rules.
- **Next (not built):** WhatsApp/ABHA, multi-branch, offline sync, password reset/email verification.

## 13. Definition of done for this build

1. All documented v1 requirements are represented by a working screen/action.
2. `npm test` (unit/integration), `npm run test:e2e` (browser), and `npm run build` pass.
3. A human can complete the full cross-role journey in a browser from seeded data.
4. Role boundaries are verified negatively (forbidden requests return 403).
5. Empty/loading/error states exist; mobile width layout does not break primary flows.
6. README explains setup, demo credentials, disabling demo mode, backups, and limitations.
