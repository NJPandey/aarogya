/**
 * Browser-side drop-in for the handful of helpers the Nest services import
 * from `database/db`. The loaded sql.js database is seeded from the real
 * snapshot produced by `scripts/export-demo-db.ts`, so the demo uses the same
 * schema, relationships and service code as the full-stack app.
 */
import type { Database as SqlJsDatabase, Statement as SqlJsStatement } from 'sql.js';

export interface RunResult {
  changes: number;
}

export interface DbStatement {
  all(...params: unknown[]): any[];
  get(...params: unknown[]): any;
  run(...params: unknown[]): RunResult;
}

/** The subset of node:sqlite's DatabaseSync used by backend services. */
export interface Db {
  prepare(sql: string): DbStatement;
  exec(sql: string): unknown;
  close(): void;
}

function normalise(params: unknown[]): any[] {
  return params.map((value) => (value === undefined ? null : value));
}

class SqlJsStatementAdapter implements DbStatement {
  constructor(
    private readonly stmt: SqlJsStatement,
    private readonly db: SqlJsDatabase,
  ) {}

  private bind(params: unknown[]): void {
    this.stmt.reset();
    if (params.length > 0) this.stmt.bind(normalise(params));
  }

  all(...params: unknown[]): any[] {
    this.bind(params);
    const rows: any[] = [];
    while (this.stmt.step()) rows.push(this.stmt.getAsObject());
    this.stmt.reset();
    return rows;
  }

  get(...params: unknown[]): any {
    this.bind(params);
    const row = this.stmt.step() ? this.stmt.getAsObject() : undefined;
    this.stmt.reset();
    return row;
  }

  run(...params: unknown[]): RunResult {
    this.bind(params);
    this.stmt.step();
    this.stmt.reset();
    return { changes: this.db.getRowsModified() };
  }
}

export function wrapSqlJsDatabase(sqlDb: SqlJsDatabase): Db {
  return {
    prepare(sql: string) {
      return new SqlJsStatementAdapter(sqlDb.prepare(sql), sqlDb);
    },
    exec(sql: string) {
      return sqlDb.exec(sql);
    },
    close() {
      sqlDb.close();
    },
  };
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function todayInClinic(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function isDateString(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function addDays(dateString: string, days: number): string {
  const [year, month, day] = dateString.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

export function ageFromDob(dob: string, asOf: string = todayInClinic()): number {
  if (!isDateString(dob) || !isDateString(asOf)) return 0;
  const [birthYear, birthMonth, birthDay] = dob.split('-').map(Number);
  const [year, month, day] = asOf.split('-').map(Number);
  let age = year - birthYear;
  if (month < birthMonth || (month === birthMonth && day < birthDay)) age -= 1;
  return Math.max(0, age);
}

export function round1(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  return Math.round(value * 10) / 10;
}

export function parseJson<T>(text: string | null | undefined, fallback: T): T {
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

export function withTransaction<T>(db: Db, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // A failed rollback should not mask the original application error.
    }
    throw error;
  }
}
