// Gout impact: which foods weigh more than their purine count suggests, and which weigh less.
//
// Purines are not all alike. In people with gout, purines from meat and seafood raised the risk of
// an attack far more than purines from plants (Zhang 2012), purine-rich vegetables were not linked
// to gout (Choi 2004), alcohol of any kind and sugar-sweetened drinks raise the risk with few
// purines at all (Neogi 2014; Choi & Curhan 2008), and dairy, coffee and cherries go the other way.
// There is no validated formula that turns all of this into one number, so the app keeps the
// purine total and adds what the studies support: purines split by impact level, plus counts of
// alcoholic and sugary drinks with their own limits.
import { findReference } from '../ai/resolve';
import { eachDay } from '../lib/dates';
import type { Day, ImpactGroup, Ingredient, LibraryItem, Limits, Meal, WeeklyStats } from '../lib/types';
import type { PurineRef } from './purineReference';

export type { ImpactGroup };
export type ImpactLevel = 'high' | 'medium' | 'low' | 'protective';

export const IMPACT_GROUP_KEYS: ImpactGroup[] = ['organ', 'red_meat', 'seafood', 'poultry', 'alcohol', 'sugary', 'plants', 'grains', 'eggs', 'dairy', 'protective', 'other'];

export const IMPACT_LEVELS: Record<ImpactLevel, { label: string; short: string }> = {
  high: { label: 'Impacto alto', short: 'Alto' },
  medium: { label: 'Impacto medio', short: 'Medio' },
  low: { label: 'Impacto bajo', short: 'Bajo' },
  protective: { label: 'Protector', short: 'Protector' },
};

export const IMPACT_GROUPS: Record<ImpactGroup, { label: string; level: ImpactLevel; why: string }> = {
  organ: { label: 'Vísceras', level: 'high', why: 'Las más ricas en purinas, y de origen animal.' },
  red_meat: { label: 'Carnes rojas y embutidos', level: 'high', why: 'Comer más carne de res, cerdo o cordero se asoció con más gota.' },
  seafood: { label: 'Pescados y mariscos', level: 'high', why: 'Comer más pescado y mariscos se asoció con más gota.' },
  poultry: { label: 'Aves', level: 'medium', why: 'Purinas de origen animal; la evidencia sobre su riesgo es mixta.' },
  alcohol: { label: 'Alcohol', level: 'high', why: 'Cualquier tipo, también el vino, aumentó el riesgo de crisis en las 24 horas siguientes.' },
  sugary: { label: 'Bebidas azucaradas y jugos', level: 'high', why: 'Una al día ya se asoció con más gota, aunque casi no tienen purinas. Las de dieta no.' },
  plants: { label: 'Vegetales, frutas y legumbres', level: 'low', why: 'Sus purinas pesan mucho menos: las verduras ricas en purinas no se asociaron con gota.' },
  grains: { label: 'Cereales, panes y tubérculos', level: 'low', why: 'Purinas de origen vegetal.' },
  eggs: { label: 'Huevos', level: 'low', why: 'Casi no tienen purinas.' },
  dairy: { label: 'Lácteos', level: 'protective', why: 'Más lácteos, sobre todo descremados, se asoció con menos gota.' },
  protective: { label: 'Café y cerezas', level: 'protective', why: 'El café y las cerezas se asociaron con menos gota o menos crisis.' },
  other: { label: 'Otros', level: 'low', why: 'Grasas, dulces, salsas y bebidas sin azúcar.' },
};

/** The studies behind the groups, for the "¿Por qué?" sheet. */
export const IMPACT_SOURCES = [
  'Zhang et al. Purine-rich foods intake and recurrent gout attacks. Ann Rheum Dis 2012;71:1448–53.',
  'Choi et al. Purine-rich foods, dairy and protein intake, and the risk of gout in men. N Engl J Med 2004;350:1093–103.',
  'Neogi et al. Alcohol quantity and type on risk of recurrent gout attacks. Am J Med 2014;127:311–8.',
  'Choi et al. Alcohol intake and risk of incident gout in men. Lancet 2004;363:1277–81.',
  'Choi & Curhan. Soft drinks, fructose consumption, and the risk of gout in men. BMJ 2008;336:309–12.',
  'Choi et al. Coffee consumption and risk of incident gout in men. Arthritis Rheum 2007;56:2049–55.',
  'Zhang et al. Cherry consumption and the risk of recurrent gout attacks. Arthritis Rheum 2012;64:4004–11.',
];

