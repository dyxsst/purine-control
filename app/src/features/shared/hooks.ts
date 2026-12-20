import { useMemo } from 'react';
import { useApp } from '../../data/store';
import { aiStatus } from '../../ai/provider';
import { mealsImpact } from '../../data/impact';
import { dayMeals, dayTotals } from '../../lib/stats';
import type { Day, HoardBottle, HoardMeal } from '../../lib/types';

export function useDay(date: string): Day | undefined {
  return useApp((s) => s.days.get(date));
}

export function useDaySummary(date: string) {
  const day = useDay(date);
  return useMemo(() => ({ day, meals: dayMeals(day), totals: dayTotals(day), water: day?.waterMl ?? 0 }), [day]);
}

/** Purines by impact level plus alcohol and sugary-drink counts for one day. */
export function useDayImpact(date: string) {
  const day = useDay(date);
  const library = useApp((s) => s.library);
  return useMemo(() => mealsImpact(dayMeals(day), library), [day, library]);
}

export function useAI() {
  const backend = useApp((s) => s.session.backend);
  const nonce = useApp((s) => s.aiNonce);
  const online = useApp((s) => s.online);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const status = useMemo(() => aiStatus(), [backend, nonce]);
  return { ...status, online };
}

export function useHoard() {
  const hoard = useApp((s) => s.hoard);
  return useMemo(
    () => ({
      meals: hoard.filter((h): h is HoardMeal => h.kind === 'meal').sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name)),
      bottles: hoard.filter((h): h is HoardBottle => h.kind === 'bottle').sort((a, b) => a.ml - b.ml),
    }),
    [hoard],
  );
}

/** Unique meal names from the loaded diary pages, most recent first (for autocomplete). */
export function useRecentMeals(limit = 60) {
  const days = useApp((s) => s.days);
  return useMemo(() => {
    const seen = new Set<string>();
    const out: { name: string; date: string; meal: ReturnType<typeof dayMeals>[number] }[] = [];
    for (const d of [...days.values()].sort((a, b) => b.date.localeCompare(a.date))) {
      for (const m of dayMeals(d).sort((a, b) => b.createdAt - a.createdAt)) {
        const k = m.name.toLowerCase();
        if (seen.has(k) || m.status === 'pending' || !m.ingredients.length) continue;
        seen.add(k);
        out.push({ name: m.name, date: d.date, meal: m });
        if (out.length >= limit) return out;
      }
    }
    return out;
  }, [days, limit]);
}
