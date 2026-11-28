// Sample week for demo mode ("Cargar datos de ejemplo"), so the charts and Oracle have something to show.
import type { Day, HealthEntry, Ingredient, LibraryItem, Meal, MealType, Nutrients } from '../lib/types';
import { addDays, todayKey } from '../lib/dates';
import { uid } from '../lib/id';
import { mealTotals, scalePer100 } from '../lib/recalc';
import { REFERENCE_CITATION } from './purineReference';
import { getRepo } from './store';

type P = [kcal: number, purines: number, protein: number, carbs: number, fat: number, fiber: number, sodium: number, sugar: number];
const n = ([calories, purines, protein, carbs, fat, fiber, sodium, sugar]: P): Nutrients => ({ calories, purines, protein, carbs, fat, fiber, sodium, sugar });

const PANTRY: Record<string, { name: string; per100: P; ref?: boolean; portions?: Record<string, number> }> = {
  huevo: { name: 'Huevo de gallina', per100: [143, 0, 12.6, 0.7, 9.5, 0, 142, 0.4], ref: true, portions: { unidad: 50 } },
  tortilla_maic: { name: 'Tortilla de maíz frita', per100: [262, 14, 5.2, 33, 12, 3.5, 310, 0.6], portions: { unidad: 70 } },
  cafe_leche: { name: 'Café con leche', per100: [31, 0, 1.6, 2.5, 1.6, 0, 22, 2.5], portions: { taza: 240 } },
  arroz_blanco_cocido: { name: 'Arroz blanco cocido', per100: [130, 9.2, 2.7, 28.2, 0.3, 0.4, 1, 0.1], ref: true, portions: { taza: 158 } },
  muslo_pollo: { name: 'Muslo de pollo', per100: [209, 122.9, 26, 0, 10.9, 0, 84, 0], ref: true },
  repollo: { name: 'Repollo', per100: [25, 3.2, 1.3, 5.8, 0.1, 2.5, 18, 3.2], ref: true },
  aceite_vegetal: { name: 'Aceite vegetal', per100: [884, 0, 0, 0, 100, 0, 0, 0], portions: { cucharada: 14 } },
  name_cocido: { name: 'Ñame cocido', per100: [116, 15, 1.5, 27.5, 0.1, 3.9, 8, 0.5] },
  guineo: { name: 'Guineo', per100: [89, 3, 1.1, 22.8, 0.3, 2.6, 1, 12.2], ref: true, portions: { unidad: 118 } },
  camaron: { name: 'Camarón', per100: [99, 195.3, 24, 0.2, 0.3, 0, 111, 0], ref: true },
  ajo: { name: 'Ajo', per100: [149, 17, 6.4, 33, 0.5, 2.1, 17, 1], ref: true, portions: { diente: 3 } },
  patacon: { name: 'Patacón', per100: [230, 10, 1.4, 36, 9, 2.3, 180, 1.5], portions: { unidad: 40 } },
  corvina: { name: 'Corvina a la plancha', per100: [105, 118, 20, 0, 2.5, 0, 75, 0] },
  lenteja_cocida: { name: 'Lentejas cocidas', per100: [116, 62, 9, 20, 0.4, 7.9, 2, 1.8], portions: { taza: 198 } },
  pan_molde: { name: 'Pan de molde', per100: [265, 22, 9, 49, 3.2, 2.7, 490, 5], portions: { rebanada: 28 } },
  queso: { name: 'Queso', per100: [300, 5.7, 21, 2, 23, 0, 600, 1], ref: true, portions: { rebanada: 20 } },
  sardina: { name: 'Sardina', per100: [208, 210.4, 24.6, 0, 11.5, 0, 307, 0], ref: true, portions: { lata: 92 } },
  yogur: { name: 'Yogur', per100: [61, 5.2, 3.5, 4.7, 3.3, 0, 46, 4.7], ref: true, portions: { vaso: 200 } },
  carne_res: { name: 'Carne de res magra cocinada', per100: [217, 143.5, 26, 0, 12, 0, 60, 0], ref: true },
};

function ing(key: string, quantity: number, unit: string, grams?: number): Ingredient {
  const p = PANTRY[key];
  const per100 = n(p.per100);
  const g = grams ?? (unit === 'g' || unit === 'ml' ? quantity : (p.portions?.[unit] ?? 100) * quantity);
  return { id: uid(8), name: p.name, key, quantity, unit, grams: g, per100, nutrients: scalePer100(per100, g), source: 'ai', purineSource: p.ref ? REFERENCE_CITATION : undefined, confidence: 'media' };
}

