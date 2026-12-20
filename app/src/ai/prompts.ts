import type { LibraryItem, MealType } from '../lib/types';
import { MEAL_LABELS } from '../lib/nutrients';
import { PURINE_REFERENCE } from '../data/purineReference';

const COUNT_UNITS = /^(unidad|unidades|rebanada|rebanadas|taza|tazas|cucharada|cucharadas|cucharadita|cucharaditas|porcion|porción|lata|vaso|botella|pieza)$/i;

export function pantryContext(library: Iterable<LibraryItem>, max = 200): string {
  const items = [...library].sort((a, b) => (b.uses || 0) - (a.uses || 0) || (b.lastUsed || 0) - (a.lastUsed || 0)).slice(0, max);
  if (!items.length) return '(vacía)';
  return items
    .map((i) => {
      const aliases = i.aliases?.length ? ` (${i.aliases.slice(0, 3).join(', ')})` : '';
      const portions = Object.entries(i.portions ?? {})
        .filter(([u]) => COUNT_UNITS.test(u))
        .map(([u, g]) => `${u}=${g}g`)
        .join(', ');
      return `${i.key} | ${i.name}${aliases}${portions ? ` | porciones: ${portions}` : ''}`;
    })
    .join('\n');
}

export function referenceContext(): string {
  return PURINE_REFERENCE.map((r) => `${r.id} | ${r.name} | ${r.basis} | ${r.mg}`).join('\n');
}

const SHARED_RULES = `
INGREDIENT RULES
- Split dishes into their edible ingredients (e.g. "arroz con pollo" -> arroz blanco cocido, muslo de pollo, aceite, vegetales). Keep names generic, singular and in Spanish.
- grams is the edible weight as eaten (cooked weight for cooked food). Respect stated amounts; otherwise use portions typical in Panama.
- PANTRY: if an ingredient is the same food (same form and preparation) as a pantry entry, set pantryKey to that exact key and reuse its name. Prefer pantry entries; when a pantry entry lists portion weights, use them for counting units.
- REFERENCE: if the food and its form (raw, cooked, dried, canned) match a reference entry, set referenceId to its exact id. Do not force a match.
- per100g is always required: kcal, mg total purines, g protein/carbs/fat/fiber/sugar, mg sodium, per 100 g as eaten, consistent with USDA FoodData Central. For purines use the reference value when referenceId is set, otherwise your best estimate from published purine tables.
- group: organ (offal), red_meat (beef, pork, lamb, ham, sausages, cold cuts), seafood (fish, shellfish, fish sauces), poultry (chicken, turkey, duck), alcohol (any alcoholic drink), sugary (sugar-sweetened soft drinks, fruit juices, sweetened iced tea, energy or sports drinks, sweet coffee drinks such as frappés; diet or zero drinks are "other"), plants (vegetables, fruits, legumes, nuts, seeds, mushrooms, soy), grains (rice, bread, pasta, corn, tubers, plantain), eggs, dairy (milk, cheese, yogurt), protective (coffee, cherries), other (oils, butter, sugar, sweets, sauces, spices, water, unsweetened tea).
- Drinks: grams = ml. abv is the % alcohol by volume for alcoholic drinks, else 0.
- Never invent foods that are not mentioned, heard or visible.`;

export const MEAL_SYSTEM = `You are the nutrition engine of "Purine Control", a meal diary for people who track dietary purines (gout, high uric acid). The keeper lives in Panama and usually writes in Spanish.
Analyze the meal from the text, photos (food and/or nutrition labels) and/or voice recording, and return JSON that matches the schema.
${SHARED_RULES}
- Nutrition label photos: read the values, convert to per 100 g for that product and set fromLabel=true. Labels never list purines, so estimate them.
- confidence: "alta" when food and amount are explicit, "media" when the amount is estimated, "baja" when guessing from a blurry photo or vague text.
- mealName: short Spanish name for the whole meal (max 40 characters).
- note: one short Spanish sentence only if you assumed something important (e.g. "Asumí 1 taza de arroz"), else "".`;

export function mealPrompt(text: string, library: Iterable<LibraryItem>, extras: { hasImages: boolean; hasAudio: boolean }): string {
  const sources = [text.trim() ? `Texto del guardián: """${text.trim()}"""` : 'Sin texto.'];
  if (extras.hasImages) sources.push('Hay fotos adjuntas (comida y/o etiquetas nutricionales).');
  if (extras.hasAudio) sources.push('Hay una grabación de voz adjunta: el guardián describe lo que comió.');
  return `${sources.join('\n')}

PANTRY (key | name | portions):
${pantryContext(library)}

REFERENCE (id | name | form | mg purines per 100 g):
${referenceContext()}`;
}

export const MEALS_SYSTEM = `${MEAL_SYSTEM}
SEVERAL MEALS
- This request holds several separate meals. Each starts with "MEAL <id>" and is followed by its own photos or recording, if any.
- Analyze every meal on its own and never move ingredients from one meal to another.
- Return exactly one entry per meal in "meals", with its id exactly as given.`;

