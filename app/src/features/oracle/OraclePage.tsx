import { useMemo, useState } from 'react';
import { BookmarkPlus, ChefHat, Pencil, Utensils } from 'lucide-react';
import Ember from '../../components/Ember';
import { Seg } from '../../components/ui';
import { hoardFromMeal, logMeal, loggedToast } from '../../data/actions';
import { useApp } from '../../data/store';
import { consultOracle, ORACLE_KINDS, type OracleBudget, type OracleOption } from '../../ai/oracle';
import { addDays, todayKey } from '../../lib/dates';
import { fmt } from '../../lib/nutrients';
import { dayMeals, dayTotals, isLogged } from '../../lib/stats';
import type { Meal, MealType } from '../../lib/types';
import { uid } from '../../lib/id';
import { useAI } from '../shared/hooks';
import MealTypePicker from '../diary/MealTypePicker';
import MealEditor from '../diary/MealEditor';
import { mealTypeForNow } from '../../lib/mealType';
import '../diary/diary.css';
import './oracle.css';

let lastVisions: { key: string; options: OracleOption[] } | null = null;

function draftMeal(o: OracleOption, type: MealType): Meal {
  const t = Date.now();
  return { id: uid(), type, name: o.name, description: o.pitch, ingredients: o.ingredients, totals: o.totals, method: 'oracle', status: 'ok', createdAt: t, updatedAt: t };
}

export default function OraclePage() {
  const today = todayKey();
  const [windowId, setWindowId] = useState<'today' | 'week'>('today');
  const [type, setType] = useState<MealType>(mealTypeForNow);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [options, setOptions] = useState<OracleOption[]>(lastVisions?.options ?? []);
  const [tweak, setTweak] = useState<Meal | null>(null);
  const days = useApp((s) => s.days);
  const user = useApp((s) => s.user);
  const library = useApp((s) => s.library);
  const ai = useAI();
  const { limits } = user;

  const budget: OracleBudget & { days: number } = useMemo(() => {
    const keys = windowId === 'today' ? [today] : Array.from({ length: 7 }, (_, i) => addDays(today, -i));
    // Unlogged past days don't count: an empty day usually means "not written down", not "ate nothing".
    const counted = keys.filter((k) => k === today || isLogged(days.get(k)));
    const used = counted.map((k) => dayTotals(days.get(k)));
    const sum = (k: 'purines' | 'calories' | 'sodium' | 'sugar') => used.reduce((s, t) => s + t[k], 0);
    const n = counted.length;
    return {
      days: n,
      purines: Math.max(0, limits.purines.max * n - sum('purines')),
      calories: Math.max(0, limits.calories.max * n - sum('calories')),
      sodium: Math.max(0, limits.sodium.max * n - sum('sodium')),
      sugar: Math.max(0, limits.sugar.max * n - sum('sugar')),
    };
  }, [windowId, today, days, limits]);

  const recentMeals = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => days.get(addDays(today, -i)))
        .flatMap((d) => dayMeals(d))
        .map((m) => m.name),
    [days, today],
  );

  const ask = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await consultOracle({
        mealType: type,
        window: windowId,
        budget,
        conditions: user.profile.conditions,
        foodNotes: user.profile.foodNotes,
        recentMeals,
        library,
      });
      if (!result.length) throw new Error('El oráculo no vio nada esta vez. Inténtalo de nuevo.');
      setOptions(result);
      lastVisions = { key: `${windowId}-${type}`, options: result };
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const cooked = (o: OracleOption) => {
    // The day at the time of the tap: this screen may have been open since yesterday.
    const day = todayKey();
    loggedToast(day, logMeal(day, { type, name: o.name, description: o.pitch, ingredients: o.ingredients, method: 'oracle' }, o.upserts), 'undo');
  };

  return (
    <div className="page oracle">
      <header className="page-head">
        <div>
          <p className="page-sub">¿Qué devoro ahora?</p>
          <h1 className="page-title">El oráculo</h1>
        </div>
      </header>

      <section className="oracle__ask panel">
        <div className="oracle__ember">
          <Ember mood={busy ? 'satisfecho' : 'curioso'} size={92} />
          <p>
            Dime qué comida planeas y te muestro tres visiones que caben en lo que te queda: una de siempre, una con un giro y una aventura.
          </p>
        </div>
        <div className="stack-sm">
          <p className="field-label">Considerar</p>
          <Seg
            label="Ventana de tiempo"
            value={windowId}
            onChange={setWindowId}
            options={[
              { value: 'today', label: 'Solo hoy' },
              { value: 'week', label: 'Últimos 6 días y hoy' },
            ]}
          />
        </div>
        <div className="stack-sm">
          <p className="field-label">¿Para qué comida?</p>
          <MealTypePicker value={type} onChange={setType} />
        </div>
        <p className="oracle__budget">
          Te quedan <strong className="num">{fmt(budget.purines)} mg</strong> de purinas y <strong className="num">{fmt(budget.calories)} kcal</strong>
          {windowId === 'week' ? ` entre ${budget.days} ${budget.days === 1 ? 'día' : 'días'} con registro.` : ' hoy.'}
        </p>
        <button className="btn btn--primary btn--big btn--block" onClick={ask} disabled={busy || !ai.available}>
          {busy ? <span className="spinner" /> : <ChefHat />} {busy ? 'Consultando las brasas…' : '¡A cocinar!'}
        </button>
        {!ai.available && <p className="muted" style={{ fontSize: 'var(--t-xs)' }}>El oráculo necesita la IA. Conéctala en Guarida → Inteligencia.</p>}
        {error && <p className="callout callout--danger">{error}</p>}
      </section>

      {options.length > 0 && (
        <section className="visions" aria-label="Visiones del oráculo">
          {options.map((o) => (
            <article key={o.kind + o.name} className="vision panel">
              <p className="vision__kind">
                <span aria-hidden="true">{ORACLE_KINDS[o.kind].emoji}</span> {ORACLE_KINDS[o.kind].title}
              </p>
              <h2 className="vision__name">{o.name}</h2>
              <p className="vision__pitch">{o.pitch}</p>
              <p className="inline">
                <span className={`tag ${o.fits ? 'tag--ok' : 'tag--warn'}`}>{o.fits ? 'Cabe en tu presupuesto' : `Se pasa por ${fmt(Math.max(0, o.totals.purines - budget.purines))} mg`}</span>
                <span className="num muted" style={{ fontSize: 'var(--t-sm)' }}>
                  {fmt(o.totals.purines)} mg de purinas, {fmt(o.totals.calories)} kcal
                </span>
              </p>
              <ul className="vision__ings">
                {o.ingredients.map((i) => (
                  <li key={i.id}>
                    <span>{i.name}</span>
                    <span className="num muted">
                      {fmt(i.grams)} g, {fmt(i.nutrients.purines)} mg
                    </span>
                  </li>
                ))}
              </ul>
              {o.steps.length > 0 && (
                <ol className="vision__steps">
                  {o.steps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
              )}
              <div className="meal__actions">
                <button className="btn btn--primary btn--sm" onClick={() => cooked(o)}>
                  <Utensils /> Lo preparé
                </button>
                <button className="btn btn--sm" onClick={() => setTweak(draftMeal(o, type))}>
                  <Pencil /> Ajustar y anotar
                </button>
                <button className="btn btn--sm" onClick={() => hoardFromMeal(draftMeal(o, type))}>
                  <BookmarkPlus /> Al tesoro
                </button>
              </div>
            </article>
          ))}
        </section>
      )}
      {tweak && <MealEditor date={today} meal={tweak} onClose={() => setTweak(null)} />}
    </div>
  );
}
