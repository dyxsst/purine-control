import { describe, expect, it } from 'vitest';
import { normalizeKey, matchesQuery } from './normalize';
import { mealTotals, scalePer100, withAmount, fallbackGrams } from './recalc';
import { chunkPending } from './batch';
import { bmr, computeLimits, evaluate, ruleFor } from './limits';
import { buildSeries, currentStreak, longestStreak, topPurineSources } from './stats';
import { addDays, isoWeekId, startOfWeek } from './dates';
import { toCsv } from './csv';
import type { Day, Ingredient, Meal, Nutrients, Profile } from './types';

const N = (purines: number, calories = 100): Nutrients => ({ calories, purines, protein: 10, carbs: 10, fat: 5, fiber: 1, sodium: 50, sugar: 2 });

const ing = (key: string, grams: number, per100 = N(100)): Ingredient => ({
  id: key,
  name: key,
  key,
  quantity: grams,
  unit: 'g',
  grams,
  per100,
  nutrients: scalePer100(per100, grams),
  source: 'ai',
});

const meal = (ings: Ingredient[], id = Math.random().toString(36).slice(2)): Meal => ({
  id,
  type: 'lunch',
  name: 'x',
  ingredients: ings,
  totals: mealTotals(ings),
  method: 'ai',
  createdAt: 1,
  updatedAt: 1,
});

const day = (date: string, meals: Meal[], waterMl = 0): Day => ({
  date,
  meals: Object.fromEntries(meals.map((m) => [m.id, m])),
  waterMl,
  keys: [],
  updatedAt: 1,
});

describe('normalizeKey', () => {
  it('keeps Spanish letters apart instead of dropping them (v1 bug: té -> t)', () => {
    expect(normalizeKey('Té verde')).toBe('te_verd');
    expect(normalizeKey('Piña')).toBe(normalizeKey('pina'));
    expect(normalizeKey('Jamón')).toBe('jamon');
  });
  it('maps Spanish singular and plural to the same key', () => {
    const pairs: [string, string][] = [
      ['frijol', 'Frijoles'],
      ['tomate', 'tomates'],
      ['chile', 'chiles'],
      ['huevo', 'Huevos'],
      ['nuez', 'nueces'],
      ['limón', 'limones'],
      ['ají', 'ajíes'],
      ['pan', 'panes'],
      ['Pechuga de pollo', 'pechugas de pollo'],
    ];
    for (const [a, b] of pairs) expect(normalizeKey(a), `${a} / ${b}`).toBe(normalizeKey(b));
  });
  it('ignores filler words and casing', () => {
    expect(normalizeKey('Pechuga de Pollo')).toBe(normalizeKey('pechuga pollo'));
  });
  it('never returns an empty key', () => {
    expect(normalizeKey('???')).toMatch(/^item_/);
    expect(normalizeKey('寿司')).toMatch(/^item_/);
  });
  it('matches accent-insensitive search', () => {
    expect(matchesQuery('Ñajú (okra)', 'naju')).toBe(true);
    expect(matchesQuery('Arroz blanco cocido', 'arroz coc')).toBe(true);
    expect(matchesQuery('Arroz', 'pollo')).toBe(false);
  });
});

describe('recalc', () => {
  it('scales per-100 g values by grams', () => {
    const n = scalePer100(N(141.2, 165), 150);
    expect(n.purines).toBe(212);
    expect(n.calories).toBe(248);
    expect(n.protein).toBe(15);
  });
  it('changing quantity keeps the per-100 g basis and the grams-per-unit', () => {
    const egg: Ingredient = { ...ing('huevo', 100, N(0, 143)), quantity: 2, unit: 'unidad' };
    const three = withAmount(egg, 3);
    expect(three.grams).toBe(150);
    expect(three.nutrients.calories).toBe(215);
    expect(three.per100).toEqual(egg.per100);
  });
  it('explicit grams win over the ratio', () => {
    expect(withAmount(ing('arroz', 158), 1, 200).grams).toBe(200);
  });
  it('fallback weights exist for common Spanish units', () => {
    expect(fallbackGrams(2, 'cucharadas')).toBe(30);
    expect(fallbackGrams(1, 'Taza')).toBe(240);
    expect(fallbackGrams(1, 'porción')).toBe(150);
  });
});

describe('limits', () => {
  const p: Profile = { name: '', sex: 'male', age: 40, weightKg: 80, heightCm: 175, activity: 'moderate', conditions: ['gout'], foodNotes: '' };
  it('uses Mifflin-St Jeor', () => {
    expect(bmr(p)).toBe(10 * 80 + 6.25 * 175 - 5 * 40 + 5);
    const l = computeLimits(p);
    expect(l.calories.max).toBe(Math.round(bmr(p) * 1.55));
    expect(l.purines).toEqual({ warn: 300, max: 400 });
    expect(l.sugar.max).toBe(Math.round(36 * 0.6));
  });
  it('warn above "warn", danger above "max" (original spec)', () => {
    const l = computeLimits(p);
    expect(evaluate(ruleFor('purines', l), 250).status).toBe('ok');
    expect(evaluate(ruleFor('purines', l), 301).status).toBe('warn');
    expect(evaluate(ruleFor('purines', l), 401).status).toBe('danger');
  });
  it('goals are never "danger" when exceeded (v1 showed red for too much protein)', () => {
    const l = computeLimits(p);
    expect(evaluate(ruleFor('protein', l), l.protein.target * 2).status).toBe('met');
    expect(evaluate(ruleFor('water', l), 0).status).toBe('low');
  });
});

