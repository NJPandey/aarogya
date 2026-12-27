# AarogyaOS 1.4 — role & access guide

**One rule:** access is granted by **capability**, not by a fixed role name.
Roles are rows in a clinic-scoped catalogue. Each has a seniority `level`, a
permission list, and a landing path. The eight built-in roles are blueprints;
managers can add custom roles below their own level.

The API enforces this. The sidebar, route guard, command palette and role
toggles only mirror the same capabilities so people do not have to guess.

---

## 1. Built-in hierarchy at a glance

| Role (key) | Level | Lands on | Core job | Not allowed |
|---|---:|---|---|---|
| **Administrator** (`admin`) | 100 | `/admin` | Full access everywhere: clinical, team, roles, billing, audit | Creating a second admin or changing own access; patient portal needs a patient identity |
| **Doctor** (`doctor`) | 80 | `/doctor` | Every operational capability below admin: OPD, team, inventory, billing, audit | `/admin` overview (`admin.overview`) only |
| **Doctor Assistant** (`assistant`) | 60 | `/team` | Assign reception, nurse, pharmacist, lab, patient and custom roles; coordinate front desk, intake, records and billing | Starting/finalising consultations, dispensing/lab workflows, admin overview |
| **Receptionist** (`receptionist`) | 40 | `/reception` | Register patients; book/check in/cancel slots; record intake vitals; issue receipts | Any clinical record, prescription, lab, pharmacy or care floor |
| **Nurse** (`nurse`) | 40 | `/nurse` | Day-care floor: read finalized plans, record care observations/vitals, view labs, intake | Pharmacy, inventory, team, billing, consultations |
| **Pharmacist** (`pharmacist`) | 40 | `/pharmacy` | Dispense finalized prescriptions; manage stock; read finalized prescriptions only | Patient list/clinical notes/labs, appointments, team, billing |
| **Lab Technician** (`lab`) | 40 | `/lab` | View patient demographics + prescribed tests; collect/process/upload results; see waiting and turnaround time | Clinical chart/notes, consultations, pharmacy, team, billing, appointments |
| **Patient** (`patient`) | 10 | `/patient` | Portal: own final prescriptions, released labs and payment receipts only | Every staff screen, API list or other patient |

Levels only control **who may delegate/manage whom**. Route access always
comes from permissions. Admin is the only `*` wildcard.

---

## 2. What each role can actually do

### Administrator — `admin` · level 100

- Full access to every module: admin overview, audit, staff, roles, doctor
  workspace, reception, day care, lab, pharmacy/inventory, patients, visits,
  intake, billing and **clinical records**.
- Creates doctors, assistants, lower staff and custom roles.
- Backfills/keeps the built-in role catalogue. Can edit custom roles below 100.
- Protected boundaries: cannot create another admin, cannot change own access,
  and the role is not assignable by any manager (admin is the owner seat).
- Patient portal is identity-scoped: wildcard grants do not invent a
  `patientId`, so admin uses clinical screens rather than `/portal/overview`.

### Doctor — `doctor` · level 80

- Holds every operational permission (`ALL_OPERATIONAL`) — everything except
  the platform-owner overview. That means OPD, patients, intake, visits, labs,
  pharmacy, day care, team, billing and audit are all one click away.
- Creates many **assistant** accounts (and any lower built-in/custom role).
  `canManageLevel` requires a strictly lower level, so a doctor cannot create
  another doctor or an admin; another doctor cannot be paused or edited.
- Sees reception intake vitals in the consultation and is notified when the
  front desk records them.

### Doctor Assistant — `assistant` · level 60

- **Delegation:** `staff.read`, `staff.manage`, `roles.manage`.
- **Coordination:** patients (read/create + clinical read), appointments
  (read/manage), intake (read/record), visits (read), labs (read), care (read),
  billing (read/manage).
- Can create/manage all roles **below level 60** — receptionist, nurse,
  pharmacist, lab technician, patient and custom roles.
