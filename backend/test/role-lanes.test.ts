import { describe, expect, it } from 'vitest';
import { makeWorld, loginAs, loginWith, DEMO_PASSWORD } from './helpers';

describe('reception intake vitals', () => {
  it('records and updates initial vitals instantly with sugar, BMI and doctor notification', async () => {
    const { app, today } = await makeWorld();
    const reception = await loginAs(app, 'receptionist');
    const doctor = await loginAs(app, 'doctor');
    const patient = await loginWith(app, 'sunita@aarogya.health', DEMO_PASSWORD);
    const pharmacist = await loginAs(app, 'pharmacist');

    const initial = await reception.get(`/api/intake?date=${today}`);
    expect(initial.status).toBe(200);
    expect(initial.body.items.some((item: any) => item.appointmentId === 'apt-today-1' && item.bloodSugarMgDl === 142)).toBe(
      true,
    );
    expect(initial.body.items[0].bmi).toBeGreaterThan(0);

    const saved = await reception.put('/api/intake/appointment/apt-today-2').send({
      weightKg: 32,
      heightCm: 125,
      bpSystolic: 112,
      bpDiastolic: 70,
      pulse: 88,
      temperatureC: 36.9,
      spo2: 99,
      bloodSugarMgDl: 96,
      notes: 'Warm, alert child.',
    });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body.record).toMatchObject({
      appointmentId: 'apt-today-2',
      patientName: 'Arjun Patel',
      weightKg: 32,
      bpSystolic: 112,
      spo2: 99,
      bloodSugarMgDl: 96,
      recordedByName: 'Pooja Sahu',
    });
    expect(saved.body.record.bmi).toBe(20.5);

    const update = await reception.put('/api/intake/appointment/apt-today-2').send({
      weightKg: 32,
      heightCm: 125,
      bpSystolic: 112,
      bpDiastolic: 70,
      pulse: 86,
      temperatureC: 36.9,
      spo2: 99,
      bloodSugarMgDl: 96,
      notes: 'Recheck pulse after rest.',
    });
    expect(update.status).toBe(200);
    expect(update.body.record.id).toBe(saved.body.record.id);
    expect(update.body.record.pulse).toBe(86);
    expect(update.body.record.id).toBeTruthy();

    const notes = await doctor.get('/api/notifications?limit=100');
    expect(notes.body.items.some((item: any) => item.title === 'Pre-consult vitals ready')).toBe(true);
    expect((await patient.get('/api/intake?date=' + today)).status).toBe(403);
    expect((await doctor.put('/api/intake/appointment/apt-today-2').send({ pulse: 80 })).status).toBe(200);
    expect((await pharmacist.put('/api/intake/appointment/apt-today-2').send({ pulse: 80 })).status).toBe(403);

    const invalidPair = await reception.put('/api/intake/appointment/apt-today-2').send({ bpSystolic: 120 });
    expect(invalidPair.status).toBe(400);
    expect(invalidPair.body.error.code).toBe('VALIDATION_ERROR');
    const empty = await reception.put('/api/intake/appointment/apt-today-2').send({});
    expect(empty.status).toBe(400);
    const completed = await reception.put('/api/intake/appointment/apt-today-4').send({ pulse: 70 });
    expect(completed.status).toBe(409);
  });
});

