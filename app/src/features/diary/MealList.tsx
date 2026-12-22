import { useEffect, useRef, useState } from 'react';
import { Beer, BookmarkPlus, Camera, CalendarArrowUp, ChevronDown, Clock, Copy, CupSoda, Mic, Pencil, ScanBarcode, Sparkles, Trash2 } from 'lucide-react';
import { ask } from '../../components/ui';
import { deleteMeal, hoardFromMeal } from '../../data/actions';
import { analyzePending } from '../../data/pending';
import { useApp } from '../../data/store';
import { fmt, MEAL_LABELS, MEAL_ORDER, NUTRIENT_ORDER, NUTRIENTS } from '../../lib/nutrients';
import { sumNutrients } from '../../lib/recalc';
import type { Ingredient, Meal, MealType } from '../../lib/types';
import { MEAL_TYPES } from '../../lib/types';
import { REFERENCE_CITATION } from '../../data/purineReference';
import { ingredientGroup, mealHas } from '../../data/impact';
import { useAI } from '../shared/hooks';
import { ImpactTag } from '../shared/Impact';
import MealEditor from './MealEditor';
import CopySheet, { type CopyMode } from './CopySheet';

function SourceTag({ ing }: { ing: Ingredient }) {
  if (ing.purineSource === REFERENCE_CITATION) return <span className="tag tag--ok" title={REFERENCE_CITATION}>Referencia</span>;
  if (ing.source === 'label') return <span className="tag">Etiqueta</span>;
  if (ing.source === 'barcode') return <span className="tag">Código</span>;
  if (ing.source === 'manual') return <span className="tag tag--gold">Verificado</span>;
  if (ing.confidence === 'baja') return <span className="tag tag--warn">Estimado a ojo</span>;
  return null;
}

function methodIcon(m: Meal) {
  if (m.status === 'pending') return <Clock aria-label="Pendiente" />;
  if (m.method === 'ai-photo') return <Camera aria-label="Con foto" />;
  if (m.method === 'ai-voice') return <Mic aria-label="Por voz" />;
  if (m.method === 'barcode') return <ScanBarcode aria-label="Por código" />;
  return null;
}

