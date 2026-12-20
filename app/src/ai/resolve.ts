// Turns raw AI ingredients into diary ingredients, applying the consistency rule from the
// original spec: if the pantry already knows a food, its stored values win over a new estimate.
// Pure and synchronous so it can be unit-tested without the AI.

import type { Confidence, ImpactGroup, Ingredient, LibraryItem, Nutrients, ValueSource } from '../lib/types';
import { NUTRIENT_KEYS } from '../lib/types';
import { normalizeKey } from '../lib/normalize';
import { toNutrients } from '../lib/nutrients';
import { fallbackGrams, scalePer100 } from '../lib/recalc';
import { uid } from '../lib/id';
import { PURINE_REFERENCE, REFERENCE_BY_ID, REFERENCE_CITATION, type PurineRef } from '../data/purineReference';

export interface RawIngredient {
  name?: string;
  pantryKey?: string;
  referenceId?: string;
  quantity?: number;
  unit?: string;
  grams?: number;
  fromLabel?: boolean;
  confidence?: string;
  per100g?: unknown;
  group?: string;
  abv?: number;
}

const GROUPS = new Set<ImpactGroup>(['organ', 'red_meat', 'seafood', 'poultry', 'alcohol', 'sugary', 'plants', 'grains', 'eggs', 'dairy', 'protective', 'other']);
const asGroup = (g: unknown): ImpactGroup | undefined => (typeof g === 'string' && GROUPS.has(g as ImpactGroup) ? (g as ImpactGroup) : undefined);

const MAX_PER100: Nutrients = { calories: 900, purines: 3500, protein: 100, carbs: 100, fat: 100, fiber: 100, sodium: 40000, sugar: 100 };
const MASS_UNITS = new Set(['g', 'gr', 'gramo', 'gramos', 'kg', 'mg', 'ml', 'l', 'litro', 'litros', 'oz', 'onza', 'onzas', 'lb', 'libra', 'libras']);

const refByKey = new Map<string, PurineRef>();
for (const ref of PURINE_REFERENCE) {
  for (const n of [ref.name, ...ref.aliases]) {
    const k = normalizeKey(n);
    if (!refByKey.has(k)) refByKey.set(k, ref);
  }
}

export function findReference(name: string, id?: string): PurineRef | undefined {
  if (id && REFERENCE_BY_ID.has(id)) return REFERENCE_BY_ID.get(id);
  return refByKey.get(normalizeKey(name));
}

const refWords = [...refByKey].map(([key, ref]) => ({ words: key.split('_'), ref }));

/** First words that say what kind of product it is, whatever ingredient follows. */
const HEAD_KINDS = new Set(
  ['aceite', 'salsa', 'sopa', 'caldo', 'consome', 'galleta', 'helado', 'crema', 'dulce', 'aderezo', 'mayonesa', 'jarabe', 'sirope', 'gelatina', 'mermelada', 'jalea', 'bebida', 'refresco', 'te', 'cereal', 'barra', 'barrita', 'snack', 'condimento', 'sazonador', 'polvo'].map((w) => normalizeKey(w)),
);

/**
 * Looser match for product names ("Atún en trozos en agua" → Atún): the reference entry whose
 * name or alias words all appear in the text. More words wins, then the higher purine value,
 * so a doubtful match errs on the side of caution. Used only when the AI can't pick one.
 */
export function matchReference(text: string): PurineRef | undefined {
  const all = normalizeKey(text).split('_');
  // "Galletas sabor a fresa": what comes after "sabor" is a flavor, not the food.
  const cut = all.indexOf('sabor');
  const list = cut >= 0 ? all.slice(0, cut) : all;
  const words = new Set(list);
  const head = list[0];
  let best: { n: number; ref: PurineRef } | undefined;
  for (const { words: w, ref } of refWords) {
    if (!w.every((x) => words.has(x))) continue;
    // "Aceite de soya" is oil, not soybeans: a product that names its own kind first only
    // matches reference foods of that same kind ("Salsa de soya" -> salsa de soya).
    if (head && HEAD_KINDS.has(head) && w[0] !== head) continue;
    if (!best || w.length > best.n || (w.length === best.n && ref.mg > best.ref.mg)) best = { n: w.length, ref };
  }
  return best?.ref;
}

function cleanName(name: string | undefined): string {
  const n = (name ?? '').replace(/\s+/g, ' ').trim();
  return n ? n.charAt(0).toUpperCase() + n.slice(1) : 'Ingrediente';
}

function clampPer100(n: Nutrients): Nutrients {
  const out = { ...n };
  for (const k of NUTRIENT_KEYS) out[k] = Math.min(MAX_PER100[k], Math.max(0, Math.round(out[k] * 10) / 10));
  return out;
}

