import type { Day } from '../lib/types';
import { addDays, todayKey } from '../lib/dates';
import { applyTheme } from '../lib/theme';
import { defaultBottles, defaultUser } from './defaults';
import { clearDraft } from './draft';
import { isFirebaseConfigured, loadFirebase } from './firebase';
import { LocalRepo } from './localRepo';
import { repairDayKeys } from './actions';
import { deepMerge, type Repo, type Unsub } from './repo';
import { getRepo, setRepo, toast, useApp } from './store';
import { watchToday } from './today';

const DEMO_FLAG = 'pc.demo';
const LIVE_BACK = 62;
const LIVE_AHEAD = 14;

let unsubs: Unsub[] = [];

function detach() {
  for (const u of unsubs) u();
  unsubs = [];
  setRepo(null);
}

function mergeDays(incoming: Day[], range?: [string, string]) {
  useApp.setState((s) => {
    const next = new Map(s.days);
    if (range) for (const k of next.keys()) if (k >= range[0] && k <= range[1]) next.delete(k);
    for (const d of incoming) next.set(d.date, d);
    return { days: next };
  });
}

function attach(repo: Repo, info: { uid?: string; name?: string; email?: string; photo?: string }) {
  detach();
  setRepo(repo);
  const from = addDays(todayKey(), -LIVE_BACK);
  const to = addDays(todayKey(), LIVE_AHEAD);
  useApp.setState({
    session: { status: 'ready', backend: repo.kind, ...info },
    userLoaded: false,
    days: new Map(),
    library: new Map(),
    hoard: [],
    health: [],
    reports: [],
    liveRange: [from, to],
  });

  let seeded = false;
  unsubs.push(
    repo.watchUser((u, meta) => {
      if (!u) {
        // Only create the keeper's profile when the server confirms it doesn't exist.
        if (!meta.fromCache && !seeded) {
          seeded = true;
          const fresh = defaultUser();
          if (info.name) fresh.profile.name = info.name.split(' ')[0];
          repo.saveUser(fresh).catch(console.error);
          for (const b of defaultBottles()) repo.putHoard(b).catch(console.error);
        }
        return;
      }
      const user = deepMerge(defaultUser(), u);
      applyTheme(user.settings.theme);
      useApp.setState({ user, userLoaded: true });
    }),
    repo.watchDays(from, to, (days) => mergeDays(days, [from, to])),
    repo.watchLibrary((items) => useApp.setState({ library: new Map(items.map((i) => [i.key, i])) })),
    repo.watchHoard((items) => useApp.setState({ hoard: items })),
    repo.watchHealth((items) => useApp.setState({ health: items })),
    repo.watchReports((items) => useApp.setState({ reports: items })),
  );
  if (repo.kind === 'firebase') repairOnce(info.uid ?? 'anon');
}

/** Once per account and device: rebuild the day index that the old putMeal kept overwriting. */
function repairOnce(uid: string) {
  const flag = `pc.repair.dayKeys.${uid}`;
  try {
    if (localStorage.getItem(flag)) return;
  } catch {
    return;
  }
  window.setTimeout(() => {
    repairDayKeys()
      .then(() => localStorage.setItem(flag, String(Date.now())))
      .catch(console.error);
  }, 4000);
}

/** Fetch days outside the live window once (history charts, old diary pages). */
export async function ensureRange(from: string, to: string) {
  const { liveRange } = useApp.getState();
  if (liveRange && from >= liveRange[0] && to <= liveRange[1]) return;
  const days = await getRepo().getDays(from, to);
  mergeDays(days);
}

export async function bootstrap() {
  applyTheme(defaultUser().settings.theme);
  window.addEventListener('online', () => useApp.setState({ online: true }));
  window.addEventListener('offline', () => useApp.setState({ online: false }));
  watchToday();

  if (!isFirebaseConfigured) {
    attach(new LocalRepo(), { name: 'Guardián' });
    return;
  }
  try {
    const { auth, db } = await loadFirebase();
    const { onAuthStateChanged } = await import('firebase/auth');
    onAuthStateChanged(auth, async (u) => {
      if (u) {
        localStorage.removeItem(DEMO_FLAG);
        const { FirestoreRepo } = await import('./firestoreRepo');
        attach(new FirestoreRepo(db, u.uid), {
          uid: u.uid,
          name: u.displayName ?? undefined,
          email: u.email ?? undefined,
          photo: u.photoURL ?? undefined,
        });
      } else if (localStorage.getItem(DEMO_FLAG)) {
        attach(new LocalRepo(), { name: 'Guardián' });
      } else {
        detach();
        useApp.setState({ session: { status: 'signed-out', backend: null } });
      }
    });
  } catch (err) {
    console.error(err);
    attach(new LocalRepo(), { name: 'Guardián' });
    toast('No pude conectar con Firebase. Estás en modo demo.', { tone: 'warn' });
  }
}

export async function signInWithGoogle() {
  const { auth } = await loadFirebase();
  const { GoogleAuthProvider, signInWithPopup, signInWithRedirect } = await import('firebase/auth');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    await signInWithPopup(auth, provider);
  } catch (err) {
    const code = (err as { code?: string }).code ?? '';
    if (code.includes('popup-blocked') || code.includes('operation-not-supported')) await signInWithRedirect(auth, provider);
    else if (!code.includes('popup-closed') && !code.includes('cancelled-popup')) {
      toast('No se pudo iniciar sesión. Inténtalo otra vez.', { tone: 'danger' });
      throw err;
    }
  }
}

export async function signOutKeeper() {
  clearDraft();
  if (useApp.getState().session.backend === 'local') {
    localStorage.removeItem(DEMO_FLAG);
    detach();
    useApp.setState({ session: { status: isFirebaseConfigured ? 'signed-out' : 'loading', backend: null } });
    if (!isFirebaseConfigured) attach(new LocalRepo(), { name: 'Guardián' });
    return;
  }
  const { auth } = await loadFirebase();
  const { signOut } = await import('firebase/auth');
  await signOut(auth);
}

export function enterDemo() {
  localStorage.setItem(DEMO_FLAG, '1');
  attach(new LocalRepo(), { name: 'Guardián' });
}
