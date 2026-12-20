import { describe, expect, it } from 'vitest';
import { resolveIngredients, matchReference } from './resolve';
import { applyAmendOps, resolveBatch } from './analyze';
import { AIError } from './provider';
import { REFERENCE_CITATION } from '../data/purineReference';
import { mealTotals, scalePer100 } from '../lib/recalc';
import type { LibraryItem, Meal, Nutrients } from '../lib/types';

const N = (purines: number, calories = 100, protein = 10): Nutrients => ({ calories, purines, protein, carbs: 10, fat: 5, fiber: 1, sodium: 50, sugar: 2 });

const item = (key: string, name: string, per100: Nutrients, extra: Partial<LibraryItem> = {}): LibraryItem => ({
  key,
  name,
  aliases: [],
  per100,
  source: 'ai',
  uses: 1,
  lastUsed: 0,
  updatedAt: 0,
  ...extra,
});

describe('resolveIngredients (consistency rule)', () => {
  it('reuses pantry values even when the AI proposes different ones', () => {
    const lib = new Map([['huevo', item('huevo', 'Huevo de gallina', N(0, 143), { portions: { unidad: 50 } })]]);
    const { ingredients, upserts } = resolveIngredients([{ name: 'Huevo', pantryKey: 'huevo', quantity: 2, unit: 'unidad', grams: 0, per100g: N(50, 999) }], lib);
    expect(ingredients[0].per100.calories).toBe(143);
    expect(ingredients[0].grams).toBe(100); // learned portion, AI gave no grams
    expect(ingredients[0].source).toBe('library');
    expect(upserts[0].uses).toBe(2);
  });

  it('finds the pantry item by normalized name or alias when the AI omits the key', () => {
    const lib = new Map([['guineo', item('guineo', 'Guineo', N(3, 89), { aliases: ['banano'] })]]);
    expect(resolveIngredients([{ name: 'Bananos', quantity: 1, unit: 'unidad', grams: 118, per100g: N(9) }], lib).ingredients[0].key).toBe('guineo');
    expect(resolveIngredients([{ name: 'Guineos', quantity: 1, unit: 'unidad', grams: 118, per100g: N(9) }], lib).ingredients[0].key).toBe('guineo');
  });

  it('grounds purines in the reference table for new foods', () => {
    const { ingredients, upserts } = resolveIngredients(
      [{ name: 'Pechuga de pollo', referenceId: 'pollo_pechuga', quantity: 150, unit: 'g', grams: 150, per100g: N(60, 165, 31) }],
      new Map(),
    );
    expect(ingredients[0].per100.purines).toBe(141.2);
    expect(ingredients[0].per100.calories).toBe(165); // macros stay from the AI
    expect(ingredients[0].nutrients.purines).toBe(212);
    expect(ingredients[0].purineSource).toBe(REFERENCE_CITATION);
    expect(upserts[0].key).toBe('pechuga_pollo');
  });

  it('matches the reference table by name even without an id', () => {
    const r = resolveIngredients([{ name: 'Sardinas', quantity: 1, unit: 'lata', grams: 92, per100g: N(100) }], new Map());
    expect(r.ingredients[0].per100.purines).toBe(210.4);
  });

  it('a nutrition label upgrades an AI estimate but keeps its purines', () => {
    const lib = new Map([['galleta', item('galleta', 'Galleta', N(20, 400))]]);
    const r = resolveIngredients([{ name: 'Galleta', pantryKey: 'galleta', quantity: 30, unit: 'g', grams: 30, fromLabel: true, per100g: N(0, 450) }], lib);
    expect(r.ingredients[0].per100.calories).toBe(450);
    expect(r.ingredients[0].per100.purines).toBe(20);
    expect(r.upserts[0].source).toBe('label');
  });

  it('never overwrites a value the keeper verified', () => {
    const lib = new Map([['galleta', item('galleta', 'Galleta', N(20, 400), { locked: true, source: 'manual' })]]);
    const r = resolveIngredients([{ name: 'Galleta', pantryKey: 'galleta', quantity: 30, unit: 'g', grams: 30, fromLabel: true, per100g: N(0, 450) }], lib);
    expect(r.ingredients[0].per100.calories).toBe(400);
    expect(r.upserts[0].per100.calories).toBe(400);
  });

  it('clamps absurd AI values and fills missing grams', () => {
    const r = resolveIngredients([{ name: 'Cosa rara', quantity: 2, unit: 'cucharadas', grams: 0, per100g: { calories: 5000, purines: -3 } }], new Map());
    expect(r.ingredients[0].per100.calories).toBe(900);
    expect(r.ingredients[0].per100.purines).toBe(0);
    expect(r.ingredients[0].grams).toBe(30);
  });

  it('the same new food twice in one meal becomes one pantry item', () => {
    const r = resolveIngredients(
      [
        { name: 'Tortilla de maíz', quantity: 1, unit: 'unidad', grams: 70, per100g: N(14, 262) },
        { name: 'Tortillas de maíz', quantity: 1, unit: 'unidad', grams: 70, per100g: N(50, 1) },
      ],
      new Map(),
    );
    expect(r.upserts).toHaveLength(1);
    expect(r.ingredients[1].per100.calories).toBe(262);
    expect(r.upserts[0].portions).toEqual({ unidad: 70 });
  });
});

