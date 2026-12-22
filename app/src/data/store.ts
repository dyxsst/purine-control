import { create } from 'zustand';
import type { Day, HealthEntry, HoardItem, LibraryItem, UserDoc, WeeklyReport } from '../lib/types';
import { todayKey } from '../lib/dates';
import { defaultUser } from './defaults';
import type { Repo } from './repo';

export interface Toast {
  id: number;
  text: string;
  tone?: 'info' | 'ok' | 'warn' | 'danger';
  action?: { label: string; run: () => void };
  ttl?: number;
}

export interface Session {
  status: 'loading' | 'signed-out' | 'ready';
  backend: 'firebase' | 'local' | null;
  uid?: string;
  name?: string;
  email?: string;
  photo?: string;
}

export interface AppState {
  session: Session;
  user: UserDoc;
  userLoaded: boolean;
  days: Map<string, Day>;
  /** [from, to] covered by the live listener; anything outside was fetched once. */
  liveRange: [string, string] | null;
  library: Map<string, LibraryItem>;
  hoard: HoardItem[];
  health: HealthEntry[];
  reports: WeeklyReport[];
  selectedDate: string;
  /** When the app last came back after a while in the background; 0 until then. */
  resumedAt: number;
  /** Set by "Anotar" in the nav: the composer takes the focus and clears it. */
  compose: number;
  /** A meal to open and scroll to in the diary (the "Revisar" button of a toast). */
  openMeal: string | null;
  toasts: Toast[];
  celebrate: string | null;
  online: boolean;
  updateReady: (() => void) | null;
  /** Bumped when AI settings stored outside the store (own key, provider) change. */
  aiNonce: number;
}

export const useApp = create<AppState>(() => ({
  session: { status: 'loading', backend: null },
  user: defaultUser(),
  userLoaded: false,
  days: new Map(),
  liveRange: null,
  library: new Map(),
  hoard: [],
  health: [],
  reports: [],
  selectedDate: todayKey(),
  resumedAt: 0,
  compose: 0,
  openMeal: null,
  toasts: [],
  celebrate: null,
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  updateReady: null,
  aiNonce: 0,
}));

let repo: Repo | null = null;

export function setRepo(r: Repo | null) {
  repo = r;
}

export function getRepo(): Repo {
  if (!repo) throw new Error('No hay almacenamiento activo');
  return repo;
}

export function hasRepo(): boolean {
  return repo !== null;
}

let toastSeq = 0;

export function toast(text: string, opts: Omit<Toast, 'id' | 'text'> = {}) {
  const id = ++toastSeq;
  useApp.setState((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, ...opts }] }));
  const ttl = opts.ttl ?? (opts.action ? 6000 : 3200);
  window.setTimeout(() => dismissToast(id), ttl);
  return id;
}

export function dismissToast(id: number) {
  useApp.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
}

/**
 * Waits for a write to be confirmed, but not forever. Firestore saves on the device at once and
 * confirms only when the server answers, so without a connection the promise never settles and a
 * "Guardar" button would spin until the signal came back. The change is safe either way.
 */
export function settle(promise: Promise<unknown>, ms = 8000): Promise<void> {
  if (navigator.onLine === false) {
    bg(promise);
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    let waiting = true;
    const timer = setTimeout(() => {
      waiting = false;
      resolve();
    }, ms);
    promise.then(
      () => {
        clearTimeout(timer);
        resolve();
      },
      (err) => {
        clearTimeout(timer);
        if (waiting) reject(err);
        else bg(Promise.reject(err)); // too late for the caller, but the keeper still hears about it
      },
    );
  });
}

/** Report a failed background write without blocking the UI. */
export function bg(promise: Promise<unknown>, what = 'guardar') {
  promise.catch((err) => {
    console.error(err);
    toast(`No se pudo ${what}. Revisa la conexión e inténtalo de nuevo.`, { tone: 'danger' });
  });
}
