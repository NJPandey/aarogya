import path from 'node:path';

/**
 * The API can be launched from the repo root (npm workspaces) or from its own
 * workspace folder. Resolve default file locations from the module location so
 * the SQLite file and backups always live in the same repo-level folders.
 */
export function repoRoot(): string {
  return path.resolve(__dirname, '../../../..');
}

export function defaultDbPath(): string {
  return process.env.DB_PATH
    ? path.resolve(process.env.DB_PATH)
    : path.join(repoRoot(), 'data', 'aarogya.db');
}

export function defaultBackupDir(): string {
  return process.env.BACKUP_DIR
    ? path.resolve(process.env.BACKUP_DIR)
    : path.join(repoRoot(), 'backups');
}