// ---------------------------------------------------------------- classification

function refGroup(ref: PurineRef): ImpactGroup {
  switch (ref.group) {
    case 'Vísceras':
      return 'organ';
    case 'Embutidos':
      return 'red_meat';
    case 'Carnes':
      return /^(pollo|pavo|pato)/.test(ref.id) ? 'poultry' : 'red_meat';
    case 'Pescados':
    case 'Mariscos':
      return 'seafood';
    case 'Huevos y lácteos':
      return ref.id.startsWith('huevo') ? 'eggs' : 'dairy';
    case 'Cereales':
      return 'grains';
    case 'Verduras':
    case 'Hongos':
    case 'Frutas':
    case 'Legumbres y soya':
      return 'plants';
    default:
      return 'other';
  }
}

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const w = (words: string) => new RegExp(`\\b(?:${words})\\b`);

// In priority order: a dish counts as the ingredient that brings most of its purines,
// so "arroz con pollo" is poultry and "sopa de mariscos" is seafood.
const RULES: [ImpactGroup, RegExp][] = [
  ['alcohol', w('cervezas?|beer|vinos?|wine|sangria|ron|rum|whiske?y|vodka|tequila|ginebra|gin|seco herrerano|licor(?:es)?|aguardiente|guaro|champan|champagne|cava|sake|mezcal|pisco|brandy|conac|michelada|cuba libre|mojito|moscow mule|gin tonic|balboa|atlas|soberana|heineken|corona|guinness|stella|michelob|budweiser|coors|carta vieja|abuelo')],
  ['sugary', w('coca(?:[ -]?cola)?|cola|pepsi|sprite|fanta|7 ?up|seven up|ginger ale|refrescos?|gaseosas?|malta|te frio|iced tea|nestea|lipton|gatorade|powerade|energizante|energetica|red bull|monster|jugos?|juice|nectar|chicha|chicheme|limonada|naranjada|kool ?aid|tang|bebidas?|carbonatada|frapp?e|frap+uccino|frapuccino|frappuccino|moc+a|mochas?|moc+h?accino|batido azucarado')],
  ['organ', w('higados?|rinon(?:es)?|mollejas?|mondongo|callos|tripas?|sesos?|panza|menudo|chinchulin|morcilla|pate|liver|kidney')],
  ['seafood', w('pescados?|atun|salmon|sardinas?|anchoas?|boquerones?|bacalao|corvina|pargo|tilapia|mero|dorado|trucha|merluza|caballa|macarela|arenque|camarones|camaron|langostas?|langostinos?|cangrejos?|jaibas?|pulpo|calamar(?:es)?|mejillon(?:es)?|almejas?|ostras?|ostion(?:es)?|conchas?|ceviche|mariscos?|surimi|kanikama|sushi|anguila|vieiras?|fish|shrimp|tuna|salmon|crab|lobster|squid')],
  ['poultry', w('pollos?|pavo|gallina|pato|codorniz|chicken|turkey|nuggets?|alitas?')],
  ['red_meat', w('res|carnes?|bistec|bife|churrasco|arrachera|brisket|costillas?|chuletas?|cerdo|puerco|chicharron(?:es)?|tocino|bacon|beicon|jamon|jamonilla|salchichas?|chorizos?|choripan|salami|pepp?eronn?i|mortadela|longaniza|butifarra|embutidos?|hamburguesas?|cordero|chivo|cabrito|ternera|venado|conejo|pastrami|beef|pork|ham|sausages?|hot ?dogs?|perr(?:o|ito) caliente|perro de maiz|corn ?dog|tasajo|cecina|ropa vieja|picadillo|carnitas|zuppa toscana|lomo|filete|steak')],
  ['protective', w('cafe|espresso|expreso|macchiato|capuchino|cappuccino|latte|cerezas?|cherries')],
  ['dairy', w('leche|quesos?|yogur(?:es)?|yogurts?|kefir|requeson|cuajada|moz+arella|parmesano|gouda|edam|feta|muenster|cheddar|ricotta|burrata|nata|milk|cheese')],
  ['eggs', w('huevos?|omelett?e?|eggs?')],
  ['grains', w('arroz|pan|panes|pasta|espagueti|spaghetti|fideos?|macarrones|lasana|ravioles?|noquis|harina|avena|cereal(?:es)?|granola|corn ?flakes|maiz|tortillas?|arepas?|empanadas?|almojabanos?|galletas?|crackers?|crotones|pizza|papas?|patatas?|yuca|malanga|name|otoe|camote|platanos?|platanitos|patacon(?:es)?|tostones|nachos|totopos|hojaldres?|bollos?|quinoa|cebada|trigo|cuscus|bagel|croissant|muffin|waffles?|panqueques?|pancakes?|crepas?|sandwich|emparedados?|sanduche|rosquitas|bread|rice')],
  ['plants', w('frijol(?:es)?|lentejas?|garbanzos?|guandu|arvejas?|guisantes?|habichuelas?|soya|soja|tofu|edamame|falafel|h?ummus|humus|mani|nuez|nueces|almendras?|maranon|pistachos?|semillas?|ajonjoli|sesamo|pepitas|chia|linaza|espinacas?|acelgas?|kale|brocoli|coliflor|repollo|col|lechugas?|rucula|arugula|brotes|kimchi|tomates?|cebollas?|cebolleta|ajos?|aji|chiles?|jalapenos?|pimientos?|pimenton|zanahorias?|pepinos?|cucumber|calabacin|calabaza|zapallo|ayote|zucchini|berenjenas?|esparragos?|champinones|champinon|hongos?|setas?|apio|rabanos?|remolachas?|vainicas?|ejotes?|alcachofas?|cebollin(?:o|a)?|palmitos?|algas?|nori|hojas verdes|hojas de mostaza|aguacates?|palta|guacamole|pico de gallo|aceitunas?|ensaladas?|verduras?|vegetales?|frutas?|manzanas?|peras?|naranjas?|mandarinas?|limon(?:es)?|bananos?|guineos?|mangos?|papayas?|pinas?|sandias?|melon(?:es)?|uvas?|pasas|pasitas|fresas?|moras?|arandanos?|kiwis?|duraznos?|melocotones?|ciruelas?|coco|maracuya|guayabas?|cilantro|culantro|perejil|albahaca|oregano|hierbabuena|menta|jengibre')],
];

