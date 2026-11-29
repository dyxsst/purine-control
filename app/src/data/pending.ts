// Meals saved while offline (or without AI) keep their photos/audio on this device
// until they are analyzed, then the full-size copies are deleted.
import { createStore, del, get, set } from 'idb-keyval';
import type { EncodedAudio, EncodedImage } from '../lib/media';
import type { Meal } from '../lib/types';
import { analyzeMeal } from '../ai/analyze';
import { TRANSIENT_AI_ERRORS, aiStatus, classifyError, type AIError } from '../ai/provider';
import { saveMeal } from './actions';
import { toast, useApp } from './store';
import { dayMeals } from '../lib/stats';

const store = createStore('purine-control-pending', 'media');

interface PendingMedia {
  images: EncodedImage[];
  audio?: EncodedAudio;
}

export function keepPendingMedia(mealId: string, media: PendingMedia) {
  if (!media.images.length && !media.audio) return;
  set(mealId, media, store).catch(() => undefined);
}

let running = false;
let pausedUntil = 0;
let lastError: AIError | null = null;

export async function analyzePending(date: string, meal: Meal, quiet = false): Promise<boolean> {
  lastError = null;
  const media = ((await get<PendingMedia>(meal.id, store).catch(() => undefined)) ?? { images: [] }) as PendingMedia;
  try {
    const result = await analyzeMeal({ text: meal.description ?? '', images: media.images, audio: media.audio }, useApp.getState().library);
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
    del(meal.id, store).catch(() => undefined);
    if (!quiet) toast(`Analicé «${result.name}»`, { tone: 'ok' });
    return true;
  } catch (err) {
    lastError = classifyError(err);
    if (!quiet) toast(lastError.message, { tone: 'danger' });
    return false;
  }
}

/**
 * Analyze every pending meal in the loaded diary pages, one at a time. Stops at the first
 * passing problem (no connection, busy or rate-limited model) and waits before trying again,
 * so opening the diary doesn't spend the AI quota on meals that will fail anyway.
 */
export async function analyzeAllPending() {
  if (running || Date.now() < pausedUntil || !aiStatus().available || !navigator.onLine) return;
  running = true;
  try {
    const days = [...useApp.getState().days.values()];
    let done = 0;
    outer: for (const d of days) {
      for (const m of dayMeals(d)) {
        if (m.status !== 'pending') continue;
        if (await analyzePending(d.date, m, true)) done++;
        else if (lastError && TRANSIENT_AI_ERRORS.has(lastError.kind)) {
          pausedUntil = Date.now() + (lastError.kind === 'quota' ? 15 : 2) * 60_000;
          break outer;
        }
      }
    }
    if (done) toast(`Analicé ${done} ${done === 1 ? 'comida pendiente' : 'comidas pendientes'}`, { tone: 'ok' });
  } finally {
    running = false;
  }
}
