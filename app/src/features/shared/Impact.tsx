import { AlertTriangle, Beer, CupSoda, Flame } from 'lucide-react';
import { Sheet } from '../../components/ui';
import { DEFAULT_DRINK_LIMITS, IMPACT_GROUP_KEYS, IMPACT_GROUPS, IMPACT_LEVELS, IMPACT_SOURCES, fmtCount, type ImpactGroup, type ImpactLevel, type ImpactTotals } from '../../data/impact';
import { evaluate } from '../../lib/limits';
import { fmt } from '../../lib/nutrients';
import './impact.css';

const BAR_LEVELS = ['high', 'medium', 'low'] as const;

/** Purines of the day split by impact level, on the same scale as the purine limit. */
export function ImpactBar({ totals, max }: { totals: ImpactTotals; max: number }) {
  const sum = totals.high + totals.medium + totals.low;
  const scale = Math.max(max, sum, 1);
  const label = `Purinas por impacto: alto ${fmt(totals.high)} mg, medio ${fmt(totals.medium)} mg, bajo ${fmt(totals.low)} mg`;
  return (
    <div className="impact-bar" role="img" aria-label={label}>
      {BAR_LEVELS.map((lv) =>
        totals[lv] > 0 ? <span key={lv} className="impact-bar__seg" data-level={lv} style={{ width: `${(totals[lv] / scale) * 100}%` }} /> : null,
      )}
    </div>
  );
}

export function ImpactLegend({ totals }: { totals: ImpactTotals }) {
  return (
    <ul className="impact-legend">
      {BAR_LEVELS.map((lv) => (
        <li key={lv}>
          <i className="impact-key" data-level={lv} aria-hidden="true" />
          {IMPACT_LEVELS[lv].short} <b className="num">{fmt(totals[lv])} mg</b>
        </li>
      ))}
    </ul>
  );
}

type DrinkKind = 'drinks' | 'sugary';

const DRINK_META: Record<DrinkKind, { label: string; unit: [string, string]; Icon: typeof Beer }> = {
  drinks: { label: 'Alcohol', unit: ['bebida', 'bebidas'], Icon: Beer },
  sugary: { label: 'Azucaradas', unit: ['lata', 'latas'], Icon: CupSoda },
};

/** Round to what is shown, so "0" never shows as a warning. */
export const roundCount = (n: number) => Math.round(n * 10) / 10;

export function drinkStatus(value: number, limit: { warn: number; max: number }) {
  return evaluate({ kind: 'limit', warn: limit.warn, max: limit.max }, roundCount(value)).status;
}

/** Counter for alcohol (standard drinks) or sugary drinks (355 ml cans), with its limit. */
export function DrinkTag({ kind, value, limit }: { kind: DrinkKind; value: number; limit?: { warn: number; max: number } }) {
  const lim = limit ?? (kind === 'drinks' ? DEFAULT_DRINK_LIMITS.drinks : DEFAULT_DRINK_LIMITS.sugaryDrinks);
  const v = roundCount(value);
  const status = drinkStatus(value, lim);
  const { label, unit, Icon } = DRINK_META[kind];
  const tone = status === 'danger' ? 'tag--danger' : status === 'warn' ? 'tag--warn' : '';
  return (
    <span className={`tag drink-tag ${tone}`} title={`Máximo: ${fmtCount(lim.max)} ${lim.max === 1 ? unit[0] : unit[1]} al día`}>
      <Icon aria-hidden="true" />
      {label}: <span className="num">{fmtCount(v)}</span> {v === 1 ? unit[0] : unit[1]}
      {status === 'danger' ? <Flame aria-label="sobre el máximo" /> : status === 'warn' ? <AlertTriangle aria-label="aviso" /> : null}
    </span>
  );
}

/** Small marker for an ingredient's impact group. Low-impact groups stay quiet. */
export function ImpactTag({ group }: { group: ImpactGroup }) {
  const { label, level } = IMPACT_GROUPS[group];
  if (level === 'low') return null;
  return (
    <span className="impact-tag" data-level={level} title={`${IMPACT_LEVELS[level].label}: ${label}`}>
      {group === 'alcohol' ? <Beer aria-hidden="true" /> : group === 'sugary' ? <CupSoda aria-hidden="true" /> : <i className="impact-key" data-level={level} aria-hidden="true" />}
      {IMPACT_LEVELS[level].short}
    </span>
  );
}

const LEVEL_ORDER: ImpactLevel[] = ['high', 'medium', 'low', 'protective'];

export function ImpactInfoSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Impacto en la gota" subtitle="No todas las purinas pesan igual" onClose={onClose}>
      <div className="stack impact-info">
        <p>
          En los estudios, las purinas de carnes, mariscos y vísceras se asociaron con más ataques de gota; las de vegetales y legumbres, mucho menos. El alcohol y las bebidas azucaradas
          suben el ácido úrico aunque casi no traigan purinas. Los lácteos y el café se asociaron con menos riesgo.
        </p>
        {LEVEL_ORDER.map((lv) => (
          <section key={lv} className="stack-sm">
            <h3 className="impact-info__level">
              <i className="impact-key" data-level={lv} aria-hidden="true" /> {IMPACT_LEVELS[lv].label}
            </h3>
            <ul className="impact-info__groups">
              {IMPACT_GROUP_KEYS.filter((g) => IMPACT_GROUPS[g].level === lv).map((g) => (
                <li key={g}>
                  <b>{IMPACT_GROUPS[g].label}.</b> {IMPACT_GROUPS[g].why}
                </li>
              ))}
            </ul>
          </section>
        ))}
        <section className="stack-sm">
          <h3 className="impact-info__level">Cómo se cuenta</h3>
          <p>
            Una bebida estándar tiene 14 g de alcohol: una cerveza de 355 ml al 5 %, una copa de vino de 150 ml o un trago de 45 ml. Las azucaradas se cuentan en latas de 355 ml; los
            refrescos de dieta o zero no cuentan. Puedes cambiar los máximos en Guarida, en Límites.
          </p>
          <p className="muted">Si un alimento quedó en el grupo equivocado, cámbialo en la Despensa.</p>
        </section>
        <section className="stack-sm">
          <h3 className="impact-info__level">Fuentes</h3>
          <ul className="impact-info__sources">
            {IMPACT_SOURCES.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </section>
      </div>
    </Sheet>
  );
}
