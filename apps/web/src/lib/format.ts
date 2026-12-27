const DATE_FORMAT = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const DATE_TIME_FORMAT = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

export function formatDate(value: string | null | undefined, fallback = '—'): string {
  if (!value) return fallback;
  const date = value.length === 10 ? new Date(`${value}T00:00:00`) : new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return DATE_FORMAT.format(date);
}

export function formatDateTime(value: string | null | undefined, fallback = '—'): string {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return DATE_TIME_FORMAT.format(date);
}

export function formatTime(slot: string | null | undefined, fallback = '—'): string {
  if (!slot) return fallback;
  const match = /^(\d{1,2}):(\d{2})/.exec(slot);
  if (!match) return slot;
  const hours = Number(match[1]);
  const minutes = match[2];
  const suffix = hours >= 12 ? 'pm' : 'am';
  const display = hours % 12 === 0 ? 12 : hours % 12;
  return `${display}:${minutes} ${suffix}`;
}

export function isoToTime(iso: string | null | undefined, fallback = '—'): string {
  if (!iso) return fallback;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return fallback;
  return date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
}

export function formatRelative(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const diff = now.getTime() - date.getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;
  return formatDate(iso);
}

export function initials(name: string): string {
  const parts = name
    .replace(/^(dr\.?|sister|mr\.?|mrs\.?|ms\.?)\s+/i, '')
    .replace(/[^a-zA-Z\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function shortName(fullName: string): string {
  return fullName.replace(/^Dr\.?\s+/i, '');
}

export function firstName(fullName: string): string {
  return shortName(fullName).split(/\s+/)[0] ?? fullName;
}

export function todayISO(): string {
  return new Date().toLocaleDateString('en-CA');
}

export function addDaysISO(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const value = new Date(Date.UTC(y, m - 1, d + days));
  return value.toISOString().slice(0, 10);
}

export function dayDelta(date: string, today: string = todayISO()): number {
  const a = new Date(`${date}T00:00:00`).getTime();
  const b = new Date(`${today}T00:00:00`).getTime();
  return Math.round((a - b) / 86_400_000);
}

export function followUpLabel(date: string | null | undefined, today: string = todayISO()): string {
  if (!date) return 'No follow-up set';
  const delta = dayDelta(date, today);
  if (delta === 0) return 'Today';
  if (delta === 1) return 'Tomorrow';
  if (delta > 1) return `In ${delta} days`;
  if (delta === -1) return 'Overdue by 1 day';
  return `Overdue by ${Math.abs(delta)} days`;
}

export function daysAgoLabel(date: string | null | undefined, today: string = todayISO()): string {
  if (!date) return 'No visit yet';
  const delta = dayDelta(today, date);
  if (delta === 0) return 'Today';
  if (delta === 1) return 'Yesterday';
  if (delta < 30) return `${delta} days ago`;
  if (delta < 365) return `${Math.floor(delta / 30)} mo ago`;
  return `${Math.floor(delta / 365)} yr ago`;
}

export function inr(value: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(value);
}

export function ageLabel(age: number): string {
  return `${age} yr${age === 1 ? '' : 's'}`;
}

export function genderLabel(gender: string): string {
  if (gender === 'female') return 'Female';
  if (gender === 'male') return 'Male';
  return 'Other';
}

export function patientMeta(age: number, gender: string): string {
  return `${age} yrs · ${genderLabel(gender)}`;
}

export function bmiLabel(weightKg: number | null, heightCm: number | null): number | null {
  if (!weightKg || !heightCm) return null;
  return Math.round((weightKg / Math.pow(heightCm / 100, 2)) * 10) / 10;
}

export function greeting(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function shortId(id: string | null | undefined): string {
  if (!id) return '—';
  return id.length > 12 ? `${id.slice(0, 8)}…` : id;
}

export function titleCase(value: string): string {
  return value.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatLabResult(
  value: string | null | undefined,
  unit?: string | null,
): string {
  if (!value) return '—';
  const trimmedUnit = (unit ?? '').trim();
  if (!trimmedUnit) return value;
  if (value.toLowerCase().includes(trimmedUnit.toLowerCase())) return value;
  return `${value} ${trimmedUnit}`;
}
