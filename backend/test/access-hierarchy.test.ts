import { describe, expect, it } from 'vitest';
import { finalizeFor, makeDraft, makeWorld, loginAs, loginWith } from './helpers';

describe('hierarchical access control and delegated role management', () => {
  it('publishes the role hierarchy and assignable flags for each manager level', async () => {
    const { app } = await makeWorld();
    const admin = await loginAs(app, 'admin');
    const doctor = await loginAs(app, 'doctor');
    const assistant = await loginAs(app, 'assistant');

    const adminRoles = await admin.get('/api/access/roles');
    expect(adminRoles.status).toBe(200);
    const byKey = Object.fromEntries(adminRoles.body.items.map((role: any) => [role.key, role]));
    expect(byKey.admin.level).toBe(100);
    expect(byKey.admin.permissions).toEqual(['*']);
    expect(byKey.doctor.level).toBe(80);
    expect(byKey.assistant.level).toBe(60);
    expect(byKey.patient.level).toBe(10);
    expect(byKey.admin.assignable).toBe(false);
    expect(byKey.doctor.assignable).toBe(true);
    expect(byKey.assistant.assignable).toBe(true);
    expect(byKey.patient.assignable).toBe(true);
    expect(adminRoles.body.permissionCatalog).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'patients.read', allowed: true }),
        expect.objectContaining({ key: 'admin.overview', allowed: true }),
      ]),
    );

    const doctorRoles = await doctor.get('/api/access/roles');
    expect(doctorRoles.status).toBe(200);
    const doctorByKey = Object.fromEntries(doctorRoles.body.items.map((role: any) => [role.key, role]));
    expect(doctorByKey.doctor.assignable).toBe(false);
    expect(doctorByKey.assistant.assignable).toBe(true);
    expect(doctorByKey.receptionist.assignable).toBe(true);
    expect(doctorByKey.admin.assignable).toBe(false);
    expect(doctorRoles.body.permissionCatalog.find((p: any) => p.key === 'admin.overview').allowed).toBe(
      false,
    );

    const assistantRoles = await assistant.get('/api/access/roles');
    const assistantByKey = Object.fromEntries(
      assistantRoles.body.items.map((role: any) => [role.key, role]),
    );
    expect(assistantByKey.assistant.assignable).toBe(false);
    expect(assistantByKey.receptionist.assignable).toBe(true);
    expect(assistantByKey.lab.assignable).toBe(true);
    expect(assistantByKey.patient.assignable).toBe(true);
    expect(assistantByKey.doctor.assignable).toBe(false);

    const doctorUsers = await doctor.get('/api/access/users');
    expect(doctorUsers.status).toBe(200);
    expect(doctorUsers.body.items.every((u: any) => u.roleLevel < 80 || u.role === 'doctor')).toBe(true);
    expect(doctorUsers.body.items.some((u: any) => u.email === 'admin@aarogya.health')).toBe(false);
    expect((await assistant.get('/api/access/users')).body.items.some((u: any) => u.role === 'doctor')).toBe(
      false,
    );
  });

  it('lets admin assign doctors, doctors create assistants, and assistants delegate lower/custom roles within limits', async () => {
    const { app } = await makeWorld();
    const admin = await loginAs(app, 'admin');
    const doctor = await loginAs(app, 'doctor');
    const assistant = await loginAs(app, 'assistant');

    const newDoctor = await admin.post('/api/access/users').send({
      fullName: 'Dr. Megha Rao',
      email: 'megha@aarogya.health',
      role: 'doctor',
      password: 'StrongPass@1',
      title: 'Duty Medical Officer',
    });
    expect(newDoctor.status, JSON.stringify(newDoctor.body)).toBe(201);
    expect(newDoctor.body.user.role).toBe('doctor');
    expect(newDoctor.body.user.roleLevel).toBe(80);
    const newDoctorAgent = await loginWith(app, 'megha@aarogya.health', 'StrongPass@1');
    expect((await newDoctorAgent.get('/api/doctor/overview')).status).toBe(200);

    const assistantOne = await doctor.post('/api/access/users').send({
      fullName: 'Riya Notes',
      email: 'riya@aarogya.health',
      role: 'assistant',
      password: 'StrongPass@1',
    });
    const assistantTwo = await doctor.post('/api/access/users').send({
      fullName: 'Aman Notes',
      email: 'aman@aarogya.health',
      role: 'assistant',
      password: 'StrongPass@1',
    });
    expect(assistantOne.status).toBe(201);
    expect(assistantTwo.status).toBe(201);
    expect(assistantOne.body.user.managerId).toBe((await doctor.get('/api/auth/me')).body.user.id);

    expect(
      (await doctor.post('/api/access/users').send({
        fullName: 'Dr. Too Senior',
        email: 'too-senior@aarogya.health',
        role: 'doctor',
        password: 'StrongPass@1',
      })).status,
    ).toBe(403);
    expect(
      (await assistant.post('/api/access/users').send({
        fullName: 'Another Doctor',
        email: 'another-doctor@aarogya.health',
        role: 'doctor',
        password: 'StrongPass@1',
      })).status,
    ).toBe(403);
    expect(
      (await assistant.post('/api/access/roles').send({
        name: 'Too Senior', level: 61, permissions: ['patients.read'],
      })).status,
    ).toBe(403);
    expect(
      (await assistant.post('/api/access/roles').send({
        name: 'Escalated', level: 20, permissions: ['visits.write'],
      })).status,
    ).toBe(403);

    const custom = await assistant.post('/api/access/roles').send({
      name: 'Sample Collector',
      description: 'Collects samples and uploads basic reports.',
      level: 30,
      permissions: ['patients.read', 'labs.read', 'labs.manage'],
    });
    expect(custom.status).toBe(201);
    expect(custom.body.role.key).toMatch(/^custom-/);
    expect(custom.body.role.homePath).toBe('/lab');
    expect(custom.body.role.assignable).toBe(true);

    const collector = await assistant.post('/api/access/users').send({
      fullName: 'Rekha Sample',
      email: 'rekha@aarogya.health',
      role: custom.body.role.key,
      password: 'StrongPass@1',
    });
    expect(collector.status).toBe(201);
    expect(collector.body.user.roleName).toBe('Sample Collector');
    const collectorAgent = await loginWith(app, 'rekha@aarogya.health', 'StrongPass@1');
    const me = await collectorAgent.get('/api/auth/me');
    expect(me.body.user.permissions).toEqual(['patients.read', 'labs.read', 'labs.manage']);
    expect((await collectorAgent.get('/api/lab/orders')).status).toBe(200);
    expect((await collectorAgent.get('/api/pharmacy/prescriptions')).status).toBe(403);
    expect((await collectorAgent.get('/api/access/users')).status).toBe(403);

    expect(
      (await assistant.patch(`/api/access/users/${assistantOne.body.user.id}`).send({ isActive: false }))
        .status,
    ).toBe(403);
    expect(
      (await doctor.post('/api/access/users').send({
        fullName: 'Same-level Peer',
        email: 'peer@aarogya.health',
        role: 'doctor',
        password: 'StrongPass@1',
      })).body.error.code,
    ).toBe('ROLE_LEVEL_TOO_HIGH');

    // A capability handoff reaches custom roles, not only the built-in lab role.
    await finalizeFor(doctor, 'Sunita Verma', makeDraft());
    const collectorNotes = await collectorAgent.get('/api/notifications?limit=100');
    expect(
      collectorNotes.body.items.some((item: any) => item.title.includes('New lab order · Sunita Verma')),
    ).toBe(true);
  });

  it('requires a patient link for patient-role accounts and removes password hashes from responses', async () => {
    const { app, db } = await makeWorld();
    const assistant = await loginAs(app, 'assistant');
    const missing = await assistant.post('/api/access/users').send({
      fullName: 'Portal Missing Link',
      email: 'missing-portal@aarogya.health',
      role: 'patient',
      password: 'StrongPass@1',
    });
    expect(missing.status).toBe(400);
    const created = await assistant.post('/api/access/users').send({
      fullName: 'Arjun Portal',
      email: 'arjun.portal@aarogya.health',
      role: 'patient',
      password: 'StrongPass@1',
      patientId: 'pat-02',
    });
    expect(created.status).toBe(201);
    expect(created.body.user.patientId).toBe('pat-02');
    expect(JSON.stringify(created.body)).not.toContain('password');
    const row = db.prepare("SELECT patient_id, role FROM users WHERE email = 'arjun.portal@aarogya.health'").get() as any;
    expect(row).toEqual({ patient_id: 'pat-02', role: 'patient' });
    const portalAgent = await loginWith(app, 'arjun.portal@aarogya.health', 'StrongPass@1');
    expect((await portalAgent.get('/api/auth/me')).status).toBe(200);
    const dup = await assistant.post('/api/access/users').send({
      fullName: 'Second Portal', email: 'second-portal@aarogya.health', role: 'patient', password: 'StrongPass@1', patientId: 'pat-02',
    });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('PATIENT_ACCOUNT_TAKEN');
  });
});