const DIET = w('zero|light|diet|dieta|sin azucar|sugar free|cero');
const NOT_ALCOHOL = w('levadura|sin alcohol|0,0|0\\.0|non alcoholic|vinagre');
const PLANT_MILK = /leche de (coco|almendras?|soya|soja|avena|arroz)/;
const NOT_ORGAN_HEART = /corazon(es)? de (palm|alcachof|lechug)/;

// Names that start with these are dressings, fats, sweets or sauces, whatever follows:
// "Aceite de soya", "Salsa cremosa (para pescado)", "Helado de fresa".
const HEAD_OTHER = /^(aceites?|aderezos?|salsas?|vinagretas?|vinagre|jarabes?|siropes?|mermeladas?|jaleas?|gelatinas?|helados?|condimentos?|sazonador|mayonesas?|mostazas?|especias|dulces?|caramelos?)\b/;
const EXCEPTIONS: [RegExp, ImpactGroup][] = [
  [/^pan (de|para) (hamburguesa|perro|hot ?dog|sandwich)/, 'grains'],
  [/^arroz (de|para) sushi/, 'grains'],
  [/^masas?\b/, 'grains'],
  [/^pasta (de (chile|aji|tomate|ajo|curry|miso|mani)|gochujang)/, 'other'],
  [/^jugo de (limon|lima)\b/, 'plants'],
  [/^(agua|bebida de agua)\b/, 'other'],
];

// Pasta dishes and pasta salads are grains even when they name cheese ("Ravioli de queso"),
// unless meat, fish or poultry is in the name ("Lasaña de carne").
const PASTA_HEAD = /^(ensalada de )?(pastas?|ravioli|ravioles|tortellini|lasanas?|espagueti|spaghetti|fideos|macarrones|coditos|farfalle|penne|fusilli|rigatoni|fettuccine|linguine|gnocchi|noquis)\b/;

