import { describe, expect, it } from 'vitest';
import { addIngredient, classifyByName, emptyImpact, groupOf, ingredientGroup, mealsImpact, weekImpact, windowImpact } from './impact';
import type { Day, Ingredient, LibraryItem, Meal } from '../lib/types';

const ing = (name: string, grams: number, purines: number, extra: Partial<Ingredient> = {}): Ingredient => ({
  id: name,
  name,
  key: name.toLowerCase().replace(/\W+/g, '_'),
  quantity: grams,
  unit: 'g',
  grams,
  per100: { calories: 0, purines: (purines / grams) * 100, protein: 0, carbs: 0, fat: 0, fiber: 0, sodium: 0, sugar: 0 },
  nutrients: { calories: 0, purines, protein: 0, carbs: 0, fat: 0, fiber: 0, sodium: 0, sugar: 0 },
  source: 'ai',
  confidence: 'media',
  ...extra,
});

const meal = (ingredients: Ingredient[], extra: Partial<Meal> = {}): Meal =>
  ({ id: 'm', name: 'Comida', type: 'almuerzo', ingredients, totals: ingredients[0]?.nutrients, createdAt: 0, updatedAt: 0, ...extra }) as unknown as Meal;

describe('classifyByName', () => {
  // Real names from a keeper's pantry.
  it.each([
    ['Cerveza Balboa', 'alcohol'],
    ['Moscow mule', 'alcohol'],
    ['Bebida de malta sabor fresa sin alcohol', 'sugary'],
    ['Coca-Cola Zero', 'other'],
    ['Bebida Sanpellegrino Zero Naranja Sanguina', 'other'],
    ['Jugo de naranja', 'sugary'],
    ['Jugo de limón', 'plants'],
    ['Chicheme', 'sugary'],
    ['Peppermint mocha frapuccino', 'sugary'],
    ['Café con leche', 'protective'],
    ['Pechuga de pollo asada', 'poultry'],
    ['Carne de res (patty)', 'red_meat'],
    ['Pan de hamburguesa', 'grains'],
    ['Perro de maíz con queso', 'red_meat'],
    ['Pizza de peperonni y queso blanco', 'red_meat'],
    ['Langostino', 'seafood'],
    ['Hígado de res', 'organ'],
    ['Corazón de palmito', 'plants'],
    ['Aceite de soya', 'other'],
    ['Salsa de tomate (Ketchup)', 'other'],
    ['Helado de fresa', 'other'],
    ['Leche de coco', 'plants'],
    ['Yogur de Fresa', 'dairy'],
    ['Queso americano', 'dairy'],
    ['Huevos revueltos', 'eggs'],
    ['Lentejas', 'plants'],
    ['Patacones', 'grains'],
    ['Ravioli de queso', 'grains'],
    ['Ensalada de farfalle con queso, berenjena y zucchini', 'grains'],
    ['Lasaña de carne', 'red_meat'],
    ['Sopa crema de gnocchi con pollo', 'poultry'],
    ['Ginebra', 'alcohol'],
    ['Sake', 'alcohol'],
  ])('%s → %s', (name, group) => {
    expect(groupOf({ name })).toBe(group);
  });

  it('falls back to "other" for unknown names', () => {
    expect(classifyByName('Hielo')).toBe('other');
  });
});

describe('impact totals', () => {
  it('counts standard drinks of 14 g alcohol', () => {
    const t = emptyImpact();
    addIngredient(t, ing('Cerveza Balboa', 355, 20, { abv: 5 }));
    addIngredient(t, ing('Vino tinto', 150, 1));
    addIngredient(t, ing('Whisky', 45, 0));
    expect(t.drinks).toBeCloseTo(1 + 1.01 + 1.01, 1);
    expect(t.high).toBe(21);
  });

  it('uses the amount typed in ml over the grams derived from it', () => {
    const t = emptyImpact();
    addIngredient(t, ing('Ginebra', 56, 0, { quantity: 60, unit: 'ml' }));
    expect(t.drinks).toBeCloseTo((60 * 0.4 * 0.789) / 14, 3);
  });

  it('counts sugary drinks in 355 ml cans and skips diet ones', () => {
    const t = emptyImpact();
    addIngredient(t, ing('Coca-Cola', 591, 0));
    addIngredient(t, ing('Coca-Cola Zero', 591, 0));
    expect(t.sugary).toBeCloseTo(1.66, 2);
  });

  it('splits purines by level', () => {
    const t = mealsImpact([meal([ing('Carne de res', 100, 120), ing('Pechuga de pollo', 100, 140), ing('Lentejas', 100, 80), ing('Queso blanco', 30, 2)])]);
    expect([t.high, t.medium, t.low]).toEqual([120, 140, 82]);
    expect(t.byGroup.red_meat).toBe(120);
  });

  it('ignores meals still waiting for analysis', () => {
    expect(mealsImpact([meal([ing('Cerveza', 355, 20)], { status: 'pending' })]).drinks).toBe(0);
  });

  it("uses the pantry's group, so a correction there reaches meals already logged", () => {
    const i = ing('Pan de hamburguesa', 60, 15, { group: 'red_meat' });
    const lib = new Map<string, LibraryItem>([[i.key, { key: i.key, name: i.name, aliases: [], per100: i.per100, source: 'manual', uses: 1, lastUsed: 0, updatedAt: 0, group: 'grains' }]]);
    expect(ingredientGroup(i)).toBe('red_meat');
    expect(ingredientGroup(i, lib)).toBe('grains');
  });

  it('summarizes a week for the chronicle', () => {
    const day = (date: string, ingredients: Ingredient[]) => ({ date, meals: { m: meal(ingredients) }, waterMl: 0 }) as unknown as Day;
    const w = weekImpact([day('2026-12-14', [ing('Cerveza', 710, 30, { abv: 5 })]), day('2026-12-15', [ing('Lentejas', 100, 80)]), undefined]);
    expect(w).toMatchObject({ high: 15, low: 40, drinks: 2, drinkDays: 1, sugary: 0, sugaryDays: 0 });
  });
});

describe('windowImpact', () => {
  it('averages high-impact purines per logged day and drinks per week', () => {
    const days = new Map<string, Day>();
    const add = (date: string, ingredients: Ingredient[]) => days.set(date, { date, meals: { m: meal(ingredients) }, waterMl: 0 } as unknown as Day);
    add('2026-12-01', [ing('Carne de res', 100, 120), ing('Cerveza', 710, 30, { abv: 5 })]);
    add('2026-12-08', [ing('Lentejas', 100, 80)]);
    const w = windowImpact(days, '2026-11-17', '2026-12-14');
    expect(w).toMatchObject({ days: 28, logged: 2 });
    expect(w.highPerDay).toBe(75); // (120 + 30) / 2 logged days
    expect(w.drinksPerWeek).toBeCloseTo(0.5, 1); // 2 drinks over 4 weeks
  });
});
