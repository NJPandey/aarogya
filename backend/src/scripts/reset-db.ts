import '../load-env';
import fs from 'node:fs';
import { openDb } from '../database/db';
import { defaultDbPath } from '../database/paths';
import { seedDemo } from '../database/seed';

const dbPath = defaultDbPath();
for (const suffix of ['', '-wal', '-shm']) {
  const target = dbPath + suffix;
  if (fs.existsSync(target)) fs.unlinkSync(target);
}
const db = openDb(dbPath);
seedDemo(db);
db.close();
console.log(`[aarogya] Reset and reseeded demo clinic at ${dbPath}`);