- Custom-role grants are capped by the **delegation ceiling**: their own
  permissions plus every capability present in a lower-level role. So an
  assistant may give a custom “Sample Collector” role `labs.manage` (the lab
  role already has it) but cannot hand out `visits.write` or `admin.overview`.
- Cannot create an assistant at level 60, a doctor, or an admin. Cannot change
  own access; cannot finalise consultations, dispense, process lab tests or
  manage stock.

### Receptionist — `receptionist` · level 40

- Patients read/create; appointments read/manage; intake read/record; billing
  read/manage. Lands on `/reception`.
- Board shows token/status/doctor, a one-click **Record vitals** entry for each
  eligible appointment, and a vitals summary as soon as it is saved.
- Intake saves weight, height, BMI, BP pair, pulse, temperature, SpO₂, blood
  sugar (mg/dL) and notes. First save notifies the treating doctor immediately.
- Patient profile is deliberately non-clinical: no diagnoses, notes, allergy
  details, prescriptions, lab records or tabs.

### Nurse — `nurse` · level 40

- Patient demographics + clinical context, appointments read, intake
  read/record, finalized visits read, labs read, day-care read/manage.
- Reads the doctor’s finalized day-care plan, records observations/vitals,
  starts and completes the session; completed sessions are read-only.
- No pharmacy/inventory, team, billing, appointments manage or consultation
  write.

### Pharmacist — `pharmacist` · level 40

- Restricted pharmacy lane: `pharmacy.read`, `pharmacy.dispense`,
  `inventory.read`, `inventory.manage` and a **narrow finalized-prescription**
  read via `GET /api/visits/:id`. It returns only clinic/doctor header, minimal
  patient identity + allergy alerts, diagnosis code/name/type, medicines, plan
  items and follow-up — never history/exam/clinical notes, chief complaint,
  vitals, lab orders/results, diagnosis notes, previous visits or contact/
  emergency details.
- No patient list, clinical chart/labs, appointments, team, billing or intake
  access. The pharmacy queue uses `/api/pharmacy/prescriptions` (already a
  narrow projection); the `/prescriptions/[visitId]` route renders the same
  narrow sheet with absent sections hidden.
- Dispense is atomic: stock deduction, dispense rows, audit and lock happen in
  one transaction; a stock shortfall rolls back the whole action.

### Lab Technician — `lab` · level 40

- `patients.read`, `labs.read`, `labs.manage` — **no** `patients.clinical.read`.
  Worklist reveals patient identity (name/age/sex/phone) + doctor-prescribed
  tests. Patient detail is demographic only: no clinical arrays and no
  appointments. Prescriptions, consultation writes, pharmacy, team and billing
  are not allowed.
- Workflow: ordered → sample collected → processing → completed/released.
  Only a completed lab reports to the ordering doctor.
- The worklist shows live **Waiting** time for open orders and **Turnaround**
  time after completion (`waitingMinutes` / `turnaroundMinutes` in the API).

### Patient — `patient` · level 10

- Only `patient.portal`; lands on `/patient`.
- The portal overview contains:
  - the patient summary, allergies and conditions for the signed-in record;
  - **finalized** prescriptions only (drafts are never returned);
  - **completed** lab reports only (value, unit, range, flag, notes);
  - this patient’s own payment receipts (not clinic-wide totals).
- The patient id is always taken from the server session (`users.patient_id`),
  never a request parameter. A second portal account for another patient
  receives a separate result.
- A patient account must be linked to a patient record when created or when its
  role changes. The link is stored on `users.patient_id`.

### Everyone

Authenticated staff can read their own notifications, mark one/all read and
use the palette. Capability-based nav lists only allowed screens; a human
typing a URL still hits the route guard and, even if calling the API directly,
the Nest permission guard.

---

## 3. Custom roles — delegate without escalating

The role builder lives at **Team & roles → Roles & capabilities** (`/team`).

