import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Bot,
  ChevronRight,
  Database,
  Download,
  FileUp,
  FlaskConical,
  HeartPulse,
  History,
  KeyRound,
  LogIn,
  LogOut,
  Palette,
  Refrigerator,
  Scale,
  ScrollText,
  Trash2,
  Trophy,
  UserRound,
  Gem,
} from 'lucide-react';
import Ember from '../../components/Ember';
import { Seg, Sheet, ask } from '../../components/ui';
import { saveLimits, saveProfile, saveSettings, checkBadges } from '../../data/actions';
import { makeBackup, parseBackup, restoreBackup } from '../../data/backup';
import { AI_MODELS, isFirebaseConfigured } from '../../data/firebase';
import { CONDITION_LABELS } from '../../data/defaults';
import { clearDraft } from '../../data/draft';
import { signInWithGoogle, signOutKeeper } from '../../data/session';
import { getRepo, toast, useApp } from '../../data/store';
import { drinkLimits } from '../../data/impact';
import { REFERENCE_CITATION } from '../../data/purineReference';
import { aiStatus, getOwnKey, getPreferredVia, readAILog, runAI, setOwnKey, setPreferredVia, type AIErrorKind, type AILogEntry } from '../../ai/provider';
import { BADGES } from '../../lib/badges';
import { download, mealsCsv } from '../../lib/csv';
import { ACTIVITY_LABELS, PURINE_PRESETS, computeLimits } from '../../lib/limits';
import { fmt } from '../../lib/nutrients';
import { currentStreak, dayMeals, isLogged, longestStreak } from '../../lib/stats';
import { THEME_PRESETS, applyTheme, buildTheme } from '../../lib/theme';
import type { Activity, Condition, Limits, Profile, Settings, ThemeMode, ThemePreset } from '../../lib/types';
import { useAI, useHoard } from '../shared/hooks';
import './lair.css';

function Section({ icon: Icon, title, hint, children, id }: { icon: typeof UserRound; title: string; hint?: string; children: React.ReactNode; id?: string }) {
  return (
    <details className="lair-sec lair-fold" id={id} open={typeof location !== 'undefined' && location.hash === `#${id}` ? true : undefined}>
      <summary>
        <Icon className="lair-fold__icon" aria-hidden="true" />
        <span className="lair-fold__text">
          <span className="lair-fold__title">{title}</span>
          {hint && <span className="lair-fold__hint">{hint}</span>}
        </span>
        <ChevronRight className="lair-fold__chev" aria-hidden="true" />
      </summary>
      <div className="lair-fold__body">{children}</div>
    </details>
  );
}

// ---------------------------------------------------------------- profile

function ProfileForm() {
  const stored = useApp((s) => s.user.profile);
  const [p, setP] = useState<Profile>(stored);
  const dirty = JSON.stringify(p) !== JSON.stringify(stored);
  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => setP((x) => ({ ...x, [k]: v }));

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        saveProfile(p);
        toast('Perfil guardado', { tone: 'ok' });
      }}
    >
      <label className="field">
        <span>Nombre</span>
        <input value={p.name} onChange={(e) => set('name', e.target.value)} placeholder="¿Cómo te llamo?" autoComplete="given-name" />
      </label>
      <div className="field-row">
        <label className="field">
          <span>Sexo</span>
          <select value={p.sex} onChange={(e) => set('sex', e.target.value as Profile['sex'])}>
            <option value="male">Hombre</option>
            <option value="female">Mujer</option>
            <option value="other">Otro</option>
          </select>
        </label>
        <label className="field">
          <span>Edad</span>
          <input type="number" inputMode="numeric" min={1} max={120} value={p.age} onChange={(e) => set('age', Number(e.target.value))} />
        </label>
      </div>
      <div className="field-row">
        <label className="field">
          <span>Peso (kg)</span>
          <input type="number" inputMode="decimal" step="0.1" min={20} value={p.weightKg} onChange={(e) => set('weightKg', Number(e.target.value))} />
        </label>
        <label className="field">
          <span>Estatura (cm)</span>
          <input type="number" inputMode="numeric" min={80} value={p.heightCm} onChange={(e) => set('heightCm', Number(e.target.value))} />
        </label>
      </div>
      <label className="field">
        <span>Actividad física</span>
        <select value={p.activity} onChange={(e) => set('activity', e.target.value as Activity)}>
          {Object.entries(ACTIVITY_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <div className="field">
        <span>Condiciones y dieta</span>
        <div className="toggles">
          {(Object.keys(CONDITION_LABELS) as Condition[]).map((c) => (
            <button
              key={c}
              type="button"
              className="chip"
              aria-pressed={p.conditions.includes(c)}
              onClick={() => set('conditions', p.conditions.includes(c) ? p.conditions.filter((x) => x !== c) : [...p.conditions, c])}
            >
              {CONDITION_LABELS[c]}
            </button>
          ))}
        </div>
      </div>
      <label className="field">
        <span>Gustos y cosas a evitar (para el oráculo)</span>
        <textarea rows={2} value={p.foodNotes} onChange={(e) => set('foodNotes', e.target.value)} placeholder="p. ej. no me gusta el hígado; alérgico al maní; me encanta el arroz con guandú" />
      </label>
      <button className="btn btn--primary" disabled={!dirty}>
        Guardar perfil
      </button>
    </form>
  );
}