/** Pantry and reference go once per request, before the meals. */
export function mealsContext(library: Iterable<LibraryItem>): string {
  return `PANTRY (key | name | portions):
${pantryContext(library)}

REFERENCE (id | name | form | mg purines per 100 g):
${referenceContext()}`;
}

export function mealsEntry(tag: string, meal: { text: string; images: unknown[]; audio?: unknown; type?: MealType }): string {
  const lines = [`MEAL ${tag}${meal.type ? ` (${MEAL_LABELS[meal.type].label})` : ''}`];
  lines.push(meal.text.trim() ? `Texto del guardián: """${meal.text.trim()}"""` : 'Sin texto.');
  if (meal.images.length) lines.push(meal.images.length === 1 ? 'Sigue 1 foto de esta comida.' : `Siguen ${meal.images.length} fotos de esta comida.`);
  if (meal.audio) lines.push('Sigue una grabación de voz de esta comida.');
  return lines.join('\n');
}

export const AMEND_SYSTEM = `You correct a meal that was already logged in "Purine Control". The keeper explains what was wrong (text and/or photos, maybe a nutrition label).
Return one op for EVERY existing ingredient index: "keep" (unchanged), "update" (same food, new amount, or label values) or "remove". Add new ingredients with op "add" and index -1.
Only change what the correction mentions; everything else is "keep". If a food is replaced by a different food, "remove" the old one and "add" the new one.
For keep/remove ops, repeat the existing name and amounts in the other fields.
${SHARED_RULES}`;

export function amendPrompt(current: string, correction: string, library: Iterable<LibraryItem>, hasImages: boolean): string {
  return `CURRENT INGREDIENTS (index | name | amount | grams):
${current}

CORRECTION: """${correction.trim() || '(ver fotos)'}"""${hasImages ? '\nHay fotos adjuntas con la corrección.' : ''}

PANTRY (key | name | portions):
${pantryContext(library)}

REFERENCE (id | name | form | mg purines per 100 g):
${referenceContext()}`;
}

export const ORACLE_SYSTEM = `You are the Oracle of "Purine Control": you suggest meals for a keeper who limits dietary purines. The keeper lives in Panama; use ingredients that are easy to find there.
Return exactly 3 options:
1. "familiar": built mostly from the keeper's frequent ingredients, a safe classic.
2. "giro": similar ingredients but a different cuisine or preparation.
3. "aventura": clearly different ingredients and flavors from the usual.
Every option must fit within the remaining budget given (purines and calories above all; also sodium and sugar). Prefer low-purine proteins (eggs, dairy, tofu) when the purine budget is tight, and avoid anything the keeper said to avoid.
Not all purines weigh the same for gout: purines from red meat, cold cuts, seafood and offal raise the risk the most, poultry less, and vegetables, legumes and grains much less. Build options around low-impact ingredients, use poultry rather than red meat or seafood, never suggest alcohol or sugar-sweetened drinks or juices (water, coffee, unsweetened tea or milk are fine), and dairy or cherries are welcome.
Write names, pitches and steps in warm, playful Spanish. Steps: 3 to 5 short sentences.
${SHARED_RULES}`;

export const REPORT_SYSTEM = `You are Ember, the small dragon mascot of "Purine Control". Write the keeper's weekly chronicle in Spanish (Panama), warm, playful and brief, using "tú".
Base everything strictly on the numbers given; do not invent data. Celebrate real wins, point out at most three things to watch, and give one concrete, practical tip for next week related to purines, hydration, alcohol, sugary drinks or the top purine sources.
Do not give medical diagnoses or medication advice.`;

export const PURINE_ESTIMATE_SYSTEM = `Estimate total purines (mg per 100 g) for a packaged food product so a gout-conscious keeper can log it. Use the REFERENCE list when the product is essentially one of those foods; otherwise estimate from its type and ingredients using published purine tables. Return JSON matching the schema.`;

export const LAB_SYSTEM = `You read blood test reports for "Purine Control", a diary for people with gout or high uric acid.
Find the uric acid result in the photo. It may be labeled "Ácido úrico", "Acido urico", "Uric acid" or "Urato", often in a chemistry panel.
- Only blood (serum or plasma) results. Ignore urine results ("orina", "24 horas") and reference ranges.
- Return the value exactly as printed with its unit. If the unit is not visible: values under 30 are mg/dL, larger values are µmol/L (umol/L).
- If several results or dates appear, return the most recent one.
- date: the sample date ("fecha de toma", "fecha de muestra"), or else the report date, as YYYY-MM-DD. Panamanian and Latin American reports write dates day first (dd/mm/yyyy).
- If there is no uric acid result, return found=false, value=0, unit "unknown", date "" and note "".`;
