// One-time import from Purine Control v1 (InstantDB, App ID below).
// v1 had no login: every record was readable and writable by anyone with the public App ID,
// so after importing, the keeper can wipe the old copy.

import type { Day, HoardItem, Ingredient, LibraryItem, Limits, Meal, MealType, Profile, Settings, UserDoc } from '../lib/types';
import { NUTRIENT_KEYS } from '../lib/types';
import { normalizeKey } from '../lib/normalize';
import { toNutrients, zeroNutrients } from '../lib/nutrients';
import { fallbackGrams, mealTotals, scalePer100 } from '../lib/recalc';
import { uid } from '../lib/id';
import { computeLimits } from '../lib/limits';
import { DEFAULT_PROFILE } from './defaults';
import type { DeepPartial } from './repo';

export const V1_APP_ID = 'fb13a3d0-35ab-493b-9aa6-64a77363fe93';
/** DEV-012 (v1): meals logged before this date used wrong gram weights. */
export const V1_WEIGHT_FIX_DATE = '2025-12-02';

type Rec = Record<string, unknown> & { id: string };

export interface V1Dump {
  users: Rec[];
  meals: Rec[];
  hydration: Rec[];
  customItems: Rec[];
  ingredientLibrary: Rec[];
}

export interface V1Candidate {
  id: string;
  name: string;
  meals: number;
}

export interface V1Mapped {
  user: DeepPartial<UserDoc>;
  days: Day[];
  library: LibraryItem[];
  hoard: HoardItem[];
  counts: { meals: number; days: number; waterDays: number; hoardMeals: number; bottles: number; library: number; legacy: number };
  range: [string, string] | null;
}

const str = (v: unknown, d = '') => (typeof v === 'string' ? v : d);
const num = (v: unknown, d = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

export async function fetchV1(appId = V1_APP_ID): Promise<V1Dump> {
  const { init } = await import('@instantdb/core');
  const db = init({ appId });
  try {
    const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 20_000));
    const res = (await Promise.race([db.queryOnce({ users: {}, meals: {}, hydration: {}, customItems: {}, ingredientLibrary: {} }), timeout])) as {
      data: Partial<V1Dump>;
    };
    const d = res.data ?? {};
    return {
      users: (d.users ?? []) as Rec[],
      meals: (d.meals ?? []) as Rec[],
      hydration: (d.hydration ?? []) as Rec[],
      customItems: (d.customItems ?? []) as Rec[],
      ingredientLibrary: (d.ingredientLibrary ?? []) as Rec[],
    };
  } finally {
    db.shutdown();
  }
}

/** Deletes every v1 record (all namespaces) from InstantDB. */
export async function wipeV1(dump: V1Dump, appId = V1_APP_ID): Promise<number> {
  const { init } = await import('@instantdb/core');
  const db = init({ appId });
  try {
    const tx = db.tx as unknown as Record<string, Record<string, { delete(): unknown }>>;
    const chunks: unknown[] = [];
    for (const ns of ['meals', 'hydration', 'customItems', 'ingredientLibrary', 'users'] as const) {
      for (const r of dump[ns]) chunks.push(tx[ns][r.id].delete());
    }
    for (let i = 0; i < chunks.length; i += 100) await db.transact(chunks.slice(i, i + 100) as never);
    return chunks.length;
  } finally {
    db.shutdown();
  }
}

/** v1 picked "the first user" it found; strangers on the public site could have created more. */
export function v1Candidates(dump: V1Dump): V1Candidate[] {
  const count = new Map<string, number>();
  for (const m of dump.meals) count.set(str(m.user_id), (count.get(str(m.user_id)) ?? 0) + 1);
  const list = dump.users.map((u) => ({ id: u.id, name: str(u.name, 'Sin nombre'), meals: count.get(u.id) ?? 0 }));
  if (count.get('local-user')) list.push({ id: 'local-user', name: 'Sin perfil (local-user)', meals: count.get('local-user')! });
  return list.sort((a, b) => b.meals - a.meals);
}

const TYPE_MAP: Record<string, MealType> = { breakfast: 'breakfast', lunch: 'lunch', dinner: 'dinner', snack: 'snack' };

