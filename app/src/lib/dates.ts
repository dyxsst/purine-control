// Local-date helpers. Dates are stored as YYYY-MM-DD in the keeper's own timezone.
// v1 mixed `new Date('YYYY-MM-DD')` (UTC midnight) with local dates, which shifted days in Panama.

export function toKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function fromKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function todayKey(): string {
  return toKey(new Date());
}

export function addDays(key: string, n: number): string {
  const d = fromKey(key);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((fromKey(b).getTime() - fromKey(a).getTime()) / 86_400_000);
}

export function eachDay(from: string, to: string): string[] {
  const out: string[] = [];
  for (let k = from; k <= to; k = addDays(k, 1)) out.push(k);
  return out;
}

/** Monday of the week containing `key` (weeks start on Monday, as in Panama). */
export function startOfWeek(key: string): string {
  const d = fromKey(key);
  const dow = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - dow);
  return toKey(d);
}

export function startOfMonth(key: string): string {
  return `${key.slice(0, 7)}-01`;
}

/** ISO-8601 week id, e.g. 2026-W48. */
export function isoWeekId(key: string): string {
  const d = fromKey(key);
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dayNr = (target.getDay() + 6) % 7;
  target.setDate(target.getDate() - dayNr + 3);
  const firstThursday = new Date(target.getFullYear(), 0, 4);
  const week = 1 + Math.round(((target.getTime() - firstThursday.getTime()) / 86_400_000 - 3 + ((firstThursday.getDay() + 6) % 7)) / 7);
  return `${target.getFullYear()}-W${String(week).padStart(2, '0')}`;
}

const fmtLong = new Intl.DateTimeFormat('es-PA', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtShort = new Intl.DateTimeFormat('es-PA', { day: 'numeric', month: 'short' });
const fmtDow = new Intl.DateTimeFormat('es-PA', { weekday: 'narrow' });
const fmtMonth = new Intl.DateTimeFormat('es-PA', { month: 'short', year: '2-digit' });

export function longDate(key: string): string {
  const s = fmtLong.format(fromKey(key));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function shortDate(key: string): string {
  return fmtShort.format(fromKey(key)).replace('.', '');
}

export function dowLetter(key: string): string {
  return fmtDow.format(fromKey(key)).toUpperCase();
}

export function monthLabel(key: string): string {
  return fmtMonth.format(fromKey(key)).replace('.', '');
}

export function relativeDay(key: string): string | null {
  const diff = daysBetween(todayKey(), key);
  if (diff === 0) return 'Hoy';
  if (diff === -1) return 'Ayer';
  if (diff === 1) return 'Mañana';
  return null;
}
