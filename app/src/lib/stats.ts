import { NUTRIENT_KEYS, type Day, type HealthEntry, type ImpactGroup, type Limits, type Meal, type Nutrients, type WeeklyStats } from './types';
import { zeroNutrients } from './nutrients';
import { addDays, daysBetween, eachDay, isoWeekId, startOfMonth, startOfWeek, todayKey } from './dates';
import { mealTotals, sumNutrients } from './recalc';

export function dayMeals(day: Day | undefined): Meal[] {
  return day ? Object.values(day.meals || {}) : [];
}

export function dayTotals(day: Day | undefined): Nutrients {
  return sumNutrients(dayMeals(day).map((m) => m.totals ?? mealTotals(m.ingredients)));
}

export function isLogged(day: Day | undefined): boolean {
  return dayMeals(day).length > 0;
}

/** Consecutive logged days ending today (or yesterday when today is still empty). */
export function currentStreak(days: Map<string, Day>, today = todayKey()): number {
  let cursor = isLogged(days.get(today)) ? today : addDays(today, -1);
  let n = 0;
  while (isLogged(days.get(cursor))) {
    n++;
    cursor = addDays(cursor, -1);
  }
  return n;
}

export function longestStreak(dates: string[]): number {
  const sorted = [...new Set(dates)].sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of sorted) {
    run = prev && daysBetween(prev, d) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

/** Longest run of consecutive days ending today/yesterday where `test` holds. */
export function trailingRun(days: Map<string, Day>, test: (d: Day) => boolean, today = todayKey()): number {
  let cursor = days.get(today) && test(days.get(today)!) ? today : addDays(today, -1);
  let n = 0;
  for (;;) {
    const d = days.get(cursor);
    if (!d || !test(d)) break;
    n++;
    cursor = addDays(cursor, -1);
  }
  return n;
}

export type Grouping = 'day' | 'week' | 'month';

export interface SeriesPoint {
  key: string; // first day of the bucket
  label: string;
  from: string;
  to: string;
  /** Average per logged day in the bucket; null when nothing was logged. */
  values: (Nutrients & { water: number }) | null;
  /** Same average for purines by impact level and the drink counters, when asked for. */
  impact?: ImpactValues | null;
  daysLogged: number;
  daysInBucket: number;
}

/**
 * Calendar-correct buckets. v1 averaged consecutive chunks of *logged* days, so a "week"
 * could span a month. Here a week is Monday–Sunday and a month is the calendar month,
 * averaged over the days that were actually logged.
 */
/** Purines (mg) by impact level, standard drinks and sugary-drink cans for one day. */
export interface ImpactValues {
  high: number;
  medium: number;
  low: number;
  drinks: number;
  sugary: number;
}

const IMPACT_KEYS = ['high', 'medium', 'low', 'drinks', 'sugary'] as const;

export function buildSeries(
  days: Map<string, Day>,
  from: string,
  to: string,
  grouping: Grouping,
  labelFor: (key: string, g: Grouping) => string,
  impactOf?: (day: Day | undefined) => ImpactValues,
): SeriesPoint[] {
  const buckets = new Map<string, string[]>();
  for (const d of eachDay(from, to)) {
    const k = grouping === 'day' ? d : grouping === 'week' ? startOfWeek(d) : startOfMonth(d);
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k)!.push(d);
  }
  const out: SeriesPoint[] = [];
  for (const [k, list] of buckets) {
    const logged = list.filter((d) => isLogged(days.get(d)) || (days.get(d)?.waterMl ?? 0) > 0);
    let values: SeriesPoint['values'] = null;
    if (logged.length) {
      const sum = { ...zeroNutrients(), water: 0 };
      for (const d of logged) {
        const t = dayTotals(days.get(d));
        for (const n of NUTRIENT_KEYS) sum[n] += t[n];
        sum.water += days.get(d)?.waterMl ?? 0;
      }
      for (const n of NUTRIENT_KEYS) sum[n] = sum[n] / logged.length;
      sum.water = sum.water / logged.length;
      values = sum;
    }
    let impact: ImpactValues | null | undefined;
    if (impactOf) {
      impact = null;
      if (logged.length) {
        const acc: ImpactValues = { high: 0, medium: 0, low: 0, drinks: 0, sugary: 0 };
        for (const d of logged) {
          const v = impactOf(days.get(d));
          for (const n of IMPACT_KEYS) acc[n] += v[n];
        }
        for (const n of IMPACT_KEYS) acc[n] = acc[n] / logged.length;
        impact = acc;
      }
    }
    out.push({ key: k, label: labelFor(k, grouping), from: list[0], to: list[list.length - 1], values, impact, daysLogged: logged.length, daysInBucket: list.length });
  }
  return out;
}

export function topPurineSources(days: Day[], n = 5): { key: string; name: string; mg: number; group?: ImpactGroup }[] {
  const acc = new Map<string, { key: string; name: string; mg: number; group?: ImpactGroup }>();
  for (const day of days) {
    for (const meal of dayMeals(day)) {
      for (const ing of meal.ingredients) {
        const cur = acc.get(ing.key) ?? { key: ing.key, name: ing.name, mg: 0, group: ing.group };
        cur.group ??= ing.group;
        cur.mg += ing.nutrients.purines || 0;
        acc.set(ing.key, cur);
      }
    }
  }
  return [...acc.values()]
    .filter((x) => x.mg > 0)
    .sort((a, b) => b.mg - a.mg)
    .slice(0, n)
    .map((x) => ({ ...x, mg: Math.round(x.mg) }));
}

export function weeklyStats(days: Map<string, Day>, start: string, limits: Limits, health: HealthEntry[]): WeeklyStats {
  const keys = eachDay(start, addDays(start, 6));
  const list = keys.map((k) => days.get(k)).filter((d): d is Day => !!d);
  const logged = list.filter(isLogged);
  const avg = zeroNutrients();
  let water = 0;
  let over = 0;
  let warn = 0;
  let waterMet = 0;
  for (const d of logged) {
    const t = dayTotals(d);
    for (const k of NUTRIENT_KEYS) avg[k] += t[k];
    if (t.purines > limits.purines.max) over++;
    else if (t.purines > limits.purines.warn) warn++;
  }
  for (const d of list) {
    water += d.waterMl || 0;
    if ((d.waterMl || 0) >= limits.water.target) waterMet++;
  }
  if (logged.length) for (const k of NUTRIENT_KEYS) avg[k] = Math.round(avg[k] / logged.length);
  const inWeek = health.filter((h) => h.date >= keys[0] && h.date <= keys[6]);
  const uric = inWeek.filter((h) => h.kind === 'uric' && typeof h.value === 'number').sort((a, b) => a.date.localeCompare(b.date)).pop()?.value;
  return {
    daysLogged: logged.length,
    meals: logged.reduce((n, d) => n + dayMeals(d).length, 0),
    avg,
    avgWater: list.length ? Math.round(water / 7) : 0,
    purineDaysOver: over,
    purineDaysWarn: warn,
    waterDaysMet: waterMet,
    topPurineSources: topPurineSources(logged, 5),
    flares: inWeek.filter((h) => h.kind === 'flare').length,
    uric,
  };
}

/** Week (Mon–Sun) before the current one; the report is about a finished week. */
export function lastFullWeek(today = todayKey()): { start: string; end: string; id: string } {
  const start = addDays(startOfWeek(today), -7);
  return { start, end: addDays(start, 6), id: isoWeekId(start) };
}