// ---------------------------------------------------------------- limits

const LIMIT_FIELDS: { label: string; unit: string; get: (l: Limits) => number; set: (l: Limits, v: number) => Limits }[] = [
  { label: 'Purinas: aviso desde', unit: 'mg', get: (l) => l.purines.warn, set: (l, v) => ({ ...l, purines: { ...l.purines, warn: v } }) },
  { label: 'Purinas: máximo', unit: 'mg', get: (l) => l.purines.max, set: (l, v) => ({ ...l, purines: { ...l.purines, max: v } }) },
  { label: 'Calorías: aviso desde', unit: 'kcal', get: (l) => l.calories.warn, set: (l, v) => ({ ...l, calories: { ...l.calories, warn: v } }) },
  { label: 'Calorías: máximo', unit: 'kcal', get: (l) => l.calories.max, set: (l, v) => ({ ...l, calories: { ...l.calories, max: v } }) },
  { label: 'Proteína: meta', unit: 'g', get: (l) => l.protein.target, set: (l, v) => ({ ...l, protein: { target: v } }) },
  { label: 'Carbohidratos: referencia', unit: 'g', get: (l) => l.carbs.target, set: (l, v) => ({ ...l, carbs: { target: v } }) },
  { label: 'Grasa: referencia', unit: 'g', get: (l) => l.fat.target, set: (l, v) => ({ ...l, fat: { target: v } }) },
  { label: 'Fibra: meta', unit: 'g', get: (l) => l.fiber.target, set: (l, v) => ({ ...l, fiber: { target: v } }) },
  { label: 'Sodio: máximo', unit: 'mg', get: (l) => l.sodium.max, set: (l, v) => ({ ...l, sodium: { max: v } }) },
  { label: 'Azúcar: máximo', unit: 'g', get: (l) => l.sugar.max, set: (l, v) => ({ ...l, sugar: { max: v } }) },
  { label: 'Agua: meta', unit: 'ml', get: (l) => l.water.target, set: (l, v) => ({ ...l, water: { target: v } }) },
  { label: 'Ácido úrico: meta', unit: 'mg/dL', get: (l) => l.uricTarget, set: (l, v) => ({ ...l, uricTarget: v }) },
  { label: 'Alcohol: aviso desde', unit: 'bebidas', get: (l) => drinkLimits(l).drinks.warn, set: (l, v) => ({ ...l, drinks: { ...drinkLimits(l).drinks, warn: v } }) },
  { label: 'Alcohol: máximo', unit: 'bebidas', get: (l) => drinkLimits(l).drinks.max, set: (l, v) => ({ ...l, drinks: { ...drinkLimits(l).drinks, max: v } }) },
  { label: 'Azucaradas: aviso desde', unit: 'latas', get: (l) => drinkLimits(l).sugaryDrinks.warn, set: (l, v) => ({ ...l, sugaryDrinks: { ...drinkLimits(l).sugaryDrinks, warn: v } }) },
  { label: 'Azucaradas: máximo', unit: 'latas', get: (l) => drinkLimits(l).sugaryDrinks.max, set: (l, v) => ({ ...l, sugaryDrinks: { ...drinkLimits(l).sugaryDrinks, max: v } }) },
];