function mapIngredient(raw: Record<string, unknown>): Ingredient {
  const name = str(raw.name) || str(raw.display_name) || 'Ingrediente';
  const quantity = num(raw.quantity, 1) || 1;
  const unit = str(raw.unit, 'g') || 'g';
  const stored = toNutrients(raw.nutrients ?? raw.nutrients_per_unit);
  let grams = num(raw.grams) || num(raw.quantity_g);
  let per100 = raw.nutrients_per_100g ? toNutrients(raw.nutrients_per_100g) : null;
  if (!grams) grams = unit === 'g' || unit === 'ml' ? quantity : fallbackGrams(quantity, unit);
  if (!per100) {
    per100 = zeroNutrients();
    if (grams > 0) for (const k of NUTRIENT_KEYS) per100[k] = Math.round(((stored[k] || 0) * 100) / grams * 10) / 10;
  }
  return {
    id: uid(8),
    name,
    key: normalizeKey(name),
    quantity,
    unit,
    grams,
    per100,
    nutrients: scalePer100(per100, grams),
    source: 'import',
  };
}

function mapLimits(t: Record<string, unknown> | undefined, profile: Profile): Limits {
  const base = computeLimits(profile);
  if (!t) return base;
  const calMax = num(t.calories_max, base.calories.max);
  const calMin = num(t.calories_min);
  const purMax = num(t.purines_max, base.purines.max);
  const purMin = num(t.purines_min);
  return {
    calories: { warn: calMin > 0 && calMin < calMax ? calMin : Math.round(calMax * 0.9), max: calMax },
    purines: { warn: purMin > 0 && purMin < purMax ? purMin : Math.round(purMax * 0.75), max: purMax },
    protein: { target: num(t.protein_target, base.protein.target) },
    carbs: { target: num(t.carbs_target, base.carbs.target) },
    fat: { target: num(t.fat_target, base.fat.target) },
    fiber: { target: num(t.fiber_target, base.fiber.target) },
    sodium: { max: num(t.sodium_max, base.sodium.max) },
    sugar: { max: num(t.sugar_max, base.sugar.max) },
    water: { target: num(t.hydration_target, base.water.target) },
    uricTarget: base.uricTarget,
  };
}

const THEME_MAP: Record<string, Settings['theme']['preset']> = { emerald: 'esmeralda', midnight: 'medianoche', crystal: 'cristal', custom: 'custom' };