function MealCard({ date, meal }: { date: string; meal: Meal }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [copying, setCopying] = useState<CopyMode | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const ai = useAI();
  const cardRef = useRef<HTMLLIElement>(null);
  // "Revisar" in the toast of a meal just logged: open this card and bring it into view.
  const wanted = useApp((s) => s.openMeal === meal.id);
  if (wanted && !open) setOpen(true);
  useEffect(() => {
    if (!wanted) return;
    cardRef.current?.scrollIntoView({ block: 'center' });
    useApp.setState({ openMeal: null });
  }, [wanted]);
  const max = useApp((s) => s.user.limits.purines.max);
  const library = useApp((s) => s.library);
  // Share of the daily purine budget this meal used.
  const share = max > 0 ? meal.totals.purines / max : 0;
  const level = share >= 0.45 ? 'alto' : share >= 0.25 ? 'moderado' : 'bajo';
  const pending = meal.status === 'pending';

  return (
    <li ref={cardRef} className={`meal ${open ? 'is-open' : ''}`} data-pending={pending || undefined}>
      <button
        className="meal__head"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={pending ? `${meal.name}, pendiente de analizar` : `${meal.name}: ${fmt(meal.totals.purines)} mg de purinas, ${fmt(share * 100)}% del límite diario`}
      >
        {meal.photos?.[0] ? (
          <img className="meal__photo" src={meal.photos[0]} alt="" />
        ) : (
          <span className="meal__share" data-level={pending ? 'none' : level} aria-hidden="true">
            <span style={{ height: `${Math.min(100, Math.max(6, share * 100))}%` }} />
          </span>
        )}
        <span className="meal__main">
          <span className="meal__name">
            {meal.name}
            <span className="meal__icon">{methodIcon(meal)}</span>
            {!pending && mealHas(meal, 'alcohol', library) && <Beer className="meal__flag" aria-label="con alcohol" />}
            {!pending && mealHas(meal, 'sugary', library) && <CupSoda className="meal__flag" aria-label="con bebida azucarada" />}
          </span>
          <span className="meal__sub">
            {pending
              ? 'Pendiente de analizar'
              : meal.ingredients
                  .slice(0, 4)
                  .map((i) => i.name)
                  .join(', ') + (meal.ingredients.length > 4 ? ` y ${meal.ingredients.length - 4} más` : '')}
          </span>
        </span>
        {!pending && (
          <span className="meal__nums num">
            <span className="meal__pur" data-level={level}>
              {fmt(meal.totals.purines)} mg
            </span>
            <span className="meal__kcal">{fmt(meal.totals.calories)} kcal</span>
          </span>
        )}
        <ChevronDown className="meal__chev" aria-hidden="true" />
      </button>

      {open && (
        <div className="meal__body">
          {meal.legacy && <p className="callout callout--warn">Comida de la versión 1, anotada antes de que se corrigieran los pesos. Revísala o re-analízala.</p>}
          {meal.note && <p className="meal__note">{meal.note}</p>}
          {pending ? (
            <div className="stack-sm">
              <p className="muted">{meal.description || 'Sin descripción.'}</p>
              <button
                className="btn btn--primary"
                disabled={!ai.available || analyzing}
                onClick={async () => {
                  setAnalyzing(true);
                  await analyzePending(meal);
                  setAnalyzing(false);
                }}
              >
                {analyzing ? <span className="spinner" /> : <Sparkles />} Analizar ahora
              </button>
            </div>
          ) : (
            <>
              <table className="ing-table">
                <thead>
                  <tr>
                    <th scope="col">Ingrediente</th>
                    <th scope="col" className="num">
                      Purinas
                    </th>
                    <th scope="col" className="num">
                      kcal
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {meal.ingredients.map((i) => (
                    <tr key={i.id}>
                      <td>
                        <span className="ing-table__name">
                          {i.name}
                          <ImpactTag group={ingredientGroup(i, library)} />
                        </span>
                        <span className="ing-table__amt num">
                          {i.unit === 'g' ? `${fmt(i.grams)} g` : `${fmt(i.quantity, 1)} ${i.unit} (${fmt(i.grams)} g)`}
                        </span>
                        <SourceTag ing={i} />
                      </td>
                      <td className="num">{fmt(i.nutrients.purines)} mg</td>
                      <td className="num">{fmt(i.nutrients.calories)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <dl className="nutri-strip">
                {NUTRIENT_ORDER.filter((k) => k !== 'purines' && k !== 'calories').map((k) => (
                  <div key={k}>
                    <dt>{NUTRIENTS[k].short}</dt>
                    <dd className="num">
                      {fmt(meal.totals[k], NUTRIENTS[k].digits)} {NUTRIENTS[k].unit}
                    </dd>
                  </div>
                ))}
              </dl>
              {meal.photos && meal.photos.length > 1 && (
                <div className="composer__attachments">
                  {meal.photos.map((p, i) => (
                    <div className="thumb" key={i}>
                      <img src={p} alt={`Foto ${i + 1} de ${meal.name}`} />
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          <div className="meal__actions">
            <button className="btn btn--sm" onClick={() => setEditing(true)}>
              <Pencil /> Editar
            </button>
            <button className="btn btn--sm" onClick={() => setCopying('move')}>
              <CalendarArrowUp /> Mover
            </button>
            <button className="btn btn--sm" onClick={() => setCopying('copy')}>
              <Copy /> Copiar
            </button>
            <button className="btn btn--sm" onClick={() => hoardFromMeal(meal)} disabled={pending}>
              <BookmarkPlus /> Al tesoro
            </button>
            <button
              className="btn btn--sm btn--danger"
              onClick={async () => (await ask({ title: `¿Borrar «${meal.name}»?`, body: 'Podrás deshacerlo justo después.', confirm: 'Borrar', tone: 'danger' })) && deleteMeal(date, meal)}
            >
              <Trash2 /> Borrar
            </button>
          </div>
        </div>
      )}
      {editing && <MealEditor date={date} meal={meal} onClose={() => setEditing(false)} />}
      {copying && <CopySheet date={date} meal={meal} mode={copying} onClose={() => setCopying(null)} />}
    </li>
  );
}

export default function MealList({ date, meals }: { date: string; meals: Meal[] }) {
  const limits = useApp((s) => s.user.limits);
  const groups = MEAL_TYPES.map((t) => ({ type: t, meals: meals.filter((m) => m.type === t).sort((a, b) => a.createdAt - b.createdAt) })).filter((g) => g.meals.length);
  if (!groups.length) return null;
  return (
    <section className="meals" aria-label="Comidas del día">
      {groups
        .sort((a, b) => MEAL_ORDER[a.type] - MEAL_ORDER[b.type])
        .map((g) => {
          const totals = sumNutrients(g.meals.map((m) => m.totals));
          return (
            <div key={g.type} className="meal-group">
              <h3 className="meal-group__head">
                <span>
                  <span aria-hidden="true">{MEAL_LABELS[g.type as MealType].emoji}</span> {MEAL_LABELS[g.type as MealType].label}
                </span>
                <span className="num meal-group__sum" data-over={totals.purines > limits.purines.max || undefined}>
                  {fmt(totals.purines)} mg, {fmt(totals.calories)} kcal
                </span>
              </h3>
              <ul className="meal-group__list">
                {g.meals.map((m) => (
                  <MealCard key={m.id} date={date} meal={m} />
                ))}
              </ul>
            </div>
          );
        })}
    </section>
  );
}