| Guard | Rule |
|---|---|
| Create/edit | `roles.manage` |
| Level | New/edited custom role must be **strictly below** actor level (admin is wildcard and can use 1–99) |
| Permission ceiling | Non-admin can grant only the union of own grants + grants of active roles below their level (`delegable: true` from `GET /api/access/roles`) |
| System roles | `is_system=1`; immutable through API/UI |
| Assignment | `staff.manage` + role level strictly below actor; admin role is never assignable |
| Account link | Creator becomes `manager_id`; `created_by` is recorded |
| Patient role | Requires an existing `patientId` in the same clinic; one active portal account per patient |
| Change role | Same level rules; patient link is required when changing to patient; role/active changes are audited and take effect on the next request |
| Self/admin | Cannot change self, admin or an account at/above own level |

API surface (all cookie-authenticated; Swagger at `/api/docs`):

| Endpoint | Permission | Purpose |
|---|---|---|
| `GET /api/access/roles` | `staff.read` | Clinic role catalogue, user counts, assignable/editable flags, permission metadata with `allowed` + `delegable` |
| `POST /api/access/roles` | `roles.manage` | New custom role (`custom-xxxxxxxx` key) |
| `PATCH /api/access/roles/:id` | `roles.manage` | Edit custom role name/description/level/permissions |
| `GET /api/access/users` | `staff.read` | Team directory scoped to self + lower levels |
| `POST /api/access/users` | `staff.manage` | Create an account with a lower role; doctor/assistant delegation |
| `PATCH /api/access/users/:id` | `staff.manage` | Pause/restore, change to a lower role, link patient portal |
| `POST /api/auth/signup` | public | Creates an inactive `pending` account (no role/session); duplicate email 409; needs manager approval |

Legacy `/api/admin/users*` aliases call the same `AccessService` under the same
capabilities, so old bookmarks cannot bypass the hierarchy.

## 4. Permission catalogue (27)

| Group | Capabilities |
|---|---|
| Administration | `admin.overview`, `admin.audit.read`, `staff.read`, `staff.manage`, `roles.manage` |
| Clinical / doctor | `doctor.dashboard`, `patients.clinical.read`, `appointments.consult`, `visits.read`, `visits.write` |
| Patients | `patients.read`, `patients.create` |
| Reception | `appointments.read`, `appointments.manage`, `intake.read`, `intake.record` |
| Lab | `labs.read`, `labs.manage` |
| Pharmacy | `pharmacy.read`, `pharmacy.dispense`, `inventory.read`, `inventory.manage` |
| Nursing | `care.read`, `care.manage` |
| Billing | `billing.read`, `billing.manage` |
| Patient portal | `patient.portal` |

Role checks are `@RequirePermissions(...permission)` per controller method;
`PermissionsGuard` checks `hasPermission(user, permission)` (wildcard aware).
Services add ownership and data-scope checks on top — a permission never makes
another patient’s record visible.

### 4.1 New reception intake

- `GET /api/intake?date=YYYY-MM-DD`, `GET /api/intake/appointment/:id` —
  `intake.read`; `PUT /api/intake/appointment/:id` — `intake.record`.
- Validates ranges and BP pair, computes BMI, upserts per appointment and
  writes a safe audit event (no clinical values in metadata). The first save
  creates a `Pre-consult vitals ready` notification for the treating doctor.
- Doctor consultation fetches the record and shows `Reception intake` badges
  (BP, pulse, temperature, SpO₂, weight/height/BMI, sugar) above the editable
  vitals; reception board makes vitals entry one button away. **Use reception
  vitals** copies the non-null intake values into EMPTY visit-vital fields only
  (7 fields; never overwrites doctor-entered values; second click is a no-op).

### 4.1.1 Seat plan overage

Seat counts are a **display-only plan indicator**, not a hard cap. At 16 active
staff on the 15-seat plan, `/admin` shows an explanatory `role=status` note
("Over plan by 1 seat — seat overage is allowed and charged as an add-on…"),
keeps the progressbar ARIA value within range (`aria-valuenow=15`,
`aria-valuetext="16 of 15 seats in use"`) and adds an **Other roles** bucket for
custom-role staff so role buckets sum to `staff.total`/`staff.active`.

### 4.2 Billing receipts

- `GET /api/billing/receipts?patientId=` and `GET /api/billing/receipts/:id` —
  `billing.read`; `POST /api/billing/receipts` — `billing.manage`.
