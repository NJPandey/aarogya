# AarogyaOS 1.4 — multi-agent hospital simulation QA

**Date:** 27 December 2026 · **Mode:** synthetic clinic, real live app + API.
**Participants:** eight sub-agents — one founder/admin, and seven new accounts
created through the public `/signup` flow: doctor, doctor assistant,
receptionist, nurse, pharmacist, lab technician and patient.

This was a role-played hospital shift, not the earlier scripted E2E journey.
Each role had its own credentials, cookie session and report. The admin had
to assign every signup a role, fix the bugs found by the other agents, then
the affected agents came back and re-tested the changed behaviour.

Raw per-role reports (synthetic credentials and cookie paths included) are in
`/tmp/aarogya-hospital-simulation/reports/` on the build machine; this file is
the durable summary.

---

## 1. Simulation cast

| Agent | Signed-up person | Approved role | Account area |
|---|---|---|---|
| sim-admin | Kabir Mehta (seeded founder) | Administrator, level 100 | `/admin` |
| sim-doctor | Dr. Kabir Rao | Doctor, level 80 | `/doctor` |
| sim-assistant | Naina Kapoor | Doctor Assistant, level 60 | `/team` |
| sim-reception | Simran Iyer | Receptionist, level 40 | `/reception` |
| sim-nurse | Rajni Philip | Nurse, level 40 | `/nurse` |
| sim-pharmacy | Devika Pawar | Pharmacist, level 40 | `/pharmacy` |
| sim-lab | Ajay Mishra | Lab Technician, level 40 | `/lab` |
| sim-patient | Ramesh Tiwari | Patient, level 10, linked `pat-03` | `/patient` |

All signups used `POST /api/auth/signup` and were held `pending`, inactive and
without capabilities until the admin assigned roles. The admin also created a
custom role through the assistant delegation path. The simulation roles are
**new accounts**, not the seeded role tiles.

## 2. What the hospital actually did

1. **Public signup to approved staffing.** Seven signups returned 201 pending
   accounts. All seven were invisible to login. Admin saw them first in
   `/team`, approved each via `PATCH /api/access/users/:id`, got 200 and
   `isActive:true`; admin overview moved from 9→15 active staff seats. Patient
   signup was linked to Ramesh Tiwari (`pat-03`), with only `patient.portal`.
2. **Assistant delegated a custom role.** Naina created `Care Coordinator`
   (level 25; `patients.read`, `care.read`, `billing.read`) and created
   Kiran Coordinator in it. Kiran logged in, landed `/patients`, had exactly
   three capabilities and was denied `/team`, `/access`, and `/api/access/users`.
   Assistant attempting to create a doctor account was refused
   `ROLE_LEVEL_TOO_HIGH` (no account created). The new staff pushed the demo
   clinic to 16 active staff on a 15-seat plan (intentional soft-plan overage).
3. **Reception booked the first OPD visit.** Ramesh got a new OPD appointment
   with Dr. Kabir Rao at 16:30 (token 1, checked in). The receptionist recorded
   intake: 78 kg, 172 cm, BMI 26.4, BP 148/94, pulse 88, temp 36.8 °C,
   SpO₂ 97, blood sugar 168 mg/dL, plus notes.
4. **Doctor consultation.** The doctor saw the intake, started a visit and
   finalized it: diagnosis I10 essential hypertension + E78.5 hyperlipidaemia,
   Telmisartan 40 mg ×30, Atorvastatin 10 mg ×30, HbA1c + serum creatinine +
   serum electrolytes, four plan items, 24 Jan 2027 follow-up. Re-finalize
   returned 409 `VISIT_LOCKED`; `/api/admin/overview` was 403 for the doctor.
5. **Lab ran the diagnostics.** All three orders were collected → processed
   → completed. HbA1c 7.4 % (high, ref 4.0–5.6), creatinine 1.0 mg/dL normal,
   electrolytes normal. Active orders exposed numeric `waitingMinutes`;
   completed rows exposed `turnaroundMinutes: 2` and `waitingMinutes:null`.
   Early process and incomplete result were rejected; completed re-PATCH 409.
