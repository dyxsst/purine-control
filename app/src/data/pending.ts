// Meals saved while offline, without AI, or with "Guardar para después" keep their photos/audio on
// this device until they are analyzed, then the full-size copies are deleted.
import { createStore, del, get, set } from 'idb-keyval';
import type { EncodedAudio, EncodedImage } from '../lib/media';
import type { Meal } from '../lib/types';
import { analyzeMeal, analyzeMeals, type AnalyzedMeal } from '../ai/analyze';
import { AIError, TRANSIENT_AI_ERRORS, aiStatus, classifyError } from '../ai/provider';
import { saveMeal } from './actions';
import { toast, useApp } from './store';
import { dayMeals } from '../lib/stats';
import { chunkPending } from '../lib/batch';

const store = createStore('purine-control-pending', 'media');

interface PendingMedia {
  images: EncodedImage[];
  audio?: EncodedAudio;
}

export function keepPendingMedia(mealId: string, media: PendingMedia) {
  if (!media.images.length && !media.audio) return;
  set(mealId, media, store).catch(() => undefined);
}

const loadMedia = async (id: string): Promise<PendingMedia> => (await get<PendingMedia>(id, store).catch(() => undefined)) ?? { images: [] };

/** A copied pending meal gets its own copy of the photos and audio. */
export async function copyPendingMedia(fromId: string, toId: string) {
  const media = await get<PendingMedia>(fromId, store).catch(() => undefined);
  if (media) await set(toId, media, store).catch(() => undefined);
}

/** Pending meals whose request is still on its way (the composer's "Guardar para después"). */
export const inFlight = new Set<string>();

function findMeal(id: string): { date: string; meal: Meal } | null {
  for (const d of useApp.getState().days.values()) {
    const meal = d.meals?.[id];
    if (meal) return { date: d.date, meal };
  }
  return null;
}

/** Writes an analysis into a pending meal, wherever it is now. False if it was deleted or is done. */
export function completePending(id: string, result: AnalyzedMeal): boolean {
  const found = findMeal(id);
  if (!found || found.meal.status !== 'pending') return false;
  const { date, meal } = found;
  saveMeal(
    date,
    {
      ...meal,
      name: meal.name.startsWith('Pendiente') || !meal.name ? result.name : meal.name,
      ingredients: result.ingredients,
      note: result.note,
      status: 'ok',
    },
    result.upserts,
  );
  del(id, store).catch(() => undefined);
  return true;
}

/** Analyze one pending meal now (its own "Analizar ahora" button). */
export async function analyzePending(meal: Meal): Promise<boolean> {
  const media = await loadMedia(meal.id);
  inFlight.add(meal.id); // keeps "Analizar todas" from sending it twice
  try {
    const result = await analyzeMeal({ text: meal.description ?? '', images: media.images, audio: media.audio }, useApp.getState().library);
    completePending(meal.id, result);
    toast(`Analicé «${result.name}»`, { tone: 'ok' });
    return true;
  } catch (err) {
    toast(classifyError(err).message, { tone: 'danger' });
    return false;
  } finally {
    inFlight.delete(meal.id);
  }
}

/** Pending meals inside the batch request that "Analizar todas" or an automatic run sent. */
const batching = new Set<string>();

/** True while the meal exists and still waits for its analysis. */
export function isPending(id: string): boolean {
  return findMeal(id)?.meal.status === 'pending';
}

/** Pending and nothing is working on it right now, so it's worth telling the keeper. */
export function isStillWaiting(id: string): boolean {
  return isPending(id) && !batching.has(id);
}

/**
 * Pending meals in the loaded diary, oldest first. Automatic runs skip the ones whose own request
 * is still on its way; the "Analizar todas" button sends them too, since that request may be stuck.
 */
export function pendingMeals(includeInFlight = false): Meal[] {
  const out: Meal[] = [];
  for (const d of useApp.getState().days.values()) for (const m of dayMeals(d)) if (m.status === 'pending' && (includeInFlight || !inFlight.has(m.id))) out.push(m);
  return out.sort((a, b) => a.createdAt - b.createdAt);
}

export interface PendingRun {
  done: number;
  left: number;
  error?: AIError;
}

let current: Promise<PendingRun> | null = null;
let pausedUntil = 0;

const plural = (n: number) => (n === 1 ? '1 comida pendiente' : `${n} comidas pendientes`);

/**
 * Analyze the pending meals several at a time: up to 5 meals (or 8 photos and recordings) per AI
 * request, so a backlog costs one or two requests of the daily quota instead of one per meal.
 * Stops at the first error; after a passing problem, automatic runs wait 2 minutes (15 after a
 * quota error). `manual` is the "Analizar todas" button: it never waits for a pause, sends every
 * pending meal (also those saved with "Guardar para después" whose first request hasn't come
 * back), runs again after an automatic run already going, and always says what happened.
 */
export async function analyzeAllPending(opts: { manual?: boolean } = {}): Promise<PendingRun> {
  const manual = !!opts.manual;
  if (current) {
    if (!manual) return current;
    await current.catch(() => undefined); // then send whatever it didn't cover
  }
  const list = pendingMeals(manual);
  if (!list.length) return { done: 0, left: 0 };
  if (!aiStatus().available || !navigator.onLine) {
    if (manual) toast(navigator.onLine ? 'La IA no está conectada. Revísala en Guarida, en IA.' : 'Sin conexión: las analizo cuando vuelva la señal.', { tone: 'warn' });
    return { done: 0, left: list.length };
  }
  if (!manual && Date.now() < pausedUntil) return { done: 0, left: list.length };

  const run = runPending(list).then((r) => {
    if (r.done) toast(`Analicé ${plural(r.done)}.${r.left ? ` Quedan ${r.left}.` : ''}`, { tone: r.left ? 'warn' : 'ok' });
    if (manual && r.error) toast(`${r.error.message} ${r.left ? `Quedan ${plural(r.left)}.` : ''}`, { tone: 'warn' });
    else if (manual && !r.done && r.left) toast('La IA no reconoció comida en las pendientes. Ábrelas y revisa su descripción.', { tone: 'warn' });
    if (current === run) current = null;
    return r;
  });
  current = run;
  return run;
}

async function runPending(list: Meal[]): Promise<PendingRun> {
  const completed = new Set<string>();
  // The store updates after the write, so a meal completed here may still read as pending.
  const stillLeft = () => list.filter((m) => !completed.has(m.id) && isPending(m.id)).length;
  for (const m of list) batching.add(m.id);
  try {
    const items = await Promise.all(
      list.map(async (meal) => {
        const media = await loadMedia(meal.id);
        return { meal, data: media, media: media.images.length + (media.audio ? 1 : 0) };
      }),
    );
    for (const chunk of chunkPending(items)) {
      const results = await analyzeMeals(
        chunk.map(({ meal, data }) => ({ id: meal.id, type: meal.type, text: meal.description ?? '', images: data.images, audio: data.audio })),
        useApp.getState().library,
      );
      for (const [id, r] of results) if (!(r instanceof AIError) && completePending(id, r)) completed.add(id);
    }
    // Count what is still pending: a meal's own earlier request may have completed it meanwhile.
    return { done: completed.size, left: stillLeft() };
  } catch (err) {
    const error = classifyError(err);
    if (TRANSIENT_AI_ERRORS.has(error.kind)) pausedUntil = Date.now() + (error.kind === 'quota' ? 15 : 2) * 60_000;
    return { done: completed.size, left: stillLeft(), error };
  } finally {
    for (const m of list) batching.delete(m.id);
  }
}
