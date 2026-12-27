import { describe, it, expect } from 'vitest';
import { makeWorld, loginAs, loginWith, DEMO_PASSWORD, makeDraft, startConsultFor, doctorOverview } from './helpers';
import { addDays } from '../src/database/db';

describe('doctor overview and consultation lifecycle', () => {
  it('serves the doctor today view with queue, flags, results and follow-ups', async () => {
    const { app, today } = await makeWorld();
    const doctor = await loginAs(app, 'doctor');
    const ov = await doctorOverview(doctor);
    expect(ov.date).toBe(today);
    expect(ov.stats.total).toBeGreaterThanOrEqual(7);
    expect(ov.stats.checkedIn).toBeGreaterThanOrEqual(2);
    expect(Array.isArray(ov.queue)).toBe(true);
    expect(Array.isArray(ov.resultsReady)).toBe(true);
    expect(Array.isArray(ov.followUps)).toBe(true);
    expect(Array.isArray(ov.recentPatients)).toBe(true);
    const tokens = ov.queue.map((a: any) => a.tokenNo);
    expect(tokens).toEqual([...tokens].sort((a: number, b: number) => a - b));
    const sunita = ov.queue.find(
      (a: any) => a.patient.fullName === 'Sunita Verma' && a.status === 'checked_in',
    );
    expect(sunita).toBeTruthy();
    expect(sunita.patient.age).toBeGreaterThan(40);
    expect(sunita.patient.allergies.some((a: any) => /penicillin/i.test(a.allergen))).toBe(true);
    expect(sunita.patient.conditions.some((c: any) => /diabetes/i.test(c.name))).toBe(true);
    expect(ov.resultsReady.length).toBeGreaterThanOrEqual(1);
    expect(ov.resultsReady[0]).toHaveProperty('flag');
    // Every seeded result-ready item must have a released result, not just an order.
    expect(ov.resultsReady.every((r: any) => typeof r.testName === 'string')).toBe(true);
  });

  it('starts a consultation idempotently, updates status, and enforces assignment/state', async () => {
    const { app } = await makeWorld();
    const doctor = await loginAs(app, 'doctor');
    const { appointment, visit } = await startConsultFor(doctor, 'Sunita Verma');
    expect(visit.status).toBe('draft');
    expect(visit.id).toBeTruthy();
    expect(visit.appointmentId).toBe(appointment.id);
    expect(visit.patient.fullName).toBe('Sunita Verma');
    expect(visit.patient.allergies.some((a: any) => /penicillin/i.test(a.allergen))).toBe(true);
    expect(visit.previousVisit).toBeTruthy();
    expect(visit.previousVisit.id).not.toBe(visit.id);
    expect(visit.previousVisit.diagnoses.length).toBeGreaterThan(0);
    expect(visit.previousVisit.medicines.length).toBeGreaterThan(0);
    expect(visit.appointment.status).toBe('in_consult');
    expect(visit.clinic.name).toContain('Aarogya');
    expect(visit.doctor.fullName).toBe('Dr. Ananya Sharma');

    const again = await doctor.post(`/api/appointments/${appointment.id}/start-consult`).send({});
    expect(again.status).toBe(200);
    expect(again.body.visit.id).toBe(visit.id);

    const ov = await doctorOverview(doctor);
    const queueItem = ov.queue.find((a: any) => a.id === appointment.id);
    expect(queueItem.status).toBe('in_consult');
    expect(queueItem.visitId).toBe(visit.id);

    const booked = ov.queue.find((a: any) => a.status === 'booked');
    expect(booked).toBeTruthy();
    const invalid = await doctor.post(`/api/appointments/${booked.id}/start-consult`).send({});
    expect(invalid.status).toBe(409);
    expect(invalid.body.error.code).toBe('INVALID_STATE');

    const arjun = ov.queue.find(
      (a: any) => a.patient.fullName === 'Arjun Patel' && a.status === 'checked_in',
    );
    const rohan = await loginWith(app, 'rohan@aarogya.health', DEMO_PASSWORD);
    expect((await rohan.post(`/api/appointments/${arjun.id}/start-consult`).send({})).status).toBe(
      403,
    );
  });

  it('saves complete and in-progress drafts, computes BMI, and rejects invalid values', async () => {
    const { app, today } = await makeWorld();
    const doctor = await loginAs(app, 'doctor');
    const { visit } = await startConsultFor(doctor, 'Sunita Verma');
    const payload = makeDraft();

    const saved = await doctor.put(`/api/visits/${visit.id}`).send(payload);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body.savedAt).toBeTruthy();
    const savedVisit = saved.body.visit;
    expect(savedVisit.chiefComplaint).toBe(payload.chiefComplaint);
    expect(savedVisit.vitals.bpSystolic).toBe(132);
    expect(savedVisit.vitals.bmi).toBeCloseTo(26.4, 1);
    expect(savedVisit.diagnoses[0].code).toBe('E11.9');
    expect(savedVisit.diagnoses[0].type).toBe('primary');
    expect(savedVisit.medicines[0].drugName).toBe('Metformin');
    expect(savedVisit.medicines[0].quantity).toBe(60);
    expect(savedVisit.labOrders[0].testName).toBe('HbA1c');
    expect(savedVisit.labOrders[0].status).toBe('ordered');
    expect(savedVisit.planItems.length).toBe(2);
    expect(savedVisit.followUpDate).toBe(payload.followUpDate);

    const reload = await doctor.get(`/api/visits/${visit.id}`);
    expect(reload.status).toBe(200);
    expect(reload.body.visit.chiefComplaint).toBe(payload.chiefComplaint);
    expect(reload.body.visit.medicines[0].drugName).toBe('Metformin');
    expect(reload.body.visit.diagnoses[0].name).toBe(payload.diagnoses[0].name);
    expect(reload.body.visit.previousVisit).toBeTruthy();

    // A draft may be partial; clinicians can save after the first section only.
    const partial = await doctor.put(`/api/visits/${visit.id}`).send({
      ...payload,
      chiefComplaint: '',
      diagnoses: [],
      medicines: [],
      labOrders: [],
      planItems: [],
    });
    expect(partial.status).toBe(200);
    expect(partial.body.visit.diagnoses).toEqual([]);

    const cases: Array<[string, Record<string, any>]> = [
      [
        'duplicate diagnosis code',
        { ...payload, diagnoses: [payload.diagnoses[0], { ...payload.diagnoses[0], name: 'Dup' }] },
      ],
      [
        'duplicate lab test',
        { ...payload, labOrders: [payload.labOrders[0], { ...payload.labOrders[0], testName: 'hba1c' }] },
      ],
      ['out-of-range vitals', { ...payload, vitals: { ...payload.vitals, spo2: 12 } }],
      ['follow-up before visit', { ...payload, followUpDate: addDays(today, -2) }],
      ['zero quantity', { ...payload, medicines: [{ ...payload.medicines[0], quantity: 0 }] }],
      ['bad severity', { ...payload, severity: 11 }],
    ];
    for (const [label, body] of cases) {
      const res = await doctor.put(`/api/visits/${visit.id}`).send(body);
      expect(res.status, label).toBe(400);
      expect(res.body.error.code, label).toBe('VALIDATION_ERROR');
    }

    // A failed save never wipes the last good draft.
    const afterInvalid = await doctor.get(`/api/visits/${visit.id}`);
    expect(afterInvalid.body.visit.chiefComplaint).toBe('');
    expect(afterInvalid.body.visit.diagnoses).toEqual([]);

    // Clicking "Add medicine" creates an empty row and entering systolic before
    // diastolic is a normal mid-typing state. Autosave must keep both rather
    // than flashing "Couldn't save"; finalize still rejects them (next test).
    const inProgress = await doctor.put(`/api/visits/${visit.id}`).send({
      ...payload,
      chiefComplaint: '',
      diagnoses: [],
      labOrders: [],
      planItems: [],
      vitals: { ...payload.vitals, bpDiastolic: null },
      medicines: [
        { ...payload.medicines[0], drugName: '', strength: '', dose: '', frequency: '' },
      ],
    });
    expect(inProgress.status, JSON.stringify(inProgress.body)).toBe(200);
    expect(inProgress.body.visit.vitals.bpSystolic).toBe(132);
    expect(inProgress.body.visit.vitals.bpDiastolic).toBeNull();
    expect(inProgress.body.visit.medicines[0]).toMatchObject({
      drugName: '',
      strength: '',
      dose: '',
      frequency: '',
    });
  });

  it('finalizes atomically, fans out handoffs, completes the appointment and locks the record', async () => {
    const { app } = await makeWorld();
    const doctor = await loginAs(app, 'doctor');
    const admin = await loginAs(app, 'admin');
    const lab = await loginAs(app, 'lab');
    const pharmacist = await loginAs(app, 'pharmacist');
    const nurse = await loginAs(app, 'nurse');
    const { appointment, visit } = await startConsultFor(doctor, 'Sunita Verma');

    const incomplete = await doctor
      .post(`/api/visits/${visit.id}/finalize`)
      .send(makeDraft({ diagnoses: [] }));
    expect(incomplete.status).toBe(400);
    expect(incomplete.body.error.code).toBe('VALIDATION_ERROR');
    expect((await doctor.get(`/api/visits/${visit.id}`)).body.visit.status).toBe('draft');

    const invalidBase = makeDraft();
    const incompleteVitals = await doctor
      .post(`/api/visits/${visit.id}/finalize`)
      .send({ ...invalidBase, vitals: { ...invalidBase.vitals, bpDiastolic: null } });
    expect(incompleteVitals.status).toBe(400);
    expect(incompleteVitals.body.error.code).toBe('VALIDATION_ERROR');

    const incompleteMedicine = await doctor
      .post(`/api/visits/${visit.id}/finalize`)
      .send({ ...invalidBase, medicines: [{ ...invalidBase.medicines[0], dose: '' }] });
    expect(incompleteMedicine.status).toBe(400);
    expect(incompleteMedicine.body.error.code).toBe('VALIDATION_ERROR');
    expect((await doctor.get(`/api/visits/${visit.id}`)).body.visit.status).toBe('draft');

    const payload = makeDraft();
    const finalized = await doctor.post(`/api/visits/${visit.id}/finalize`).send(payload);
    expect(finalized.status, JSON.stringify(finalized.body)).toBe(200);
    const fv = finalized.body.visit;
    expect(fv.status).toBe('finalized');
    expect(fv.finalizedAt).toBeTruthy();
    expect(fv.finalizedBy).toBeTruthy();
    expect(fv.diagnoses[0].code).toBe('E11.9');
    expect(fv.medicines[0].quantity).toBe(60);
    expect(fv.labOrders[0].status).toBe('ordered');

    const lock = await doctor.put(`/api/visits/${visit.id}`).send(payload);
    expect(lock.status).toBe(409);
    expect(lock.body.error.code).toBe('VISIT_LOCKED');
    const twice = await doctor.post(`/api/visits/${visit.id}/finalize`).send(payload);
    expect(twice.status).toBe(409);

    const ov = await doctorOverview(doctor);
    expect(ov.queue.find((a: any) => a.id === appointment.id).status).toBe('completed');
    expect(ov.stats.completed).toBeGreaterThanOrEqual(2);
    expect(ov.stats.inConsult).toBe(0);
    expect(ov.stats.checkedIn).toBeGreaterThanOrEqual(1);

    const labOrders = await lab.get('/api/lab/orders');
    expect(labOrders.status).toBe(200);
    const hba1c = labOrders.body.items.find(
      (o: any) => o.visitId === visit.id && o.testName === 'HbA1c',
    );
    expect(hba1c).toBeTruthy();
    expect(hba1c.status).toBe('ordered');
    expect(hba1c.priority).toBe('routine');

    const rxs = await pharmacist.get('/api/pharmacy/prescriptions');
    expect(rxs.status).toBe(200);
    const rx = rxs.body.items.find((r: any) => r.visitId === visit.id);
    expect(rx).toBeTruthy();
    expect(rx.status).toBe('pending');
    expect(rx.diagnoses[0].name).toContain('diabetes');
    expect(rx.items[0].drugName).toBe('Metformin');
    expect(rx.items[0].tracked).toBe(true);
    expect(rx.items[0].sufficient).toBe(true);

    const labNotes = await lab.get('/api/notifications');
    const pharmNotes = await pharmacist.get('/api/notifications');
    expect(labNotes.body.items.some((n: any) => n.link === '/lab' && /Sunita/.test(n.title))).toBe(
      true,
    );
    expect(
      pharmNotes.body.items.some((n: any) => n.link === '/pharmacy' && /Sunita/.test(n.title)),
    ).toBe(true);
    // Nurse has no handoff for a non-daycare visit.
    const nurseNotes = await nurse.get('/api/notifications');
    expect(nurseNotes.body.items.some((n: any) => /Sunita/.test(n.title))).toBe(false);

    const audit = await admin.get('/api/admin/audit?limit=200');
    expect(audit.body.items.some((a: any) => a.action === 'visit.finalized' && a.entityId === visit.id)).toBe(
      true,
    );
    const finalAudit = audit.body.items.find(
      (a: any) => a.action === 'visit.finalized' && a.entityId === visit.id,
    );
    expect(finalAudit.metadata.medicines).toBe(1);
    expect(finalAudit.metadata).not.toHaveProperty('chiefComplaint');
  });

  it('projects finalized prescriptions to nurse/pharmacist but not to other roles or drafts', async () => {
    const { app } = await makeWorld();
    const doctor = await loginAs(app, 'doctor');
    const nurse = await loginAs(app, 'nurse');
    const pharmacist = await loginAs(app, 'pharmacist');
    const lab = await loginAs(app, 'lab');
    const reception = await loginAs(app, 'receptionist');
    const admin = await loginAs(app, 'admin');
    const { visit } = await startConsultFor(doctor, 'Sunita Verma');

    // Drafts are visible to the owning doctor, admin wildcard and other doctors
    // (via visits.write); everyone without draft access is denied.
    const assistant = await loginAs(app, 'assistant');
    for (const agent of [nurse, pharmacist, lab, reception, assistant]) {
      expect((await agent.get(`/api/visits/${visit.id}`)).status).toBe(403);
    }
    expect((await admin.get(`/api/visits/${visit.id}`)).status).toBe(200);
    // Another doctor in the clinic can read the record for continuity.
    const rohan = await loginWith(app, 'rohan@aarogya.health', DEMO_PASSWORD);
    expect((await rohan.get(`/api/visits/${visit.id}`)).status).toBe(200);
    // Only the owning doctor may edit/finalize it.
    expect((await rohan.put(`/api/visits/${visit.id}`).send(makeDraft())).status).toBe(403);
    expect(
      (await rohan.post(`/api/visits/${visit.id}/finalize`).send(makeDraft())).status,
    ).toBe(403);

    const doctorNote = 'Doctor-only clinical reasoning.';
    const draft = makeDraft();
    draft.diagnoses[0].notes = doctorNote;
    const fin = await doctor.post(`/api/visits/${visit.id}/finalize`).send(draft);
    expect(fin.status).toBe(200);

    const nurseRes = await nurse.get(`/api/visits/${visit.id}`);
    expect(nurseRes.status).toBe(200);
    expect(nurseRes.body.visit.medicines[0].drugName).toBe('Metformin');
    expect(nurseRes.body.visit.diagnoses[0].code).toBe('E11.9');
    expect(nurseRes.body.visit.historyNotes).toContain('irregular meal timings');
    expect(nurseRes.body.visit.vitals.bpSystolic).toBe(132);
    expect(nurseRes.body.visit.labOrders.length).toBeGreaterThan(0);
    expect(nurseRes.body.visit.previousVisit).toBeUndefined();

    const phRes = await pharmacist.get(`/api/visits/${visit.id}`);
    expect(phRes.status).toBe(200);
    expect(phRes.body.visit.clinic.name).toContain('Aarogya');
    expect(phRes.body.visit.appointment.tokenNo).toBeGreaterThan(0);
    expect(phRes.body.visit.medicines[0].drugName).toBe('Metformin');
    expect(phRes.body.visit.diagnoses[0]).toMatchObject({ code: 'E11.9', type: 'primary' });
    expect(phRes.body.visit.patient.allergies[0].allergen).toBe('Penicillin');
    // The narrowed prescription view has no clinical narrative, vitals,
    // lab results, diagnosis notes, previous visit or contact extras.
    expect(phRes.body.visit.historyNotes).toBeUndefined();
    expect(phRes.body.visit.examinationNotes).toBeUndefined();
    expect(phRes.body.visit.clinicalNotes).toBeUndefined();
    expect(phRes.body.visit.chiefComplaint).toBeUndefined();
    expect(phRes.body.visit.vitals).toBeUndefined();
    expect(phRes.body.visit.labOrders).toBeUndefined();
    expect(phRes.body.visit.previousVisit).toBeUndefined();
    expect(phRes.body.visit.diagnoses[0].notes).toBeUndefined();
    expect(phRes.body.visit.patient.phone).toBeUndefined();
    expect(phRes.body.visit.patient.dateOfBirth).toBeUndefined();
    expect(phRes.body.visit.patient.address).toBeUndefined();
    expect(phRes.body.visit.patient.emergencyContactPhone).toBeUndefined();
    expect(phRes.body.visit.patient.conditions).toBeUndefined();
    const phText = JSON.stringify(phRes.body);
    expect(phText).not.toContain('Glycaemic control');
    expect(phText).not.toContain('No pedal edema');
    expect(phText).not.toContain('irregular meal timings');
    expect(phText).not.toContain(doctorNote);

    // Clinical readers (doctor/nurse/assistant) still receive the full record.
    const docRes = await doctor.get(`/api/visits/${visit.id}`);
    expect(docRes.status).toBe(200);
    expect(docRes.body.visit.historyNotes).toContain('irregular meal timings');
    expect(docRes.body.visit.vitals.bpSystolic).toBe(132);
    expect(docRes.body.visit.labOrders.length).toBeGreaterThan(0);
    expect(docRes.body.visit.diagnoses[0].notes).toBe(doctorNote);
    expect(nurseRes.body.visit.diagnoses[0].notes).toBe(doctorNote);
    const assistantRes = await assistant.get(`/api/visits/${visit.id}`);
    expect(assistantRes.status).toBe(200);
    expect(assistantRes.body.visit.examinationNotes).toContain('No pedal edema');
    expect(assistantRes.body.visit.labOrders.length).toBeGreaterThan(0);

    expect((await lab.get(`/api/visits/${visit.id}`)).status).toBe(403);
    expect((await reception.get(`/api/visits/${visit.id}`)).status).toBe(403);
    expect((await admin.get(`/api/visits/${visit.id}`)).status).toBe(200);
    expect((await doctor.get('/api/visits/not-a-visit')).status).toBe(404);
  });
});
