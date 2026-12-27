import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// Vitest runs with the backend workspace as cwd (CommonJS project).
const modulesRoot = path.resolve(process.cwd(), 'src/modules');
const moduleNames = fs
  .readdirSync(modulesRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

function read(...parts: string[]): string {
  return fs.readFileSync(path.join(modulesRoot, ...parts), 'utf8');
}

describe('enterprise MVC layer boundaries (static architecture checks)', () => {
  it('every domain module is a decorated Nest module with a controller and (except meta) a service', () => {
    for (const name of moduleNames) {
      expect(fs.existsSync(path.join(modulesRoot, name, `${name}.module.ts`)), `${name} module`).toBe(true);
      expect(read(name, `${name}.module.ts`)).toContain('@Module(');
      expect(read(name, `${name}.controller.ts`)).toContain('@Controller(');
      if (name !== 'meta') {
        expect(read(name, `${name}.service.ts`), `${name} service`).toContain('@Injectable()');
      }
    }
  });

  it('controllers stay thin: no SQL, filesystem, process-env or direct database token access', () => {
    for (const name of moduleNames) {
      const source = read(name, `${name}.controller.ts`);
      // Meta health check is the one deliberate infrastructure endpoint.
      if (name !== 'meta') {
        expect(source, `${name} SQL leak`).not.toMatch(/\bdb\.(prepare|exec)\b/);
        expect(source, `${name} DB_TOKEN leak`).not.toContain('DB_TOKEN');
      }
      expect(source, `${name} fs leak`).not.toMatch(/from ['"]node:fs['"]/);
      expect(source, `${name} env leak`).not.toContain('process.env');
    }
  });

  it('request bodies are typed model DTOs (no @Body() unknown in controllers)', () => {
    for (const name of moduleNames) {
      const source = read(name, `${name}.controller.ts`);
      expect(source, `${name} untyped body`).not.toContain('@Body() body: unknown');
    }
    const models = fs.readFileSync(
      path.resolve(modulesRoot, '../shared/openapi.models.ts'),
      'utf8',
    );
    for (const model of [
      'CreatePatientRequest',
      'BookAppointmentRequest',
      'VisitDraftRequest',
      'LabResultUpdateRequest',
      'DispenseRequest',
      'CareUpdateRequest',
      'AdminCreateUserRequest',
      'LoginRequest',
    ]) {
      expect(models, `${model} model`).toContain(`class ${model}`);
    }
    expect(models).toContain('@ApiProperty');
  });
});