6. **Pharmacy dispensed.** Telmisartan stock 180→150, Atorvastatin 160→130.
   The prescription moved pending → dispensed with dispenser name. A second
   dispense returned 409 `ALREADY_DISPENSED` without a second stock change.
7. **Day-care handoff.** Reception booked a second (daycare) appointment with
   the new doctor at 18:00. The doctor finalized a day-care plan (BP
   observation + IV hydration, I10/E78.5, six plan items), which produced the
   nurse notification. The nurse recorded BP 142/88, pulse 82, temp 36.7 °C,
   SpO₂ 98, weight 78 kg and notes, then moved scheduled → in_progress →
   completed. After completion PATCH returned 409 `SESSION_LOCKED`.
8. **Front desk receipts.** Reception issued R-00004 consultation ₹700 (UPI),
   R-00005 lab ₹450 (UPI), R-00006 pharmacy ₹260 (cash) and R-00007 day-care
   ₹300 (card) for Ramesh. `GET /api/billing/receipts?patientId=pat-03`
   returned four receipts totalling ₹1,710; amount 0 was refused 400.
9. **Patient portal.** Ramesh logged in and saw 4 finalized prescriptions,
   6 completed labs, 4 receipts (₹1,710) — all `patientId:pat-03`, no
   Sunita/pat-01 rows. `/api/patients`, `/api/access/users`,
   `/api/billing/receipts`, `/api/lab/orders` and the staff visit endpoint all
   returned 403. `/patient` rendered his own portal; `/patients`, `/billing`
   and `/lab` showed the restricted-area screen.
10. **Regression after the fix cycle.** The admin restarted the build; every
    previously active session still worked, audit records persisted, doctor,
    nurse, patient, lab, pharmacist, assistant and admin all re-checked their
    lanes. Reception also booked a fresh 17:30 OPD visit and intake for Ramesh
    (appointment `da74b89c…`, visit draft `36202421…`) so the doctor could use
    the new **Use reception vitals** button in a real browser: first click
    filled exactly 7 empty fields (36.8, 146/90, 84, 98, 79, 172), a second
    click was a no-op, reload kept the values, and resp rate stayed blank.
    That verification visit is intentionally left in_consult.

## 3. Findings, fixes and re-tests

