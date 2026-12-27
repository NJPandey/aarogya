import { describe, it, expect } from 'vitest';
import { makeWorld, loginAs, makeDraft, finalizeFor, startConsultFor, receptionOverview } from './helpers';
import { addDays } from '../src/database/db';

describe('diagnostics loop', () => {
  it('exposes ordered tests to lab, enforces transitions, and releases a result to the doctor', async () => {
    const { app } = await makeWorld();
    const doctor = await loginAs(app, 'doctor');
    const lab = await loginAs(app, 'lab');
    const { visit } = await finalizeFor(doctor, 'Sunita Verma', makeDraft());

    const worklist = await lab.get('/api/lab/orders');
    expect(worklist.status).toBe(200);
    const order = worklist.body.items.find(
      (o: any) => o.visitId === visit.id && o.testName === 'HbA1c',
    );
    expect(order).toBeTruthy();
    expect(order.status).toBe('ordered');
    expect(order.patient.fullName).toBe('Sunita Verma');
    expect(order.patient.phone).toBeTruthy();
    expect(order.doctorName).toBe('Dr. Ananya Sharma');
    expect(order.appointment.tokenNo).toBeGreaterThan(0);
    expect(order.resultValue).toBeNull();

    const skip = await lab
      .patch(`/api/lab/orders/${order.id}`)
      .send({ action: 'complete', resultValue: '5.8', resultFlag: 'normal' });
    expect(skip.status).toBe(409);
    expect(skip.body.error.code).toBe('INVALID_TRANSITION');

    const collect = await lab.patch(`/api/lab/orders/${order.id}`).send({ action: 'collect' });
    expect(collect.status, JSON.stringify(collect.body)).toBe(200);
    expect(collect.body.order.status).toBe('sample_collected');
    expect(collect.body.order.sampleCollectedAt).toBeTruthy();
    expect(
      (await lab.patch(`/api/lab/orders/${order.id}`).send({ action: 'collect' })).status,
    ).toBe(409);

    const process = await lab.patch(`/api/lab/orders/${order.id}`).send({ action: 'process' });
    expect(process.status).toBe(200);
    expect(process.body.order.status).toBe('processing');

    const missing = await lab.patch(`/api/lab/orders/${order.id}`).send({
      action: 'complete',
      resultValue: '   ',
      resultFlag: 'normal',
    });
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('VALIDATION_ERROR');
    const missingFlag = await lab.patch(`/api/lab/orders/${order.id}`).send({
      action: 'complete',
      resultValue: '5.8',
    });
    expect(missingFlag.status).toBe(400);

    const complete = await lab.patch(`/api/lab/orders/${order.id}`).send({
      action: 'complete',
      resultValue: '7.8',
      resultUnit: '%',
      referenceRange: '4.0–5.6',
      resultFlag: 'high',
      resultNotes: 'Above target; review therapy.',
    });
    expect(complete.status, JSON.stringify(complete.body)).toBe(200);
    expect(complete.body.order.status).toBe('completed');
    expect(complete.body.order.resultValue).toBe('7.8');
    expect(complete.body.order.resultFlag).toBe('high');
    expect(complete.body.order.completedAt).toBeTruthy();

    const locked = await lab.patch(`/api/lab/orders/${order.id}`).send({ action: 'process' });
    expect(locked.status).toBe(409);
    expect(locked.body.error.code).toBe('LOCKED');

    const docVisit = await doctor.get(`/api/visits/${visit.id}`);
    expect(docVisit.status).toBe(200);
    const resultOnVisit = docVisit.body.visit.labOrders.find((o: any) => o.id === order.id);
    expect(resultOnVisit.resultValue).toBe('7.8');
    expect(resultOnVisit.resultFlag).toBe('high');
    expect(resultOnVisit.status).toBe('completed');

    const notes = await doctor.get('/api/notifications');
    const labReady = notes.body.items.find(
      (n: any) =>
        n.link === `/patients/${visit.patient.id}?tab=labs` &&
        /HbA1c/.test(n.title + ' ' + n.body) &&
        /Sunita/.test(n.title + ' ' + n.body),
    );
    expect(labReady).toBeTruthy();
    expect(labReady.kind).toBe('lab');
    expect(labReady.link).toContain('tab=labs');

    const active = await lab.get('/api/lab/orders?status=active');
    expect(active.status).toBe(200);
    expect(active.body.items.every((o: any) => o.status !== 'completed')).toBe(true);
  });

  it('keeps lab and clinical routes apart', async () => {
    const { app } = await makeWorld();
    const doctor = await loginAs(app, 'doctor');
    const lab = await loginAs(app, 'lab');
    const { visit } = await finalizeFor(doctor, 'Sunita Verma', makeDraft());
    const worklist = await lab.get('/api/lab/orders');
    const order = worklist.body.items.find((o: any) => o.visitId === visit.id);

    // Doctor has every operational permission (everything below admin).
    expect((await doctor.patch(`/api/lab/orders/${order.id}`).send({ action: 'collect' })).status).toBe(
      200,
    );
    expect((await lab.post(`/api/visits/${visit.id}/finalize`).send(makeDraft())).status).toBe(403);
    expect((await lab.put(`/api/visits/${visit.id}`).send(makeDraft())).status).toBe(403);
    // Lab technicians may see patient details + prescribed tests.
    expect((await lab.get(`/api/patients/${visit.patient.id}`)).status).toBe(200);
  });
});

