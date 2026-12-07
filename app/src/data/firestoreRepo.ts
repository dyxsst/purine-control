import {
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  documentId,
  FieldPath,
  getDocs,
  increment,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type CollectionReference,
  type Firestore,
} from 'firebase/firestore';
import type { Day, HealthEntry, HoardItem, LibraryItem, Meal, UserDoc, WeeklyReport } from '../lib/types';
import { normalizeDay, type DeepPartial, type Repo, type Unsub } from './repo';

const BATCH = 400;

export class FirestoreRepo implements Repo {
  kind = 'firebase' as const;
  private db: Firestore;
  private uid: string;

  constructor(db: Firestore, uid: string) {
    this.db = db;
    this.uid = uid;
  }

  private userRef() {
    return doc(this.db, 'users', this.uid);
  }
  private col(name: 'days' | 'library' | 'hoard' | 'health' | 'reports') {
    return collection(this.db, 'users', this.uid, name) as CollectionReference;
  }
  private dayRef(date: string) {
    return doc(this.col('days'), date);
  }

  private watchCol<T>(name: 'library' | 'hoard' | 'health' | 'reports', cb: (items: T[]) => void): Unsub {
    return onSnapshot(
      this.col(name),
      (snap) => cb(snap.docs.map((d) => d.data() as T)),
      (err) => console.error(`watch ${name}`, err),
    );
  }

  watchUser(cb: (u: UserDoc | null, meta: { fromCache: boolean }) => void) {
    return onSnapshot(
      this.userRef(),
      { includeMetadataChanges: true },
      (snap) => cb(snap.exists() ? (snap.data() as UserDoc) : null, { fromCache: snap.metadata.fromCache }),
      (err) => console.error('watch user', err),
    );
  }
  watchDays(from: string, to: string, cb: (days: Day[]) => void) {
    const q = query(this.col('days'), where(documentId(), '>=', from), where(documentId(), '<=', to));
    return onSnapshot(
      q,
      (snap) => cb(snap.docs.map((d) => normalizeDay({ ...(d.data() as Day), date: d.id }))),
      (err) => console.error('watch days', err),
    );
  }
  watchLibrary(cb: (items: LibraryItem[]) => void) {
    return this.watchCol('library', cb);
  }
  watchHoard(cb: (items: HoardItem[]) => void) {
    return this.watchCol('hoard', cb);
  }
  watchHealth(cb: (items: HealthEntry[]) => void) {
    return this.watchCol('health', cb);
  }
  watchReports(cb: (items: WeeklyReport[]) => void) {
    return this.watchCol('reports', cb);
  }

  async getDays(from: string, to: string) {
    const snap = await getDocs(query(this.col('days'), where(documentId(), '>=', from), where(documentId(), '<=', to)));
    return snap.docs.map((d) => normalizeDay({ ...(d.data() as Day), date: d.id }));
  }
  async getAllDays() {
    const snap = await getDocs(this.col('days'));
    return snap.docs.map((d) => normalizeDay({ ...(d.data() as Day), date: d.id }));
  }
  async getDaysWithKey(key: string) {
    const snap = await getDocs(query(this.col('days'), where('keys', 'array-contains', key)));
    return snap.docs.map((d) => normalizeDay({ ...(d.data() as Day), date: d.id }));
  }

  async saveUser(patch: DeepPartial<UserDoc>) {
    await setDoc(this.userRef(), { ...patch, updatedAt: Date.now() }, { merge: true });
  }

  async putMeal(date: string, meal: Meal, keys: string[]) {
    // mergeFields replaces this one meal wholesale and leaves the other meals of the day untouched.
    // The ingredient index goes in a second write of the same batch: with "keys" inside mergeFields,
    // Firestore cleared the field before applying arrayUnion, so every meal replaced the day's
    // index instead of adding to it (and pantry fixes missed earlier meals of that day).
    const ref = this.dayRef(date);
    const b = writeBatch(this.db);
    b.set(ref, { date, meals: { [meal.id]: meal }, updatedAt: Date.now() }, { mergeFields: [new FieldPath('meals', meal.id), 'date', 'updatedAt'] });
    if (keys.length) b.update(ref, { keys: arrayUnion(...keys) });
    await b.commit();
  }
  async deleteMeal(date: string, mealId: string) {
    await updateDoc(this.dayRef(date), new FieldPath('meals', mealId), deleteField(), 'updatedAt', Date.now());
  }
  async addWater(date: string, deltaMl: number) {
    await setDoc(this.dayRef(date), { date, waterMl: increment(deltaMl), updatedAt: Date.now() }, { merge: true });
  }
  async setWater(date: string, ml: number) {
    await setDoc(this.dayRef(date), { date, waterMl: Math.max(0, ml), updatedAt: Date.now() }, { merge: true });
  }

  private async batched<T>(items: T[], fn: (b: ReturnType<typeof writeBatch>, item: T) => void) {
    for (let i = 0; i < items.length; i += BATCH) {
      const b = writeBatch(this.db);
      for (const item of items.slice(i, i + BATCH)) fn(b, item);
      await b.commit();
    }
  }

  async putDays(days: Day[]) {
    await this.batched(days, (b, d) => b.set(this.dayRef(d.date), { ...normalizeDay(d), updatedAt: Date.now() }));
  }
  async setDayKeys(days: { date: string; keys: string[] }[]) {
    await this.batched(days, (b, d) => b.update(this.dayRef(d.date), { keys: d.keys }));
  }
  async putLibrary(items: LibraryItem[]) {
    await this.batched(items, (b, i) => b.set(doc(this.col('library'), i.key), i));
  }
  async deleteLibrary(keys: string[]) {
    await this.batched(keys, (b, k) => b.delete(doc(this.col('library'), k)));
  }
  async putHoard(item: HoardItem) {
    await setDoc(doc(this.col('hoard'), item.id), item);
  }
  async deleteHoard(id: string) {
    await deleteDoc(doc(this.col('hoard'), id));
  }
  async putHealth(entry: HealthEntry) {
    await setDoc(doc(this.col('health'), entry.id), entry);
  }
  async deleteHealth(id: string) {
    await deleteDoc(doc(this.col('health'), id));
  }
  async putReport(report: WeeklyReport) {
    await setDoc(doc(this.col('reports'), report.id), report);
  }

  async wipeAll() {
    for (const name of ['days', 'library', 'hoard', 'health', 'reports'] as const) {
      const snap = await getDocs(this.col(name));
      await this.batched(snap.docs, (b, d) => b.delete(d.ref));
    }
    await deleteDoc(this.userRef());
  }
}