describe('applyAmendOps (only what the correction touches)', () => {
  const rice = { id: 'a', name: 'Arroz blanco cocido', key: 'arroc_blanco_cocido', quantity: 1, unit: 'taza', grams: 158, per100: N(9.2, 130), nutrients: scalePer100(N(9.2, 130), 158), source: 'ai' as const };
  const chicken = { id: 'b', name: 'Pechuga de pollo', key: 'pechuga_pollo', quantity: 120, unit: 'g', grams: 120, per100: N(141.2, 165), nutrients: scalePer100(N(141.2, 165), 120), source: 'ai' as const };
  const meal: Meal = { id: 'm', type: 'lunch', name: 'Arroz con pollo', ingredients: [rice, chicken], totals: mealTotals([rice, chicken]), method: 'ai', createdAt: 1, updatedAt: 1 };

  it('updates amounts, keeps the rest byte-for-byte, adds new items', () => {
    const r = applyAmendOps(
      meal,
      [
        { op: 'update', index: 0, name: 'Arroz blanco cocido', quantity: 2, unit: 'taza', grams: 0 },
        { op: 'keep', index: 1, name: 'Pechuga de pollo', quantity: 120, unit: 'g', grams: 120 },
        { op: 'add', index: -1, name: 'Aguacate', quantity: 0.5, unit: 'unidad', grams: 75, per100g: N(18.4, 160) },
      ],
      new Map(),
    );
    expect(r.ingredients[0].grams).toBe(316);
    expect(r.ingredients[0].unit).toBe('taza');
    expect(r.ingredients[0].per100).toEqual(rice.per100);
    expect(r.ingredients[1]).toBe(chicken);
    expect(r.ingredients[2].name).toBe('Aguacate');
  });

  it('ignores a unit change that comes without grams', () => {
    const r = applyAmendOps(meal, [{ op: 'update', index: 0, name: 'Arroz blanco cocido', quantity: 2, unit: 'unidad', grams: 0 }], new Map());
    expect(r.ingredients[0].unit).toBe('taza');
  });

  it('removes and replaces different foods', () => {
    const r = applyAmendOps(
      meal,
      [
        { op: 'keep', index: 0 },
        { op: 'update', index: 1, name: 'Tofu firme', quantity: 120, unit: 'g', grams: 120, per100g: N(31.1, 144) },
      ],
      new Map(),
    );
    expect(r.ingredients.map((i) => i.name)).toEqual(['Arroz blanco cocido', 'Tofu firme']);
    expect(r.ingredients[1].per100.purines).toBe(31.1);
  });
});

describe('matchReference', () => {
  it('finds a reference food named inside a product name', () => {
    expect(matchReference('Atún en trozos en agua')?.id).toBe('atun');
    expect(matchReference('Chunk light tuna in water')?.id).toBe('atun');
  });
  it('prefers the entry with the most matching words', () => {
    expect(matchReference('Atún en lata')?.id).toBe('atun_lata');
  });
  it('returns nothing when no reference food is named', () => {
    expect(matchReference('Refresco sabor cola')).toBeUndefined();
  });
  it('does not read an oil, sauce or soup as the food it is made from', () => {
    expect(matchReference('Aceite de soya')).toBeUndefined();
    expect(matchReference('Sopa de pollo con fideos')).toBeUndefined();
    expect(matchReference('Galletas sabor a fresa')).toBeUndefined();
    expect(matchReference('Salsa de soya baja en sodio')?.id).toBe('salsa_soya');
  });
  it('still reads juice and plain foods', () => {
    expect(matchReference('Sardinas en salsa de tomate')?.id).toMatch(/^sardina/);
  });
});

