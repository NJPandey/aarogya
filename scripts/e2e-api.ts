import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

// Start every browser run with a brand-new synthetic clinic.
const dbPath = path.resolve('data/e2e.db');
for (const suffix of ['', '-wal', '-shm']) {
  const target = dbPath + suffix;
  if (fs.existsSync(target)) fs.unlinkSync(target);
}

// The compiled NestJS entry is used so Playwright never depends on tsx's
// decorator transform for the API sources. `npm run build:api` precedes E2E.
const child = spawn(process.execPath, ['apps/api/dist/main.js'], {
  cwd: path.resolve('.'),
  stdio: 'inherit',
  env: {
    ...process.env,
    DB_PATH: dbPath,
    API_PORT: '8787',
    API_HOST: '127.0.0.1',
    NODE_ENV: 'production',
    SEED_DEMO: 'true',
    DEMO_MODE: 'true',
    COOKIE_SECURE: 'false',
  },
});

child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (!child.killed) child.kill(signal);
  });
}
