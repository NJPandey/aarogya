import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

// Single-process entry for the runtime container: the NestJS API and Next.js
// server run side by side. The browser only ever talks to the Next.js port;
// Next rewrites /api/* to the loopback API port (API_PORT, default 8787).
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const nextBin = require.resolve('next/dist/bin/next');
const webPort = process.env.PORT || '3000';
const env = { ...process.env, NODE_ENV: process.env.NODE_ENV || 'production' };

const children = [
  spawn(process.execPath, [path.join(root, 'apps/api/dist/main.js')], {
    cwd: root,
    env,
    stdio: 'inherit',
  }),
  spawn(process.execPath, [nextBin, 'start', '-p', webPort, '-H', '0.0.0.0'], {
    cwd: path.join(root, 'apps/web'),
    env,
    stdio: 'inherit',
  }),
];

let stopping = false;

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  const alive = children.filter((child) => child.exitCode === null);
  for (const child of alive) child.kill('SIGTERM');
  if (alive.length === 0) process.exit(code);
  let remaining = alive.length;
  for (const child of alive) {
    child.once('exit', () => {
      remaining -= 1;
      if (remaining <= 0) process.exit(code);
    });
  }
  setTimeout(() => {
    for (const child of alive) if (child.exitCode === null) child.kill('SIGKILL');
    process.exit(code);
  }, 9000).unref();
}

children[0].on('exit', (code, signal) => {
  if (stopping) return;
  console.error(`[aarogya] API exited (${code ?? signal}); stopping web.`);
  stop(code ?? 1);
});
children[1].on('exit', (code, signal) => {
  if (stopping) return;
  console.error(`[aarogya] Web exited (${code ?? signal}); stopping API.`);
  stop(code ?? 1);
});
process.on('SIGTERM', () => stop(0));
process.on('SIGINT', () => stop(0));

console.log(`[aarogya] Runtime starting: API on loopback :${env.API_PORT || 8787}, web on :${webPort}`);