describe('stats', () => {
  const today = '2026-11-26'; // Thursday
  it('weeks start on Monday and have ISO ids', () => {
    expect(startOfWeek(today)).toBe('2026-11-23');
    expect(isoWeekId('2026-11-23')).toBe('2026-W48');
    expect(isoWeekId('2026-01-01')).toBe('2026-W01');
    expect(isoWeekId('2024-12-30')).toBe('2025-W01');
  });
  it('groups by calendar week and averages only logged days', () => {
    const days = new Map<string, Day>();
    days.set('2026-11-16', day('2026-11-16', [meal([ing('a', 100, N(200))])]));
    days.set('2026-11-22', day('2026-11-22', [meal([ing('a', 100, N(400))])]));
    days.set('2026-11-23', day('2026-11-23', [meal([ing('a', 100, N(100))])]));
    const s = buildSeries(days, '2026-11-16', '2026-11-26', 'week', (k) => k);
    expect(s.map((x) => x.key)).toEqual(['2026-11-16', '2026-11-23']);
    expect(s[0].values?.purines).toBe(300);
    expect(s[0].daysLogged).toBe(2);
    expect(s[1].values?.purines).toBe(100);
  });
  it('daily series keeps empty days as gaps', () => {
    const days = new Map<string, Day>([['2026-11-24', day('2026-11-24', [meal([ing('a', 50)])])]]);
    const s = buildSeries(days, '2026-11-23', '2026-11-25', 'day', (k) => k);
    expect(s.map((x) => x.values === null)).toEqual([true, false, true]);
  });
  it('streaks', () => {
    const days = new Map<string, Day>();
    for (const d of [0, 1, 2, 4].map((n) => addDays(today, -n))) days.set(d, day(d, [meal([ing('a', 10)])]));
    expect(currentStreak(days, today)).toBe(3);
    expect(currentStreak(days, addDays(today, 1))).toBe(3); // today still empty -> counts from yesterday
    expect(longestStreak(['2026-01-01', '2026-01-02', '2026-01-05', '2026-01-06', '2026-01-07'])).toBe(3);
  });
  it('top purine sources by total mg', () => {
    const d = day(today, [meal([ing('camaron', 180, N(195.3)), ing('arroz', 158, N(9.2))]), meal([ing('arroz', 158, N(9.2))])]);
    const top = topPurineSources([d]);
    expect(top[0]).toMatchObject({ name: 'camaron', mg: 352 });
    expect(top[1]).toMatchObject({ name: 'arroz', mg: 30 });
  });
});

describe('csv', () => {
  it('quotes commas, quotes and newlines', () => {
    expect(toCsv([['a', 'b,c', 'd"e', 'f\ng', 1]])).toBe('a,"b,c","d""e","f\ng",1');
  });
});

describe('withAmount after clearing the field', () => {
  const beer: Ingredient = { ...ing('cerveza', 355, N(6, 43)), quantity: 355, unit: 'ml' };

  it('keeps the weight of one unit when the quantity passes through 0', () => {
    const cleared = withAmount(beer, 0);
    expect(cleared.grams).toBe(0);
    const retyped = withAmount(cleared, 500);
    expect(retyped.grams).toBe(500);
    expect(retyped.nutrients.purines).toBe(30);
  });

  it('remembers a weight typed by hand', () => {
    const can: Ingredient = { ...ing('lata', 355, N(6, 43)), quantity: 1, unit: 'lata' };
    const custom = withAmount(can, 1, 330);
    expect(withAmount(withAmount(custom, 0), 2).grams).toBe(660);
  });

  it('falls back to the unit weight when nothing else is known', () => {
    expect(withAmount({ ...beer, quantity: 0, grams: 0 }, 250).grams).toBe(250);
  });
});

describe('chunkPending', () => {
  const m = (media: number) => ({ media });

  it('caps meals and media per request, in order', () => {
    expect(chunkPending([m(0), m(0), m(0), m(0), m(0), m(0)]).map((c) => c.length)).toEqual([5, 1]);
    expect(chunkPending([m(4), m(4), m(1)]).map((c) => c.map((x) => x.media))).toEqual([[4, 4], [1]]);
    expect(chunkPending([m(3), m(9), m(0)]).map((c) => c.map((x) => x.media))).toEqual([[3], [9], [0]]);
  });
});
