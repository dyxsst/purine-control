import { useMemo } from 'react';
import { Repeat2 } from 'lucide-react';
import { cloneIngredients, logMeal } from '../../data/actions';
import { bg, getRepo, toast, useApp } from '../../data/store';
import { normalizeKey } from '../../lib/normalize';
import { fmt } from '../../lib/nutrients';
import type { Meal, MealType } from '../../lib/types';

/**
 * Meals eaten at least twice in the loaded diary, those of the chosen meal type first, then the
 * most frequent and the most recent. Each entry is the latest version of that meal.
 */
export function frequentMeals(days: Iterable<{ meals: Record<string, Meal> }>, type: MealType, limit = 6): Meal[] {
  const acc = new Map<string, { meal: Meal; count: number; typeCount: number }>();
  for (const d of days) {
    for (const m of Object.values(d.meals)) {
      if (m.status === 'pending' || !m.ingredients.length) continue;
      const k = normalizeKey(m.name);
      const cur = acc.get(k);
      if (!cur) acc.set(k, { meal: m, count: 1, typeCount: m.type === type ? 1 : 0 });
      else {
        cur.count += 1;
        if (m.type === type) cur.typeCount += 1;
        if (m.createdAt > cur.meal.createdAt) cur.meal = m;
      }
    }
  }
  return [...acc.values()]
    .filter((x) => x.count >= 2)
    .sort((a, b) => b.typeCount - a.typeCount || b.count - a.count || b.meal.createdAt - a.meal.createdAt)
    .slice(0, limit)
    .map((x) => x.meal);
}

/** One tap logs a frequent meal again, with the same ingredients and no AI. */
export default function RepeatChips({ date, type }: { date: string; type: MealType }) {
  const days = useApp((s) => s.days);
  const list = useMemo(() => frequentMeals(days.values(), type), [days, type]);
  if (!list.length) return null;

  const repeat = (m: Meal) => {
    const logged = logMeal(date, { type, name: m.name, ingredients: cloneIngredients(m.ingredients), method: 'history', note: m.note });
    toast(`Anotado otra vez: ${m.name}, ${fmt(logged.totals.purines)} mg de purinas`, {
      tone: 'ok',
      action: { label: 'Deshacer', run: () => bg(getRepo().deleteMeal(date, logged.id), 'deshacer') },
    });
  };

  return (
    <div className="repeat" role="group" aria-label="Repetir una comida frecuente">
      <span className="repeat__label">
        <Repeat2 aria-hidden="true" /> Repetir
      </span>
      <div className="repeat__chips">
        {list.map((m) => (
          <button key={m.id} type="button" className="chip repeat__chip" onClick={() => repeat(m)} aria-label={`Anotar otra vez ${m.name}, ${fmt(m.totals.purines)} mg de purinas`}>
            <span className="repeat__name">{m.name}</span>
            <span className="repeat__mg num">{fmt(m.totals.purines)} mg</span>
          </button>
        ))}
      </div>
    </div>
  );
}