const pos = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const asConfidence = (v: unknown): Confidence | undefined => (v === 'alta' || v === 'media' || v === 'baja' ? v : undefined);

export function findPantryItem(library: Map<string, LibraryItem>, name: string, pantryKey?: string): LibraryItem | undefined {
  if (pantryKey && library.has(pantryKey)) return library.get(pantryKey);
  const key = normalizeKey(name);
  if (library.has(key)) return library.get(key);
  for (const item of library.values()) if (item.aliases?.some((a) => normalizeKey(a) === key)) return item;
  return undefined;
}

export interface Resolved {
  ingredients: Ingredient[];
  upserts: LibraryItem[];
}

export function resolveIngredients(raws: RawIngredient[], library: Map<string, LibraryItem>, now = Date.now()): Resolved {
  const upserts = new Map<string, LibraryItem>();
  const ingredients: Ingredient[] = [];
  const lookup = (key: string) => upserts.get(key) ?? library.get(key);

  for (const raw of raws) {
    const name = cleanName(raw.name);
    const quantity = pos(raw.quantity) || 1;
    const unit = (raw.unit ?? 'g').trim().toLowerCase() || 'g';
    const confidence = asConfidence(raw.confidence);
    let grams = pos(raw.grams);

    const pantry = findPantryItem(new Map([...library, ...upserts]), name, raw.pantryKey);
    let per100: Nutrients;
    let source: ValueSource;
    let purineSource: string | undefined;
    let item: LibraryItem;

    if (pantry) {
      const base = lookup(pantry.key) ?? pantry;
      per100 = base.per100;
      source = 'library';
      purineSource = base.purineSource;
      item = { ...base, uses: (base.uses || 0) + 1, lastUsed: now };
      // A nutrition label beats an estimate, but never a value the keeper verified.
      const replaceable = !base.locked && (base.source === 'ai' || base.source === 'import' || base.source === 'reference');
      if (raw.fromLabel && replaceable) {
        per100 = clampPer100({ ...toNutrients(raw.per100g), purines: base.per100.purines });
        item = { ...item, per100, source: 'label', updatedAt: now };
        source = 'label';
      }
      // A pantry entry named exactly like a reference food takes the measured purines, unless the
      // keeper verified it. Entries estimated by v1 (or an older answer) otherwise kept winning.
      const groundable = !base.locked && base.source !== 'manual' && base.purineSource !== REFERENCE_CITATION;
      const ref = groundable ? findReference(base.name) : undefined;
      if (ref && Math.abs(per100.purines - ref.mg) > 0.05) {
        per100 = { ...per100, purines: ref.mg };
        purineSource = REFERENCE_CITATION;
        item = { ...item, per100, purineSource, source: item.source === 'label' ? 'label' : 'reference', updatedAt: now };
      }
      if (!grams) grams = base.portions?.[unit] ? base.portions[unit] * quantity : fallbackGrams(quantity, unit);
    } else {
      per100 = clampPer100(toNutrients(raw.per100g));
      const ref = findReference(name, raw.referenceId);
      if (ref) {
        per100.purines = ref.mg;
        purineSource = REFERENCE_CITATION;
      }
      source = raw.fromLabel ? 'label' : 'ai';
      if (!grams) grams = fallbackGrams(quantity, unit);
      item = {
        key: normalizeKey(name),
        name,
        aliases: [],
        per100,
        source,
        purineSource,
        uses: 1,
        lastUsed: now,
        updatedAt: now,
      };
    }

    if (!MASS_UNITS.has(unit) && quantity > 0 && grams > 0 && !item.portions?.[unit]) {
      item = { ...item, portions: { ...(item.portions ?? {}), [unit]: Math.round(grams / quantity) } };
    }
    // Impact group: the pantry's (set by the keeper or an earlier answer) wins; the AI fills gaps.
    const group = item.group ?? asGroup(raw.group);
    if (group && !item.group) item = { ...item, group };
    const abv = group === 'alcohol' ? (item.abv ?? (raw.abv && raw.abv > 0 && raw.abv < 80 ? raw.abv : undefined)) : undefined;
    if (abv !== undefined && item.abv === undefined) item = { ...item, abv };
    upserts.set(item.key, item);

    grams = Math.round(grams * 10) / 10;
    ingredients.push({
      id: uid(8),
      name: pantry ? item.name : name,
      key: item.key,
      quantity,
      unit,
      grams,
      per100,
      nutrients: scalePer100(per100, grams),
      source,
      purineSource,
      confidence,
      ...(group ? { group } : {}),
      ...(abv !== undefined ? { abv } : {}),
    });
  }
  return { ingredients, upserts: [...upserts.values()] };
}
