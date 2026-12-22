// Keeps the diary on the right day. An installed app stays in memory for days, so "today" can't be
// read once at startup: meals logged the next morning went to the day before.
import { todayKey } from '../lib/dates';
import { anySheetOpen } from '../lib/sheets';
import { hasDraft, resetMealType, useDraft } from './draft';
import { useApp } from './store';

/** Coming back after this long counts as opening the app again, so the diary shows today. */
export const FRESH_START_MS = 60 * 60_000;
/** Shorter absences that still refresh the rest: meal type, pending meals, new versions. */
export const RESUME_MS = 5 * 60_000;

interface DayCheck {
  /** Day on screen. */
  selected: string;
  /** What "today" was at the last check. */
  known: string;
  today: string;
  awayMs: number;
  /** A sheet is open or a meal is half written: the day must not change underneath. */
  held: boolean;
}

/** The day to show, and the "today" to remember for the next check. */
export function dayToShow({ selected, known, today, awayMs, held }: DayCheck): { day: string; known: string } {
  if (held) return { day: selected, known };
  const wasOnToday = selected === known;
  return { day: (today !== known && wasOnToday) || awayMs >= FRESH_START_MS ? today : selected, known: today };
}

export function watchToday(): () => void {
  let known = todayKey();
  let hiddenAt = 0;

  const check = (awayMs: number) => {
    const selected = useApp.getState().selectedDate;
    const held = anySheetOpen() || hasDraft() || useDraft.getState().busy;
    const next = dayToShow({ selected, known, today: todayKey(), awayMs, held });
    known = next.known;
    if (next.day !== selected) useApp.setState({ selectedDate: next.day });
  };

  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      return;
    }
    const awayMs = hiddenAt ? Date.now() - hiddenAt : 0;
    hiddenAt = 0;
    check(awayMs);
    if (awayMs >= RESUME_MS) {
      resetMealType();
      useApp.setState({ resumedAt: Date.now() });
    }
  };

  document.addEventListener('visibilitychange', onVisibility);
  // Midnight can also pass with the app open, or while a sheet or a draft was holding the day.
  const timer = window.setInterval(() => document.visibilityState === 'visible' && check(0), 30_000);
  return () => {
    document.removeEventListener('visibilitychange', onVisibility);
    window.clearInterval(timer);
  };
}