function LimitsForm() {
  const stored = useApp((s) => s.user.limits);
  const profile = useApp((s) => s.user.profile);
  const [l, setL] = useState<Limits>(stored);
  const dirty = JSON.stringify(l) !== JSON.stringify(stored);
  const preset = PURINE_PRESETS.find((p) => p.max === l.purines.max && p.warn === l.purines.warn)?.id ?? 'custom';
  const dl = drinkLimits(l);
  const invalid = l.purines.warn > l.purines.max || l.calories.warn > l.calories.max || dl.drinks.warn > dl.drinks.max || dl.sugaryDrinks.warn > dl.sugaryDrinks.max;

  return (
    <div className="stack">
      <div className="stack-sm">
        <p className="field-label">Límite de purinas</p>
        <Seg
          label="Límite de purinas"
          value={preset}
          onChange={(id) => {
            const p = PURINE_PRESETS.find((x) => x.id === id);
            if (p) setL({ ...l, purines: { warn: p.warn, max: p.max } });
          }}
          options={[...PURINE_PRESETS.map((p) => ({ value: p.id as string, label: p.label })), ...(preset === 'custom' ? [{ value: 'custom', label: 'Personalizado' }] : [])]}
        />
        <p className="muted" style={{ fontSize: 'var(--t-xs)' }}>
          400 mg/día es el máximo que recomienda la guía japonesa para gota y ácido úrico alto. Si tu médico te dio otro número, úsalo.
        </p>
      </div>
      <div className="limits-grid">
        {LIMIT_FIELDS.map((f) => (
          <label className="field" key={f.label}>
            <span>
              {f.label} ({f.unit})
            </span>
            <input type="number" inputMode="decimal" min={0} step="any" value={f.get(l)} onChange={(e) => setL(f.set(l, Number(e.target.value)))} />
          </label>
        ))}
      </div>
      <p className="muted" style={{ fontSize: 'var(--t-xs)' }}>
        Una bebida estándar es una cerveza de 355 ml, una copa de vino de 150 ml o un trago de 45 ml. En los estudios, el riesgo de gota subió desde una bebida o una lata de refresco al día; por eso
        cualquier cantidad avisa y más de una cuenta como pasarse.
      </p>
      {invalid && <p className="callout callout--warn">El aviso no puede ser mayor que el máximo.</p>}
      <div className="inline">
        <button
          className="btn"
          type="button"
          onClick={() => {
            setL({ ...computeLimits(profile, l.purines.max), uricTarget: l.uricTarget, ...drinkLimits(l) });
            toast('Calculado con tu perfil (Mifflin-St Jeor). Revisa y guarda.', { tone: 'info' });
          }}
        >
          <Scale /> Calcular con mi perfil
        </button>
        <button
          className="btn btn--primary"
          disabled={!dirty || invalid}
          onClick={() => {
            saveLimits(l);
            toast('Límites guardados', { tone: 'ok' });
          }}
        >
          Guardar límites
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- theme

function ThemePicker() {
  const theme = useApp((s) => s.user.settings.theme);
  const set = (t: Settings['theme']) => {
    applyTheme(t);
    saveSettings({ theme: t });
  };
  const swatch = (seed: string, mode: ThemeMode) => {
    const t = buildTheme(seed, mode);
    return (
      <span className="swatch" style={{ background: t.bg }} aria-hidden="true">
        <span style={{ background: t.primary }} />
        <span style={{ background: t['ember-belly'] }} />
        <span style={{ background: t.ink }} />
      </span>
    );
  };
  return (
    <div className="stack">
      <div className="theme-grid">
        {(Object.keys(THEME_PRESETS) as Exclude<ThemePreset, 'custom'>[]).map((k) => (
          <button key={k} className="theme-card" aria-pressed={theme.preset === k} onClick={() => set({ preset: k, seed: THEME_PRESETS[k].seed, mode: THEME_PRESETS[k].mode })}>
            {swatch(THEME_PRESETS[k].seed, THEME_PRESETS[k].mode)}
            <span className="theme-card__name">{THEME_PRESETS[k].name}</span>
            <span className="theme-card__blurb">{THEME_PRESETS[k].blurb}</span>
          </button>
        ))}
        <button className="theme-card" aria-pressed={theme.preset === 'custom'} onClick={() => set({ ...theme, preset: 'custom' })}>
          {swatch(theme.seed, theme.mode)}
          <span className="theme-card__name">Tu dragón</span>
          <span className="theme-card__blurb">Elige el color de sus escamas</span>
        </button>
      </div>
      {theme.preset === 'custom' && (
        <div className="stack-sm">
          <div className="inline">
            <label className="color-pick">
              <input type="color" value={theme.seed} onChange={(e) => set({ ...theme, seed: e.target.value })} aria-label="Color de las escamas" />
            </label>
            <input className="input" style={{ maxWidth: 140 }} value={theme.seed} onChange={(e) => /^#[0-9a-f]{6}$/i.test(e.target.value) && set({ ...theme, seed: e.target.value })} aria-label="Color en hexadecimal" />
          </div>
          <Seg
            label="Modo"
            value={theme.mode}
            onChange={(mode) => set({ ...theme, mode })}
            options={[
              { value: 'light', label: 'Claro' },
              { value: 'dark', label: 'Oscuro' },
              { value: 'contrast', label: 'Alto contraste' },
            ]}
          />
          <p className="muted" style={{ fontSize: 'var(--t-xs)' }}>El resto de colores se calcula solo y los avisos (ámbar y rojo) siempre se distinguen.</p>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- AI

function AISettings() {
  const ai = useAI();
  const settings = useApp((s) => s.user.settings.ai);
  const backend = useApp((s) => s.session.backend);
  const [key, setKey] = useState('');
  const [model, setModel] = useState(settings?.model ?? '');
  const [lite, setLite] = useState(settings?.liteModel ?? '');
  const [testing, setTesting] = useState(false);
  const [log, setLog] = useState<AILogEntry[]>(readAILog);
  const hasKey = !!getOwnKey();
  const canFirebase = isFirebaseConfigured && backend === 'firebase';

  // Tests the main model, the one that reads meals.
  const test = async () => {
    setTesting(true);
    const since = Date.now();
    try {
      const r = await runAI<{ ok?: boolean }>({ tier: 'main', system: 'Reply with JSON.', parts: [{ text: 'Responde {"ok": true}' }], schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] } });
      const runs = readAILog().filter((x) => x.at >= since);
      const answered = runs.find((x) => x.ok);
      const note = runs.some((x) => !x.ok) ? ' El modelo principal falló y respondió el ligero.' : '';
      toast(r.ok && answered ? `La IA respondió en ${secs(answered.ms)} (${answered.model}).${note}` : 'La IA respondió algo raro.', { tone: r.ok && !note ? 'ok' : 'warn' });
    } catch (err) {
      toast((err as Error).message, { tone: 'danger' });
    } finally {
      setTesting(false);
      setLog(readAILog());
    }
  };

  return (
    <div className="stack">
      <p className={`callout ${ai.available ? 'callout--ok' : 'callout--warn'}`}>
        <Bot />
        <span>
          {ai.available
            ? ai.via === 'firebase'
              ? 'Conectada con Firebase AI Logic: tu clave nunca pasa por el navegador.'
              : 'Conectada con tu propia clave de Gemini (guardada solo en este dispositivo).'
            : canFirebase
              ? 'Firebase AI Logic no respondió todavía. Prueba la conexión abajo.'
              : 'Sin IA. Inicia sesión con Google o agrega tu propia clave de Gemini.'}
        </span>
      </p>
      {canFirebase && hasKey && (
        <Seg
          label="Usar"
          value={getPreferredVia()}
          onChange={(v) => setPreferredVia(v)}
          options={[
            { value: 'firebase', label: 'Firebase AI Logic' },
            { value: 'key', label: 'Mi clave' },
          ]}
        />
      )}
      <details className="details">
        <summary>
          <KeyRound /> Usar mi propia clave de Gemini (avanzado)
        </summary>
        <div className="stack-sm" style={{ marginTop: 'var(--s3)' }}>
          <p className="muted" style={{ fontSize: 'var(--t-xs)' }}>
            Útil en modo demo o si no configuras AI Logic. La clave se guarda solo en este navegador; quien use este dispositivo podría verla.
          </p>
          {hasKey ? (
            <button className="btn btn--danger btn--sm" onClick={() => setOwnKey('')}>
              Quitar mi clave
            </button>
          ) : (
            <form
              className="inline"
              onSubmit={(e) => {
                e.preventDefault();
                if (key.trim()) {
                  setOwnKey(key.trim());
                  setKey('');
                  toast('Clave guardada en este dispositivo', { tone: 'ok' });
                }
              }}
            >
              <input className="input grow" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="AIza…" aria-label="Clave de Gemini" />
              <button className="btn btn--primary">Guardar</button>
            </form>
          )}
        </div>
      </details>
      <details className="details">
        <summary>
          <Bot /> Modelos
        </summary>
        <div className="stack-sm" style={{ marginTop: 'var(--s3)' }}>
          <div className="field-row">
            <label className="field">
              <span>Principal</span>
              <input value={model} onChange={(e) => setModel(e.target.value)} placeholder={AI_MODELS.main} />
            </label>
            <label className="field">
              <span>Ligero</span>
              <input value={lite} onChange={(e) => setLite(e.target.value)} placeholder={AI_MODELS.lite} />
            </label>
          </div>
          <p className="muted" style={{ fontSize: 'var(--t-xs)' }}>Déjalos vacíos para usar los recomendados. Cámbialos solo si Google retira un modelo.</p>
          <button className="btn btn--sm" onClick={() => (saveSettings({ ai: { model: model.trim(), liteModel: lite.trim() } }), toast('Modelos guardados', { tone: 'ok' }))}>
            Guardar modelos
          </button>
        </div>
      </details>
      <button className="btn" onClick={test} disabled={!aiStatus().available || testing}>
        {testing ? <span className="spinner" /> : <Bot />} Probar la conexión
      </button>
      {log.length > 0 && (
        <details className="details">
          <summary>
            <Bot /> Últimas solicitudes a la IA
          </summary>
          <ul className="ai-log">
            {log.map((x) => (
              <li key={`${x.at}-${x.model}`} title={x.detail}>
                <span className="num">{new Date(x.at).toLocaleTimeString('es-PA', { hour: 'numeric', minute: '2-digit' })}</span>
                <span className="ai-log__model">{x.model.replace(/^gemini-/, '')}</span>
                <span className="num">{secs(x.ms)}</span>
                <span className={`tag tag--${x.ok ? 'ok' : 'danger'}`}>{x.ok ? 'Bien' : `${KIND_LABEL[x.kind ?? 'unknown']}${x.status ? ` (${x.status})` : ''}`}</span>
              </li>
            ))}
          </ul>
          <p className="muted" style={{ fontSize: 'var(--t-xs)' }}>
            Solo en este dispositivo. Si se repite «límite de uso», revisa la cuota del proyecto en Google AI Studio: la gratuita se renueva cada día.
          </p>
        </details>
      )}
    </div>
  );
}

const secs = (ms: number) => `${(ms / 1000).toLocaleString('es-PA', { maximumFractionDigits: 1 })} s`;

const KIND_LABEL: Record<AIErrorKind, string> = {
  unavailable: 'Sin IA',
  offline: 'Sin conexión',
  busy: 'Saturada',
  timeout: 'Tardó demasiado',
  auth: 'Rechazada',
  model: 'Modelo no disponible',
  quota: 'Límite de uso',
  invalid: 'Solicitud rechazada',
  empty: 'Sin respuesta',
  unknown: 'Error',
};

// ---------------------------------------------------------------- trophies + stats

function Trophies() {
  const badges = useApp((s) => s.user.settings.badges);
  const days = useApp((s) => s.days);
  const [full, setFull] = useState<{ meals: number; best: number; logged: number } | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    checkBadges();
  }, []);
  return (
    <div className="stack">
      <div className="stats-row">
        <div>
          <p className="display num">{currentStreak(days)}</p>
          <p>días de racha</p>
        </div>
        <div>
          <p className="display num">{full ? full.best : '–'}</p>
          <p>mejor racha</p>
        </div>
        <div>
          <p className="display num">{full ? fmt(full.meals) : '–'}</p>
          <p>comidas anotadas</p>
        </div>
      </div>
      {!full && (
        <button
          className="btn btn--sm"
          style={{ justifySelf: 'start' }}
          disabled={loading}
          onClick={async () => {
            setLoading(true);
            try {
              const all = await getRepo().getAllDays();
              const logged = all.filter(isLogged);
              setFull({ meals: all.reduce((n, d) => n + dayMeals(d).length, 0), best: longestStreak(logged.map((d) => d.date)), logged: logged.length });
            } finally {
              setLoading(false);
            }
          }}
        >
          {loading ? <span className="spinner" /> : <History />} Contar todo el historial
        </button>
      )}
      <ul className="badges">
        {BADGES.map((b) => (
          <li key={b.id} className="badge" data-earned={!!badges[b.id] || undefined}>
            <span className="badge__emoji" aria-hidden="true">
              {b.emoji}
            </span>
            <span className="badge__name">{b.name}</span>
            <span className="badge__how">{badges[b.id] ? `Ganado el ${new Date(badges[b.id]).toLocaleDateString('es-PA')}` : b.how}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------- data

function DataTools() {
  const backend = useApp((s) => s.session.backend);
  const imported = useApp((s) => s.user.settings.importedV1);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [wipe, setWipe] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  return (
    <div className="stack-sm">
      <div className="rows">
        <Link className="row" to="/importar">
          <Database className="row-icon" aria-hidden="true" />
          <div className="row__main">
            <p className="row__title">Importar desde la versión 1</p>
            <p className="row__sub">{imported ? `Importado el ${new Date(imported.at).toLocaleDateString('es-PA')}` : 'Trae tus comidas, despensa y ajustes de InstantDB'}</p>
          </div>
          <ChevronRight className="chev" />
        </Link>
        <button
          className="row"
          disabled={!!busy}
          onClick={async () => {
            setBusy('backup');
            try {
              const b = await makeBackup();
              download(`purine-control-copia-${b.exportedAt.slice(0, 10)}.json`, JSON.stringify(b), 'application/json');
            } finally {
              setBusy(null);
            }
          }}
        >
          <Download className="row-icon" aria-hidden="true" />
          <div className="row__main">
            <p className="row__title">Descargar copia de seguridad</p>
            <p className="row__sub">Todo en un archivo JSON que puedes restaurar</p>
          </div>
          {busy === 'backup' && <span className="spinner" />}
        </button>
        <button className="row" disabled={!!busy} onClick={() => fileRef.current?.click()}>
          <FileUp className="row-icon" aria-hidden="true" />
          <div className="row__main">
            <p className="row__title">Restaurar una copia</p>
            <p className="row__sub">Combina el archivo con lo que ya tienes</p>
          </div>
          {busy === 'restore' && <span className="spinner" />}
        </button>
        <button
          className="row"
          onClick={async () => {
            const all = await getRepo().getAllDays();
            download('purine-control-comidas.csv', mealsCsv(all));
          }}
        >
          <Download className="row-icon" aria-hidden="true" />
          <div className="row__main">
            <p className="row__title">Exportar todas las comidas (CSV)</p>
            <p className="row__sub">Una fila por ingrediente, para Excel o tu médico</p>
          </div>
        </button>
        {backend === 'local' && (
          <button
            className="row"
            onClick={async () => {
              const { seedDemo } = await import('../../data/demoSeed');
              await seedDemo();
              toast('Cargué dos semanas de ejemplo', { tone: 'ok' });
            }}
          >
            <FlaskConical className="row-icon" aria-hidden="true" />
            <div className="row__main">
              <p className="row__title">Cargar datos de ejemplo</p>
              <p className="row__sub">Dos semanas de comidas para explorar la app</p>
            </div>
          </button>
        )}
        <button className="row row--danger" onClick={() => setWipe(true)}>
          <Trash2 className="row-icon" aria-hidden="true" />
          <div className="row__main">
            <p className="row__title">Borrar todos mis datos</p>
            <p className="row__sub">Diario, despensa, tesoro, salud y ajustes</p>
          </div>
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          try {
            const b = parseBackup(await file.text());
            const ok = await ask({ title: 'Restaurar copia', body: `La copia es del ${b.exportedAt.slice(0, 10)} y trae ${b.days.length} días. Reemplazará los días y elementos que coincidan.`, confirm: 'Restaurar' });
            if (!ok) return;
            setBusy('restore');
            await restoreBackup(b);
            toast('Copia restaurada', { tone: 'ok' });
          } catch (err) {
            toast((err as Error).message, { tone: 'danger' });
          } finally {
            setBusy(null);
          }
        }}
      />
      {wipe && (
        <Sheet
          title="¿Borrar todo?"
          onClose={() => setWipe(false)}
          actions={
            <>
              <button className="btn btn--quiet" onClick={() => setWipe(false)}>
                Cancelar
              </button>
              <button
                className="btn btn--danger"
                disabled={confirmText.trim().toUpperCase() !== 'BORRAR' || busy === 'wipe'}
                onClick={async () => {
                  setBusy('wipe');
                  try {
                    await getRepo().wipeAll();
                    clearDraft();
                    toast('Listo: la guarida quedó vacía.', { tone: 'ok' });
                    setWipe(false);
                  } catch {
                    toast('No pude borrar todo. Revisa la conexión.', { tone: 'danger' });
                  } finally {
                    setBusy(null);
                  }
                }}
              >
                {busy === 'wipe' ? <span className="spinner" /> : <Trash2 />} Borrar para siempre
              </button>
            </>
          }
        >
          <div className="stack">
            <p>Se borran tu diario, despensa, tesoro, bitácora de salud, crónicas y ajustes{backend === 'firebase' ? ' en todos tus dispositivos' : ' de este dispositivo'}. No se puede deshacer.</p>
            <p className="muted">Si quieres, descarga antes una copia de seguridad.</p>
            <label className="field">
              <span>Escribe BORRAR para confirmar</span>
              <input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />
            </label>
          </div>
        </Sheet>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- page

export default function LairPage() {
  const session = useApp((s) => s.session);
  const name = useApp((s) => s.user.profile.name);
  const libraryCount = useApp((s) => s.library.size);
  const healthCount = useApp((s) => s.health.length);
  const reports = useApp((s) => s.reports.length);
  const savePhotos = useApp((s) => s.user.settings.savePhotos);
  const { meals, bottles } = useHoard();
  // Remount the forms when the stored values change (save, or an edit from another device).
  const profileKey = useApp((s) => JSON.stringify(s.user.profile));
  const limitsKey = useApp((s) => JSON.stringify(s.user.limits));
  const limitsMax = useApp((s) => s.user.limits.purines.max);
  const badgeCount = useApp((s) => Object.keys(s.user.settings.badges ?? {}).length);
  const ai = useAI();
  const aiHint = ai.available ? (ai.via === 'firebase' ? 'Conectada con Firebase AI Logic' : 'Conectada con tu clave') : 'Sin conectar';

  return (
    <div className="page lair-page">
      <header className="lair-hero">
        <Ember mood="acaparando" size={104} />
        <div>
          <p className="page-sub">La guarida de</p>
          <h1 className="page-title">{name || 'Guardián'}</h1>
          <p className="muted" style={{ fontSize: 'var(--t-sm)' }}>
            {session.backend === 'firebase' ? session.email ?? 'Sesión con Google' : 'Modo demo en este dispositivo'}
          </p>
        </div>
      </header>

      <nav className="rows" aria-label="Colecciones">
        <Link className="row" to="/guarida/despensa">
          <Refrigerator className="row-icon" aria-hidden="true" />
          <div className="row__main">
            <p className="row__title">Despensa</p>
            <p className="row__sub">{libraryCount} ingredientes con sus valores por 100 g</p>
          </div>
          <ChevronRight className="chev" />
        </Link>
        <Link className="row" to="/tesoro">
          <Gem className="row-icon" aria-hidden="true" />
          <div className="row__main">
            <p className="row__title">Tesoro</p>
            <p className="row__sub">
              {meals.length} comidas guardadas y {bottles.length} botellas
            </p>
          </div>
          <ChevronRight className="chev" />
        </Link>
        <Link className="row" to="/salud">
          <HeartPulse className="row-icon" aria-hidden="true" />
          <div className="row__main">
            <p className="row__title">Bitácora de salud</p>
            <p className="row__sub">{healthCount ? `${healthCount} registros de ácido úrico y brotes` : 'Ácido úrico y brotes'}</p>
          </div>
          <ChevronRight className="chev" />
        </Link>
        <Link className="row" to="/cronica">
          <ScrollText className="row-icon" aria-hidden="true" />
          <div className="row__main">
            <p className="row__title">Crónicas semanales</p>
            <p className="row__sub">{reports ? `${reports} ${reports === 1 ? 'crónica' : 'crónicas'}` : 'El resumen de Ember cada semana'}</p>
          </div>
          <ChevronRight className="chev" />
        </Link>
      </nav>

      <Section icon={UserRound} title="Perfil del guardián" hint="Nombre, cuerpo, condiciones y gustos" id="perfil">
        <ProfileForm key={profileKey} />
      </Section>
      <Section icon={Scale} title="Límites diarios" hint={`Purinas: máximo ${fmt(limitsMax)} mg al día`} id="limites">
        <LimitsForm key={limitsKey} />
      </Section>
      <Section icon={Palette} title="Escamas del dragón" hint="Colores y modo oscuro" id="tema">
        <ThemePicker />
      </Section>
      <Section icon={Trophy} title="Trofeos y rachas" hint={`${badgeCount} de ${BADGES.length} trofeos`} id="trofeos">
        <Trophies />
      </Section>
      <Section icon={Bot} title="Inteligencia" hint={aiHint} id="ia">
        <AISettings />
        <label className="switch-row">
          <input type="checkbox" checked={savePhotos} onChange={(e) => saveSettings({ savePhotos: e.target.checked })} />
          <span>
            Guardar miniaturas de las fotos
            <small>Una versión pequeña de cada foto queda junto a la comida como recuerdo.</small>
          </span>
        </label>
      </Section>
      <Section icon={Database} title="Tus datos" hint="Copias, importar la versión 1, exportar" id="datos">
        <DataTools />
      </Section>
      <Section icon={LogIn} title="Cuenta" hint={session.backend === 'firebase' ? session.email ?? 'Google' : 'Modo demo'} id="cuenta">
        {session.backend === 'firebase' ? (
          <button className="btn" onClick={() => signOutKeeper()}>
            <LogOut /> Cerrar sesión
          </button>
        ) : isFirebaseConfigured ? (
          <div className="stack-sm">
            <p className="muted">Inicia sesión para guardar en la nube y usar la app en todos tus dispositivos. Tus datos de demo se quedan en este navegador.</p>
            <div className="inline">
              <button className="btn btn--primary" onClick={() => signInWithGoogle()}>
                <LogIn /> Entrar con Google
              </button>
              <button className="btn btn--quiet" onClick={() => signOutKeeper()}>
                Salir del modo demo
              </button>
            </div>
          </div>
        ) : (
          <p className="muted">Firebase todavía no está configurado en esta instalación, así que todo vive en este dispositivo. Mira el README para conectarlo.</p>
        )}
      </Section>
      <Section icon={BookOpen} title="Acerca de" hint="Fuentes y aviso médico" id="acerca">
        <div className="stack-sm about">
          <p>Purine Control 2.0, la guarida de Ember.</p>
          <p className="muted">
            Purinas de referencia: {REFERENCE_CITATION}. Productos con código de barras: Open Food Facts (ODbL). Análisis de comidas con Gemini mediante Firebase AI Logic.
          </p>
          <p className="muted">
            Purine Control es un diario, no un consejo médico. Los valores son estimaciones; para metas y tratamientos habla con tu médico.
          </p>
        </div>
      </Section>
    </div>
  );
}


