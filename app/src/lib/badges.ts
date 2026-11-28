import type { Day, HealthEntry, HoardItem, LibraryItem, Limits, WeeklyReport } from './types';
import { currentStreak, dayMeals, dayTotals, isLogged, trailingRun } from './stats';

export interface BadgeDef {
  id: string;
  name: string;
  emoji: string;
  how: string;
}

export const BADGES: BadgeDef[] = [
  { id: 'week-warrior', name: 'Guerrero semanal', emoji: '🛡️', how: 'Anota comidas 7 días seguidos.' },
  { id: 'streak-lord', name: 'Señor de la racha', emoji: '👑', how: 'Anota comidas 30 días seguidos.' },
  { id: 'hydra-slayer', name: 'Cazahidras', emoji: '💧', how: 'Cumple tu meta de agua 7 días seguidos.' },
  { id: 'purine-master', name: 'Maestro de purinas', emoji: '🐉', how: '14 días seguidos sin pasarte del límite de purinas.' },
  { id: 'pixel-perfect', name: 'Foto perfecta', emoji: '📸', how: 'Anota una comida con foto.' },
  { id: 'hoarder', name: 'El acaparador', emoji: '💰', how: 'Guarda 5 comidas en el tesoro.' },
  { id: 'rune-reader', name: 'Lector de runas', emoji: '🔎', how: 'Escanea un código de barras.' },
  { id: 'scientist', name: 'Alquimista', emoji: '⚗️', how: 'Registra tu primer resultado de ácido úrico.' },
  { id: 'chronicler', name: 'Cronista', emoji: '📜', how: 'Genera tu primera crónica semanal.' },
  { id: 'seer', name: 'Vidente', emoji: '🔮', how: 'Cocina una receta del Oráculo.' },
  { id: 'pantry-keeper', name: 'Guardián de la despensa', emoji: '🧺', how: 'Verifica a mano un ingrediente de la despensa.' },
];

export interface BadgeContext {
  days: Map<string, Day>;
  hoard: HoardItem[];
  library: LibraryItem[];
  health: HealthEntry[];
  reports: WeeklyReport[];
  limits: Limits;
}

export function earnedBadges(ctx: BadgeContext): Set<string> {
  const out = new Set<string>();
  const streak = currentStreak(ctx.days);
  if (streak >= 7) out.add('week-warrior');
  if (streak >= 30) out.add('streak-lord');
  if (trailingRun(ctx.days, (d) => (d.waterMl || 0) >= ctx.limits.water.target) >= 7) out.add('hydra-slayer');
  if (trailingRun(ctx.days, (d) => isLogged(d) && dayTotals(d).purines <= ctx.limits.purines.max) >= 14) out.add('purine-master');
  const meals = [...ctx.days.values()].flatMap(dayMeals);
  if (meals.some((m) => m.method === 'ai-photo' || (m.photos?.length ?? 0) > 0)) out.add('pixel-perfect');
  if (meals.some((m) => m.method === 'barcode') || ctx.library.some((l) => !!l.barcode)) out.add('rune-reader');
  if (meals.some((m) => m.method === 'oracle')) out.add('seer');
  if (ctx.hoard.filter((h) => h.kind === 'meal').length >= 5) out.add('hoarder');
  if (ctx.health.some((h) => h.kind === 'uric')) out.add('scientist');
  if (ctx.reports.length > 0) out.add('chronicler');
  if (ctx.library.some((l) => l.locked)) out.add('pantry-keeper');
  return out;
}