| ID | Severity | Found by | Finding | Resolution | Re-test |
|---|---|---|---|---|---|
| R4-1 | **High — privacy** | Pharmacist | `GET /api/visits/:id` returned full `VisitFull` to a pharmacist: history/exam/clinical notes, vitals, all lab results, diagnosis notes, phone/DOB/address/emergency contacts. The guide promised prescriptions only. | Admin added `prescriptionProjection` for `visits.read` readers without `patients.clinical.read`: minimal identity + allergies, diagnosis name/code/type, medicines, plan, follow-up, appointment token/time/type. Notes/vitals/labs/contact details/previous visit omitted. Prescription sheet hides absent sections. | PASS: narrow response; `/prescriptions/:id` still renders meds with 0 page errors; doctor/nurse/assistant full allowed view intact. |
| R4-2 | **High — privacy** | Lab | `patients.clinical.read` on lab exposed the whole clinical chart (visits, notes, diagnoses, medicines, labs, daycare) via `GET /api/patients/pat-03` and appointment history. | Removed `patients.clinical.read` from built-in lab role. `getPatientDetail` now returns `appointments` only with `appointments.read`; other clinical arrays remain gated by `patients.clinical.read`. Lab patient detail = demographics only; worklist still shows patient name/phone + tests. | PASS: lab `/auth/me` has exactly patients.read/labs.read/labs.manage; patient detail body has only `patient`; lab/orders still returns 17 items; visits/pharmacy/reception still 403. |
| R4-3 | **Medium — UX** | Doctor | Starting a consult did not offer reception's recorded vitals; doctor re-entered 148/94 etc. by hand. | Added **Use reception vitals** button: fills only EMPTY visit-vital fields from intake (7 fields), never overwrites typed values; no-op toast on second click. | PASS live in Playwright: 7 fields filled on first click, unchanged after second click/reload; original finalized visit unaffected. |
| R3-1 | **P2 — seat plan/accessibility** | Admin + assistant | At 107% seat usage the plan card had no overage explanation, and the progressbar had `aria-valuenow=16` with `aria-valuemax=15`. Custom-role staff were missing from the role breakdown (buckets summed 15 of 16). | Added explicit overage `role=status` note ("Over plan by 1 seat…"), clamped `aria-valuenow` to total with accurate `aria-valuetext`, added `staff.other` bucket in API + “Other roles” chip. Seat cap stays soft. | PASS: API buckets sum to 16; live admin UI shows overage note and accessible value `16 of 15 seats in use`; seatsUsed 16/15. |
| R-5 | Low — copy | Patient | Patient portal wrote “2 diagnosiss”; same-date visits were not labelled OPD/Day care; command-palette no-match copy told a patient to try a patient name despite no directory search. | Added `diagnosisCountLabel`, OPD/Day-care badges and `commandEmptyHint` conditional copy. | PASS: 2 diagnoses, correct badges, unchanged portal data/boundaries. |
| R4-4 | **Open — product decision** | Doctor | Visit vitals have no blood-sugar field; intake sugar 168 is shown in the intake panel but not in `VisitFull`/PrescriptionSheet vitals. | Not fixed in this cycle. Decide whether to add optional `bloodSugarMgDl` end-to-end or label sugar as intake-only. | Deferred. |
| R4-5 | Low — documented | Reception | API accepts quarter-hour slots 08:00–20:00; reception UI offers 09:00–12:45 and 14:00–17:45. | Not a bug; LLD records the UI subset. Keep or align separately. | Deferred. |
| R-6 | Low — residual | Lab/admin | After R4-2, lab still receives `patient.stats` summary dates/counts (total visits, last/follow-up/next date) on patient detail. No clinical rows, chart or appointment array. | Not fixed in cycle; consider gating stats behind `patients.clinical.read`/`appointments.read` later. | Known residual; no clinical narrative leaked. |

Additional minor observations that were checked and **not** bugs: a newly
approved doctor starts with an empty personal queue until reception books;
`GET /api/appointments/:id` is not a defined API path (404); absence of an
existing password-reset/email-verification service is out of scope for this
cycle.

## 4. Final verification after fixes

- **Backend:** 61 tests across 13 files; coverage 91.2% statements / 77.3%
  branches / 96.5% functions / 93.5% lines.
- **Frontend:** 34 tests across 4 files (17 logic + 17 RTL); coverage 71.3% /
  65.0% / 85.7% / 78.8%.
- **Next/Nest E2E:** 14/14 (includes the public signup → pending → admin
  approval → doctor login journey).
- **Static Pages E2E:** 16/16 (same 14 journeys + 2 persistence/auth checks).
- Lint, typecheck, production build all clean after the fix cycle.

## 5. Go-live read

**Functional result:** the simulated end-to-end hospital shift passed after
one fix cycle. The four high/medium issues that could leak clinical data or
block real use were fixed and independently re-tested by the affected role
agents. No blocking failure remained in the seven role workflows.

**Not a clinical certification.** Before a real hospital uses it with real
patients, close the open product decisions above and complete the production
checklist (real environment secrets, TLS/cookie flags, backups/restore test,
retention/consent policy, incident process, staff training, and any applicable
medical/privacy compliance review). The app is a v1.4 OPD workspace, not a
certified medical device or a compliance package. See
[07-DELIVERY-AND-OPERATIONS.md](07-DELIVERY-AND-OPERATIONS.md) and
[11-RBAC-AND-ROLE-GUIDE.md](11-RBAC-AND-ROLE-GUIDE.md).
