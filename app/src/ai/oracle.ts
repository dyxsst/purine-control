import type { Condition, Ingredient, LibraryItem, MealType, Nutrients } from '../lib/types';
import { mealTotals } from '../lib/recalc';
import { MEAL_LABELS } from '../lib/nutrients';
import { CONDITION_LABELS } from '../data/defaults';
import { runAI } from './provider';
import { ORACLE_SCHEMA } from './schemas';
import { ORACLE_SYSTEM, pantryContext, referenceContext } from './prompts';
import { resolveIngredients, type RawIngredient } from './resolve';

export type OracleKind = 'familiar' | 'giro' | 'aventura';

export interface OracleBudget {
  purines: number;
  calories: number;
  sodium: number;
  sugar: number;
}

export interface OracleOption {
  kind: OracleKind;
  name: string;
  pitch: string;
  steps: string[];
  ingredients: Ingredient[];
  upserts: LibraryItem[];
  totals: Nutrients;
  fits: boolean;
}

export const ORACLE_KINDS: Record<OracleKind, { title: string; emoji: string }> = {
  familiar: { title: 'La de siempre', emoji: '🏺' },
  giro: { title: 'Con un giro', emoji: '🌀' },
  aventura: { title: 'A la aventura', emoji: '🎲' },
};

export async function consultOracle(req: {
  mealType: MealType;
  window: 'today' | 'week';
  budget: OracleBudget;
  conditions: Condition[];
  foodNotes: string;
  recentMeals: string[];
  library: Map<string, LibraryItem>;
}): Promise<OracleOption[]> {
  const frequent = [...req.library.values()].sort((a, b) => (b.uses || 0) - (a.uses || 0)).slice(0, 25);
  const text = `Comida a planear: ${MEAL_LABELS[req.mealType].label.toLowerCase()}.
Ventana: ${req.window === 'today' ? 'solo hoy' : 'los últimos 6 días más hoy'}.
Presupuesto restante para esta comida: purinas ${Math.round(req.budget.purines)} mg, calorías ${Math.round(req.budget.calories)} kcal, sodio ${Math.round(req.budget.sodium)} mg, azúcar ${Math.round(req.budget.sugar)} g.
Condiciones: ${req.conditions.map((c) => CONDITION_LABELS[c]).join(', ') || 'ninguna'}.
Notas del guardián (gustos, cosas a evitar): ${req.foodNotes.trim() || 'ninguna'}.
Comidas recientes: ${req.recentMeals.slice(0, 10).join('; ') || 'ninguna'}.
Ingredientes frecuentes (key | name):
${frequent.map((i) => `${i.key} | ${i.name} | ${Math.round(i.per100.purines)} mg purinas/100 g`).join('\n') || '(ninguno)'}

PANTRY (key | name | portions):
${pantryContext(req.library.values(), 120)}

REFERENCE (id | name | form | mg purines per 100 g):
${referenceContext()}`;

  const raw = await runAI<{ options?: { kind?: OracleKind; name?: string; pitch?: string; steps?: string[]; ingredients?: RawIngredient[] }[] }>({
    tier: 'main',
    system: ORACLE_SYSTEM,
    parts: [{ text }],
    schema: ORACLE_SCHEMA,
  });

  return (raw.options ?? []).slice(0, 3).map((o, i) => {
    const { ingredients, upserts } = resolveIngredients(o.ingredients ?? [], req.library);
    const totals = mealTotals(ingredients);
    const kind: OracleKind = o.kind && o.kind in ORACLE_KINDS ? o.kind : (['familiar', 'giro', 'aventura'] as const)[i] ?? 'aventura';
    return {
      kind,
      name: (o.name ?? 'Plato del oráculo').slice(0, 48),
      pitch: o.pitch ?? '',
      steps: (o.steps ?? []).slice(0, 6),
      ingredients,
      upserts,
      totals,
      fits: totals.purines <= req.budget.purines + 1 && totals.calories <= req.budget.calories + 1,
    };
  });
}
