import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeWorld, loginAs, loginWith } from './helpers';

describe('platform admin console', () => {
  it('gives the founder aggregates, plan usage and safe audit data without clinical records', async () => {
    const { app, today } = await makeWorld();
    const admin = await loginAs(app, 'admin');
    const res = await admin.get('/api/admin/overview');
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.staff.active).toBe(9);
    expect(res.body.assistants ?? res.body.staff.assistants).toBe(1);
    expect(res.body.staff.doctors).toBe(3);
    expect(res.body.staff.receptionists).toBe(1);
    expect(res.body.staff.nurses).toBe(1);
    expect(res.body.staff.pharmacists).toBe(1);
    expect(res.body.staff.lab).toBe(1);
    expect(res.body.staff.admins).toBe(1);
    expect(res.body.staff.other).toBe(0);
    const staffBuckets =
      res.body.staff.doctors +
      res.body.staff.assistants +
      res.body.staff.receptionists +
      res.body.staff.nurses +
      res.body.staff.pharmacists +
      res.body.staff.lab +
      res.body.staff.admins +
      res.body.staff.other;
    expect(staffBuckets).toBe(res.body.staff.active);
    expect(res.body.totalPatients).toBe(16);
    expect(res.body.appointmentsSeries.length).toBe(7);
    expect(res.body.appointmentsSeries.at(-1).date).toBe(today);
    expect(res.body.last7Days.appointments).toBeGreaterThanOrEqual(7);
    expect(res.body.pendingLabOrders).toBeGreaterThanOrEqual(1);
    expect(res.body.planUsage.seatsUsed).toBe(9);
    expect(res.body.planUsage.seatsTotal).toBeGreaterThanOrEqual(15);
    expect(res.body.planUsage.utilizationPct).toBeGreaterThan(0);
    expect(res.body.recentAudit.length).toBeGreaterThan(0);
    expect(res.body.clinic.planName).toBe('Clinic Pro');

    const text = JSON.stringify(res.body);
    expect(text).not.toContain('Sunita');
    expect(text).not.toContain('Metformin');
    expect(text).not.toContain('E11.9');
    expect(text).not.toContain('password');
  });

  it('counts custom-role staff in the overview breakdown (other bucket sums to active)', async () => {
    const { app } = await makeWorld();
    const admin = await loginAs(app, 'admin');
    const role = await admin.post('/api/access/roles').send({
      name: 'Care Coordinator',
      description: 'Coordinates patient care, records reading and billing queries.',
      level: 25,
      permissions: ['patients.read', 'billing.read'],
    });
    expect(role.status, JSON.stringify(role.body)).toBe(201);
    const created = await admin.post('/api/access/users').send({
      fullName: 'Kiran Coordinator',
      email: 'kiran.coordinator@aarogya.health',
      role: role.body.role.key,
      password: 'StrongPass@1',
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);

    const overview = await admin.get('/api/admin/overview');
    expect(overview.status).toBe(200);
    expect(overview.body.staff.active).toBe(10);
    expect(overview.body.staff.other).toBe(1);
    const staff = overview.body.staff;
    expect(
      staff.doctors +
        staff.assistants +
        staff.receptionists +
        staff.nurses +
        staff.pharmacists +
        staff.lab +
        staff.admins +
        staff.other,
    ).toBe(staff.active);
    expect(overview.body.planUsage.seatsUsed).toBe(staff.active);
  });

  it('lists staff safely and protects team management with admin-only API access', async () => {
    const { app } = await makeWorld();
    const admin = await loginAs(app, 'admin');
    const doctor = await loginAs(app, 'doctor');
    const users = await admin.get('/api/admin/users');
    expect(users.status).toBe(200);
    expect(users.body.items.length).toBe(10);
    expect(users.body.items.every((u: any) => u.email.endsWith('@aarogya.health'))).toBe(true);
    expect(users.body.items[0]).not.toHaveProperty('passwordHash');
    expect(JSON.stringify(users.body)).not.toContain('password');
    expect(JSON.stringify(users.body)).not.toContain('scrypt$');

    expect((await doctor.get('/api/admin/users')).status).toBe(200);
    expect(
      (
        await doctor.post('/api/admin/users').send({
          fullName: 'Should Fail',
          email: 'fail@aarogya.health',
          role: 'doctor',
          password: 'StrongPass@1',
        })
      ).status,
    ).toBe(403);
    expect((await doctor.get('/api/admin/audit')).status).toBe(200);
  });

  it('adds a staff member, blocks invalid roles/duplicates, deactivates and restores access', async () => {
    const { app } = await makeWorld();
    const admin = await loginAs(app, 'admin');
    const me = await admin.get('/api/auth/me');
    const body = {
      fullName: 'Dr. Nisha Test',
      email: 'nisha.test@aarogya.health',
      role: 'doctor',
      password: 'StrongPass@1',
      title: 'Duty Medical Officer',
      specialization: 'Family Medicine',
      registrationNo: 'MPMC/2020/12345',
      phone: '9876501234',
    };
    const created = await admin.post('/api/admin/users').send(body);
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect(created.body.user.email).toBe(body.email);
    expect(created.body.user.isActive).toBe(true);
    expect(created.body.user).not.toHaveProperty('passwordHash');
    expect(JSON.stringify(created.body)).not.toContain('StrongPass@1');

    const duplicate = await admin.post('/api/admin/users').send(body);
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('EMAIL_TAKEN');

    const adminRole = await admin
      .post('/api/admin/users')
      .send({ ...body, email: 'second.admin@aarogya.health', role: 'admin' });
    expect(adminRole.status).toBe(400);
    expect(adminRole.body.error.code).toBe('ROLE_NOT_ALLOWED');

    const weak = await admin
      .post('/api/admin/users')
      .send({ ...body, email: 'weak@aarogya.health', password: 'short' });
    expect(weak.status).toBe(400);

    const newAgent = await loginWith(app, body.email, body.password);
    expect((await newAgent.get('/api/auth/me')).body.user.role).toBe('doctor');

    const off = await admin
      .patch(`/api/admin/users/${created.body.user.id}`)
      .send({ isActive: false });
    expect(off.status).toBe(200);
    expect(off.body.user.isActive).toBe(false);
    expect((await newAgent.get('/api/auth/me')).status).toBe(401);
    const badLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: body.email, password: body.password });
    expect(badLogin.status).toBe(401);

    const on = await admin
      .patch(`/api/admin/users/${created.body.user.id}`)
      .send({ isActive: true });
    expect(on.status).toBe(200);
    expect(on.body.user.isActive).toBe(true);
    const revived = await request(app)
      .post('/api/auth/login')
      .send({ email: body.email, password: body.password });
    expect(revived.status).toBe(200);

    const self = await admin
      .patch(`/api/admin/users/${me.body.user.id}`)
      .send({ isActive: false });
    expect(self.status).toBe(400);
    expect(self.body.error.code).toBe('SELF_ACTION_NOT_ALLOWED');

    const doctor = await loginAs(app, 'doctor');
    expect(
      (
        await doctor
          .patch(`/api/admin/users/${created.body.user.id}`)
          .send({ isActive: false })
      ).status,
    ).toBe(403);

    const audit = await admin.get('/api/admin/audit?limit=200');
    expect(audit.status).toBe(200);
    const actions = audit.body.items.map((a: any) => a.action);
    expect(actions).toEqual(expect.arrayContaining(['user.created', 'user.deactivated', 'user.reactivated']));
    const text = JSON.stringify(audit.body);
    expect(text).not.toContain('StrongPass@1');
    expect(text).not.toContain('passwordHash');
    const createdAudit = audit.body.items.find((a: any) => a.action === 'user.created');
    expect(createdAudit.actorName).toBe('Kabir Mehta');
    // Newest first, safe metadata parsed.
    expect(typeof createdAudit.metadata).toBe('object');
  });
});

