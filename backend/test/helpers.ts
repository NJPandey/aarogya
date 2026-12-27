import 'reflect-metadata';
import { afterEach } from 'vitest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { expect } from 'vitest';
import { openDb, todayInClinic, addDays } from '../src/database/db';
import { seedDemo } from '../src/database/seed';
import { AppModule } from '../src/app.module';
import { configureApp, configureSwagger } from '../src/bootstrap';

export const DEMO_PASSWORD = 'Aarogya@2026';

const openApps: INestApplication[] = [];

afterEach(async () => {
  for (const app of openApps.splice(0)) {
    try {
      await app.close();
    } catch {
      // A failed test should not be masked by teardown noise.
    }
  }
});

/**
 * Boots the real NestJS application against an isolated in-memory SQLite
 * database seeded with the synthetic demo clinic.
 */
export async function makeWorld() {
  const db = openDb(':memory:');
  seedDemo(db);
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.register(db, { demoMode: true, secureCookies: false })],
  }).compile();
  const nestApp = moduleRef.createNestApplication();
  nestApp.useLogger(false);
  configureApp(nestApp);
  configureSwagger(nestApp);
  await nestApp.init();
  openApps.push(nestApp);
  return { db, app: nestApp.getHttpServer(), nestApp, today: todayInClinic() };
}

export async function loginAs(app: any, role: string): Promise<any> {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/demo').send({ role });
  expect(res.status, `demo login for ${role}: ${JSON.stringify(res.body)}`).toBe(200);
  return agent;
}

export async function loginWith(app: any, email: string, password: string): Promise<any> {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password });
  expect(res.status, `password login for ${email}: ${JSON.stringify(res.body)}`).toBe(200);
  return agent;
}

export function makeDraft(overrides: Record<string, any> = {}): Record<string, any> {
  const today = todayInClinic();
  return {
    chiefComplaint: 'Increased thirst and fatigue for 1 week',
    duration: '1 week',
    severity: 4,
    historyNotes: 'Known type 2 diabetes; reports irregular meal timings.',
    examinationNotes: 'Alert, afebrile. No pedal edema.',
    clinicalNotes: 'Glycaemic control appears suboptimal; review adherence.',
    vitals: {
      temperatureC: 36.8,
      bpSystolic: 132,
      bpDiastolic: 84,
      pulse: 78,
      respRate: 16,
      spo2: 98,
      weightKg: 72,
      heightCm: 165,
    },
    diagnoses: [
      {
        code: 'E11.9',
        name: 'Type 2 diabetes mellitus without complications',
        type: 'primary',
        notes: '',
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
    labOrders: [
      {
        testName: 'HbA1c',
        testCode: '4548-4',
        priority: 'routine',
        clinicalNote: 'Assess 3-month glycaemic control',
      },
    ],
    planItems: [
      { category: 'exercise', text: 'Walk 30 minutes daily, 5 days a week' },
      { category: 'food', text: 'Avoid sugary drinks; half the plate vegetables' },
    ],
    followUpDate: addDays(today, 21),
    referredTo: '',
    ...overrides,
  };
}

export async function doctorOverview(doctor: any): Promise<any> {
  const res = await doctor.get('/api/doctor/overview');
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body;
}

export async function startConsultFor(doctor: any, patientName: string): Promise<any> {
  const overview = await doctorOverview(doctor);
  const appt = overview.queue.find(
    (a: any) =>
      a.patient.fullName === patientName && ['checked_in', 'in_consult'].includes(a.status),
  );
  if (!appt) throw new Error(`No checked-in appointment for ${patientName}`);
  const res = await doctor.post(`/api/appointments/${appt.id}/start-consult`).send({});
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return { appointment: appt, visit: res.body.visit };
}

export async function finalizeFor(
  doctor: any,
  patientName: string,
  payload: Record<string, any> = makeDraft(),
): Promise<any> {
  const { appointment, visit } = await startConsultFor(doctor, patientName);
  const res = await doctor.post(`/api/visits/${visit.id}/finalize`).send(payload);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return { appointment, visit: res.body.visit };
}

export async function receptionOverview(reception: any, date?: string): Promise<any> {
  const res = await reception.get('/api/reception/overview' + (date ? `?date=${date}` : ''));
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body;
}