/** Best guess from the name alone, for entries the AI or the keeper didn't classify. */
export function classifyByName(name: string): ImpactGroup {
  const s = fold(name).trim();
  if (PLANT_MILK.test(s)) return 'plants';
  if (HEAD_OTHER.test(s)) return 'other';
  for (const [re, group] of EXCEPTIONS) if (re.test(s)) return group;
  if (PASTA_HEAD.test(s) && !RULES.some(([g, re]) => (g === 'organ' || g === 'seafood' || g === 'poultry' || g === 'red_meat') && re.test(s))) return 'grains';
  for (const [group, re] of RULES) {
    if (!re.test(s)) continue;
    if (group === 'alcohol' && NOT_ALCOHOL.test(s)) continue;
    if (group === 'sugary' && DIET.test(s)) return 'other';
    if (group === 'organ' && NOT_ORGAN_HEART.test(s)) continue;
    if (group === 'dairy' && /dulce de leche|helado/.test(s)) return 'other';
    return group;
  }
  if (/\bcorazon(es)?\b/.test(s) && !NOT_ORGAN_HEART.test(s)) return 'organ';
  return 'other';
}

/** The keeper's or the AI's choice, then the reference table, then the name. */
export function groupOf(entry: { name: string; group?: ImpactGroup }): ImpactGroup {
  if (entry.group && entry.group in IMPACT_GROUPS) return entry.group;
  const ref = findReference(entry.name);
  return ref ? refGroup(ref) : classifyByName(entry.name);
}

/** Alcohol by volume (%), when the entry doesn't say. */
export function defaultAbv(name: string): number {
  const s = fold(name);
  if (/\b(light|ligera)\b/.test(s) && /cerveza|beer|balboa|atlas|michelob/.test(s)) return 4.2;
  if (/michelada/.test(s)) return 4;
  if (/cerveza|beer|balboa|atlas|soberana|heineken|corona|guinness|stella|michelob|budweiser|coors/.test(s)) return 5;
  if (/sangria/.test(s)) return 7;
  if (/vino|wine|champan|champagne|cava/.test(s)) return 12;
  if (/sake/.test(s)) return 15;
  if (/licor/.test(s)) return 20;
  if (/seco herrerano|\bseco\b/.test(s)) return 35;
  if (/ron|rum|whisk|vodka|tequila|ginebra|\bgin\b|mezcal|pisco|brandy|conac|aguardiente|guaro|carta vieja|abuelo/.test(s)) return 40;
  if (/cuba libre|mojito/.test(s)) return 10;
  return 5;
}

// ---------------------------------------------------------------- daily accounting

/** One standard drink: 14 g of alcohol, about a 355 ml beer, a 150 ml glass of wine or a 45 ml shot. */
export const STANDARD_DRINK_G = 14;
/** One serving of a sugary drink: a 355 ml can. */
export const SUGARY_SERVING_ML = 355;

export interface ImpactTotals {
  /** Purines (mg) by impact level; drinks bring their purines with them. */
  high: number;
  medium: number;
  low: number;
  /** Standard drinks of alcohol. */
  drinks: number;
  /** 355 ml servings of sugar-sweetened drinks and juices. */
  sugary: number;
  /** Purines (mg) per group, for the details. */
  byGroup: Partial<Record<ImpactGroup, number>>;
}

export const emptyImpact = (): ImpactTotals => ({ high: 0, medium: 0, low: 0, drinks: 0, sugary: 0, byGroup: {} });

/** Pantry entry for an ingredient, if it is still there. */
type Library = Map<string, LibraryItem>;

/** The pantry's group wins, so a correction there also fixes meals already logged. */
export function ingredientGroup(ing: Ingredient, library?: Library): ImpactGroup {
  return groupOf({ name: ing.name, group: library?.get(ing.key)?.group ?? ing.group });
}

