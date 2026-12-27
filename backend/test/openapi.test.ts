import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { makeWorld } from './helpers';
import { APP_VERSION } from '../src/version';

describe('OpenAPI 3.1 contract and Swagger UI', () => {
  it('publishes an OpenAPI document with composed paths, DTOs and cookie auth', async () => {
    const { app } = await makeWorld();
    const res = await request(app).get('/api/openapi.json');
    expect(res.status).toBe(200);
    const doc = res.body;
    expect(doc.openapi).toBe('3.1.0');
    expect(doc.info.title).toBe('AarogyaOS API');
    expect(doc.info.version).toBe(APP_VERSION);
    expect(doc.components.securitySchemes.cookie).toMatchObject({
      type: 'apiKey',
      in: 'cookie',
      name: 'aarogya_session',
    });

    // Every lane is represented in the generated document.
    for (const tag of [
      'Auth',
      'Access',
      'Patients',
      'Reception & appointments',
      'Doctor',
      'Visits',
      'Intake vitals',
      'Lab',
      'Pharmacy',
      'Care',
      'Billing & receipts',
      'Patient portal',
      'Admin',
      'Notifications',
      'Meta',
    ]) {
      expect(doc.tags.map((t: { name: string }) => t.name)).toContain(tag);
    }

    const login = doc.paths['/api/auth/login']?.post;
    expect(login.summary).toContain('Sign in');
    expect(login.requestBody.content['application/json'].schema.$ref).toContain('LoginRequest');

    const save = doc.paths['/api/visits/{id}']?.put;
    expect(save.summary).toContain('draft');
    expect(save.requestBody.content['application/json'].schema.$ref).toContain('VisitDraftRequest');
    expect(save.parameters.some((p: { name: string; in: string }) => p.name === 'id' && p.in === 'path')).toBe(true);

    const finalize = doc.paths['/api/visits/{id}/finalize']?.post;
    expect(finalize.summary).toContain('finalize');
    expect(finalize.responses['400'].content['application/json'].schema.$ref).toContain('ApiErrorResponse');
    expect(finalize.responses['409'].content['application/json'].schema.$ref).toContain('ApiErrorResponse');

    expect(doc.components.schemas).toHaveProperty('VisitDraftRequest');
    expect(doc.components.schemas).toHaveProperty('VisitMedicineInput');
    expect(doc.components.schemas).toHaveProperty('CreatePatientRequest');
    expect(doc.components.schemas).toHaveProperty('ApiErrorResponse');
    expect(doc.components.schemas).toHaveProperty('AdminCreateUserRequest');
    expect(doc.components.schemas).toHaveProperty('CreateRoleRequest');
    expect(doc.components.schemas).toHaveProperty('CreateReceiptRequest');
    expect(doc.components.schemas).toHaveProperty('IntakeVitalsRequest');
    expect(doc.components.schemas).toHaveProperty('SignupRequest');
    expect(doc.paths['/api/auth/signup']?.post).toBeTruthy();

    // Release 1.3 live contract: 41 paths / 48 operations.
    const httpMethods = new Set(['get', 'post', 'put', 'patch', 'delete']);
    expect(Object.keys(doc.paths)).toHaveLength(42);
    expect(
      Object.values(doc.paths).reduce(
        (count: number, path: any) => count + Object.keys(path).filter((method) => httpMethods.has(method)).length,
        0,
      ),
    ).toBe(49);
    for (const path of [
      '/api/access/roles',
      '/api/access/users',
      '/api/intake',
      '/api/billing/receipts',
      '/api/portal/overview',
    ]) {
      expect(doc.paths[path], path).toBeTruthy();
    }
  });

  it('serves Swagger UI and YAML at their documented locations', async () => {
    const { app } = await makeWorld();
    const docs = await request(app).get('/api/docs/');
    expect(docs.status).toBe(200);
    expect(docs.text).toContain('swagger');
    const yaml = await request(app).get('/api/openapi.yaml');
    expect(yaml.status).toBe(200);
    expect(yaml.text).toContain('openapi: 3.1.0');
  });

  it('still guards every private endpoint even though Swagger can describe it', async () => {
    const { app } = await makeWorld();
    const doctor = await request(app).get('/api/doctor/overview');
    expect(doctor.status).toBe(401);
    expect(doctor.body.error.code).toBe('UNAUTHENTICATED');
    // The document describes the contract, not clinic rows; its protected paths
    // advertise the session security requirement.
    const docs = await request(app).get('/api/openapi.json');
    expect(docs.body.paths['/api/doctor/overview'].get.security).toBeTruthy();
    expect(JSON.stringify(docs.body)).not.toContain('Sunita Verma');
  });
});
