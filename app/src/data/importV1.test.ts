import { describe, expect, it } from 'vitest';
import { mapV1, v1Candidates, type V1Dump } from './importV1';

// Shapes copied from the v1 code (hooks/useData.js, contexts/UserContext.jsx, lib/gemini.js).
const dump: V1Dump = {
  users: [
    {
      id: 'u-real',
      name: 'Exan',
      profile: { sex: 'male', age: 41, weight_kg: 82.5, height_cm: 178, activity_level: 'light', dietary_conditions: ['gout', 'vegetarian_x'] },
      thresholds: { calories_min: 1900, calories_max: 2300, purines_min: 0, purines_max: 300, protein_target: 70, carbs_target: 260, fat_target: 70, fiber_target: 30, sodium_max: 2000, sugar_max: 30, hydration_target: 2600 },
      theme: { preset: 'midnight', seed_color_hex: '#7B2CBF' },
    },
    { id: 'u-stranger', name: 'Dragon Keeper', profile: {}, thresholds: {} },
  ],
  meals: [
    {
      id: 'm1',
      user_id: 'u-real',
      date: '2025-12-05',
      timestamp: 1764950000000,
      meal_type: 'lunch',
      meal_name: 'Arroz con pollo',
      description: 'arroz con pollo',
      ingredients: [
        { name: 'Arroz blanco', quantity: 1, unit: 'cup', grams: 158, nutrients_per_100g: { calories: 130, purines: 18, protein: 2.7, carbs: 28, fat: 0.3, fiber: 0.4, sodium: 1, sugar: 0.1 }, nutrients: { calories: 205, purines: 28 } },
        { name: 'Pollo', quantity: 120, unit: 'g', grams: 120, nutrients_per_100g: { calories: 165, purines: 150, protein: 31 } },
      ],
      total_nutrients: { calories: 403, purines: 208 },
      analysis_method: 'ai',
    },
    {
      id: 'm2',
      user_id: 'u-real',
      date: '2025-11-28',
      meal_type: 'breakfast',
      meal_name: 'Huevos',
      // pre-DEV-012 shape: nutrients_per_unit and no per-100 g reference
      ingredients: [{ name: 'Huevos', quantity: 2, unit: 'piece', nutrients_per_unit: { calories: 143, purines: 0, protein: 12.6 } }],
    },
    { id: 'm3', user_id: 'u-real', date: '2025-11-28', meal_type: 'hydration', meal_name: 'Agua', hydration_ml: 500 },
    { id: 'm4', user_id: 'u-stranger', date: '2025-12-06', meal_type: 'snack', meal_name: 'Spam', ingredients: [] },
  ],
  hydration: [
    { id: 'h1', user_id: 'u-real', date: '2025-12-05', amount_ml: 1750 },
    { id: 'h2', user_id: 'u-real', date: '2025-12-05', amount_ml: 2000 },
  ],
  customItems: [
    { id: 'c1', user_id: 'u-real', type: 'container', name: 'Bucio', capacity_ml: 1200, icon: '🧉' },
    { id: 'c2', user_id: 'u-real', type: 'meal', name: 'PB&J', ingredients: [{ name: 'Pan', quantity: 2, unit: 'slice', grams: 56, nutrients_per_100g: { calories: 265, purines: 22 } }] },
  ],
  ingredientLibrary: [
    { id: 'l1', user_id: 'u-real', display_name: 'Pollo', normalized_name: 'pollo', nutrients_per_100g: { calories: 165, purines: 150 }, use_count: 4, last_used: 2, source: 'manual' },
    { id: 'l2', display_name: 'pollos', normalized_name: 'pollo', nutrients_per_100g: { calories: 160, purines: 140 }, use_count: 1, last_used: 1, source: 'ai' },
  ],
};

describe('v1 import', () => {
  it('lists profiles by how many meals they own', () => {
    expect(v1Candidates(dump).map((c) => c.id)).toEqual(['u-real', 'u-stranger']);
  });

  it('maps profile, limits and theme', () => {
    const m = mapV1(dump, 'u-real', 10);
    expect(m.user.profile).toMatchObject({ name: 'Exan', weightKg: 82.5, activity: 'light', conditions: ['gout'] });
    expect(m.user.limits).toMatchObject({ calories: { warn: 1900, max: 2300 }, purines: { warn: 225, max: 300 }, water: { target: 2600 } });
    expect(m.user.settings).toEqual({ theme: { preset: 'medianoche' } });
  });

  it('maps meals, recomputes nutrients from per-100 g and flags pre-fix meals', () => {
    const m = mapV1(dump, 'u-real', 10);
    expect(m.counts.meals).toBe(2);
    expect(m.counts.legacy).toBe(1);
    const dec5 = m.days.find((d) => d.date === '2025-12-05')!;
    const lunch = Object.values(dec5.meals)[0];
    expect(lunch.ingredients[0].nutrients.purines).toBe(28);
    expect(lunch.ingredients[1].nutrients.purines).toBe(180);
    expect(lunch.totals.purines).toBe(208);
    expect(dec5.waterMl).toBe(2000);
    expect(dec5.keys.length).toBe(2);
    const nov28 = m.days.find((d) => d.date === '2025-11-28')!;
    const eggs = Object.values(nov28.meals)[0];
    expect(eggs.legacy).toBe(true);
    expect(eggs.ingredients[0].per100.calories).toBeGreaterThan(0);
    expect(nov28.waterMl).toBe(500); // legacy pseudo-meal water
  });

  it('never imports other people\'s meals', () => {
    const m = mapV1(dump, 'u-real', 10);
    expect(m.days.flatMap((d) => Object.values(d.meals)).some((x) => x.name === 'Spam')).toBe(false);
  });

  it('dedupes the pantry and keeps manual values locked', () => {
    const m = mapV1(dump, 'u-real', 10);
    const pollo = m.library.filter((l) => l.key === 'pollo');
    expect(pollo).toHaveLength(1);
    expect(pollo[0].locked).toBe(true);
    expect(pollo[0].uses).toBe(5);
    expect(m.library.some((l) => l.name === 'Arroz blanco')).toBe(true);
  });

  it('maps bottles and saved meals', () => {
    const m = mapV1(dump, 'u-real', 10);
    expect(m.hoard.find((h) => h.kind === 'bottle')).toMatchObject({ name: 'Bucio', ml: 1200, emoji: '🧉' });
    const pbj = m.hoard.find((h) => h.kind === 'meal');
    expect(pbj && pbj.kind === 'meal' && pbj.totals.purines).toBe(12);
  });
});