export function addIngredient(t: ImpactTotals, ing: Ingredient, library?: Library): ImpactTotals {
  const group = ingredientGroup(ing, library);
  const level = IMPACT_GROUPS[group].level;
  const mg = ing.nutrients?.purines || 0;
  if (level === 'high') t.high += mg;
  else if (level === 'medium') t.medium += mg;
  else t.low += mg;
  t.byGroup[group] = (t.byGroup[group] ?? 0) + mg;
  // Drinks are logged in ml, where grams ≈ ml; the amount typed in ml is more exact than the
  // grams the AI derived from it (60 ml of gin weighs 56 g).
  const unit = (ing.unit || '').toLowerCase();
  const ml = unit === 'ml' ? ing.quantity : unit === 'l' || unit.startsWith('litro') ? ing.quantity * 1000 : ing.grams || 0;
  if (group === 'alcohol') {
    const abv = library?.get(ing.key)?.abv ?? ing.abv ?? defaultAbv(ing.name);
    t.drinks += (ml * (abv / 100) * 0.789) / STANDARD_DRINK_G;
  }
  if (group === 'sugary') t.sugary += ml / SUGARY_SERVING_ML;
  return t;
}

export function mealsImpact(meals: Meal[], library?: Library): ImpactTotals {
  const t = emptyImpact();
  for (const m of meals) if (m.status !== 'pending') for (const ing of m.ingredients) addIngredient(t, ing, library);
  return t;
}

export function mealHas(meal: Meal, group: ImpactGroup, library?: Library): boolean {
  return meal.ingredients.some((i) => ingredientGroup(i, library) === group);
}

// ---------------------------------------------------------------- limits

export interface DrinkLimits {
  drinks: { warn: number; max: number };
  sugaryDrinks: { warn: number; max: number };
}

/**
 * Defaults follow the studies: risk rose from about one drink or one sugary drink a day, and more
 * with two or more. "warn: 0" flags any amount; above "max" counts as over the limit.
 */
export const DEFAULT_DRINK_LIMITS: DrinkLimits = {
  drinks: { warn: 0, max: 1 },
  sugaryDrinks: { warn: 0, max: 1 },
};

export function drinkLimits(l: Partial<Limits> | undefined): DrinkLimits {
  return {
    drinks: l?.drinks ?? DEFAULT_DRINK_LIMITS.drinks,
    sugaryDrinks: l?.sugaryDrinks ?? DEFAULT_DRINK_LIMITS.sugaryDrinks,
  };
}

/** Drink counts read better with one decimal at most: "1", "1,7". */
export const fmtCount = (n: number) => (Math.round(n * 10) / 10).toLocaleString('es-PA', { maximumFractionDigits: 1 });

/** The week's impact summary for the chronicle: daily averages and drink totals. */
export function weekImpact(days: (Day | undefined)[], library?: Library): NonNullable<WeeklyStats['impact']> {
  const per = days.filter((d): d is Day => !!d && Object.values(d.meals).some((m) => m.status !== 'pending' && m.ingredients.length > 0)).map((d) => mealsImpact(Object.values(d.meals), library));
  const n = Math.max(1, per.length);
  const sum = (f: (t: ImpactTotals) => number) => per.reduce((a, t) => a + f(t), 0);
  const r1 = (v: number) => Math.round(v * 10) / 10;
  return {
    high: Math.round(sum((t) => t.high) / n),
    medium: Math.round(sum((t) => t.medium) / n),
    low: Math.round(sum((t) => t.low) / n),
    drinks: r1(sum((t) => t.drinks)),
    drinkDays: per.filter((t) => r1(t.drinks) > 0).length,
    sugary: r1(sum((t) => t.sugary)),
    sugaryDays: per.filter((t) => r1(t.sugary) > 0).length,
  };
}

/** High-impact purines per logged day and drinks per week over a span, e.g. the 4 weeks before a lab result. */
export function windowImpact(days: Map<string, Day>, from: string, to: string, library?: Library) {
  const keys = eachDay(from, to);
  const t = emptyImpact();
  let logged = 0;
  for (const k of keys) {
    const d = days.get(k);
    if (!d || !Object.values(d.meals).some((m) => m.status !== 'pending' && m.ingredients.length > 0)) continue;
    logged += 1;
    const x = mealsImpact(Object.values(d.meals), library);
    t.high += x.high;
    t.drinks += x.drinks;
    t.sugary += x.sugary;
  }
  const weeks = keys.length / 7;
  return { days: keys.length, logged, highPerDay: logged ? t.high / logged : 0, drinksPerWeek: t.drinks / weeks, sugaryPerWeek: t.sugary / weeks };
}
