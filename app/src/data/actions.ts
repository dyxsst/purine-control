import type { Day, HealthEntry, HoardBottle, HoardItem, HoardMeal, Ingredient, LibraryItem, Limits, Meal, MealType, Nutrients, Profile, Settings } from '../lib/types';
import { NUTRIENT_KEYS } from '../lib/types';
import { uid } from '../lib/id';
import { mealTotals, withPer100 } from '../lib/recalc';
import { addDays, longDate, todayKey } from '../lib/dates';
import { BADGES, earnedBadges } from '../lib/badges';
import { fmt, zeroNutrients } from '../lib/nutrients';
import { dayKeysOf, type DeepPartial } from './repo';
import { bg, getRepo, settle, toast, useApp } from './store';

const now = () => Date.now();

export const keysOf = (meal: Pick<Meal, 'ingredients'>) => [...new Set(meal.ingredients.map((i) => i.key))];

/** Fresh ingredient ids, so a copied meal never shares ids with its source. */
export const cloneIngredients = (list: Ingredient[]): Ingredient[] => list.map((i) => ({ ...i, id: uid(8) }));

// ---------------------------------------------------------------- meals

export type MealDraft = Omit<Meal, 'id' | 'createdAt' | 'updatedAt' | 'totals'>;

export function logMeal(date: string, draft: MealDraft, libraryUpserts: LibraryItem[] = []): Meal {
  const t = now();
  const meal: Meal = { ...draft, id: uid(), totals: mealTotals(draft.ingredients), createdAt: t, updatedAt: t };
  bg(getRepo().putMeal(date, meal, keysOf(meal)));
  if (libraryUpserts.length) bg(getRepo().putLibrary(libraryUpserts));
  scheduleBadgeCheck();
  return meal;
}

/**
 * Says what was logged, and on which day when it isn't today. Meals the AI read offer "Revisar",
 * which opens them in the diary; repeats and pantry picks need no check, so they offer "Deshacer".
 */
export function loggedToast(date: string, meal: Meal, next: 'review' | 'undo', lead = 'Anotado') {
  const when = date === todayKey() ? '' : ` el ${longDate(date).toLowerCase()}`;
  toast(`${lead}${when}: ${meal.name}, ${fmt(meal.totals.purines)} mg de purinas`, {
    tone: 'ok',
    action:
      next === 'review'
        ? { label: 'Revisar', run: () => useApp.setState({ selectedDate: date, openMeal: meal.id }) }
        : { label: 'Deshacer', run: () => bg(getRepo().deleteMeal(date, meal.id), 'deshacer') },
  });
}

export function saveMeal(date: string, meal: Meal, libraryUpserts: LibraryItem[] = []): Meal {
  const next = { ...meal, totals: mealTotals(meal.ingredients), updatedAt: now() };
  bg(getRepo().putMeal(date, next, keysOf(next)));
  if (libraryUpserts.length) bg(getRepo().putLibrary(libraryUpserts));
  scheduleBadgeCheck();
  return next;
}

export function moveMeal(fromDate: string, toDate: string, meal: Meal): Meal {
  if (fromDate === toDate) return saveMeal(toDate, meal);
  const next = { ...meal, updatedAt: now() };
  bg(getRepo().putMeal(toDate, next, keysOf(next)));
  bg(getRepo().deleteMeal(fromDate, meal.id));
  return next;
}

/** A pending copy stays pending (the caller copies its photos and audio too). */
export function copyMeal(meal: Meal, toDate: string, type: MealType = meal.type): Meal {
  const pending = meal.status === 'pending';
  return logMeal(toDate, {
    type,
    name: meal.name,
    description: meal.description,
    ingredients: cloneIngredients(meal.ingredients),
    method: pending ? meal.method : 'copy',
    photos: meal.photos,
    legacy: meal.legacy,
    note: meal.note,
    ...(pending ? { status: 'pending' as const } : {}),
  });
}

export function deleteMeal(date: string, meal: Meal) {
  bg(getRepo().deleteMeal(date, meal.id), 'borrar');
  toast(`Borré «${meal.name}»`, {
    action: { label: 'Deshacer', run: () => bg(getRepo().putMeal(date, meal, keysOf(meal))) },
  });
}

// ---------------------------------------------------------------- water