describe('resolveIngredients (impact group)', () => {
  it('stores the AI group on new pantry items and alcohol content only for alcohol', () => {
    const r = resolveIngredients(
      [
        { name: 'Cerveza Balboa', quantity: 355, unit: 'ml', grams: 355, per100g: N(6, 43, 0), group: 'alcohol', abv: 5 },
        { name: 'Arroz blanco cocido', quantity: 1, unit: 'taza', grams: 158, per100g: N(18, 130, 3), group: 'grains', abv: 5 },
      ],
      new Map(),
    );
    expect(r.ingredients[0]).toMatchObject({ group: 'alcohol', abv: 5 });
    expect(r.upserts.find((u) => u.name === 'Cerveza Balboa')).toMatchObject({ group: 'alcohol', abv: 5 });
    expect(r.ingredients[1].group).toBe('grains');
    expect(r.ingredients[1].abv).toBeUndefined();
  });
  it("keeps the keeper's group over the AI's and ignores unknown groups", () => {
    const lib = new Map([['pan_hamburguesa', item('pan_hamburguesa', 'Pan de hamburguesa', N(25, 270), { group: 'grains' })]]);
    const r = resolveIngredients(
      [
        { name: 'Pan de hamburguesa', pantryKey: 'pan_hamburguesa', quantity: 1, unit: 'unidad', grams: 60, per100g: N(25, 270), group: 'red_meat' },
        { name: 'Chicha de piña', quantity: 1, unit: 'vaso', grams: 250, per100g: N(1, 50, 0), group: 'bebida' },
      ],
      lib,
    );
    expect(r.ingredients[0].group).toBe('grains');
    expect(r.ingredients[1].group).toBeUndefined();
  });
});

describe('resolveBatch (several pending meals in one answer)', () => {
  const raw = (name: string, grams = 100) => ({
    name,
    pantryKey: '',
    referenceId: '',
    quantity: grams,
    unit: 'g',
    grams,
    fromLabel: false,
    confidence: 'media',
    per100g: { calories: 100, purines: 50, protein: 5, carbs: 10, fat: 2, fiber: 1, sodium: 10, sugar: 1 },
  });

  it('matches answers by id and reuses a food the previous meal added to the pantry', () => {
    const out = resolveBatch(
      [
        { id: 'a', tag: 'm1', text: 'pan de yuca' },
        { id: 'b', tag: 'm2', text: 'más pan de yuca' },
      ],
      [
        { id: 'm2', mealName: 'Segundo', note: '', ingredients: [raw('Pan de yuca', 60)] },
        { id: 'm1', mealName: 'Primero', note: '', ingredients: [raw('Pan de yuca', 50)] },
      ],
      new Map(),
    );
    const a = out.get('a');
    const b = out.get('b');
    if (!a || a instanceof AIError || !b || b instanceof AIError) throw new Error('expected two results');
    expect(a.name).toBe('Primero');
    expect(b.ingredients[0].key).toBe(a.ingredients[0].key);
    // The second meal reused the entry the first created, so its upsert builds on that one.
    expect(b.upserts.find((u) => u.key === a.ingredients[0].key)?.uses).toBeGreaterThan(a.upserts[0].uses);
  });

  it('reports a meal the answer left out', () => {
    const out = resolveBatch([{ id: 'a', tag: 'm1', text: 'x' }], [], new Map());
    expect(out.get('a')).toBeInstanceOf(AIError);
  });
});

describe('pantry entries named like a reference food', () => {
  const raw = (name: string, pantryKey: string) => ({
    name,
    pantryKey,
    referenceId: '',
    quantity: 100,
    unit: 'g',
    grams: 100,
    fromLabel: false,
    confidence: 'media',
    per100g: { calories: 165, purines: 175, protein: 31, carbs: 0, fat: 3.6, fiber: 0, sodium: 74, sugar: 0 },
  });

  it('take the measured purines instead of an old estimate, and update the pantry', () => {
    const lib = new Map([['pechuga_pollo', item('pechuga_pollo', 'Pechuga de pollo', N(175, 165), { source: 'import' })]]);
    const { ingredients, upserts } = resolveIngredients([raw('pechuga de pollo', 'pechuga_pollo')], lib);
    expect(ingredients[0].per100.purines).toBe(141.2);
    expect(ingredients[0].purineSource).toBe(REFERENCE_CITATION);
    expect(upserts[0]).toMatchObject({ source: 'reference', purineSource: REFERENCE_CITATION });
    expect(upserts[0].per100.calories).toBe(165);
  });

  it('keep a value the keeper verified', () => {
    const lib = new Map([['pechuga_pollo', item('pechuga_pollo', 'Pechuga de pollo', N(175, 165), { source: 'manual', locked: true })]]);
    const { ingredients } = resolveIngredients([raw('pechuga de pollo', 'pechuga_pollo')], lib);
    expect(ingredients[0].nutrients.purines).toBe(175);
  });

  it('leave dishes alone', () => {
    const lib = new Map([['arroz_pollo', item('arroz_pollo', 'Arroz con pollo', N(26, 127), { source: 'import' })]]);
    const { ingredients } = resolveIngredients([raw('arroz con pollo', 'arroz_pollo')], lib);
    expect(ingredients[0].nutrients.purines).toBe(26);
  });
});
