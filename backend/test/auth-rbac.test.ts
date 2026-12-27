import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeWorld, loginAs, loginWith, DEMO_PASSWORD } from './helpers';

describe('authentication, sessions and RBAC', () => {
  it('exposes health and public auth configuration', async () => {
    const { app } = await makeWorld();
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');
    expect(health.body.db).toBe('ok');

    const config = await request(app).get('/api/auth/config');
    expect(config.status).toBe(200);
    expect(config.body.demoMode).toBe(true);
    expect(config.body.clinicName).toContain('Aarogya');
    const roles = config.body.demoRoles.map((r: any) => r.role);
    expect(roles).toEqual(
      expect.arrayContaining(['admin', 'doctor', 'assistant', 'receptionist', 'nurse', 'pharmacist', 'lab', 'patient']),
    );
    expect(JSON.stringify(config.body)).not.toContain('Aarogya@2026');
  });

  it('logs in with email/password, sets a hardened cookie, and logs out', async () => {
    const { app } = await makeWorld();
    const agent = request.agent(app);

    const bad = await agent
      .post('/api/auth/login')
      .send({ email: 'ananya@aarogya.health', password: 'not-the-password' });
    expect(bad.status).toBe(401);
    expect(bad.body.error.code).toBe('INVALID_CREDENTIALS');

    const good = await agent
      .post('/api/auth/login')
      .send({ email: 'ananya@aarogya.health', password: DEMO_PASSWORD });
    expect(good.status).toBe(200);
    expect(good.body.user.role).toBe('doctor');
    expect(good.body.user.fullName).toBe('Dr. Ananya Sharma');
    expect(JSON.stringify(good.body)).not.toContain('password');
    expect(JSON.stringify(good.body)).not.toContain('scrypt$');
    const cookie = String(good.headers['set-cookie']);
    expect(cookie).toMatch(/aarogya_session=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.clinic.name).toContain('Aarogya');

    const out = await agent.post('/api/auth/logout');
    expect(out.status).toBe(200);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('offers demo login for each role and rejects unknown roles', async () => {
    const { app } = await makeWorld();
    for (const role of ['admin', 'doctor', 'assistant', 'receptionist', 'nurse', 'pharmacist', 'lab', 'patient']) {
      const agent = request.agent(app);
      const res = await agent.post('/api/auth/demo').send({ role });
      expect(res.status).toBe(200);
      expect(res.body.user.role).toBe(role);
      const me = await agent.get('/api/auth/me');
      expect(me.status).toBe(200);
    }
    const unknown = await request(app).post('/api/auth/demo').send({ role: 'superuser' });
    expect(unknown.status).toBe(400);
  });

  it('blocks unauthenticated and cross-role access at the API', async () => {
    const { app, db } = await makeWorld();
    expect((await request(app).get('/api/doctor/overview')).status).toBe(401);
    expect((await request(app).get('/api/patients')).status).toBe(401);

    const visit = db.prepare('SELECT id FROM visits LIMIT 1').get() as { id: string };
    const admin = await loginAs(app, 'admin');
    const doctor = await loginAs(app, 'doctor');
    const reception = await loginAs(app, 'receptionist');
    const nurse = await loginAs(app, 'nurse');
    const pharmacist = await loginAs(app, 'pharmacist');
    const lab = await loginAs(app, 'lab');

    // Admin is now the unrestricted super-user (release 1.3 access redesign).
    expect((await admin.get('/api/patients')).status).toBe(200);
    expect((await admin.get('/api/visits/' + visit.id)).status).toBe(200);
    expect((await admin.get('/api/doctor/overview')).status).toBe(200);

    // Reception has no clinical record access.
    expect((await reception.get('/api/visits/' + visit.id)).status).toBe(403);
    expect((await reception.get('/api/admin/overview')).status).toBe(403);
    expect((await reception.get('/api/lab/orders')).status).toBe(403);
    expect((await reception.get('/api/nurse/daycare')).status).toBe(403);
    expect((await reception.get('/api/pharmacy/prescriptions')).status).toBe(403);

    // Doctor holds all operational grants; only the platform-owner overview stays hidden.
    expect((await doctor.get('/api/admin/overview')).status).toBe(403);
    expect((await doctor.get('/api/admin/users')).status).toBe(200);
    expect((await doctor.get('/api/lab/orders')).status).toBe(200);
    expect((await doctor.get('/api/pharmacy/prescriptions')).status).toBe(200);
    expect((await doctor.get('/api/nurse/daycare')).status).toBe(200);

    // Lab and pharmacy lanes do not cross.
    expect((await lab.get('/api/pharmacy/prescriptions')).status).toBe(403);
    expect((await lab.get('/api/admin/overview')).status).toBe(403);
    expect((await lab.get('/api/patients')).status).toBe(200);
    expect((await pharmacist.get('/api/lab/orders')).status).toBe(403);
    expect((await pharmacist.get('/api/patients')).status).toBe(403);
    expect((await nurse.get('/api/pharmacy/prescriptions')).status).toBe(403);
    expect((await nurse.get('/api/admin/overview')).status).toBe(403);

    // Allowed basics still work.
    expect((await doctor.get('/api/patients')).status).toBe(200);
    expect((await nurse.get('/api/nurse/daycare')).status).toBe(200);
    expect((await lab.get('/api/lab/orders')).status).toBe(200);
    expect((await pharmacist.get('/api/pharmacy/inventory')).status).toBe(200);
    expect((await admin.get('/api/admin/overview')).status).toBe(200);
  });

  it('restricts global search to roles that may see patients', async () => {
    const { app } = await makeWorld();
    const doctor = await loginAs(app, 'doctor');
    const reception = await loginAs(app, 'receptionist');
    const nurse = await loginAs(app, 'nurse');
    const lab = await loginAs(app, 'lab');
    const admin = await loginAs(app, 'admin');

    const res = await doctor.get('/api/search?q=Sunita');
    expect(res.status).toBe(200);
    expect(res.body.patients.some((p: any) => p.fullName === 'Sunita Verma')).toBe(true);
    expect((await reception.get('/api/search?q=Sunita')).status).toBe(200);
    expect((await nurse.get('/api/search?q=Sunita')).status).toBe(200);
    expect((await lab.get('/api/search?q=Sunita')).status).toBe(200);
    expect((await admin.get('/api/search?q=Sunita')).status).toBe(200);
  });

  it('returns consistent JSON errors and baseline security headers', async () => {
    const { app } = await makeWorld();
    const missing = await request(app).get('/api/not-a-real-route');
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');

    const malformed = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":');
    expect(malformed.status).toBe(400);
    expect(malformed.body.error.code).toBe('INVALID_JSON');

    const health = await request(app).get('/api/health');
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect(String(health.headers['x-frame-options']).toUpperCase()).toBe('DENY');
    expect(health.headers['referrer-policy']).toBe('no-referrer');
  });

  it('rejects a non-doctor trying to start someone else’s consultation', async () => {
    const { app } = await makeWorld();
    const doctor = await loginAs(app, 'doctor');
    const reception = await loginAs(app, 'receptionist');
    const ov = await reception.get('/api/reception/overview');
    const checked = ov.body.appointments.find(
      (a: any) => a.patient.fullName === 'Sunita Verma' && a.status === 'checked_in',
    );
    expect(checked).toBeTruthy();
    expect(
      (await reception.post(`/api/appointments/${checked.id}/start-consult`).send({})).status,
    ).toBe(403);
    const rohan = await loginWith(app, 'rohan@aarogya.health', DEMO_PASSWORD);
    expect((await rohan.post(`/api/appointments/${checked.id}/start-consult`).send({})).status).toBe(
      403,
    );
    expect((await doctor.post(`/api/appointments/${checked.id}/start-consult`).send({})).status).toBe(
      200,
    );
  });
});
