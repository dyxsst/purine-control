import type { Activity, Limits, NutrientKey, Profile } from './types';

// Daily limits. Calories and purines follow the original spec: above "warn" is a warning,
// above "max" is danger. Everything else is either a ceiling (sodium, sugar) or a goal.

export const ACTIVITY_FACTOR: Record<Activity, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export const ACTIVITY_LABELS: Record<Activity, string> = {
  sedentary: 'Sedentario (casi sin ejercicio)',
  light: 'Ligero (1–3 días/semana)',
  moderate: 'Moderado (3–5 días/semana)',
  active: 'Activo (6–7 días/semana)',
  very_active: 'Muy activo (intenso a diario)',
};

/** Purine presets in mg/day. 400 mg is the Japanese guideline for gout and hyperuricemia. */
export const PURINE_PRESETS = [
  { id: 'guia', label: 'Guía (400 mg)', warn: 300, max: 400 },
  { id: 'moderado', label: 'Moderado (300 mg)', warn: 225, max: 300 },
  { id: 'estricto', label: 'Estricto (200 mg)', warn: 150, max: 200 },
] as const;

export function bmr(p: Pick<Profile, 'weightKg' | 'heightCm' | 'age' | 'sex'>): number {
  const base = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age;
  if (p.sex === 'male') return base + 5;
  if (p.sex === 'female') return base - 161;
  return base - 78; // midpoint for "other"
}

export function dailyCalories(p: Profile): number {
  return Math.round(bmr(p) * (ACTIVITY_FACTOR[p.activity] ?? 1.55));
}

export function computeLimits(p: Profile, purineMax = 400): Limits {
  const kcal = dailyCalories(p);
  const has = (c: Profile['conditions'][number]) => p.conditions.includes(c);
  const proteinPerKg: Record<Activity, number> = { sedentary: 0.8, light: 0.9, moderate: 1.0, active: 1.2, very_active: 1.4 };
  const waterBonus: Record<Activity, number> = { sedentary: 0, light: 200, moderate: 400, active: 600, very_active: 800 };

  let fiber = p.sex === 'female' ? 25 : 38;
  if (p.age > 50) fiber = p.sex === 'female' ? 21 : 30;

  let sugar = p.sex === 'female' ? 25 : 36;
  if (has('diabetes') || has('gout') || has('hyperuricemia')) sugar = Math.round(sugar * 0.6);

  const preset = PURINE_PRESETS.find((x) => x.max === purineMax);
  return {
    calories: { warn: Math.round(kcal * 0.9), max: kcal },
    purines: { warn: preset ? preset.warn : Math.round(purineMax * 0.75), max: purineMax },
    protein: { target: Math.round(p.weightKg * (proteinPerKg[p.activity] ?? 1)) },
    carbs: { target: Math.round((kcal * (has('diabetes') ? 0.4 : 0.5)) / 4) },
    fat: { target: Math.round((kcal * 0.275) / 9) },
    fiber: { target: fiber },
    sodium: { max: has('kidney_disease') || has('hypertension') ? 1500 : 2300 },
    sugar: { max: sugar },
    water: { target: Math.round(p.weightKg * 30 + (waterBonus[p.activity] ?? 0)) },
    uricTarget: 6,
    // Risk rose from about one drink or one sugary drink a day (Choi 2004; Choi & Curhan 2008):
    // any amount shows a warning, more than one is over the limit.
    drinks: { warn: 0, max: 1 },
    sugaryDrinks: { warn: 0, max: 1 },
  };
}

export type Status = 'ok' | 'warn' | 'danger';
export type GoalStatus = 'low' | 'progress' | 'met' | 'over';

export type NutrientRule =
  | { kind: 'limit'; warn: number; max: number }
  | { kind: 'ceiling'; max: number }
  | { kind: 'goal'; target: number }
  | { kind: 'reference'; target: number };

export function ruleFor(key: NutrientKey | 'water', l: Limits): NutrientRule {
  switch (key) {
    case 'calories':
      return { kind: 'limit', ...l.calories };
    case 'purines':
      return { kind: 'limit', ...l.purines };
    case 'sodium':
      return { kind: 'ceiling', max: l.sodium.max };
    case 'sugar':
      return { kind: 'ceiling', max: l.sugar.max };
    case 'protein':
      return { kind: 'goal', target: l.protein.target };
    case 'fiber':
      return { kind: 'goal', target: l.fiber.target };
    case 'water':
      return { kind: 'goal', target: l.water.target };
    case 'carbs':
      return { kind: 'reference', target: l.carbs.target };
    case 'fat':
      return { kind: 'reference', target: l.fat.target };
  }
}

/** Traffic-light status for limits; goals report progress instead of danger. */
export function evaluate(rule: NutrientRule, value: number): { status: Status | GoalStatus; ratio: number; cap: number } {
  switch (rule.kind) {
    case 'limit': {
      const status: Status = value > rule.max ? 'danger' : value > rule.warn ? 'warn' : 'ok';
      return { status, ratio: rule.max > 0 ? value / rule.max : 0, cap: rule.max };
    }
    case 'ceiling': {
      const status: Status = value > rule.max ? 'danger' : value > rule.max * 0.85 ? 'warn' : 'ok';
      return { status, ratio: rule.max > 0 ? value / rule.max : 0, cap: rule.max };
    }
    case 'goal': {
      const ratio = rule.target > 0 ? value / rule.target : 0;
      return { status: ratio >= 1 ? 'met' : ratio >= 0.5 ? 'progress' : 'low', ratio, cap: rule.target };
    }
    case 'reference': {
      const ratio = rule.target > 0 ? value / rule.target : 0;
      return { status: ratio > 1.2 ? 'over' : ratio >= 0.5 ? 'progress' : 'low', ratio, cap: rule.target };
    }
  }
}

export function isAlarm(status: Status | GoalStatus): status is 'warn' | 'danger' | 'over' {
  return status === 'warn' || status === 'danger' || status === 'over';
}
