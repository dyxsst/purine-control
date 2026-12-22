// What the keeper is writing in the composer. It lives outside the component so it survives a look
// at another tab, and the text also survives a reload ("Actualizar", or Android closing the app).
import { create } from 'zustand';
import type { EncodedAudio, EncodedImage } from '../lib/media';
import { mealTypeForNow } from '../lib/mealType';
import type { MealType } from '../lib/types';

const TEXT_STORAGE = 'pc.draft';

export interface Draft {
  type: MealType;
  text: string;
  images: EncodedImage[];
  audio: EncodedAudio | null;
  /** The draft is being analyzed right now. */
  busy: boolean;
  error: string | null;
}

function storedText(): string {
  try {
    return localStorage.getItem(TEXT_STORAGE) ?? '';
  } catch {
    return '';
  }
}

export const useDraft = create<Draft>(() => ({ type: mealTypeForNow(), text: storedText(), images: [], audio: null, busy: false, error: null }));

useDraft.subscribe((s, prev) => {
  if (s.text === prev.text) return;
  try {
    if (s.text) localStorage.setItem(TEXT_STORAGE, s.text);
    else localStorage.removeItem(TEXT_STORAGE);
  } catch {
    // storage blocked or full: the draft still lives in memory
  }
});

export const hasDraft = (d: Pick<Draft, 'text' | 'images' | 'audio'> = useDraft.getState()) => !!d.text.trim() || d.images.length > 0 || !!d.audio;

export function clearDraft() {
  useDraft.setState({ text: '', images: [], audio: null, error: null });
}

/** Follow the clock again, unless the keeper is in the middle of writing a meal. */
export function resetMealType() {
  if (!hasDraft() && !useDraft.getState().busy) useDraft.setState({ type: mealTypeForNow() });
}