- Generates `R-000xx` per clinic, validates patient + optional visit ownership,
  accepts integer amounts, categories (`consultation`, `lab`, `pharmacy`,
  `daycare`, `procedure`, `other`) and methods (`cash`, `upi`, `card`, `bank`,
  `other`), writes `receipt.issued` audit metadata.
- The `/billing` ledger shows totals and search; patient portal lists only own
  receipts (never clinic totals).

### 4.3 Lab waiting time

Every `LabOrder` response includes `waitingMinutes` (null when complete) and
`turnaroundMinutes` (ordered→completed). The lab UI shows **Waiting** / 
**Turnaround** labels on each card. No new table is needed.

## 5. Seeded access accounts

All demo accounts share password **`Aarogya@2026`**. The login page still has
one-click role tiles for every built-in role.

| Role | Name | Email |
|---|---|---|
| Admin | Kabir Mehta | `admin@aarogya.health` |
| Doctor | Dr. Ananya Sharma | `ananya@aarogya.health` |
| Doctor Assistant | Meera Joshi | `meera@aarogya.health` |
| Receptionist | Pooja Sahu | `pooja@aarogya.health` |
| Nurse | Sister Lata Yadav | `lata@aarogya.health` |
| Pharmacist | Rakesh Gupta | `rakesh@aarogya.health` |
| Lab Technician | Imran Qureshi | `imran@aarogya.health` |
| Patient | Sunita Verma | `sunita@aarogya.health` |

The seeded patient is linked to `pat-01` and sees three historical receipts
(`R-00001`–`R-00003`). Additional seeded accounts: Dr. Rohan Deshmukh
(`rohan@…`), Dr. Sneha Kulkarni (`sneha@…`), plus the synthetic OPD dataset.
**Public account requests are real.** Anyone can use `/signup` (linked from
the login page). The request creates an inactive account with role `pending`,
no permissions and no session. Signing in now returns a specific 403
`SIGNUP_PENDING` message. An admin, doctor or assistant with `staff.manage`
sees pending requests first in **Team & roles** and chooses an assignable role
(admin → doctor; doctor → assistant or lower; assistant → below 60). Approval
sets `role`, `patient_id` if needed, `manager_id = approver`, `is_active=1`
and writes `user.approved`; the new user then signs in with the email/password
they chose. `pending` is an onboarding state, not a capability-bearing role.

## 6. Verification map (v1.4.0)

- `backend/test/access-hierarchy.test.ts` — role hierarchy, assignable flags,
  admin → doctor → assistant → custom-role delegation, identity-linked
  patient accounts, anti-escalation (level, permission ceiling, self/admin).
- `backend/test/role-lanes.test.ts` — intake vitals + doctor notification,
  receipts + totals, patient portal isolation, completed-only lab scope.
- `backend/test/role-migration.test.ts` — real 1.2.0 fixed-role CHECK → 1.3
  users table rebuild preserving accounts + system-role backfill.
- `backend/test/signup.test.ts` — public signup creates pending account,
  pending sign-in 403, admin approve to doctor, doctor/assistant level limits,
  duplicate/validation paths.
- Backend E2E-style supertest coverage: **61 tests / 13 files**; frontend
  logic/UI **34 tests / 4 files**; Playwright **14 Next/Nest journeys +
  2 Pages-specific checks = 16 static demo checks**.
- The 14-journey browser run includes admin full access; admin creates a
  doctor; assistant builds a custom role and delegates an account; the custom
  account lands on `/lab` and cannot open `/team`; reception records vitals;
  billing receipt `R-00004`; patient portal shows Sunita’s own records; public
  signup → pending login blocked → admin approval as doctor → sign-in works;
  every existing role lane still passes. The backend hierarchy test separately
  walks admin → doctor → multiple assistants → custom role delegation.

See [05-TEST-STRATEGY.md](05-TEST-STRATEGY.md) for the running counts and
[08-ROLE-AUDIT.md](08-ROLE-AUDIT.md) for the historical 1.1 live-browser audit.
