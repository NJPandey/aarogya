import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { loadRuntimeConfig, toAppConfig } from '../src/config/app.config';

describe('typed startup configuration (config layer)', () => {
  it('provides safe local-demo defaults', () => {
    const config = loadRuntimeConfig({});
    expect(config).toMatchObject({
      port: 8787,
      host: '127.0.0.1',
      seedDemo: true,
      demoMode: true,
      production: false,
      secureCookies: false,
      adminName: 'Clinic Admin',
      clinicName: 'My Clinic',
      clinicCity: 'India',
    });
  });

  it('parses production/security settings without leaking them into the client', () => {
    const config = loadRuntimeConfig({
      API_PORT: '9001',
      API_HOST: '0.0.0.0',
      NODE_ENV: 'production',
      SEED_DEMO: 'false',
      DEMO_MODE: 'false',
      COOKIE_SECURE: 'true',
      ADMIN_EMAIL: 'owner@clinic.example',
      ADMIN_PASSWORD: 'long-password',
    });
    expect(config.port).toBe(9001);
    expect(config.host).toBe('0.0.0.0');
    expect(config.production).toBe(true);
    expect(config.seedDemo).toBe(false);
    expect(config.demoMode).toBe(false);
    expect(config.secureCookies).toBe(true);
    expect(toAppConfig(config)).toEqual({
      demoMode: false,
      secureCookies: true,
      production: true,
    });
  });

  it('inherits demo mode from seedDemo unless DEMO_MODE explicitly overrides it', () => {
    expect(loadRuntimeConfig({ SEED_DEMO: 'false' }).demoMode).toBe(false);
    expect(loadRuntimeConfig({ SEED_DEMO: 'false', DEMO_MODE: 'true' }).demoMode).toBe(true);
    expect(loadRuntimeConfig({ SEED_DEMO: 'true', DEMO_MODE: 'false' }).demoMode).toBe(false);
  });

  it('resolves a custom SQLite DB path from the environment', () => {
    const custom = path.resolve('/tmp/aarogya-config-test.db');
    expect(loadRuntimeConfig({ DB_PATH: custom }).dbPath).toBe(custom);
    expect(path.isAbsolute(loadRuntimeConfig({}).dbPath)).toBe(true);
    // Default must resolve to this repo's data/ folder (workspace cwd is backend/).
    expect(loadRuntimeConfig({}).dbPath).toBe(path.resolve(process.cwd(), '..', 'data', 'aarogya.db'));
  });
});
