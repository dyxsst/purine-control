import type { Confidence, Ingredient, LibraryItem, Meal, Nutrients } from '../lib/types';
import type { EncodedAudio, EncodedImage } from '../lib/media';
import { normalizeKey } from '../lib/normalize';
import { toNutrients } from '../lib/nutrients';
import { withAmount, withPer100 } from '../lib/recalc';
import { AIError, runAI, type AIPart } from './provider';
import { AMEND_SCHEMA, MEAL_SCHEMA, PURINE_ESTIMATE_SCHEMA } from './schemas';
import { AMEND_SYSTEM, MEAL_SYSTEM, PURINE_ESTIMATE_SYSTEM, amendPrompt, mealPrompt, referenceContext } from './prompts';
import { findPantryItem, findReference, resolveIngredients, type RawIngredient } from './resolve';

export interface AnalyzeInput {
  text: string;
  images: EncodedImage[];
  audio?: EncodedAudio;
}

export interface AnalyzedMeal {
  name: string;
  note?: string;
  ingredients: Ingredient[];
  upserts: LibraryItem[];
}

const imageParts = (images: EncodedImage[]): AIPart[] => images.map((i) => ({ inline: { mimeType: i.mimeType, data: i.base64 } }));

function shortName(name: unknown, fallback: string): string {
  const n = String(name ?? '').replace(/\s+/g, ' ').trim();
  return (n || fallback).slice(0, 48);
}

/** One AI call per meal: parse + nutrition, reusing the pantry for anything already known. */
export async function analyzeMeal(input: AnalyzeInput, library: Map<string, LibraryItem>): Promise<AnalyzedMeal> {
  const parts: AIPart[] = [
    { text: mealPrompt(input.text, library.values(), { hasImages: input.images.length > 0, hasAudio: !!input.audio }) },
    ...imageParts(input.images),
  ];
  if (input.audio) parts.push({ inline: { mimeType: input.audio.mimeType, data: input.audio.base64 } });

  const raw = await runAI<{ mealName?: string; note?: string; ingredients?: RawIngredient[] }>({
    tier: 'main',
    system: MEAL_SYSTEM,
    parts,
    schema: MEAL_SCHEMA,
  });
  const { ingredients, upserts } = resolveIngredients(raw.ingredients ?? [], library);
  if (!ingredients.length) throw new AIError('empty', 'No reconocí comida ahí. Describe qué comiste o prueba con otra foto.');
  return { name: shortName(raw.mealName, input.text || 'Comida'), note: raw.note?.trim() || undefined, ingredients, upserts };
}

interface RawOp extends RawIngredient {
  op?: 'keep' | 'update' | 'remove' | 'add';
  index?: number;
}

/**
 * Correct a logged meal with text and/or photos. Only the ingredients the correction touches
 * change; the rest keep their exact values (original spec: recalculate ONLY what was edited).
 */
export async function amendMeal(meal: Meal, correction: string, images: EncodedImage[], library: Map<string, LibraryItem>): Promise<AnalyzedMeal> {
  const current = meal.ingredients.map((i, idx) => `${idx} | ${i.name} | ${i.quantity} ${i.unit} | ${i.grams} g`).join('\n');
  const raw = await runAI<{ mealName?: string; note?: string; ops?: RawOp[] }>({
    tier: 'main',
    system: AMEND_SYSTEM,
    parts: [{ text: amendPrompt(current, correction, library.values(), images.length > 0) }, ...imageParts(images)],
    schema: AMEND_SCHEMA,
  });
  return applyAmendOps(meal, raw.ops ?? [], library, raw.mealName, raw.note);
}

export function applyAmendOps(meal: Meal, ops: RawOp[], library: Map<string, LibraryItem>, mealName?: string, note?: string): AnalyzedMeal {
  const out: Ingredient[] = [];
  const toAdd: RawIngredient[] = [];
  const labelUpserts: LibraryItem[] = [];

  meal.ingredients.forEach((ing, idx) => {
    const op = ops.find((o) => o.index === idx && o.op !== 'add');
    if (!op || op.op === 'keep') return void out.push(ing);
    if (op.op === 'remove') return;
    // "update": same food -> adjust amounts; different food -> treat as a replacement.
    const sameFood = !op.name || normalizeKey(op.name) === ing.key || findPantryItem(library, op.name, op.pantryKey)?.key === ing.key;
    if (!sameFood) return void toAdd.push(op);
    let next = ing;
    const qty = Number(op.quantity) > 0 ? Number(op.quantity) : ing.quantity;
    const grams = Number(op.grams) > 0 ? Number(op.grams) : undefined;
    const newUnit = op.unit?.trim().toLowerCase();
    // A new unit only makes sense with an explicit weight; otherwise keep the unit and scale by quantity.
    const unit = newUnit && newUnit !== ing.unit && grams !== undefined ? newUnit : ing.unit;
    if (qty !== ing.quantity || (grams !== undefined && grams !== ing.grams) || unit !== ing.unit) {
      next = withAmount({ ...ing, unit }, qty, grams);
    }
    const pantry = library.get(ing.key);
    if (op.fromLabel && !pantry?.locked) {
      const per100: Nutrients = { ...toNutrients(op.per100g), purines: ing.per100.purines };
      next = withPer100(next, per100, 'label');
      if (pantry) labelUpserts.push({ ...pantry, per100, source: 'label', updatedAt: Date.now() });
    }
    out.push({ ...next, confidence: (op.confidence as Confidence) || next.confidence });
  });

  for (const op of ops) if (op.op === 'add') toAdd.push(op);
  const added = resolveIngredients(toAdd, library);
  return {
    name: shortName(mealName, meal.name) || meal.name,
    note: note?.trim() || undefined,
    ingredients: [...out, ...added.ingredients],
    upserts: [...labelUpserts, ...added.upserts],
  };
}

export async function estimateProductPurines(product: { name: string; brand?: string; ingredientsText?: string; categories?: string }): Promise<{
  mg: number;
  confidence: Confidence;
  note: string;
  referenceId?: string;
}> {
  const ref = findReference(product.name);
  const raw = await runAI<{ purinesPer100g?: number; referenceId?: string; confidence?: string; note?: string }>({
    tier: 'lite',
    system: PURINE_ESTIMATE_SYSTEM,
    parts: [
      {
        text: `Producto: ${product.name}${product.brand ? ` (${product.brand})` : ''}
Categorías: ${product.categories || 'desconocidas'}
Ingredientes: ${product.ingredientsText || 'desconocidos'}

REFERENCE (id | name | form | mg purines per 100 g):
${referenceContext()}`,
      },
    ],
    schema: PURINE_ESTIMATE_SCHEMA,
  });
  const matched = findReference(product.name, raw.referenceId) ?? ref;
  const mg = matched && raw.referenceId ? matched.mg : Math.max(0, Math.round(Number(raw.purinesPer100g) || 0));
  const confidence: Confidence = raw.confidence === 'alta' || raw.confidence === 'media' ? raw.confidence : 'baja';
  return { mg, confidence, note: raw.note?.trim() || '', referenceId: matched?.id };
}