export function mapV1(dump: V1Dump, userId: string, now = Date.now()): V1Mapped {
  const mine = <T extends Rec>(list: T[]) => list.filter((r) => str(r.user_id) === userId || (!r.user_id && userId !== 'local-user'));
  const u = dump.users.find((x) => x.id === userId);

  // ---- profile, limits, theme
  const p = (u?.profile ?? {}) as Record<string, unknown>;
  const profile: Profile = {
    ...DEFAULT_PROFILE,
    name: str(u?.name, '').replace(/^Dragon Keeper$/, ''),
    sex: (['male', 'female', 'other'].includes(str(p.sex)) ? p.sex : DEFAULT_PROFILE.sex) as Profile['sex'],
    age: num(p.age, DEFAULT_PROFILE.age),
    weightKg: num(p.weight_kg, DEFAULT_PROFILE.weightKg),
    heightCm: num(p.height_cm, DEFAULT_PROFILE.heightCm),
    activity: (['sedentary', 'light', 'moderate', 'active', 'very_active'].includes(str(p.activity_level)) ? p.activity_level : 'moderate') as Profile['activity'],
    conditions: (Array.isArray(p.dietary_conditions) ? p.dietary_conditions : []).filter((c): c is Profile['conditions'][number] =>
      ['gout', 'hyperuricemia', 'diabetes', 'kidney_disease', 'hypertension', 'vegetarian', 'vegan'].includes(String(c)),
    ),
  };
  const theme = (u?.theme ?? {}) as Record<string, unknown>;
  const preset = THEME_MAP[str(theme.preset)] ?? 'esmeralda';
  const user: DeepPartial<UserDoc> = {
    profile,
    limits: mapLimits(u?.thresholds as Record<string, unknown> | undefined, profile),
    settings: preset === 'custom' ? { theme: { preset, seed: str(theme.seed_color_hex, '#66bb6a'), mode: 'light' } } : { theme: { preset } },
  };

  // ---- days
  const days = new Map<string, Day>();
  const day = (date: string) => {
    if (!days.has(date)) days.set(date, { date, meals: {}, waterMl: 0, keys: [], updatedAt: now });
    return days.get(date)!;
  };
  let legacy = 0;
  let mealCount = 0;
  const legacyWater = new Map<string, number>();
  for (const m of mine(dump.meals)) {
    const date = str(m.date);
    if (!isDate(date)) continue;
    if (str(m.meal_type) === 'hydration') {
      legacyWater.set(date, (legacyWater.get(date) ?? 0) + num(m.hydration_ml));
      continue;
    }
    const ingredients = (Array.isArray(m.ingredients) ? m.ingredients : []).filter((i): i is Record<string, unknown> => !!i && typeof i === 'object').map(mapIngredient);
    const isLegacy = date < V1_WEIGHT_FIX_DATE;
    if (isLegacy) legacy++;
    const created = num(m.timestamp) || num(m.created_at) || now;
    const meal: Meal = {
      id: uid(),
      type: TYPE_MAP[str(m.meal_type)] ?? 'snack',
      name: str(m.meal_name, 'Comida') || 'Comida',
      description: str(m.description) || undefined,
      ingredients,
      totals: ingredients.length ? mealTotals(ingredients) : toNutrients(m.total_nutrients),
      method: 'import',
      status: 'ok',
      legacy: isLegacy || undefined,
      createdAt: created,
      updatedAt: num(m.updated_at) || created,
    };
    day(date).meals[meal.id] = meal;
    mealCount++;
  }
  // One hydration record per day in late v1; earlier v1 logged water as pseudo-meals.
  const waterByDate = new Map<string, number>();
  for (const h of mine(dump.hydration)) {
    const date = str(h.date);
    if (isDate(date)) waterByDate.set(date, Math.max(waterByDate.get(date) ?? 0, num(h.amount_ml)));
  }
  for (const [date, ml] of legacyWater) if (!waterByDate.has(date) && ml > 0) waterByDate.set(date, ml);
  for (const [date, ml] of waterByDate) if (ml > 0) day(date).waterMl = ml;
  for (const d of days.values()) d.keys = [...new Set(Object.values(d.meals).flatMap((m) => m.ingredients.map((i) => i.key)))];

  // ---- pantry: v1 library first, then anything only found inside meals
  const library = new Map<string, LibraryItem>();
  for (const r of mine(dump.ingredientLibrary)) {
    const name = str(r.display_name) || str(r.normalized_name).replace(/_/g, ' ');
    if (!name) continue;
    const key = normalizeKey(name);
    const prev = library.get(key);
    const item: LibraryItem = {
      key,
      name,
      aliases: prev ? [...new Set([...prev.aliases, prev.name])] : [],
      per100: toNutrients(r.nutrients_per_100g),
      source: str(r.source) === 'manual' ? 'manual' : 'import',
      locked: str(r.source) === 'manual' || undefined,
      uses: num(r.use_count) + (prev?.uses ?? 0),
      lastUsed: Math.max(num(r.last_used), prev?.lastUsed ?? 0),
      updatedAt: now,
    };
    if (!prev || num(r.last_used) >= (prev.lastUsed ?? 0)) library.set(key, item);
    else library.set(key, { ...prev, uses: item.uses });
  }
  for (const d of days.values()) {
    for (const m of Object.values(d.meals)) {
      for (const i of m.ingredients) {
        const cur = library.get(i.key);
        if (cur) library.set(i.key, { ...cur, uses: Math.max(cur.uses, 1) });
        else library.set(i.key, { key: i.key, name: i.name, aliases: [], per100: i.per100, source: 'import', uses: 1, lastUsed: m.createdAt, updatedAt: now });
      }
    }
  }

  // ---- hoard
  const hoard: HoardItem[] = [];
  for (const c of mine(dump.customItems)) {
    const t = num(c.created_at) || now;
    if (str(c.type) === 'container') {
      hoard.push({ id: uid(), kind: 'bottle', name: str(c.name, 'Botella'), emoji: str(c.icon) || '🍶', ml: num(c.capacity_ml, 500) || 500, uses: num(c.use_count), createdAt: t, updatedAt: now });
    } else if (str(c.type) === 'meal') {
      const ingredients = (Array.isArray(c.ingredients) ? c.ingredients : []).filter((i): i is Record<string, unknown> => !!i && typeof i === 'object').map(mapIngredient);
      hoard.push({
        id: uid(),
        kind: 'meal',
        name: str(c.name, 'Comida guardada'),
        ingredients,
        totals: ingredients.length ? mealTotals(ingredients) : toNutrients(c.total_nutrients),
        uses: num(c.use_count),
        createdAt: t,
        updatedAt: now,
      });
    }
  }

  const dates = [...days.keys()].sort();
  return {
    user,
    days: [...days.values()],
    library: [...library.values()],
    hoard,
    counts: {
      meals: mealCount,
      days: days.size,
      waterDays: waterByDate.size,
      hoardMeals: hoard.filter((h) => h.kind === 'meal').length,
      bottles: hoard.filter((h) => h.kind === 'bottle').length,
      library: library.size,
      legacy,
    },
    range: dates.length ? [dates[0], dates[dates.length - 1]] : null,
  };
}