export function addWater(date: string, deltaMl: number) {
  const current = useApp.getState().days.get(date)?.waterMl ?? 0;
  if (current + deltaMl < 0) bg(getRepo().setWater(date, 0));
  else bg(getRepo().addWater(date, deltaMl));
  scheduleBadgeCheck();
}

export function drinkFrom(bottle: HoardBottle, date: string) {
  addWater(date, bottle.ml);
  bg(getRepo().putHoard({ ...bottle, uses: bottle.uses + 1, updatedAt: now() }));
}

// ---------------------------------------------------------------- hoard (saved meals + bottles)

export function hoardFromMeal(meal: Meal, name = meal.name): HoardMeal {
  const t = now();
  const item: HoardMeal = {
    id: uid(),
    kind: 'meal',
    name,
    type: meal.type,
    ingredients: cloneIngredients(meal.ingredients),
    totals: mealTotals(meal.ingredients),
    uses: 0,
    createdAt: t,
    updatedAt: t,
  };
  bg(getRepo().putHoard(item));
  toast(`«${name}» quedó guardado en el tesoro`, { tone: 'ok' });
  scheduleBadgeCheck();
  return item;
}

export function logFromHoard(item: HoardMeal, date: string, type: MealType): Meal {
  bg(getRepo().putHoard({ ...item, uses: item.uses + 1, updatedAt: now() }));
  return logMeal(date, { type, name: item.name, ingredients: cloneIngredients(item.ingredients), method: 'hoard' });
}

export function putHoardItem(item: HoardItem) {
  const next = item.kind === 'meal' ? { ...item, totals: mealTotals(item.ingredients), updatedAt: now() } : { ...item, updatedAt: now() };
  bg(getRepo().putHoard(next));
  scheduleBadgeCheck();
  return next;
}

export function deleteHoardItem(item: HoardItem) {
  bg(getRepo().deleteHoard(item.id), 'borrar');
  toast(`Saqué «${item.name}» del tesoro`, { action: { label: 'Deshacer', run: () => bg(getRepo().putHoard(item)) } });
}

// ---------------------------------------------------------------- pantry

export function putLibrary(items: LibraryItem[]) {
  if (items.length) bg(getRepo().putLibrary(items));
}

export type PropagateScope = 'none' | 'week' | 'month' | 'all';

function scopeStart(scope: PropagateScope): string {
  if (scope === 'week') return addDays(todayKey(), -6);
  if (scope === 'month') return addDays(todayKey(), -29);
  return '0000-00-00';
}

/** Rewrites logged meals (and saved meals) that use `keys` with the item's current values. */
async function rewriteMeals(keys: string[], item: LibraryItem, scope: PropagateScope): Promise<number> {
  const repo = getRepo();
  const byDate = new Map<string, Day>();
  for (const k of keys) for (const d of await repo.getDaysWithKey(k)) byDate.set(d.date, d);
  const start = scopeStart(scope);
  const keySet = new Set(keys);
  const changed: Day[] = [];
  let count = 0;
  const swap = (i: Ingredient): Ingredient =>
    keySet.has(i.key) ? { ...withPer100(i, item.per100, 'library'), key: item.key, name: item.name, purineSource: item.purineSource } : i;

  for (const d of byDate.values()) {
    if (d.date < start) continue;
    let touched = false;
    for (const m of Object.values(d.meals)) {
      if (!m.ingredients.some((i) => keySet.has(i.key))) continue;
      const ingredients = m.ingredients.map(swap);
      d.meals[m.id] = { ...m, ingredients, totals: mealTotals(ingredients), updatedAt: now() };
      touched = true;
      count++;
    }
    if (touched) changed.push({ ...d, keys: dayKeysOf(d) });
  }
  if (changed.length) await settle(repo.putDays(changed));

  for (const h of useApp.getState().hoard) {
    if (h.kind !== 'meal' || !h.ingredients.some((i) => keySet.has(i.key))) continue;
    const ingredients = h.ingredients.map(swap);
    await settle(repo.putHoard({ ...h, ingredients, totals: mealTotals(ingredients), updatedAt: now() }));
  }
  return count;
}

/**
 * Rebuilds each day's ingredient index, which is how pantry fixes find the meals to update.
 * Meals logged before the putMeal fix left only the last meal's ingredients in it.
 */