describe('pharmacy and stock loop', () => {
  it('dispenses a finalized prescription transactionally and deducts inventory', async () => {
    const { app } = await makeWorld();
    const doctor = await loginAs(app, 'doctor');
    const pharmacist = await loginAs(app, 'pharmacist');
    const admin = await loginAs(app, 'admin');
    const { visit } = await finalizeFor(doctor, 'Sunita Verma', makeDraft());

    const rxList = await pharmacist.get('/api/pharmacy/prescriptions');
    expect(rxList.status).toBe(200);
    const rx = rxList.body.items.find((r: any) => r.visitId === visit.id);
    expect(rx).toBeTruthy();
    expect(rx.status).toBe('pending');
    expect(rx.patient.fullName).toBe('Sunita Verma');
    expect(rx.doctorName).toBe('Dr. Ananya Sharma');
    expect(rx.diagnoses[0].code).toBe('E11.9');
    expect(rx.items[0].drugName).toBe('Metformin');
    expect(rx.items[0].stock).toBeGreaterThanOrEqual(60);
    expect(rx.items[0].sufficient).toBe(true);

    const invBefore = await pharmacist.get('/api/pharmacy/inventory');
    const stockBefore = invBefore.body.items.find(
      (m: any) => m.name === 'Metformin' && m.strength === '500 mg',
    ).stockQty;

    const disp = await pharmacist
      .post(`/api/pharmacy/prescriptions/${visit.id}/dispense`)
      .send({ notes: 'Counselled on after-food dosing.' });
    expect(disp.status, JSON.stringify(disp.body)).toBe(200);
    expect(disp.body.ok).toBe(true);
    expect(disp.body.dispensedAt).toBeTruthy();

    const invAfter = await pharmacist.get('/api/pharmacy/inventory');
    const after = invAfter.body.items.find(
      (m: any) => m.name === 'Metformin' && m.strength === '500 mg',
    ).stockQty;
    expect(after).toBe(stockBefore - 60);

    const rxAfter = await pharmacist.get('/api/pharmacy/prescriptions');
    const dispensed = rxAfter.body.items.find((r: any) => r.visitId === visit.id);
    expect(dispensed.status).toBe('dispensed');
    expect(dispensed.dispensedAt).toBeTruthy();

    const again = await pharmacist.post(`/api/pharmacy/prescriptions/${visit.id}/dispense`).send({});
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_DISPENSED');

    const audit = await admin.get('/api/admin/audit?limit=200');
    expect(
      audit.body.items.some(
        (a: any) =>
          a.action === 'pharmacy.dispensed' &&
          a.entityId === visit.id &&
          a.metadata.itemCount === 1,
      ),
    ).toBe(true);
  });

  it('blocks a stock-short prescription atomically, supports restock, then dispenses', async () => {
    const { app } = await makeWorld();
    const doctor = await loginAs(app, 'doctor');
    const pharmacist = await loginAs(app, 'pharmacist');
    const admin = await loginAs(app, 'admin');
    const payload = makeDraft({
      diagnoses: [{ code: 'J02.9', name: 'Acute pharyngitis, unspecified', type: 'primary', notes: '' }],
      medicines: [
        {
          drugName: 'Azithromycin',
          strength: '500 mg',
          form: 'Tablet',
          dose: '1 tablet',
          frequency: 'Once daily',
          timing: 'After food',
          durationDays: 3,
          quantity: 30,
          instructions: '',
        },
      ],
      labOrders: [],
    });
    const { visit } = await finalizeFor(doctor, 'Sunita Verma', payload);
    const inv = await pharmacist.get('/api/pharmacy/inventory');
    const low = inv.body.items.find(
      (m: any) => m.name === 'Azithromycin' && m.strength === '500 mg',
    );
    expect(low.lowStock).toBe(true);
    const initialStock = low.stockQty;
    expect(initialStock).toBeLessThan(30);

    const blocked = await pharmacist
      .post(`/api/pharmacy/prescriptions/${visit.id}/dispense`)
      .send({});
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('INSUFFICIENT_STOCK');
    expect(blocked.body.error.details.shortages[0]).toMatchObject({
      drugName: 'Azithromycin',
      needed: 30,
      available: initialStock,
    });
    const invAfterBlock = await pharmacist.get('/api/pharmacy/inventory');
    expect(
      invAfterBlock.body.items.find((m: any) => m.id === low.id).stockQty,
    ).toBe(initialStock);
    const rxBlocked = await pharmacist.get('/api/pharmacy/prescriptions');
    expect(rxBlocked.body.items.find((r: any) => r.visitId === visit.id).status).toBe('pending');

    const restock = await pharmacist
      .post(`/api/pharmacy/inventory/${low.id}/restock`)
      .send({ quantity: 30 });
    expect(restock.status).toBe(200);
    expect(restock.body.item.stockQty).toBe(initialStock + 30);
    expect(restock.body.item.lowStock).toBe(false);

    const invalidRestock = await pharmacist
      .post(`/api/pharmacy/inventory/${low.id}/restock`)
      .send({ quantity: 0 });
    expect(invalidRestock.status).toBe(400);

    const disp = await pharmacist
      .post(`/api/pharmacy/prescriptions/${visit.id}/dispense`)
      .send({});
    expect(disp.status).toBe(200);
    const invFinal = await pharmacist.get('/api/pharmacy/inventory');
    expect(invFinal.body.items.find((m: any) => m.id === low.id).stockQty).toBe(
      initialStock + 30 - 30,
    );

    const audit = await admin.get('/api/admin/audit?limit=200');
    expect(audit.body.items.some((a: any) => a.action === 'inventory.restocked')).toBe(true);
  });

  it('dispenses custom untracked medicines without inventing stock, and guards inventory roles', async () => {
    const { app } = await makeWorld();
    const doctor = await loginAs(app, 'doctor');
    const pharmacist = await loginAs(app, 'pharmacist');
    const payload = makeDraft({
      medicines: [
        {
          drugName: 'NutriCare Iron Syrup',
          strength: '200 ml',
          form: 'Syrup',
          dose: '5 ml',
          frequency: 'Twice daily',
          timing: 'After food',
          durationDays: 10,
          quantity: 1,
          instructions: 'Shake well before use.',
        },
      ],
      labOrders: [],
    });
    const { visit } = await finalizeFor(doctor, 'Sunita Verma', payload);
    const rxs = await pharmacist.get('/api/pharmacy/prescriptions');
    const rx = rxs.body.items.find((r: any) => r.visitId === visit.id);
    expect(rx.items[0].tracked).toBe(false);
    expect(rx.items[0].stock).toBeNull();
    const disp = await pharmacist
      .post(`/api/pharmacy/prescriptions/${visit.id}/dispense`)
      .send({});
    expect(disp.status).toBe(200);

    expect((await doctor.get('/api/pharmacy/inventory')).status).toBe(200);
    const inv = await pharmacist.get('/api/pharmacy/inventory');
    expect(inv.body.items.length).toBeGreaterThanOrEqual(12);
    expect(inv.body.items.every((m: any) => typeof m.lowStock === 'boolean')).toBe(true);
    const search = await pharmacist.get('/api/pharmacy/inventory?q=metformin');
    expect(search.body.items.every((m: any) => /metformin/i.test(m.name))).toBe(true);
  });
});

