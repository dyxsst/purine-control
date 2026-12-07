import type { Day, HealthEntry, HoardItem, LibraryItem, Meal, UserDoc, WeeklyReport } from '../lib/types';

export type Unsub = () => void;

/**
 * Storage contract shared by Firestore (signed-in) and the on-device demo store.
 * Writes are fire-and-forget friendly: Firestore applies them to its local cache and
 * notifies watchers immediately, even offline, and syncs when the connection returns.
 */
export interface Repo {
  kind: 'firebase' | 'local';
  /** `fromCache` is true when Firestore answered from its offline cache (the doc may exist on the server). */
  watchUser(cb: (u: UserDoc | null, meta: { fromCache: boolean }) => void): Unsub;
  watchDays(from: string, to: string, cb: (days: Day[]) => void): Unsub;
  watchLibrary(cb: (items: LibraryItem[]) => void): Unsub;
  watchHoard(cb: (items: HoardItem[]) => void): Unsub;
  watchHealth(cb: (items: HealthEntry[]) => void): Unsub;
  watchReports(cb: (items: WeeklyReport[]) => void): Unsub;

  getDays(from: string, to: string): Promise<Day[]>;
  getAllDays(): Promise<Day[]>;
  getDaysWithKey(key: string): Promise<Day[]>;

  saveUser(patch: DeepPartial<UserDoc>): Promise<void>;
  putMeal(date: string, meal: Meal, keys: string[]): Promise<void>;
  deleteMeal(date: string, mealId: string): Promise<void>;
  addWater(date: string, deltaMl: number): Promise<void>;
  setWater(date: string, ml: number): Promise<void>;
  /** Overwrites whole day documents (imports, pantry propagation). */
  putDays(days: Day[]): Promise<void>;
  /** Rewrites only the ingredient index of these days. */
  setDayKeys(days: { date: string; keys: string[] }[]): Promise<void>;
  putLibrary(items: LibraryItem[]): Promise<void>;
  deleteLibrary(keys: string[]): Promise<void>;
  putHoard(item: HoardItem): Promise<void>;
  deleteHoard(id: string): Promise<void>;
  putHealth(entry: HealthEntry): Promise<void>;
  deleteHealth(id: string): Promise<void>;
  putReport(report: WeeklyReport): Promise<void>;
  /** Deletes every document of this keeper. */
  wipeAll(): Promise<void>;
}

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? (T[K] extends unknown[] ? T[K] : DeepPartial<T[K]>) : T[K] };

export function emptyDay(date: string): Day {
  return { date, meals: {}, waterMl: 0, keys: [], updatedAt: Date.now() };
}

export function normalizeDay(raw: Partial<Day> & { date: string }): Day {
  return {
    date: raw.date,
    meals: raw.meals ?? {},
    waterMl: Number(raw.waterMl) > 0 ? Number(raw.waterMl) : 0,
    keys: Array.isArray(raw.keys) ? raw.keys : [],
    updatedAt: raw.updatedAt ?? 0,
  };
}

export function dayKeysOf(day: Day): string[] {
  const set = new Set<string>();
  for (const m of Object.values(day.meals)) for (const i of m.ingredients) set.add(i.key);
  return [...set];
}

/** Recursive merge: plain objects merge, arrays and primitives replace. */
export function deepMerge<T>(base: T, patch: unknown): T {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return (patch as T) ?? base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
    if (v === undefined) continue;
    const cur = out[k];
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && cur && typeof cur === 'object' && !Array.isArray(cur) ? deepMerge(cur, v) : v;
  }
  return out as T;
}