const MENUS: { type: MealType; name: string; items: Ingredient[] }[][] = [
  [
    { type: 'breakfast', name: 'Huevos revueltos con tortilla', items: [ing('huevo', 2, 'unidad'), ing('tortilla_maic', 1, 'unidad'), ing('cafe_leche', 1, 'taza')] },
    { type: 'lunch', name: 'Arroz con pollo y ensalada', items: [ing('arroz_blanco_cocido', 1, 'taza'), ing('muslo_pollo', 120, 'g'), ing('repollo', 80, 'g'), ing('aceite_vegetal', 1, 'cucharada')] },
    { type: 'snack', name: 'Guineo', items: [ing('guineo', 1, 'unidad')] },
    { type: 'dinner', name: 'Sancocho', items: [ing('muslo_pollo', 150, 'g'), ing('name_cocido', 120, 'g')] },
  ],
  [
    { type: 'breakfast', name: 'Sándwich de queso', items: [ing('pan_molde', 2, 'rebanada'), ing('queso', 2, 'rebanada'), ing('cafe_leche', 1, 'taza')] },
    { type: 'lunch', name: 'Camarones al ajillo con patacones', items: [ing('camaron', 180, 'g'), ing('ajo', 3, 'diente'), ing('patacon', 4, 'unidad'), ing('aceite_vegetal', 1, 'cucharada')] },
    { type: 'dinner', name: 'Sardinas con arroz', items: [ing('sardina', 1, 'lata'), ing('arroz_blanco_cocido', 1, 'taza')] },
  ],
  [
    { type: 'breakfast', name: 'Yogur con guineo', items: [ing('yogur', 1, 'vaso'), ing('guineo', 1, 'unidad')] },
    { type: 'lunch', name: 'Lentejas con arroz', items: [ing('lenteja_cocida', 1, 'taza'), ing('arroz_blanco_cocido', 1, 'taza')] },
    { type: 'dinner', name: 'Corvina con ensalada', items: [ing('corvina', 160, 'g'), ing('repollo', 100, 'g')] },
  ],
  [
    { type: 'breakfast', name: 'Huevos con pan', items: [ing('huevo', 2, 'unidad'), ing('pan_molde', 2, 'rebanada')] },
    { type: 'lunch', name: 'Bistec con arroz', items: [ing('carne_res', 150, 'g'), ing('arroz_blanco_cocido', 1, 'taza'), ing('patacon', 3, 'unidad')] },
    { type: 'snack', name: 'Yogur', items: [ing('yogur', 1, 'vaso')] },
  ],
];

export async function seedDemo() {
  const repo = getRepo();
  const today = todayKey();
  const now = Date.now();
  const days: Day[] = [];
  for (let back = 13; back >= 0; back--) {
    if (back === 5 || back === 10) continue; // a couple of blank days, like real life
    const date = addDays(today, -back);
    const menu = MENUS[back % MENUS.length].filter((m) => !(back === 0 && m.type === 'dinner'));
    const meals: Record<string, Meal> = {};
    menu.forEach((m, i) => {
      const id = uid();
      const ingredients = m.items.map((x) => ({ ...x, id: uid(8) }));
      meals[id] = { id, type: m.type, name: m.name, ingredients, totals: mealTotals(ingredients), method: 'ai', status: 'ok', createdAt: now - back * 86_400_000 + i * 3_600_000, updatedAt: now };
    });
    const keys = [...new Set(Object.values(meals).flatMap((m) => m.ingredients.map((x) => x.key)))];
    days.push({ date, meals, waterMl: [1750, 2250, 2750, 1500, 2500][back % 5], keys, updatedAt: now });
  }
  await repo.putDays(days);

  const library: LibraryItem[] = Object.entries(PANTRY).map(([key, p]) => ({
    key,
    name: p.name,
    aliases: [],
    per100: n(p.per100),
    source: 'ai',
    purineSource: p.ref ? REFERENCE_CITATION : undefined,
    portions: p.portions,
    uses: 3,
    lastUsed: now,
    updatedAt: now,
  }));
  await repo.putLibrary(library);

  const health: HealthEntry[] = [
    { id: uid(), date: addDays(today, -40), kind: 'uric', value: 7.8, notes: 'Laboratorio', createdAt: now, updatedAt: now },
    { id: uid(), date: addDays(today, -19), kind: 'uric', value: 7.1, createdAt: now, updatedAt: now },
    { id: uid(), date: addDays(today, -12), kind: 'flare', severity: 6, location: 'Dedo gordo del pie', createdAt: now, updatedAt: now },
    { id: uid(), date: addDays(today, -4), kind: 'uric', value: 6.4, createdAt: now, updatedAt: now },
  ];
  for (const h of health) await repo.putHealth(h);
}
