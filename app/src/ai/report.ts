import type { Limits, WeeklyReport, WeeklyStats } from '../lib/types';
import { runAI } from './provider';
import { REPORT_SCHEMA } from './schemas';
import { REPORT_SYSTEM } from './prompts';
import { drinkLimits } from '../data/impact';

export async function writeWeeklyReport(args: { id: string; start: string; end: string; stats: WeeklyStats; limits: Limits; name: string }): Promise<WeeklyReport> {
  const { stats, limits } = args;
  const text = `Guardián: ${args.name || 'sin nombre'}
Semana: ${args.start} a ${args.end}
Días con registro: ${stats.daysLogged} de 7 (${stats.meals} comidas)
Promedio diario: purinas ${stats.avg.purines} mg (aviso ${limits.purines.warn}, máximo ${limits.purines.max}); calorías ${stats.avg.calories} kcal (máximo ${limits.calories.max}); proteína ${stats.avg.protein} g; fibra ${stats.avg.fiber} g; sodio ${stats.avg.sodium} mg (máximo ${limits.sodium.max}); azúcar ${stats.avg.sugar} g (máximo ${limits.sugar.max}).
Días sobre el máximo de purinas: ${stats.purineDaysOver}; días en zona de aviso: ${stats.purineDaysWarn}.
Agua: promedio ${stats.avgWater} ml/día; días que cumplió la meta de ${limits.water.target} ml: ${stats.waterDaysMet}.
Principales fuentes de purinas: ${stats.topPurineSources.map((s) => `${s.name} ${s.mg} mg`).join(', ') || 'sin datos'}.
Brotes registrados: ${stats.flares}.${stats.uric !== undefined ? ` Último ácido úrico: ${stats.uric} mg/dL (meta ${limits.uricTarget}).` : ''}${
    stats.impact
      ? `
Purinas por impacto en la gota (promedio diario): alto ${stats.impact.high} mg (carnes rojas, embutidos, mariscos, vísceras, alcohol y azucaradas), medio ${stats.impact.medium} mg (aves), bajo ${stats.impact.low} mg (vegetales, cereales, huevos, lácteos).
Alcohol: ${stats.impact.drinks} bebidas estándar en la semana, en ${stats.impact.drinkDays} días (máximo diario ${drinkLimits(limits).drinks.max}). Bebidas azucaradas: ${stats.impact.sugary} latas de 355 ml en ${stats.impact.sugaryDays} días (máximo diario ${drinkLimits(limits).sugaryDrinks.max}).`
      : ''
  }`;

  const raw = await runAI<{ title?: string; summary?: string; wins?: string[]; watch?: string[]; tip?: string }>({
    tier: 'lite',
    system: REPORT_SYSTEM,
    parts: [{ text }],
    schema: REPORT_SCHEMA,
  });
  return {
    id: args.id,
    start: args.start,
    end: args.end,
    stats,
    title: (raw.title ?? 'Crónica de la semana').slice(0, 60),
    summary: raw.summary ?? '',
    wins: (raw.wins ?? []).slice(0, 3),
    watch: (raw.watch ?? []).slice(0, 3),
    tip: raw.tip ?? '',
    createdAt: Date.now(),
  };
}
