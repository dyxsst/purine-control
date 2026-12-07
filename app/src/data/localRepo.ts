import { createStore, del, entries, set, clear, type UseStore } from 'idb-keyval';
import type { Day, HealthEntry, HoardItem, LibraryItem, Meal, UserDoc, WeeklyReport } from '../lib/types';
import { deepMerge, emptyDay, normalizeDay, type DeepPartial, type Repo, type Unsub } from './repo';

type Listener<T> = (v: T) => void;

/** Demo mode: everything lives in this browser's IndexedDB. Same contract as Firestore. */
export class LocalRepo implements Repo {
  kind = 'local' as const;
  private store: UseStore;
  private ready: Promise<void>;
  private user: UserDoc | null = null;
  private days = new Map<string, Day>();
  private library = new Map<string, LibraryItem>();
  private hoard = new Map<string, HoardItem>();
  private health = new Map<string, HealthEntry>();
  private reports = new Map<string, WeeklyReport>();
  private listeners = {
    user: new Set<Listener<UserDoc | null>>(),
    days: new Set<{ from: string; to: string; cb: Listener<Day[]> }>(),
    library: new Set<Listener<LibraryItem[]>>(),
    hoard: new Set<Listener<HoardItem[]>>(),
    health: new Set<Listener<HealthEntry[]>>(),
    reports: new Set<Listener<WeeklyReport[]>>(),
  };

  constructor(dbName = 'purine-control-demo') {
    this.store = createStore(dbName, 'kv');
    this.ready = this.load();
  }

  private async load() {
    try {
      for (const [k, v] of await entries<string, unknown>(this.store)) {
        const [kind, id] = String(k).split(':');
        if (kind === 'user') this.user = v as UserDoc;
        else if (kind === 'day') this.days.set(id, normalizeDay(v as Day));
        else if (kind === 'lib') this.library.set(id, v as LibraryItem);
        else if (kind === 'hoard') this.hoard.set(id, v as HoardItem);
        else if (kind === 'health') this.health.set(id, v as HealthEntry);
        else if (kind === 'report') this.reports.set(id, v as WeeklyReport);
      }
    } catch (err) {
      console.warn('Demo store unavailable, running in memory only', err);
    }
  }

  private persist(key: string, value: unknown) {
    set(key, value, this.store).catch(() => undefined);
  }
  private remove(key: string) {
    del(key, this.store).catch(() => undefined);
  }

  private emitUser() {
    for (const l of this.listeners.user) l(this.user);
  }
  private emitDays() {
    for (const { from, to, cb } of this.listeners.days) cb([...this.days.values()].filter((d) => d.date >= from && d.date <= to));
  }
  private emitList<T>(set: Set<Listener<T[]>>, map: Map<string, T>) {
    const list = [...map.values()];
    for (const l of set) l(list);
  }

  private watch<T>(set: Set<Listener<T>>, cb: Listener<T>, initial: () => T): Unsub {
    set.add(cb);
    this.ready.then(() => set.has(cb) && cb(initial()));
    return () => set.delete(cb);
  }

  watchUser(cb: (u: UserDoc | null, meta: { fromCache: boolean }) => void) {
    const wrapped: Listener<UserDoc | null> = (u) => cb(u, { fromCache: false });
    return this.watch(this.listeners.user, wrapped, () => this.user);
  }
  watchDays(from: string, to: string, cb: Listener<Day[]>) {
    const entry = { from, to, cb };
    this.listeners.days.add(entry);
    this.ready.then(() => this.listeners.days.has(entry) && cb([...this.days.values()].filter((d) => d.date >= from && d.date <= to)));
    return () => this.listeners.days.delete(entry);
  }
  watchLibrary(cb: Listener<LibraryItem[]>) {
    return this.watch(this.listeners.library, cb, () => [...this.library.values()]);
  }
  watchHoard(cb: Listener<HoardItem[]>) {
    return this.watch(this.listeners.hoard, cb, () => [...this.hoard.values()]);
  }
  watchHealth(cb: Listener<HealthEntry[]>) {
    return this.watch(this.listeners.health, cb, () => [...this.health.values()]);
  }
  watchReports(cb: Listener<WeeklyReport[]>) {
    return this.watch(this.listeners.reports, cb, () => [...this.reports.values()]);
  }

