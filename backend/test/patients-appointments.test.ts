import { describe, it, expect } from 'vitest';
import { makeWorld, loginAs, receptionOverview } from './helpers';
import { addDays, todayInClinic } from '../src/database/db';

describe('patients, registration and reception operations', () => {
  it('lists and searches patients with role-projected flags', async () => {
    const { app } = await makeWorld();
    const doctor = await loginAs(app, 'doctor');
    const reception = await loginAs(app, 'receptionist');

    const docList = await doctor.get('/api/patients');
    expect(docList.status).toBe(200);
    expect(docList.body.items.length).toBeGreaterThanOrEqual(16);
    const sunita = docList.body.items.find((p: any) => p.fullName === 'Sunita Verma');
    expect(sunita).toBeTruthy();
    expect(sunita.allergies.some((a: any) => /penicillin/i.test(a.allergen))).toBe(true);
    expect(sunita.conditions.some((c: any) => /diabetes/i.test(c.name))).toBe(true);
    expect(sunita.code).toMatch(/^A1-\d{4}$/);

    const recList = await reception.get('/api/patients');
    expect(recList.status).toBe(200);
    for (const item of recList.body.items) {
      expect(item).not.toHaveProperty('allergies');
      expect(item).not.toHaveProperty('conditions');
    }

    const byName = await doctor.get('/api/patients?q=sunita');
    expect(byName.body.items.some((p: any) => p.id === sunita.id)).toBe(true);
    const byCode = await doctor.get(`/api/patients?q=${encodeURIComponent(sunita.code)}`);
    expect(byCode.body.items.some((p: any) => p.id === sunita.id)).toBe(true);
    const byPhone = await doctor.get(`/api/patients?q=${encodeURIComponent(sunita.phone)}`);
    expect(byPhone.body.items.some((p: any) => p.id === sunita.id)).toBe(true);
  });

  it('projects patient 360 differently for clinicians and reception', async () => {
    const { app } = await makeWorld();
    const doctor = await loginAs(app, 'doctor');
    const doctorList = await doctor.get('/api/patients?q=Sunita');
    const patientId = doctorList.body.items[0].id;

    const d = await doctor.get(`/api/patients/${patientId}`);
    expect(d.status).toBe(200);
    expect(d.body.patient.clinicalAccess).toBe(true);
    expect(d.body.patient.allergies.some((a: any) => /penicillin/i.test(a.allergen))).toBe(true);
    expect(d.body.patient.conditions.length).toBeGreaterThan(0);
    expect(Array.isArray(d.body.visits)).toBe(true);
    expect(d.body.visits.length).toBeGreaterThanOrEqual(3);
    const historical = d.body.visits.find((v: any) => v.status === 'finalized');
    expect(historical.diagnoses.length).toBeGreaterThan(0);
    expect(historical.medicines.length).toBeGreaterThan(0);
    expect(Array.isArray(d.body.labs)).toBe(true);
    expect(Array.isArray(d.body.appointments)).toBe(true);
    expect(historical.doctorName).toBeTruthy();
  });

  it('never exposes clinical arrays or allergy data to reception', async () => {
    const { app } = await makeWorld();
    const doctor = await loginAs(app, 'doctor');
    const reception = await loginAs(app, 'receptionist');
    const found = await doctor.get('/api/patients?q=Sunita');
    const res = await reception.get(`/api/patients/${found.body.items[0].id}`);
    expect(res.status).toBe(200);
    expect(res.body.patient.clinicalAccess).toBe(false);
    expect(res.body.visits).toBeUndefined();
    expect(res.body.labs).toBeUndefined();
    expect(res.body.daycareSessions).toBeUndefined();
    expect(res.body.patient).not.toHaveProperty('allergies');
    expect(res.body.patient).not.toHaveProperty('conditions');
    expect(JSON.stringify(res.body)).not.toContain('E11.9');
    expect(JSON.stringify(res.body)).not.toContain('Metformin');
    expect(Array.isArray(res.body.appointments)).toBe(true);
  });

  it('keeps the lab lane to demographics + ordered tests, not the clinical chart', async () => {
    const { app } = await makeWorld();
    const lab = await loginAs(app, 'lab');
    const me = await lab.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.permissions).toEqual(['patients.read', 'labs.read', 'labs.manage']);
    expect(me.body.user.permissions).not.toContain('patients.clinical.read');

    const detail = await lab.get('/api/patients/pat-01');
    expect(detail.status).toBe(200);
    expect(detail.body.patient.clinicalAccess).toBe(false);
    expect(detail.body.patient.fullName).toBe('Sunita Verma');
    expect(detail.body.patient).not.toHaveProperty('allergies');
    expect(detail.body.patient).not.toHaveProperty('conditions');
    expect(detail.body.visits).toBeUndefined();
    expect(detail.body.labs).toBeUndefined();
    expect(detail.body.daycareSessions).toBeUndefined();
    expect(detail.body.appointments).toBeUndefined();
    expect(JSON.stringify(detail.body)).not.toContain('E11.9');
    expect(JSON.stringify(detail.body)).not.toContain('Metformin');

    // The lab list is demographics-only as well (no allergy/condition flags).
    const list = await lab.get('/api/patients');
    expect(list.status).toBe(200);
    expect(list.body.items.length).toBeGreaterThanOrEqual(16);
    expect(list.body.items.every((p: any) => !('allergies' in p) && !('conditions' in p))).toBe(true);

    // The worklist still carries the patient details + ordered test the lab needs.
    const orders = await lab.get('/api/lab/orders');
    expect(orders.status).toBe(200);
    expect(orders.body.items.length).toBeGreaterThan(0);
    expect(orders.body.items.every((o: any) => o.testName && o.patient?.fullName && o.patient?.phone)).toBe(true);
  });

  it('registers a patient, computes code/age, catches duplicates and honors force', async () => {
    const { app } = await makeWorld();
    const reception = await loginAs(app, 'receptionist');
    const doctor = await loginAs(app, 'doctor');
    const payload = {
      fullName: 'Asha Test',
      phone: '9876543210',
      gender: 'female',
      dateOfBirth: '1991-05-12',
      bloodGroup: 'O+',
      city: 'Jabalpur',
      address: 'Test address, Jabalpur',
      emergencyContactName: 'Ravi Test',
      emergencyContactPhone: '9876543211',
      allergies: [{ allergen: 'Sulfa drugs', reaction: 'rash', severity: 'moderate' }],
      conditions: [{ name: 'Migraine', sinceYear: 2018, notes: 'Episodic' }],
    };
    const created = await reception.post('/api/patients').send(payload);
    expect(created.status).toBe(201);
    expect(created.body.patient.code).toBe('A1-0017');
    expect(created.body.patient.fullName).toBe('Asha Test');
    expect(created.body.patient.phone).toBe('9876543210');
    expect(created.body.patient.age).toBeGreaterThan(30);

    const search = await reception.get('/api/patients?q=Asha Test');
    expect(search.body.items.some((p: any) => p.id === created.body.patient.id)).toBe(true);

    const doctorDetail = await doctor.get(`/api/patients/${created.body.patient.id}`);
    expect(doctorDetail.body.patient.allergies[0].allergen).toBe('Sulfa drugs');
    expect(doctorDetail.body.patient.conditions[0].name).toBe('Migraine');

    const duplicate = await reception.post('/api/patients').send({
      ...payload,
      fullName: 'Asha Test Two',
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('DUPLICATE_PHONE');
    expect(duplicate.body.error.details.existing[0].id).toBe(created.body.patient.id);

    const forced = await reception.post('/api/patients').send({
      ...payload,
      fullName: 'Asha Test Two',
      force: true,
    });
    expect(forced.status).toBe(201);
    expect(forced.body.patient.code).toBe('A1-0018');

    const badPhone = await reception.post('/api/patients').send({
      ...payload,
      fullName: 'Bad Phone',
      phone: '12345',
      force: true,
    });
    expect(badPhone.status).toBe(400);
    expect(badPhone.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('shows the reception board for today with multi-doctor appointments and no clinical fields', async () => {
    const { app, today } = await makeWorld();
    const reception = await loginAs(app, 'receptionist');
    const ov = await receptionOverview(reception);
    expect(ov.date).toBe(today);
    expect(ov.stats.total).toBeGreaterThanOrEqual(7);
    expect(ov.stats.checkedIn).toBeGreaterThanOrEqual(2);
    expect(ov.appointments.find((a: any) => a.patient.fullName === 'Sunita Verma').status).toBe(
      'checked_in',
    );
    expect(ov.doctors.length).toBeGreaterThanOrEqual(3);
    expect(ov.doctors.find((d: any) => /Ananya/.test(d.fullName)).todayCount).toBeGreaterThanOrEqual(
      7,
    );
    for (const appt of ov.appointments) {
      expect(appt.patient.fullName).toBeTruthy();
      expect(appt.doctor.fullName).toBeTruthy();
      expect(appt).not.toHaveProperty('diagnoses');
      expect(appt).not.toHaveProperty('labs');
    }
    expect(JSON.stringify(ov)).not.toContain('Metformin');
    expect(JSON.stringify(ov)).not.toContain('E11.9');
  });

  it('books 15-minute slots, allocates tokens, blocks conflicts and manages check-in/cancel', async () => {
    const { app, today } = await makeWorld();
    const reception = await loginAs(app, 'receptionist');
    const doctor = await loginAs(app, 'doctor');
    const ov = await receptionOverview(reception);
    const dr = ov.doctors.find((d: any) => /Ananya/.test(d.fullName));
    const patientId = ov.appointments.find((a: any) => a.patient.fullName === 'Sunita Verma').patient
      .id;
    const date = addDays(today, 3);

    const b1 = await reception.post('/api/appointments').send({
      patientId,
      doctorId: dr.id,
      date,
      slot: '09:00',
      type: 'opd',
      reason: 'Routine diabetes review',
    });
    expect(b1.status).toBe(201);
    expect(b1.body.appointment.status).toBe('booked');
    expect(b1.body.appointment.tokenNo).toBe(1);
    expect(b1.body.appointment.date).toBe(date);
    expect(b1.body.appointment.patient.fullName).toBe('Sunita Verma');
    expect(b1.body.appointment).not.toHaveProperty('diagnoses');

    const clash = await reception.post('/api/appointments').send({
      patientId,
      doctorId: dr.id,
      date,
      slot: '09:00',
      type: 'opd',
    });
    expect(clash.status).toBe(409);
    expect(clash.body.error.code).toBe('SLOT_TAKEN');

    const b2 = await reception.post('/api/appointments').send({
      patientId,
      doctorId: dr.id,
      date,
      slot: '09:15',
      type: 'followup',
    });
    expect(b2.status).toBe(201);
    expect(b2.body.appointment.tokenNo).toBe(2);

    const past = await reception.post('/api/appointments').send({
      patientId,
      doctorId: dr.id,
      date: addDays(today, -1),
      slot: '09:00',
      type: 'opd',
    });
    expect(past.status).toBe(400);

    const badSlot = await reception.post('/api/appointments').send({
      patientId,
      doctorId: dr.id,
      date,
      slot: '09:07',
      type: 'opd',
    });
    expect(badSlot.status).toBe(400);

    const check = await reception.post(`/api/appointments/${b1.body.appointment.id}/check-in`);
    expect(check.status).toBe(200);
    expect(check.body.appointment.status).toBe('checked_in');
    expect(check.body.appointment.checkedInAt).toBeTruthy();
    const checkAgain = await reception.post(
      `/api/appointments/${b1.body.appointment.id}/check-in`,
    );
    expect(checkAgain.status).toBe(409);
    expect(checkAgain.body.error.code).toBe('INVALID_STATE');

    const cancel = await reception
      .post(`/api/appointments/${b1.body.appointment.id}/cancel`)
      .send({ reason: 'Patient requested change' });
    expect(cancel.status).toBe(200);
    expect(cancel.body.appointment.status).toBe('cancelled');

    const rebook = await reception.post('/api/appointments').send({
      patientId,
      doctorId: dr.id,
      date,
      slot: '09:00',
      type: 'opd',
    });
    expect(rebook.status).toBe(201);
    expect(rebook.body.appointment.tokenNo).toBe(3);

    const board = await receptionOverview(reception, date);
    expect(board.appointments.length).toBe(3);
    expect(board.stats.checkedIn).toBe(0);
    expect(board.stats.cancelled).toBe(1);
    expect(board.stats.booked).toBe(2);

    // Doctor sees the checked-in patient from the booked day in their daily view.
    const dayRes = await receptionOverview(reception);
    expect(dayRes.date).toBe(todayInClinic());
    expect((await doctor.get('/api/doctor/overview')).status).toBe(200);
  });

  it('creates checked-in walk-ins and day-care sessions, and cancels cleanly', async () => {
    const { app, today } = await makeWorld();
    const reception = await loginAs(app, 'receptionist');
    const nurse = await loginAs(app, 'nurse');
    const ov = await receptionOverview(reception);
    const dr = ov.doctors.find((d: any) => /Ananya/.test(d.fullName));
    const patient = ov.appointments.find((a: any) => a.patient.fullName === 'Arjun Patel').patient;

    const walk = await reception.post('/api/appointments').send({
      patientId: patient.id,
      doctorId: dr.id,
      date: today,
      slot: '15:00',
      type: 'opd',
      reason: 'Walk-in fever',
      checkIn: true,
    });
    expect(walk.status).toBe(201);
    expect(walk.body.appointment.status).toBe('checked_in');
    expect(walk.body.appointment.tokenNo).toBeGreaterThanOrEqual(8);
    expect(walk.body.appointment.checkedInAt).toBeTruthy();

    const day = await reception.post('/api/appointments').send({
      patientId: patient.id,
      doctorId: dr.id,
      date: today,
      slot: '15:15',
      type: 'daycare',
      reason: 'Nebulisation and observation',
    });
    expect(day.status).toBe(201);
    expect(day.body.appointment.type).toBe('daycare');

    const floor = await nurse.get('/api/nurse/daycare');
    expect(floor.status).toBe(200);
    const created = floor.body.items.find((s: any) => s.appointmentId === day.body.appointment.id);
    expect(created).toBeTruthy();
    expect(created.plannedProcedure).toBe('Nebulisation and observation');
    expect(created.status).toBe('scheduled');

    const cancel = await reception
      .post(`/api/appointments/${day.body.appointment.id}/cancel`)
      .send({ reason: 'Not needed' });
    expect(cancel.status).toBe(200);
    const after = await nurse.get('/api/nurse/daycare');
    expect(after.body.items.some((s: any) => s.appointmentId === day.body.appointment.id)).toBe(false);
  });

  it('guards role and validation edges on patient creation', async () => {
    const { app } = await makeWorld();
    const nurse = await loginAs(app, 'nurse');
    const doctor = await loginAs(app, 'doctor');
    const payload = {
      fullName: 'Nurse Attempt',
      phone: '9876543299',
      gender: 'other',
      dateOfBirth: '1980-02-29',
    };
    expect((await nurse.post('/api/patients').send(payload)).status).toBe(403);
    const futureDob = await doctor.post('/api/patients').send({
      ...payload,
      dateOfBirth: addDays(todayInClinic(), 3),
    });
    expect(futureDob.status).toBe(400);
    const missingName = await doctor.post('/api/patients').send({ ...payload, fullName: '' });
    expect(missingName.status).toBe(400);
  });
});
