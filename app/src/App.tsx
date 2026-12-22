import { Fragment, lazy, Suspense, useEffect, useRef } from 'react';
import { BrowserRouter, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { BookOpenText, Castle, CloudOff, FlaskConical, Plus, ScrollText, Sparkles } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useApp } from './data/store';
import { isFirebaseConfigured } from './data/firebase';
import { signInWithGoogle } from './data/session';
import { Celebration, ConfirmHost, Toasts } from './components/ui';
import Ember from './components/Ember';
import DiaryPage from './features/diary/DiaryPage';
import SignIn from './features/SignIn';

const HistoryPage = lazy(() => import('./features/history/HistoryPage'));
const OraclePage = lazy(() => import('./features/oracle/OraclePage'));
const LairPage = lazy(() => import('./features/lair/LairPage'));
const PantryPage = lazy(() => import('./features/pantry/PantryPage'));
const HoardPage = lazy(() => import('./features/hoard/HoardPage'));
const HealthPage = lazy(() => import('./features/health/HealthPage'));
const ReportsPage = lazy(() => import('./features/report/ReportsPage'));
const ImportPage = lazy(() => import('./features/import/ImportPage'));

const NAV = [
  { to: '/', label: 'Diario', icon: BookOpenText, end: true },
  { to: '/pergamino', label: 'Pergamino', icon: ScrollText },
  { to: '/oraculo', label: 'Oráculo', icon: Sparkles },
  { to: '/guarida', label: 'Guarida', icon: Castle },
];

/** One tap from anywhere to the composer, which sits below the fold in the diary on a phone. */
function LogButton() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className="nav-log"
      onClick={() => {
        useApp.setState({ compose: Date.now() });
        if (pathname !== '/') navigate('/');
      }}
    >
      <span className="nav-pill">
        <Plus aria-hidden="true" />
      </span>
      <span>Anotar</span>
    </button>
  );
}

function Banners() {
  const backend = useApp((s) => s.session.backend);
  const online = useApp((s) => s.online);
  return (
    <>
      {backend === 'local' && (
        <div className="banner" role="note">
          <FlaskConical />
          <span>Modo demo: los datos viven solo en este dispositivo.</span>
          {isFirebaseConfigured && <button onClick={() => signInWithGoogle()}>Entrar con Google</button>}
        </div>
      )}
      {!online && (
        <div className="banner banner--offline" role="status">
          <CloudOff />
          <span>Sin conexión. Puedes seguir anotando: se sincroniza cuando vuelvas.</span>
        </div>
      )}
    </>
  );
}

/** "Revisar" on a toast can be tapped from any tab: the meal opens in the diary. */
function OpenMealRoute() {
  const wanted = useApp((s) => s.openMeal !== null);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (!wanted) return;
    if (pathname !== '/') navigate('/');
    // The meal's card has already taken the request by now. Still here means the meal is gone.
    else useApp.setState({ openMeal: null });
  }, [wanted, pathname, navigate]);
  return null;
}

function UpdatePrompt() {
  const registration = useRef<ServiceWorkerRegistration | undefined>(undefined);
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, r) {
      registration.current = r;
    },
  });
  // The browser looks for a new version only when the page loads, and an installed app can go days
  // without loading. Look again when it comes back.
  const resumedAt = useApp((s) => s.resumedAt);
  useEffect(() => {
    if (resumedAt && navigator.onLine) registration.current?.update().catch(() => undefined);
  }, [resumedAt]);
  useEffect(() => {
    useApp.setState({ updateReady: needRefresh ? () => updateServiceWorker(true) : null });
  }, [needRefresh, updateServiceWorker]);
  if (!needRefresh) return null;
  return (
    <div className="banner" role="status">
      <Sparkles />
      <span>Hay una versión nueva de la guarida.</span>
      <button onClick={() => updateServiceWorker(true)}>Actualizar</button>
    </div>
  );
}

function Loading() {
  return (
    <div className="page" style={{ placeItems: 'center', minHeight: '70dvh' }}>
      <div className="empty">
        <Ember mood="satisfecho" size={120} />
        <p className="muted">Despertando al dragón…</p>
      </div>
    </div>
  );
}

export default function App() {
  const status = useApp((s) => s.session.status);
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');

  return (
    <BrowserRouter basename={base}>
      {status === 'signed-out' ? (
        <SignIn />
      ) : status === 'loading' ? (
        <Loading />
      ) : (
        <div className="shell">
          <nav className="nav" aria-label="Secciones">
            <div className="brand">
              <Ember mood="feliz" size={40} title="Purine Control" />
              <span>Purine Control</span>
            </div>
            {NAV.map(({ to, label, icon: Icon, end }, i) => (
              <Fragment key={to}>
                {i === NAV.length / 2 && <LogButton />}
                <NavLink to={to} end={end}>
                  <span className="nav-pill">
                    <Icon aria-hidden="true" />
                  </span>
                  <span>{label}</span>
                </NavLink>
              </Fragment>
            ))}
          </nav>
          <main>
            <UpdatePrompt />
            <Banners />
            <Suspense fallback={<Loading />}>
              <Routes>
                <Route path="/" element={<DiaryPage />} />
                <Route path="/pergamino" element={<HistoryPage />} />
                <Route path="/oraculo" element={<OraclePage />} />
                <Route path="/guarida" element={<LairPage />} />
                <Route path="/guarida/despensa" element={<PantryPage />} />
                <Route path="/tesoro" element={<HoardPage />} />
                <Route path="/salud" element={<HealthPage />} />
                <Route path="/cronica" element={<ReportsPage />} />
                <Route path="/importar" element={<ImportPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </main>
        </div>
      )}
      <OpenMealRoute />
      <Toasts />
      <ConfirmHost />
      <Celebration />
    </BrowserRouter>
  );
}