describe('payment receipts', () => {
  it('lists seeded patient receipts and lets front-desk roles issue a new numbered receipt', async () => {
    const { app } = await makeWorld();
    const reception = await loginAs(app, 'receptionist');
    const doctor = await loginAs(app, 'doctor');
    const pharmacist = await loginAs(app, 'pharmacist');
    const patient = await loginWith(app, 'sunita@aarogya.health', DEMO_PASSWORD);

    const seed = await reception.get('/api/billing/receipts?patientId=pat-01');
    expect(seed.status).toBe(200);
    expect(seed.body.items.length).toBe(3);
    expect(seed.body.totalAmountInr).toBe(1330);
    expect(seed.body.items.every((item: any) => item.patientId === 'pat-01' && item.receiptNo)).toBe(true);

    const created = await reception.post('/api/billing/receipts').send({
      patientId: 'pat-02',
      amountInr: 550,
      category: 'consultation',
      method: 'upi',
      notes: 'Paediatric OPD consultation',
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect(created.body.receipt).toMatchObject({
      receiptNo: 'R-00004',
      patientId: 'pat-02',
      amountInr: 550,
      category: 'consultation',
      method: 'upi',
      issuedByName: 'Pooja Sahu',
    });
    expect((await reception.get(`/api/billing/receipts/${created.body.receipt.id}`)).status).toBe(200);
    expect((await doctor.get('/api/billing/receipts')).status).toBe(200);
    expect((await pharmacist.get('/api/billing/receipts')).status).toBe(403);
    expect((await patient.get('/api/billing/receipts')).status).toBe(403);

    expect(
      (await reception.post('/api/billing/receipts').send({ patientId: 'pat-02', amountInr: 0, category: 'other', method: 'cash' })).status,
    ).toBe(400);
    expect(
      (await reception.post('/api/billing/receipts').send({ patientId: 'pat-02', amountInr: 10, category: 'unknown', method: 'cash' })).status,
    ).toBe(400);
  });
});

describe('patient portal', () => {
  it('lets the seeded patient sign in and read only own finalized prescriptions, released labs and receipts', async () => {
    const { app, db } = await makeWorld();
    const patient = await loginWith(app, 'sunita@aarogya.health', DEMO_PASSWORD);
    const me = await patient.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.role).toBe('patient');
    expect(me.body.user.patientId).toBe('pat-01');
    expect(me.body.user.permissions).toEqual(['patient.portal']);
    expect(me.body.user.homePath).toBe('/patient');

    const res = await patient.get('/api/portal/overview');
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.patient.id).toBe('pat-01');
    expect(res.body.patient.fullName).toBe('Sunita Verma');
    expect(res.body.prescriptions.length).toBeGreaterThan(0);
    expect(res.body.prescriptions.every((visit: any) => visit.status === 'finalized' && visit.patientId === 'pat-01')).toBe(true);
    expect(res.body.labReports.length).toBeGreaterThan(0);
    expect(res.body.labReports.every((lab: any) => lab.status === 'completed' && lab.patient.id === 'pat-01')).toBe(true);
    expect(res.body.receipts.length).toBe(3);
    expect(res.body.receipts.every((receipt: any) => receipt.patientId === 'pat-01')).toBe(true);

    for (const path of ['/api/patients', '/api/billing/receipts', '/api/lab/orders', '/api/access/users', '/api/doctor/overview']) {
      expect((await patient.get(path)).status).toBe(403);
    }
    const adminAgent = await loginAs(app, 'admin');
    expect((await adminAgent.get('/api/portal/overview')).status).toBe(403);
    // A second patient portal account must never receive the first patient's rows.
    db.prepare(
      `INSERT INTO users (id, clinic_id, full_name, email, password_hash, role, is_active, created_at, patient_id)
       SELECT 'usr-portal-two', clinic_id, 'Arjun Portal', 'arjun.portal@aarogya.health', password_hash, 'patient', 1, created_at, 'pat-02'
       FROM users WHERE email = 'sunita@aarogya.health'`,
    ).run();
    const second = await loginWith(app, 'arjun.portal@aarogya.health', DEMO_PASSWORD);
    const secondOverview = await second.get('/api/portal/overview');
    expect(secondOverview.status).toBe(200);
    expect(secondOverview.body.patient.id).toBe('pat-02');
    expect(secondOverview.body.prescriptions.every((visit: any) => visit.patientId === 'pat-02')).toBe(true);
    expect(secondOverview.body.receipts).toEqual([]);
  });
});
