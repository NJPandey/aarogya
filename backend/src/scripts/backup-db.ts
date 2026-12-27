import '../load-env';
import fs from 'node:fs';
import path from 'node:path';
import { openDb } from '../database/db';
import { defaultBackupDir, defaultDbPath } from '../database/paths';

const source = defaultDbPath();
if (!fs.existsSync(source)) {
  console.error(`[aarogya] Database not found at ${source}`);
  process.exit(1);
}
const outDir = defaultBackupDir();
fs.mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const destination = path.join(outDir, `aarogya-${stamp}.db`);
const db = openDb(source);
db.exec(`VACUUM INTO '${destination.replace(/'/g, "''")}'`);
db.close();
const sizeKb = Math.round(fs.statSync(destination).size / 1024);
console.log(`[aarogya] Backup written: ${destination} (${sizeKb} KB)`);