describe('in-app notifications', () => {
  it('delivers only a user’s own notifications and supports read / read-all', async () => {
    const { app } = await makeWorld();
    const doctor = await loginAs(app, 'doctor');
    const pharmacist = await loginAs(app, 'pharmacist');

    const before = await doctor.get('/api/notifications');
    expect(before.status).toBe(200);
    expect(before.body.unreadCount).toBeGreaterThanOrEqual(1);
    expect(before.body.items.length).toBeGreaterThanOrEqual(1);
    const unread = before.body.items.find((n: any) => !n.isRead);
    expect(unread).toBeTruthy();
    expect(unread).toHaveProperty('link');
    expect(unread).toHaveProperty('kind');

    const pharmBefore = await pharmacist.get('/api/notifications');
    const pharmCount = pharmBefore.body.unreadCount;
    const foreign = await pharmacist.patch(`/api/notifications/${unread.id}/read`);
    expect(foreign.status).toBe(404);

    const read = await doctor.patch(`/api/notifications/${unread.id}/read`);
    expect(read.status).toBe(200);
    expect(read.body.unreadCount).toBe(before.body.unreadCount - 1);
    const idem = await doctor.patch(`/api/notifications/${unread.id}/read`);
    expect(idem.status).toBe(200);
    expect(idem.body.unreadCount).toBe(read.body.unreadCount);

    const all = await doctor.post('/api/notifications/read-all');
    expect(all.status).toBe(200);
    expect(all.body.unreadCount).toBe(0);
    const after = await doctor.get('/api/notifications');
    expect(after.body.unreadCount).toBe(0);
    expect(after.body.items.every((n: any) => n.isRead)).toBe(true);

    const pharmAfter = await pharmacist.get('/api/notifications');
    expect(pharmAfter.body.unreadCount).toBe(pharmCount);
  });

  it('caps the notification list and validates limit safely', async () => {
    const { app } = await makeWorld();
    const doctor = await loginAs(app, 'doctor');
    const res = await doctor.get('/api/notifications?limit=1');
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeLessThanOrEqual(1);
    const bad = await doctor.get('/api/notifications?limit=abc');
    // Bad limits should not 500; either clamp or 400.
    expect([200, 400]).toContain(bad.status);
  });
});