describe('nurse day-care loop', () => {
  it('shows the doctor plan, records vitals and observations, and locks a completed session', async () => {
    const { app, today } = await makeWorld();
    const doctor = await loginAs(app, 'doctor');
    const nurse = await loginAs(app, 'nurse');

    const before = await nurse.get('/api/nurse/daycare');
    expect(before.status).toBe(200);
    expect(before.body.date).toBe(today);
    const devendra = before.body.items.find((s: any) => s.patient.fullName === 'Devendra Singh');
    expect(devendra).toBeTruthy();
    expect(devendra.status).toBe('scheduled');
    expect(devendra.plannedProcedure).toMatch(/dressing/i);
    expect(devendra.doctor.fullName).toBe('Dr. Ananya Sharma');
    expect(devendra.clinical ?? null).toBeNull();

    const { visit } = await startConsultFor(doctor, 'Devendra Singh');
    const payload = makeDraft({
      chiefComplaint: 'Routine diabetic foot dressing',
      diagnoses: [
        {
          code: 'E11.5',
          name: 'Type 2 diabetes mellitus with foot ulcer',
          type: 'primary',
          notes: 'Superficial ulcer, no signs of infection.',
        },
      ],
      medicines: [
        {
          drugName: 'Metformin',
          strength: '500 mg',
          form: 'Tablet',
          dose: '1 tablet',
          frequency: 'Twice daily',
          timing: 'After food',
          durationDays: 30,
          quantity: 60,
          instructions: '',
        },
      ],
      labOrders: [],
      planItems: [{ category: 'advice', text: 'Daily saline dressing; offload the foot.' }],
    });
    const fin = await doctor.post(`/api/visits/${visit.id}/finalize`).send(payload);
    expect(fin.status).toBe(200);

    const nurseNotes = await nurse.get('/api/notifications');
    const careNote = nurseNotes.body.items.find(
      (n: any) => n.kind === 'care' && /Devendra/.test(n.title) && n.link === '/nurse',
    );
    expect(careNote).toBeTruthy();

    const after = await nurse.get('/api/nurse/daycare');
    const session = after.body.items.find((s: any) => s.id === devendra.id);
    expect(session.clinical).toBeTruthy();
    expect(session.clinical.finalized).toBe(true);
    expect(session.clinical.diagnoses[0].code).toBe('E11.5');
    expect(session.clinical.medicines[0].drugName).toBe('Metformin');
    expect(session.clinical.planItems[0].category).toBe('advice');

    const obs = await nurse.patch(`/api/nurse/daycare/${devendra.id}`).send({
      bpSystolic: 138,
      bpDiastolic: 86,
      pulse: 78,
      temperatureC: 36.8,
      spo2: 98,
      weightKg: 72,
      notes: 'Dressing changed; foot looks clean. No dizziness.',
    });
    expect(obs.status, JSON.stringify(obs.body)).toBe(200);
    expect(obs.body.session.vitals.bpSystolic).toBe(138);
    expect(obs.body.session.vitals.temperatureC).toBe(36.8);
    expect(obs.body.session.notes).toContain('Dressing changed');
    expect(obs.body.session.recordedAt).toBeTruthy();
    expect(obs.body.session.status).toBe('scheduled');

    const start = await nurse.patch(`/api/nurse/daycare/${devendra.id}`).send({
      status: 'in_progress',
    });
    expect(start.status).toBe(200);
    expect(start.body.session.status).toBe('in_progress');
    expect(start.body.session.startedAt).toBeTruthy();
    expect(
      (
        await nurse.patch(`/api/nurse/daycare/${devendra.id}`).send({ status: 'in_progress' })
      ).status,
    ).toBe(409);

    const complete = await nurse.patch(`/api/nurse/daycare/${devendra.id}`).send({
      status: 'completed',
    });
    expect(complete.status).toBe(200);
    expect(complete.body.session.status).toBe('completed');
    expect(complete.body.session.completedAt).toBeTruthy();

    const locked = await nurse.patch(`/api/nurse/daycare/${devendra.id}`).send({
      notes: 'Late edit attempt',
    });
    expect(locked.status).toBe(409);
    expect(locked.body.error.code).toBe('SESSION_LOCKED');

    const self = await startConsultFor(doctor, 'Sunita Verma');
    const finDraft = await doctor.post(`/api/visits/${self.visit.id}/finalize`).send(makeDraft());
    expect(finDraft.status).toBe(200);
    // Observations still belong to day care only; nurse cannot edit the doctor's record.
    expect((await nurse.put(`/api/visits/${self.visit.id}`).send(makeDraft())).status).toBe(403);
  });

  it('rejects skipping from scheduled to completed and hides cancelled day-care sessions', async () => {
    const { app, today } = await makeWorld();
    const reception = await loginAs(app, 'receptionist');
    const nurse = await loginAs(app, 'nurse');
    const ov = await receptionOverview(reception);
    const dr = ov.doctors.find((d: any) => /Ananya/.test(d.fullName));
    const patient = ov.appointments.find((a: any) => a.patient.fullName === 'Arjun Patel').patient;
    const tomorrow = addDays(today, 1);
    const date = addDays(tomorrow, 1);
    const appt = await reception.post('/api/appointments').send({
      patientId: patient.id,
      doctorId: dr.id,
      date,
      slot: '09:00',
      type: 'daycare',
      reason: 'Observation after nebulisation',
    });
    expect(appt.status).toBe(201);

    const floor = await nurse.get(`/api/nurse/daycare?date=${date}`);
    expect(floor.status).toBe(200);
    const session = floor.body.items.find(
      (s: any) => s.appointmentId === appt.body.appointment.id,
    );
    expect(session.status).toBe('scheduled');

    const skip = await nurse.patch(`/api/nurse/daycare/${session.id}`).send({
      status: 'completed',
    });
    expect(skip.status).toBe(409);
    expect(skip.body.error.code).toBe('INVALID_TRANSITION');
    expect(
      (
        await nurse
          .patch(`/api/nurse/daycare/${session.id}`)
          .send({ temperatureC: 20 })
      ).status,
    ).toBe(400);

    const cancel = await reception
      .post(`/api/appointments/${appt.body.appointment.id}/cancel`)
      .send({});
    expect(cancel.status).toBe(200);
    const after = await nurse.get(`/api/nurse/daycare?date=${date}`);
    expect(after.body.items.some((s: any) => s.id === session.id)).toBe(false);
    expect((await reception.get('/api/nurse/daycare')).status).toBe(403);
    expect((await nurse.post('/api/appointments').send({})).status).toBe(403);
  });
});
