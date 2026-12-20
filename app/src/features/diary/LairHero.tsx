import { Droplets, Flame, Info, Minus } from 'lucide-react';
import { useState } from 'react';
import Ember, { emberLine, moodFor } from '../../components/Ember';
import { Meter } from '../../components/ui';
import { addWater, drinkFrom } from '../../data/actions';
import { useApp } from '../../data/store';
import { evaluate, ruleFor } from '../../lib/limits';
import { fmt, fmtMl } from '../../lib/nutrients';
import { drinkLimits } from '../../data/impact';
import { useDayImpact, useDaySummary, useHoard } from '../shared/hooks';
import { DrinkTag, ImpactBar, ImpactInfoSheet, ImpactLegend, roundCount } from '../shared/Impact';

function purineLine(value: number, warn: number, max: number): string {
  if (value > max) return `Te pasaste por ${fmt(value - max)} mg`;
  if (value > warn) return `Aviso: te quedan ${fmt(max - value)} mg`;
  return `Te quedan ${fmt(max - value)} mg`;
}

export default function LairHero({ date }: { date: string }) {
  const { meals, totals, water } = useDaySummary(date);
  const limits = useApp((s) => s.user.limits);
  const { bottles } = useHoard();
  const impact = useDayImpact(date);
  const [info, setInfo] = useState(false);
  const dl = drinkLimits(limits);
  const counts = { drinks: roundCount(impact.drinks), sugary: roundCount(impact.sugary) };
  const hasMeals = meals.length > 0;
  const mood = moodFor(totals, limits, hasMeals, counts);
  const pur = evaluate(ruleFor('purines', limits), totals.purines);
  const cal = evaluate(ruleFor('calories', limits), totals.calories);
  const wat = evaluate(ruleFor('water', limits), water);

  return (
    <section className="lair" aria-label="Estado del día">
      <div className="lair__top">
        <div className="lair__ember">
          <Ember mood={mood} size={116} />
        </div>
        <div className="lair__stats">
          <p className="lair__label">Purinas</p>
          <p className="lair__big num">
            <span className="display">{fmt(totals.purines)}</span>
            <span className="lair__of">de {fmt(limits.purines.max)} mg</span>
          </p>
          <Meter ratio={pur.ratio} status={pur.status} tick={limits.purines.warn / limits.purines.max} label="Purinas del día" />
          <p className="lair__status" data-status={pur.status}>
            {pur.status === 'danger' && <Flame aria-hidden="true" />}
            {purineLine(totals.purines, limits.purines.warn, limits.purines.max)}
          </p>
          <p className="lair__bubble">{emberLine(totals, limits, hasMeals, counts)}</p>
        </div>
      </div>
      <div className="lair__panel">
        <div className="lair__mini">
          <div className="spread">
            <span>Impacto en la gota</span>
            <button className="impact-info-btn" type="button" onClick={() => setInfo(true)} aria-label="Qué significa el impacto en la gota">
              <Info aria-hidden="true" />
            </button>
          </div>
          <ImpactBar totals={impact} max={limits.purines.max} />
          <ImpactLegend totals={impact} />
          <div className="drink-tags">
            <DrinkTag kind="drinks" value={impact.drinks} limit={dl.drinks} />
            <DrinkTag kind="sugary" value={impact.sugary} limit={dl.sugaryDrinks} />
          </div>
        </div>
        <div className="lair__mini">
          <div className="spread">
            <span>Calorías</span>
            <span className="num">
              {fmt(totals.calories)} <span className="muted">de {fmt(limits.calories.max)} kcal</span>
            </span>
          </div>
          <Meter ratio={cal.ratio} status={cal.status} tick={limits.calories.warn / limits.calories.max} label="Calorías del día" />
        </div>
        <div className="lair__mini">
          <div className="spread">
            <span className="inline" style={{ gap: 6 }}>
              <Droplets aria-hidden="true" /> Agua
            </span>
            <span className="num">
              {fmtMl(water)} <span className="muted">de {fmtMl(limits.water.target)}</span>
            </span>
          </div>
          <Meter ratio={wat.ratio} status={wat.status} label="Agua del día" />
        </div>
        <div className="lair__sips">
          <button className="sip" onClick={() => addWater(date, -250)} aria-label="Quitar 250 ml" disabled={water <= 0}>
            <Minus aria-hidden="true" />
          </button>
          {(bottles.length ? bottles : [250, 500].map((ml) => ({ id: String(ml), name: `${ml} ml`, ml, emoji: '💧' }))).map((b) => (
            <button
              key={b.id}
              className="sip"
              onClick={() => ('kind' in b ? drinkFrom(b, date) : addWater(date, b.ml))}
              aria-label={`Tomé ${b.name} (${b.ml} ml)`}
            >
              <span aria-hidden="true">{b.emoji ?? '🍶'}</span>
              <span className="num">+{b.ml >= 1000 ? fmtMl(b.ml) : b.ml}</span>
            </button>
          ))}
        </div>
      </div>
      {info && <ImpactInfoSheet onClose={() => setInfo(false)} />}
    </section>
  );
}
