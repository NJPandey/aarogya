import { isDateString } from '../database/db';
import { AppError, validationError, type FieldIssue } from './errors';

export function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let digits = raw.replace(/[^\d]/g, '');
  if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

export function isEmail(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function isSlot(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return false;
  const h = Number(match[1]);
  const m = Number(match[2]);
  return h >= 8 && h <= 20 && m < 60 && m % 15 === 0 && !(h === 20 && m > 0);
}

export function requireBody(body: unknown): Record<string, any> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Request body must be a JSON object.');
  }
  return body as Record<string, any>;
}

interface StringOpts {
  min?: number;
  max?: number;
  optional?: boolean;
  defaultValue?: string | null;
  trim?: boolean;
}

interface NumOpts {
  min?: number;
  max?: number;
  optional?: boolean;
  integer?: boolean;
  defaultValue?: number | null;
}

/**
 * Small collector for field-level validation. Methods accumulate issues instead of
 * throwing on the first field so the UI can show all problems at once.
 */
export class Validator {
  issues: FieldIssue[] = [];

  issue(field: string, message: string): void {
    this.issues.push({ field, message });
  }

  str(value: unknown, field: string, opts: StringOpts = {}): string {
    const { min = 1, max = 2000, optional = false, defaultValue = '', trim = true } = opts;
    if (value === undefined || value === null) {
      if (optional) return defaultValue ?? '';
      this.issue(field, 'This field is required.');
      return '';
    }
    if (typeof value !== 'string') {
      this.issue(field, 'Must be text.');
      return '';
    }
    const out = trim ? value.trim() : value;
    if (out.length < min || (optional && out.length === 0)) {
      if (!(optional && out.length === 0)) {
        this.issue(field, min <= 1 ? 'This field is required.' : `Use at least ${min} characters.`);
      }
      return '';
    }
    if (out.length > max) {
      this.issue(field, `Keep this under ${max} characters.`);
      return out.slice(0, max);
    }
    return out;
  }

  num(value: unknown, field: string, opts: NumOpts = {}): number | null {
    const { min, max, optional = false, integer = false, defaultValue = null } = opts;
    if (value === undefined || value === null || value === '') {
      if (optional) return defaultValue;
      this.issue(field, 'This field is required.');
      return null;
    }
    const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
    if (!Number.isFinite(n)) {
      this.issue(field, 'Enter a valid number.');
      return null;
    }
    if (integer && !Number.isInteger(n)) {
      this.issue(field, 'Enter a whole number.');
      return null;
    }
    if ((min !== undefined && n < min) || (max !== undefined && n > max)) {
      this.issue(field, `Enter a value between ${min ?? '-∞'} and ${max ?? '∞'}.`);
      return null;
    }
    return n;
  }

  oneOf<T extends string>(value: unknown, field: string, allowed: readonly T[], opts: { optional?: boolean; defaultValue?: T | null } = {}): T | null {
    const { optional = false, defaultValue = null } = opts;
    if (value === undefined || value === null || value === '') {
      if (optional) return defaultValue;
      this.issue(field, 'This field is required.');
      return null;
    }
    if (typeof value !== 'string' || !allowed.includes(value as T)) {
      this.issue(field, `Must be one of: ${allowed.join(', ')}.`);
      return null;
    }
    return value as T;
  }

  bool(value: unknown, field: string, optional = false): boolean {
    if (value === undefined || value === null) {
      if (!optional) this.issue(field, 'This field is required.');
      return false;
    }
    if (typeof value !== 'boolean') {
      this.issue(field, 'Must be true or false.');
      return false;
    }
    return value;
  }

  date(value: unknown, field: string, opts: { optional?: boolean; minDate?: string } = {}): string | null {
    const { optional = false, minDate } = opts;
    if (value === undefined || value === null || value === '') {
      if (optional) return null;
      this.issue(field, 'This field is required.');
      return null;
    }
    if (!isDateString(value)) {
      this.issue(field, 'Enter a valid date (YYYY-MM-DD).');
      return null;
    }
    if (minDate && value < minDate) {
      this.issue(field, `Date must be on or after ${minDate}.`);
      return null;
    }
    return value;
  }

  email(value: unknown, field = 'email'): string {
    if (!isEmail(value)) {
      this.issue(field, 'Enter a valid email address.');
      return '';
    }
    return value.trim().toLowerCase();
  }

  phone(value: unknown, field = 'phone', optional = false): string | null {
    if ((value === undefined || value === null || value === '') && optional) return null;
    const normalized = normalizePhone(value);
    if (!normalized) {
      this.issue(field, 'Enter a valid 10-digit Indian mobile number.');
      return null;
    }
    return normalized;
  }

  array(value: unknown, field: string, opts: { optional?: boolean; max?: number } = {}): any[] {
    const { optional = false, max = 100 } = opts;
    if (value === undefined || value === null) {
      if (optional) return [];
      this.issue(field, 'This field is required.');
      return [];
    }
    if (!Array.isArray(value)) {
      this.issue(field, 'Must be a list.');
      return [];
    }
    if (value.length > max) {
      this.issue(field, `At most ${max} items are allowed.`);
      return value.slice(0, max);
    }
    return value;
  }

  assert(): void {
    if (this.issues.length) throw validationError(this.issues);
  }
}
