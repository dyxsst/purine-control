import { useState } from 'react';
import { Check, ChevronDown, Flame, TriangleAlert } from 'lucide-react';
import { Meter } from '../../components/ui';
import { useApp } from '../../data/store';
import { evaluate, ruleFor } from '../../lib/limits';
import { fmt, fmtMl, NUTRIENT_ORDER, NUTRIENTS } from '../../lib/nutrients';
import type { Nutrients } from '../../lib/types';

const STATUS_TEXT: Record<string, string> = {
  ok: 'Bien',
  warn: 'Aviso',
  danger: 'Te pasaste',
  met: 'Meta cumplida',
  progress: 'En camino',
  low: 'Falta',
  over: 'Por encima',
};

function StatusIcon({ status }: { status: string }) {
  if (status === 'danger') return <Flame aria-hidden="true" />;
  if (status === 'warn' || status === 'over') return <TriangleAlert aria-hidden="true" />;
  if (status === 'met' || status === 'ok') return <Check aria-hidden="true" />;
  return null;
}

export default function StatusPanel({ totals, water }: { totals: Nutrients; water: number }) {
  const [open, setOpen] = useState(false);
  const limits = useApp((s) => s.user.limits);
  const rows = [...NUTRIENT_ORDER.map((k) => ({ key: k, label: NUTRIENTS[k].label, unit: NUTRIENTS[k].unit, value: totals[k], digits: NUTRIENTS[k].digits })), { key: 'water' as const, label: 'Agua', unit: 'ml', value: water, digits: 0 }];
  const alarms = rows.filter((r) => {
    const s = evaluate(ruleFor(r.key, limits), r.value).status;
    return s === 'warn' || s === 'danger' || s === 'over';
  }).length;

  return (
    <section className="status panel">
      <button className="status__toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="section-title">Estado del dragón</span>
        <span className="inline muted" style={{ fontSize: 'var(--t-sm)' }}>
          {alarms ? `${alarms} ${alarms === 1 ? 'aviso' : 'avisos'}` : 'Todo en orden'}
          <ChevronDown className={`status__chev ${open ? 'is-open' : ''}`} />
        </span>
      </button>
      {open && (
        <ul className="status__list">
          {rows.map((r) => {
            const rule = ruleFor(r.key, limits);
            const ev = evaluate(rule, r.value);
            const cap = 'max' in rule ? rule.max : rule.target;
            const verb = rule.kind === 'goal' ? 'meta' : rule.kind === 'reference' ? 'referencia' : 'máx.';
            return (
              <li key={r.key}>
                <div className="spread">
                  <span className="status__label">{r.label}</span>
                  <span className="num">
                    {r.key === 'water' ? fmtMl(r.value) : `${fmt(r.value, r.digits)} ${r.unit}`}
                    <span className="muted">
                      {' '}
                      / {verb} {r.key === 'water' ? fmtMl(cap) : `${fmt(cap)} ${r.unit}`}
                    </span>
                  </span>
                </div>
                <Meter ratio={ev.ratio} status={ev.status} tick={rule.kind === 'limit' ? rule.warn / rule.max : undefined} label={r.label} />
                <span className="status__state" data-status={ev.status}>
                  <StatusIcon status={ev.status} />
                  {STATUS_TEXT[ev.status]}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