export async function repairDayKeys(): Promise<number> {
  const repo = getRepo();
  const fixes: { date: string; keys: string[] }[] = [];
  for (const d of await repo.getAllDays()) {
    const want = dayKeysOf(d);
    if (want.length !== d.keys.length || want.some((k) => !d.keys.includes(k))) fixes.push({ date: d.date, keys: want });
  }
  if (fixes.length) await repo.setDayKeys(fixes);
  return fixes.length;
}

export async function updatePantryItem(item: LibraryItem, patch: Partial<LibraryItem>, scope: PropagateScope): Promise<number> {
  const next: LibraryItem = { ...item, ...patch, updatedAt: now() };
  await settle(getRepo().putLibrary([next]));
  scheduleBadgeCheck();
  if (scope === 'none') return 0;
  return rewriteMeals([item.key], next, scope);
}

export async function mergePantryItems(primary: LibraryItem, others: LibraryItem[], average: boolean): Promise<number> {
  const all = [primary, ...others];
  let per100: Nutrients = primary.per100;
  if (average) {
    per100 = zeroNutrients();
    for (const k of NUTRIENT_KEYS) per100[k] = Math.round((all.reduce((s, i) => s + (i.per100[k] || 0), 0) / all.length) * 10) / 10;
  }
  const merged: LibraryItem = {
    ...primary,
    per100,
    source: average ? 'manual' : primary.source,
    aliases: [...new Set([...primary.aliases, ...others.flatMap((o) => [o.name, ...o.aliases])])].filter((a) => a && a !== primary.name),
    uses: all.reduce((s, i) => s + (i.uses || 0), 0),
    portions: Object.assign({}, ...others.map((o) => o.portions ?? {}), primary.portions ?? {}),
    updatedAt: now(),
  };
  await settle(getRepo().putLibrary([merged]));
  const count = await rewriteMeals(all.map((i) => i.key), merged, 'all');
  await settle(getRepo().deleteLibrary(others.map((o) => o.key)));
  return count;
}

export function deletePantryItem(item: LibraryItem) {
  bg(getRepo().deleteLibrary([item.key]), 'borrar');
  toast(`Saqué «${item.name}» de la despensa. Tus comidas anteriores conservan sus valores.`, {
    action: { label: 'Deshacer', run: () => bg(getRepo().putLibrary([item])) },
  });
}

// ---------------------------------------------------------------- health log

export function putHealthEntry(entry: Omit<HealthEntry, 'id' | 'createdAt' | 'updatedAt'> & { id?: string; createdAt?: number }) {
  const t = now();
  const full: HealthEntry = { ...entry, id: entry.id ?? uid(), createdAt: entry.createdAt ?? t, updatedAt: t };
  bg(getRepo().putHealth(full));
  scheduleBadgeCheck();
  return full;
}

export function deleteHealthEntry(entry: HealthEntry) {
  bg(getRepo().deleteHealth(entry.id), 'borrar');
  toast('Registro borrado', { action: { label: 'Deshacer', run: () => bg(getRepo().putHealth(entry)) } });
}

// ---------------------------------------------------------------- keeper

export function saveProfile(profile: Profile) {
  bg(getRepo().saveUser({ profile }));
}

export function saveLimits(limits: Limits) {
  bg(getRepo().saveUser({ limits }));
}

export function saveSettings(patch: DeepPartial<Settings>) {
  bg(getRepo().saveUser({ settings: patch }));
}

// ---------------------------------------------------------------- badges

let badgeTimer: number | undefined;

export function scheduleBadgeCheck() {
  window.clearTimeout(badgeTimer);
  badgeTimer = window.setTimeout(checkBadges, 900);
}

export function checkBadges() {
  const s = useApp.getState();
  if (!s.userLoaded) return;
  const earned = earnedBadges({
    days: s.days,
    hoard: s.hoard,
    library: [...s.library.values()],
    health: s.health,
    reports: s.reports,
    limits: s.user.limits,
  });
  const have = s.user.settings.badges ?? {};
  const fresh = [...earned].filter((id) => !have[id]);
  if (!fresh.length) return;
  const stamp = now();
  bg(getRepo().saveUser({ settings: { badges: Object.fromEntries(fresh.map((id) => [id, stamp])) } }));
  const first = BADGES.find((b) => b.id === fresh[0]);
  useApp.setState({ celebrate: fresh[0] });
  if (first) toast(`¡Trofeo desbloqueado! ${first.emoji} ${first.name}`, { tone: 'ok', ttl: 5000 });
}
