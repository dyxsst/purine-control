// Sends the composer's draft to the AI and logs the answer. It runs outside the component, so
// looking at another tab while a meal is being analyzed neither loses it nor sends it twice.
import { analyzeMeal } from '../ai/analyze';
import { TRANSIENT_AI_ERRORS, aiStatus, type AIError } from '../ai/provider';
import { thumbnailFromDataUrl } from '../lib/media';
import type { MealMethod } from '../lib/types';
import { logMeal, loggedToast } from './actions';
import { clearDraft, hasDraft, useDraft } from './draft';
import { completePending, inFlight, isStillWaiting, keepPendingMedia } from './pending';
import { toast, useApp } from './store';

// The analysis on its way. "Guardar para después" detaches it: the meal is saved as pending at
// once, and if the answer still arrives, it completes that pending meal.
let job: { detached: boolean; pendingId: string; savePending: (why: string) => string } | null = null;

export async function submitDraft(date: string): Promise<void> {
  const { type, text, images, audio, busy } = useDraft.getState();
  if (busy || !hasDraft()) return;
  // Busy from the first moment: preparing the photos takes a while too, and a second tap would log it twice.
  useDraft.setState({ busy: true, error: null });
  const idle = () => useDraft.setState({ busy: false });

  const { library, user } = useApp.getState();
  const method: MealMethod = images.length ? 'ai-photo' : audio ? 'ai-voice' : 'ai';
  const photos =
    user.settings.savePhotos && images.length
      ? (await Promise.all(images.slice(0, 3).map((i) => thumbnailFromDataUrl(i.dataUrl).catch(() => '')))).filter(Boolean)
      : undefined;
  const description = text.trim() || undefined;

  const savePending = (why: string) => {
    const meal = logMeal(date, {
      type,
      name: text.trim().slice(0, 40) || `Pendiente: ${images.length ? 'comida con fotos' : 'nota de voz'}`,
      description,
      ingredients: [],
      method,
      photos,
      status: 'pending',
    });
    keepPendingMedia(meal.id, { images, audio: audio ?? undefined });
    toast(why, { tone: 'warn' });
    clearDraft();
    return meal.id;
  };

  const current = { detached: false, pendingId: '', savePending };
  try {
    if (!aiStatus().available) return void savePending('La guardé como pendiente. Conecta la IA en Guarida para analizarla.');
    if (!navigator.onLine) return void savePending('Sin conexión: la guardé como pendiente y la analizo al volver.');

    job = current;
    const r = await analyzeMeal({ text, images, audio: audio ?? undefined }, library);
    if (current.detached) {
      if (completePending(current.pendingId, r)) toast(`Analicé «${r.name}»`, { tone: 'ok' });
      return;
    }
    const meal = logMeal(date, { type, name: r.name, description, ingredients: r.ingredients, method, photos, note: r.note, status: 'ok' }, r.upserts);
    clearDraft();
    loggedToast(date, meal, 'review');
  } catch (err) {
    const e = err as AIError;
    if (current.detached) {
      // It stays pending; say so unless "Analizar todas" already took care of it.
      if (isStillWaiting(current.pendingId)) toast(`${e.message || 'No pude analizarla.'} Sigue pendiente: toca «Analizar» cuando quieras.`, { tone: 'warn' });
      return;
    }
    if (TRANSIENT_AI_ERRORS.has(e.kind)) savePending(`${e.message} La guardé como pendiente y la analizo más tarde.`);
    else useDraft.setState({ error: e.message || 'No pude analizar la comida.' });
  } finally {
    if (current.detached) inFlight.delete(current.pendingId);
    else {
      if (job === current) job = null;
      idle();
    }
  }
}

/** "Guardar para después": stop waiting for the AI and keep the meal as pending. */
export function saveDraftForLater() {
  const current = job;
  if (!current || current.detached) return;
  current.detached = true;
  current.pendingId = current.savePending('La guardé como pendiente. Si la IA responde en el próximo minuto, la completo sola.');
  inFlight.add(current.pendingId);
  job = null;
  useDraft.setState({ busy: false });
}