  async getDays(from: string, to: string) {
    await this.ready;
    return [...this.days.values()].filter((d) => d.date >= from && d.date <= to);
  }
  async getAllDays() {
    await this.ready;
    return [...this.days.values()];
  }
  async getDaysWithKey(key: string) {
    await this.ready;
    return [...this.days.values()].filter((d) => d.keys.includes(key));
  }

  async saveUser(patch: DeepPartial<UserDoc>) {
    await this.ready;
    this.user = deepMerge(this.user ?? ({} as UserDoc), patch);
    this.persist('user', this.user);
    this.emitUser();
  }

  private touchDay(date: string, fn: (d: Day) => Day) {
    const next = fn(structuredClone(this.days.get(date) ?? emptyDay(date)));
    next.updatedAt = Date.now();
    this.days.set(date, next);
    this.persist(`day:${date}`, next);
    this.emitDays();
  }

  async putMeal(date: string, meal: Meal, keys: string[]) {
    await this.ready;
    this.touchDay(date, (d) => {
      d.meals[meal.id] = meal;
      d.keys = [...new Set([...d.keys, ...keys])];
      return d;
    });
  }
  async setDayKeys(days: { date: string; keys: string[] }[]) {
    await this.ready;
    for (const { date, keys } of days)
      this.touchDay(date, (d) => {
        d.keys = keys;
        return d;
      });
  }
  async deleteMeal(date: string, mealId: string) {
    await this.ready;
    this.touchDay(date, (d) => {
      delete d.meals[mealId];
      return d;
    });
  }
  async addWater(date: string, deltaMl: number) {
    await this.ready;
    this.touchDay(date, (d) => ({ ...d, waterMl: Math.max(0, (d.waterMl || 0) + deltaMl) }));
  }
  async setWater(date: string, ml: number) {
    await this.ready;
    this.touchDay(date, (d) => ({ ...d, waterMl: Math.max(0, ml) }));
  }
  async putDays(days: Day[]) {
    await this.ready;
    for (const d of days) {
      const clean = normalizeDay(d);
      this.days.set(d.date, clean);
      this.persist(`day:${d.date}`, clean);
    }
    this.emitDays();
  }
  async putLibrary(items: LibraryItem[]) {
    await this.ready;
    for (const i of items) {
      this.library.set(i.key, i);
      this.persist(`lib:${i.key}`, i);
    }
    this.emitList(this.listeners.library, this.library);
  }
  async deleteLibrary(keys: string[]) {
    await this.ready;
    for (const k of keys) {
      this.library.delete(k);
      this.remove(`lib:${k}`);
    }
    this.emitList(this.listeners.library, this.library);
  }
  async putHoard(item: HoardItem) {
    await this.ready;
    this.hoard.set(item.id, item);
    this.persist(`hoard:${item.id}`, item);
    this.emitList(this.listeners.hoard, this.hoard);
  }
  async deleteHoard(id: string) {
    await this.ready;
    this.hoard.delete(id);
    this.remove(`hoard:${id}`);
    this.emitList(this.listeners.hoard, this.hoard);
  }
  async putHealth(entry: HealthEntry) {
    await this.ready;
    this.health.set(entry.id, entry);
    this.persist(`health:${entry.id}`, entry);
    this.emitList(this.listeners.health, this.health);
  }
  async deleteHealth(id: string) {
    await this.ready;
    this.health.delete(id);
    this.remove(`health:${id}`);
    this.emitList(this.listeners.health, this.health);
  }
  async putReport(report: WeeklyReport) {
    await this.ready;
    this.reports.set(report.id, report);
    this.persist(`report:${report.id}`, report);
    this.emitList(this.listeners.reports, this.reports);
  }
  async wipeAll() {
    await this.ready;
    await clear(this.store).catch(() => undefined);
    this.user = null;
    this.days.clear();
    this.library.clear();
    this.hoard.clear();
    this.health.clear();
    this.reports.clear();
    this.emitUser();
    this.emitDays();
    this.emitList(this.listeners.library, this.library);
    this.emitList(this.listeners.hoard, this.hoard);
    this.emitList(this.listeners.health, this.health);
    this.emitList(this.listeners.reports, this.reports);
  }
}
