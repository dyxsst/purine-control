// Open Food Facts lookup for barcode scans (data under ODbL, credited in the UI).
import type { Nutrients } from './types';
import { zeroNutrients } from './nutrients';

export interface OffProduct {
  code: string;
  name: string;
  brand?: string;
  per100: Nutrients;
  servingGrams?: number;
  servingLabel?: string;
  ingredientsText?: string;
  categories?: string;
}

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};

export async function fetchOffProduct(code: string): Promise<OffProduct | null> {
  const fields = 'code,product_name,product_name_es,generic_name_es,brands,nutriments,serving_size,serving_quantity,ingredients_text_es,ingredients_text,categories';
  const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${fields}`, {
    headers: { Accept: 'application/json' },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Open Food Facts ${res.status}`);
  const json = (await res.json()) as { status?: number; product?: Record<string, unknown> };
  if (json.status !== 1 || !json.product) return null;
  const p = json.product;
  const n = (p.nutriments ?? {}) as Record<string, unknown>;
  const per100 = zeroNutrients();
  per100.calories = num(n['energy-kcal_100g']) ?? (num(n['energy_100g']) !== undefined ? num(n['energy_100g'])! / 4.184 : 0);
  per100.protein = num(n.proteins_100g) ?? 0;
  per100.carbs = num(n.carbohydrates_100g) ?? 0;
  per100.fat = num(n.fat_100g) ?? 0;
  per100.fiber = num(n.fiber_100g) ?? 0;
  per100.sugar = num(n.sugars_100g) ?? 0;
  const sodium = num(n.sodium_100g);
  const salt = num(n.salt_100g);
  per100.sodium = sodium !== undefined ? sodium * 1000 : salt !== undefined ? salt * 400 : 0;
  for (const k of Object.keys(per100) as (keyof Nutrients)[]) per100[k] = Math.round(per100[k] * 10) / 10;
  const name = String(p.product_name_es || p.product_name || p.generic_name_es || 'Producto sin nombre').trim();
  return {
    code,
    name,
    brand: p.brands ? String(p.brands).split(',')[0].trim() : undefined,
    per100,
    servingGrams: num(p.serving_quantity) || undefined,
    servingLabel: p.serving_size ? String(p.serving_size) : undefined,
    ingredientsText: String(p.ingredients_text_es || p.ingredients_text || '').slice(0, 600) || undefined,
    categories: p.categories ? String(p.categories).slice(0, 200) : undefined,
  };
}
