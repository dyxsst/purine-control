import { NUTRIENT_KEYS, type MealType, type NutrientKey, type Nutrients } from './types';

export interface NutrientInfo {
  label: string;
  short: string;
  unit: string;
  /** Decimals shown in the UI. */
  digits: number;
}

export const NUTRIENTS: Record<NutrientKey, NutrientInfo> = {
  purines: { label: 'Purinas', short: 'Purinas', unit: 'mg', digits: 0 },
  calories: { label: 'Calorías', short: 'Calorías', unit: 'kcal', digits: 0 },
  protein: { label: 'Proteína', short: 'Prot.', unit: 'g', digits: 1 },
  carbs: { label: 'Carbohidratos', short: 'Carbos', unit: 'g', digits: 1 },
  fat: { label: 'Grasa', short: 'Grasa', unit: 'g', digits: 1 },
  fiber: { label: 'Fibra', short: 'Fibra', unit: 'g', digits: 1 },
  sodium: { label: 'Sodio', short: 'Sodio', unit: 'mg', digits: 0 },
  sugar: { label: 'Azúcar', short: 'Azúcar', unit: 'g', digits: 1 },
};

/** Display order: purines first, it is the reason this app exists. */
export const NUTRIENT_ORDER: NutrientKey[] = ['purines', 'calories', 'protein', 'carbs', 'fat', 'fiber', 'sodium', 'sugar'];

export const MEAL_LABELS: Record<MealType, { label: string; emoji: string }> = {
  breakfast: { label: 'Desayuno', emoji: '🍳' },
  lunch: { label: 'Almuerzo', emoji: '🌮' },
  dinner: { label: 'Cena', emoji: '🍝' },
  snack: { label: 'Picoteo', emoji: '🍪' },
};

export const MEAL_ORDER: Record<MealType, number> = { breakfast: 0, lunch: 1, dinner: 2, snack: 3 };

export function zeroNutrients(): Nutrients {
  return { calories: 0, purines: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sodium: 0, sugar: 0 };
}

/** Coerce anything (AI output, v1 records) into a clean Nutrients object. */
export function toNutrients(raw: unknown): Nutrients {
  const out = zeroNutrients();
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  for (const k of NUTRIENT_KEYS) {
    const v = Number(r[k]);
    out[k] = Number.isFinite(v) && v > 0 ? v : 0;
  }
  return out;
}

const nf0 = new Intl.NumberFormat('es-PA', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('es-PA', { maximumFractionDigits: 1 });

export function fmt(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return '0';
  return (digits === 0 ? nf0 : nf1).format(value);
}

export function fmtNutrient(key: NutrientKey, value: number, withUnit = true): string {
  const info = NUTRIENTS[key];
  const n = fmt(value, value >= 100 ? 0 : info.digits);
  return withUnit ? `${n} ${info.unit}` : n;
}

export function fmtMl(ml: number): string {
  if (ml >= 1000) return `${nf1.format(ml / 1000)} L`;
  return `${nf0.format(ml)} ml`;
}
