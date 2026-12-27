import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../backend/src/database/db';
import { seedDemo } from '../backend/src/database/seed';

/**
 * Generates the initial browser-local SQLite database for the GitHub Pages
 * demo. CI rebuilds this on every deploy so the "today" OPD schedule is fresh.
 * The browser never talks to this script or to NestJS — it loads the snapshot
 * into sql.js and persists subsequent edits in localStorage.
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = path.join(root, 'frontend', 'public', 'demo', 'aarogya-demo.db');

fs.mkdirSync(path.dirname(target), { recursive: true });
const db = openDb(':memory:');
try {
  seedDemo(db);
  fs.rmSync(target, { force: true });
  const escaped = target.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}'`);
  console.log(`Demo database written: ${path.relative(root, target)} (${fs.statSync(target).size} bytes)`);
} finally {
  db.close();
}
