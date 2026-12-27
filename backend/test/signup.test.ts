import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { loginAs, loginWith, makeWorld } from './helpers';

const APPLICANT = {
  fullName: 'Aarav Applicant',
  email: 'aarav.applicant@aarogya.health',
  phone: '9876543210',
  password: 'StrongPass@1',
};

describe('public signup -> manager role assignment', () => {
  it('creates a pending, inactive account; admin assigns doctor role and then login works', async () => {
    const { app, db } = await makeWorld();
    const signup = await request(app).post('/api/auth/signup').send(APPLICANT);
    expect(signup.status, JSON.stringify(signup.body)).toBe(201);
    expect(signup.body.status).toBe('pending');
    expect(signup.body.message).toMatch(/manager must assign your role/i);
    expect(JSON.stringify(signup.body)).not.toContain(APPLICANT.password);

    const pendingRow = db
      .prepare('SELECT id, role, is_active, password_hash FROM users WHERE email = ?')
      .get(APPLICANT.email) as any;
    expect(pendingRow.role).toBe('pending');
    expect(pendingRow.is_active).toBe(0);
    expect(pendingRow.password_hash).not.toBe(APPLICANT.password);

    const blocked = await request(app)
      .post('/api/auth/login')
      .send({ email: APPLICANT.email, password: APPLICANT.password });
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('SIGNUP_PENDING');
    expect(blocked.headers['set-cookie']).toBeUndefined();

    const admin = await loginAs(app, 'admin');
    const users = await admin.get('/api/access/users');
    expect(users.status).toBe(200);
    const applicant = users.body.items.find((user: any) => user.email === APPLICANT.email);
    expect(applicant).toMatchObject({
      role: 'pending',
      roleName: 'Pending signup',
      roleLevel: 0,
      isPending: true,
      isActive: false,
      manageable: true,
    });
    expect(users.body.items[0].email).toBe(APPLICANT.email);

    const approved = await admin.patch(`/api/access/users/${pendingRow.id}`).send({ role: 'doctor' });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(approved.body.user).toMatchObject({
      role: 'doctor',
      roleName: 'Doctor',
      roleLevel: 80,
      isPending: false,
      isActive: true,
    });

    const doctor = await loginWith(app, APPLICANT.email, APPLICANT.password);
    const me = await doctor.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user).toMatchObject({ role: 'doctor', homePath: '/doctor' });
    expect(me.body.user.permissions).toContain('staff.manage');
    expect((await doctor.get('/api/doctor/overview')).status).toBe(200);

    const adminAfter = await loginAs(app, 'admin');
    const audit = await adminAfter.get('/api/admin/audit?limit=200');
    const actions = audit.body.items.map((row: any) => row.action);
    expect(actions).toEqual(expect.arrayContaining(['auth.signup_requested', 'user.approved']));
    expect((await request(app).post('/api/auth/signup').send(APPLICANT)).status).toBe(409);
  });

  it('enforces level limits when doctors/assistants approve signup requests', async () => {
    const { app } = await makeWorld();
    const one = await request(app).post('/api/auth/signup').send({
      ...APPLICANT, fullName: 'Doctor Applicant', email: 'doctor.applicant@aarogya.health',
    });
    const two = await request(app).post('/api/auth/signup').send({
      ...APPLICANT, fullName: 'Assistant Applicant', email: 'assistant.applicant@aarogya.health',
    });
    const three = await request(app).post('/api/auth/signup').send({
      ...APPLICANT, fullName: 'Reception Applicant', email: 'reception.applicant@aarogya.health',
    });
    expect([one.status, two.status, three.status]).toEqual([201, 201, 201]);
    const admin = await loginAs(app, 'admin');
    const adminUsers = await admin.get('/api/access/users');
    const userByEmail = (email: string) =>
      adminUsers.body.items.find((user: any) => user.email === email);
    const doctorApplicant = userByEmail('doctor.applicant@aarogya.health');
    const assistantApplicant = userByEmail('assistant.applicant@aarogya.health');
    const receptionApplicant = userByEmail('reception.applicant@aarogya.health');

    const doctor = await loginAs(app, 'doctor');
    expect(
      (await doctor.patch(`/api/access/users/${doctorApplicant.id}`).send({ role: 'doctor' })).status,
    ).toBe(403);
    const approvedAssistant = await doctor
      .patch(`/api/access/users/${assistantApplicant.id}`)
      .send({ role: 'assistant' });
    expect(approvedAssistant.status, JSON.stringify(approvedAssistant.body)).toBe(200);
    expect(approvedAssistant.body.user.role).toBe('assistant');
    expect(approvedAssistant.body.user.isActive).toBe(true);

    const assistant = await loginAs(app, 'assistant');
    expect(
      (await assistant.patch(`/api/access/users/${receptionApplicant.id}`).send({ role: 'assistant' })).status,
    ).toBe(403);
    const approvedReception = await assistant
      .patch(`/api/access/users/${receptionApplicant.id}`)
      .send({ role: 'receptionist' });
    expect(approvedReception.status).toBe(200);
    expect(approvedReception.body.user.role).toBe('receptionist');

    const adminApprovedDoctor = await admin
      .patch(`/api/access/users/${doctorApplicant.id}`)
      .send({ role: 'doctor' });
    expect(adminApprovedDoctor.status).toBe(200);
    expect(adminApprovedDoctor.body.user.role).toBe('doctor');
    const approvedDoctorAgent = await loginWith(app, 'doctor.applicant@aarogya.health', APPLICANT.password);
    expect((await approvedDoctorAgent.get('/api/doctor/overview')).status).toBe(200);
  });

  it('rejects duplicate emails and incomplete signup fields', async () => {
    const { app } = await makeWorld();
    const missing = await request(app).post('/api/auth/signup').send({ fullName: 'A', email: 'bad' });
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('VALIDATION_ERROR');
    const weak = await request(app)
      .post('/api/auth/signup')
      .send({ ...APPLICANT, email: 'weak@aarogya.health', password: 'short' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.code).toBe('VALIDATION_ERROR');
    const existing = await request(app)
      .post('/api/auth/signup')
      .send({ ...APPLICANT, email: 'ananya@aarogya.health' });
    expect(existing.status).toBe(409);
    expect(existing.body.error.code).toBe('EMAIL_TAKEN');
  });
});
