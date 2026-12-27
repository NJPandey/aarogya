#!/usr/bin/env node
/**
 * Zero-dependency smoke test for a running deployment.
 * Usage: node scripts/smoke.mjs [http://host:port]
 *
 * It checks health, the login page config and — when DEMO_MODE is enabled —
 * performs a real demo doctor login, an authenticated API read and logout.
 * With demo mode off it exits successfully after the public health checks and
 * prints that authenticated smoke was skipped (use your real staff login via UI).
 */

const base = (process.argv[2] || process.env.SMOKE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');

function check(condition, message) {
  if (!condition) throw new Error(message);
}

async function json(path, init) {
  const response = await fetch(`${base}${path}`, init);
  let body;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  return { response, body };
}

async function main() {
  console.log(`[smoke] ${base}`);

  const health = await json('/api/health');
  check(health.response.ok, `health returned ${health.response.status}`);
  check(health.body?.status === 'ok', 'health payload is not ok');
  console.log('  ✓ /api/health');

  const config = await json('/api/auth/config');
  check(config.response.ok, `auth/config returned ${config.response.status}`);
  console.log(`  ✓ /api/auth/config (demoMode=${String(config.body?.demoMode)})`);

  const loginPage = await fetch(`${base}/login`);
  check(loginPage.ok, `/login returned ${loginPage.status}`);
  console.log('  ✓ /login HTML');

  if (!config.body?.demoMode) {
    console.log('  · demoMode is off — authenticated smoke skipped (expected for production).');
    console.log('[smoke] public checks passed');
    return;
  }

  const demo = await json('/api/auth/demo', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ role: 'doctor' }),
  });
  check(demo.response.ok, `demo login returned ${demo.response.status}`);
  check(demo.body?.user?.role === 'doctor', 'demo login did not return a doctor');
  const cookies = demo.response.headers.getSetCookie?.() ?? [];
  const cookie = cookies.map((value) => value.split(';')[0]).join('; ');
  check(cookie.includes('aarogya_session='), 'demo login did not set the session cookie');
  console.log('  ✓ POST /api/auth/demo (doctor)');

  const overview = await json('/api/doctor/overview', { headers: { cookie } });
  check(overview.response.ok, `doctor overview returned ${overview.response.status}`);
  check(Array.isArray(overview.body?.queue), 'doctor overview has no queue');
  check(overview.body.queue.length > 0, 'doctor queue is empty (seed data missing?)');
  console.log(`  ✓ authenticated /api/doctor/overview (${overview.body.queue.length} queue rows)`);

  const me = await json('/api/auth/me', { headers: { cookie } });
  check(me.response.ok && me.body?.user?.email, 'auth/me did not return the user');
  check(!JSON.stringify(me.body).includes('password'), 'auth response leaked password data');
  console.log('  ✓ authenticated /api/auth/me');

  const logout = await json('/api/auth/logout', { method: 'POST', headers: { cookie } });
  check(logout.response.ok, `logout returned ${logout.response.status}`);
  console.log('  ✓ logout');
  console.log('[smoke] all checks passed');
}

main().catch((error) => {
  console.error(`[smoke] FAILED: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
