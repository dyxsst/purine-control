import { NUTRIENT_KEYS, type Ingredient, type Nutrients } from './types';
import { zeroNutrients } from './nutrients';

// All nutrient math is local. The AI only proposes ingredients, weights and per-100 g values;
// totals are always computed here so edits never need another AI call.

export function round(value: number, key: string): number {
  if (key === 'calories' || key === 'purines' || key === 'sodium') return Math.round(value);
  return Math.round(value * 10) / 10;
}

export function scalePer100(per100: Nutrients, grams: number): Nutrients {
  const out = zeroNutrients();
  const f = Math.max(0, grams) / 100;
  for (const k of NUTRIENT_KEYS) out[k] = round((per100[k] || 0) * f, k);
  return out;
}

export function sumNutrients(list: Nutrients[]): Nutrients {
  const out = zeroNutrients();
  for (const n of list) for (const k of NUTRIENT_KEYS) out[k] += n[k] || 0;
  for (const k of NUTRIENT_KEYS) out[k] = round(out[k], k);
  return out;
}

export function mealTotals(ingredients: Ingredient[]): Nutrients {
  return sumNutrients(ingredients.map((i) => i.nutrients));
}

/** Change quantity and/or grams of an ingredient; per-100 g values stay frozen. */
export function withAmount(ing: Ingredient, quantity: number, grams?: number): Ingredient {
  const q = Math.max(0, quantity);
  let g = grams;
  if (g === undefined) {
    g = ing.quantity > 0 ? (ing.grams / ing.quantity) * q : ing.grams;
  }
  g = Math.max(0, Math.round(g * 10) / 10);
  return { ...ing, quantity: q, grams: g, nutrients: scalePer100(ing.per100, g) };
}

/** Swap the per-100 g basis (pantry correction) and recompute this ingredient. */
export function withPer100(ing: Ingredient, per100: Nutrients, source = ing.source): Ingredient {
  return { ...ing, per100, source, nutrients: scalePer100(per100, ing.grams) };
}

// Fallback weights, used only when neither the AI nor the pantry knows the portion.
const UNIT_GRAMS: Record<string, number> = {
  g: 1, gr: 1, gramo: 1, gramos: 1, kg: 1000, mg: 0.001,
  oz: 28.35, onza: 28.35, onzas: 28.35, lb: 453.6, libra: 453.6, libras: 453.6,
  ml: 1, l: 1000, litro: 1000, litros: 1000,
  taza: 240, tazas: 240, cup: 240,
  cucharada: 15, cucharadas: 15, cda: 15, tbsp: 15,
  cucharadita: 5, cucharaditas: 5, cdta: 5, tsp: 5,
  vaso: 250, vasos: 250, lata: 355, latas: 355, botella: 500, botellas: 500,
  rebanada: 30, rebanadas: 30, slice: 30,
  unidad: 50, unidades: 50, pieza: 50, piezas: 50, piece: 50,
  porcion: 150, porciones: 150,
};

export function fallbackGrams(quantity: number, unit: string): number {
  const u = (unit || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  return Math.round(quantity * (UNIT_GRAMS[u] ?? 100));
}
