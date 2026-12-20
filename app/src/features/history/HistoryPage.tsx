import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, HeartPulse, ScrollText, Table2 } from 'lucide-react';
import { Seg } from '../../components/ui';
import { ensureRange } from '../../data/session';
import { useApp } from '../../data/store';
import { addDays, eachDay, fromKey, longDate, monthLabel, shortDate, startOfMonth, startOfWeek, todayKey, dowLetter } from '../../lib/dates';
import { evaluate, ruleFor } from '../../lib/limits';
import { fmt, fmtMl, NUTRIENT_ORDER, NUTRIENTS } from '../../lib/nutrients';
import { buildSeries, dayTotals, isLogged, topPurineSources, type Grouping, type SeriesPoint } from '../../lib/stats';
import { download, mealsCsv, toCsv } from '../../lib/csv';
import type { Ingredient, NutrientKey } from '../../lib/types';
import { drinkLimits, fmtCount, groupOf, IMPACT_GROUPS, IMPACT_LEVELS, mealsImpact } from '../../data/impact';
import { ImpactTag } from '../shared/Impact';
import { BarChart, LineChart, StackedBarChart, type Threshold } from './charts';
import './history.css';

type RangeId = 'week' | 'month' | 'custom';
type Metric = NutrientKey | 'water';
type ImpactMetric = 'impact' | 'drinks' | 'sugary';
type AnyMetric = Metric | ImpactMetric;

const METRICS: Metric[] = [...NUTRIENT_ORDER, 'water'];
/** Charts and chips in reading order: purines and their impact first. */
const CHART_ORDER: AnyMetric[] = ['purines', 'impact', 'drinks', 'sugary', ...METRICS.filter((m) => m !== 'purines')];
const IMPACT_LABELS: Record<ImpactMetric, string> = { impact: 'Impacto', drinks: 'Alcohol', sugary: 'Azucaradas' };
const metricLabel = (m: AnyMetric) => (m === 'water' ? 'Agua' : m in IMPACT_LABELS ? IMPACT_LABELS[m as ImpactMetric] : NUTRIENTS[m as NutrientKey].label);

const LEVEL_FILL = { high: 'var(--imp-high)', medium: 'var(--imp-medium)', low: 'var(--imp-low)' } as const;

function bucketLabel(key: string, g: Grouping, count: number): string {
  if (g === 'month') return monthLabel(key);
  if (g === 'week') return shortDate(key);
  return count <= 10 ? `${dowLetter(key)} ${fromKey(key).getDate()}` : String(fromKey(key).getDate());
}

function bucketTitle(p: SeriesPoint, g: Grouping): string {
  if (g === 'day') return longDate(p.key);
  if (g === 'week') return `Semana del ${shortDate(p.from)} al ${shortDate(p.to)}`;
  const s = new Intl.DateTimeFormat('es-PA', { month: 'long', year: 'numeric' }).format(fromKey(p.key));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export default function HistoryPage() {
  const today = todayKey();
  const [range, setRange] = useState<RangeId>('week');
  const [from, setFrom] = useState(addDays(today, -29));
  const [to, setTo] = useState(today);
  const [grouping, setGrouping] = useState<Grouping>('day');
  const [shown, setShown] = useState<Set<AnyMetric>>(new Set(['purines', 'impact', 'calories', 'water']));
  const [table, setTable] = useState(false);
  const days = useApp((s) => s.days);
  const limits = useApp((s) => s.user.limits);
  const health = useApp((s) => s.health);
  const library = useApp((s) => s.library);
  const dl = drinkLimits(limits);

  const [start, end] = useMemo<[string, string]>(() => {
    if (range === 'week') return [startOfWeek(today), today];
    if (range === 'month') return [startOfMonth(today), today];
    return from <= to ? [from, to] : [to, from];
  }, [range, from, to, today]);

  useEffect(() => {
    ensureRange(start, end).catch(() => undefined);
  }, [start, end]);

  const nDays = eachDay(start, end).length;
  const effectiveGrouping: Grouping = grouping === 'month' && nDays < 32 ? 'week' : grouping;
  const series = useMemo(() => {
    const count = effectiveGrouping === 'day' ? nDays : 0;
    return buildSeries(days, start, end, effectiveGrouping, (k, g) => bucketLabel(k, g, count), (d) => mealsImpact(d ? Object.values(d.meals) : [], library));
  }, [days, start, end, effectiveGrouping, nDays, library]);

  const summary = useMemo(() => {
    const list = eachDay(start, end).map((k) => days.get(k));
    const logged = list.filter((d) => isLogged(d));
    const pur = logged.map((d) => dayTotals(d).purines);
    const imp = logged.map((d) => mealsImpact(d ? Object.values(d.meals) : [], library));
    return {
      alcoholDays: imp.filter((t) => Math.round(t.drinks * 10) > 0).length,
      avgHigh: imp.length ? imp.reduce((a, t) => a + t.high, 0) / imp.length : 0,
      logged: logged.length,
      avgPurines: pur.length ? pur.reduce((a, b) => a + b, 0) / pur.length : 0,
      over: pur.filter((p) => p > limits.purines.max).length,
      warn: pur.filter((p) => p > limits.purines.warn && p <= limits.purines.max).length,
      top: topPurineSources(logged.filter((d): d is NonNullable<typeof d> => !!d), 5),
    };
  }, [days, start, end, limits, library]);

  const uric = useMemo(() => {
    const inRange = health.filter((h) => h.date >= start && h.date <= end);
    const idx = (date: string) => series.findIndex((b) => date >= b.from && date <= b.to);
    const byBucket = new Map<number, number[]>();
    for (const h of inRange) if (h.kind === 'uric' && typeof h.value === 'number') byBucket.set(idx(h.date), [...(byBucket.get(idx(h.date)) ?? []), h.value]);
    const points = [...byBucket.entries()]
      .filter(([i]) => i >= 0)
      .sort((a, b) => a[0] - b[0])
      .map(([i, v]) => ({ index: i, value: Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10, label: bucketTitle(series[i], effectiveGrouping) }));
    const events = inRange
      .filter((h) => h.kind === 'flare')
      .map((h) => ({ index: idx(h.date), label: `Brote (${h.severity ?? '?'}/10)${h.location ? ` en ${h.location.toLowerCase()}` : ''}, ${shortDate(h.date)}` }))
      .filter((e) => e.index >= 0);
    return { points, events, any: inRange.length > 0 };
  }, [health, start, end, series, effectiveGrouping]);

  const thresholdsFor = (m: Metric): Threshold[] => {
    const rule = ruleFor(m, limits);
    if (rule.kind === 'limit')
      return [
        { kind: 'warn', value: rule.warn, label: `aviso ${fmt(rule.warn)}` },
        { kind: 'max', value: rule.max, label: `máx. ${fmt(rule.max)}` },
      ];
    if (rule.kind === 'ceiling') return [{ kind: 'max', value: rule.max, label: `máx. ${fmt(rule.max)}` }];
    return [{ kind: 'goal', value: rule.target, label: `${rule.kind === 'goal' ? 'meta' : 'ref.'} ${m === 'water' ? fmtMl(rule.target) : fmt(rule.target)}` }];
  };

  const exportSeries = () => {
    const impactCols = ['purinas_alto_mg', 'purinas_medio_mg', 'purinas_bajo_mg', 'bebidas_alcohol', 'latas_azucaradas'];
    const rows: (string | number)[][] = [['periodo', 'desde', 'hasta', 'dias_con_registro', ...METRICS.map((m) => (m === 'water' ? 'agua_ml' : `${m}_${NUTRIENTS[m].unit}`)), ...impactCols]];
    const r1 = (v: number) => Math.round(v * 10) / 10;
    for (const p of series)
      rows.push([
        p.label,
        p.from,
        p.to,
        p.daysLogged,
        ...METRICS.map((m) => (p.values ? r1(p.values[m]) : '')),
        ...(p.impact ? [r1(p.impact.high), r1(p.impact.medium), r1(p.impact.low), r1(p.impact.drinks), r1(p.impact.sugary)] : impactCols.map(() => '')),
      ]);
    download(`purine-control-${start}-a-${end}.csv`, toCsv(rows));
  };

  const impactCols = [
    ...(shown.has('impact')
      ? (['high', 'medium', 'low'] as const).map((key) => ({ key, label: `Purinas ${IMPACT_LEVELS[key].short.toLowerCase()} (mg)`, format: (v: number) => fmt(v) }))
      : []),
    ...(shown.has('drinks') ? [{ key: 'drinks' as const, label: 'Alcohol (bebidas)', format: fmtCount }] : []),
    ...(shown.has('sugary') ? [{ key: 'sugary' as const, label: 'Azucaradas (latas)', format: fmtCount }] : []),
  ];

  const exportMeals = () => {
    const list = eachDay(start, end)
      .map((k) => days.get(k))
      .filter((d): d is NonNullable<typeof d> => !!d);
    const label = (i: Ingredient) => IMPACT_GROUPS[groupOf({ name: i.name, group: library.get(i.key)?.group ?? i.group })].label;
    download(`purine-control-comidas-${start}-a-${end}.csv`, mealsCsv(list, label));
  };

  const toggle = (m: AnyMetric) => {
    const next = new Set(shown);
    if (next.has(m)) next.delete(m);
    else next.add(m);
    setShown(next);
  };

  const renderMetric = (m: Metric) => {
    const rule = ruleFor(m, limits);
    const unit = m === 'water' ? '' : NUTRIENTS[m].unit;
    return (
      <section key={m} className="chart-card panel">
        <div className="spread">
          <h2 className="section-title">{metricLabel(m)}</h2>
          <span className="muted" style={{ fontSize: 'var(--t-xs)' }}>
            {effectiveGrouping === 'day' ? 'por día' : 'promedio diario'}
          </span>
        </div>
        <BarChart
          title={`${metricLabel(m)} ${effectiveGrouping === 'day' ? 'por día' : 'promedio diario'}`}
          points={series}
          value={(p) => (p.values ? p.values[m] : null)}
          format={(v) => (m === 'water' ? fmtMl(v) : `${fmt(v)}${unit === 'g' ? ' g' : ''}`)}
          thresholds={thresholdsFor(m)}
          overAt={rule.kind === 'limit' || rule.kind === 'ceiling' ? rule.max : undefined}
          tooltipTitle={(p) => bucketTitle(p, effectiveGrouping)}
          tooltipExtra={(p) => {
            if (!p.values) return null;
            const ev = evaluate(rule, p.values[m]);
            const avg = effectiveGrouping === 'day' ? '' : `Promedio de ${p.daysLogged} ${p.daysLogged === 1 ? 'día' : 'días'} con registro. `;
            const state = ev.status === 'warn' ? 'En zona de aviso.' : ev.status === 'met' ? 'Meta cumplida.' : '';
            return `${avg}${state}`.trim() || null;
          }}
        />
      </section>
    );
  };

  const renderImpact = () => (
    <section key="impact" className="chart-card panel">
      <div className="spread">
        <h2 className="section-title">Purinas por impacto</h2>
        <span className="muted" style={{ fontSize: 'var(--t-xs)' }}>
          {effectiveGrouping === 'day' ? 'por día' : 'promedio diario'}
        </span>
      </div>
      <StackedBarChart
        title={`Purinas por nivel de impacto ${effectiveGrouping === 'day' ? 'por día' : 'promedio diario'}`}
        points={series}
        series={(['high', 'medium', 'low'] as const).map((lv) => ({ key: lv, label: IMPACT_LEVELS[lv].short, fill: LEVEL_FILL[lv], value: (p) => (p.impact ? p.impact[lv] : null) }))}
        format={(v) => fmt(v)}
        thresholds={[{ kind: 'max', value: limits.purines.max, label: `máx. ${fmt(limits.purines.max)}` }]}
        overAt={limits.purines.max}
        tooltipTitle={(p) => bucketTitle(p, effectiveGrouping)}
        tooltipExtra={(p) => (effectiveGrouping === 'day' || !p.values ? null : `Promedio de ${p.daysLogged} ${p.daysLogged === 1 ? 'día' : 'días'} con registro.`)}
      />
      <p className="muted" style={{ fontSize: 'var(--t-xs)' }}>
        Alto: carnes rojas, embutidos, mariscos, vísceras, alcohol y azucaradas. Medio: aves. Bajo: vegetales, cereales, huevos y lácteos. En el periodo, {fmt(summary.avgHigh)} mg al día
        fueron de alto impacto.
      </p>
    </section>
  );

  const renderDrinks = (m: 'drinks' | 'sugary') => {
    const lim = m === 'drinks' ? dl.drinks : dl.sugaryDrinks;
    const unit = m === 'drinks' ? ['bebida', 'bebidas'] : ['lata', 'latas'];
    return (
      <section key={m} className="chart-card panel">
        <div className="spread">
          <h2 className="section-title">{m === 'drinks' ? 'Alcohol' : 'Bebidas azucaradas'}</h2>
          <span className="muted" style={{ fontSize: 'var(--t-xs)' }}>
            {m === 'drinks' ? 'bebidas estándar' : 'latas de 355 ml'}, {effectiveGrouping === 'day' ? 'por día' : 'promedio diario'}
          </span>
        </div>
        <BarChart
          title={`${m === 'drinks' ? 'Bebidas de alcohol' : 'Latas de bebidas azucaradas'} ${effectiveGrouping === 'day' ? 'por día' : 'promedio diario'}`}
          points={series}
          value={(p) => (p.impact ? p.impact[m] : null)}
          format={(v) => fmtCount(v)}
          thresholds={[
            ...(lim.warn > 0 ? [{ kind: 'warn' as const, value: lim.warn, label: `aviso ${fmtCount(lim.warn)}` }] : []),
            { kind: 'max' as const, value: lim.max, label: `máx. ${fmtCount(lim.max)}` },
          ]}
          overAt={lim.max}
          tooltipTitle={(p) => bucketTitle(p, effectiveGrouping)}
          tooltipExtra={(p) => (p.impact ? `${fmtCount(p.impact[m])} ${Math.round(p.impact[m] * 10) === 10 ? unit[0] : unit[1]}${effectiveGrouping === 'day' ? '' : ' al día en promedio'}.` : null)}
        />
      </section>
    );
  };

  return (
    <div className="page history">
      <header className="page-head">
        <div>
          <p className="page-sub">Tu historia, día a día</p>
          <h1 className="page-title">El pergamino</h1>
        </div>
      </header>

      <div className="filters">
        <Seg
          label="Periodo"
          value={range}
          onChange={setRange}
          options={[
            { value: 'week', label: 'Esta semana' },
            { value: 'month', label: 'Este mes' },
            { value: 'custom', label: 'Rango' },
          ]}
        />
        {range === 'custom' && (
          <div className="stack-sm">
            <div className="field-row">
              <label className="field">
                <span>Desde</span>
                <input type="date" value={from} max={today} onChange={(e) => e.target.value && setFrom(e.target.value)} />
              </label>
              <label className="field">
                <span>Hasta</span>
                <input type="date" value={to} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} />
              </label>
            </div>
            <div className="inline">
              {[30, 90, 365].map((n) => (
                <button key={n} className="chip" onClick={() => (setFrom(addDays(today, -(n - 1))), setTo(today))}>
                  Últimos {n} días
                </button>
              ))}
            </div>
          </div>
        )}
        <Seg
          label="Agrupar por"
          value={grouping}
          onChange={setGrouping}
          options={[
            { value: 'day', label: 'Día' },
            { value: 'week', label: 'Semana' },
            { value: 'month', label: 'Mes' },
          ]}
        />
        <div className="toggles" role="group" aria-label="Qué mostrar">
          {CHART_ORDER.map((m) => (
            <button key={m} className="chip" aria-pressed={shown.has(m)} onClick={() => toggle(m)}>
              {metricLabel(m)}
            </button>
          ))}
        </div>
      </div>

      <section className="summary" aria-label="Resumen del periodo">
        <div>
          <p className="summary__big display num">{fmt(summary.avgPurines)}</p>
          <p className="summary__label">mg de purinas al día en promedio</p>
        </div>
        <div>
          <p className="summary__big display num" data-tone={summary.over ? 'danger' : undefined}>
            {summary.over}
          </p>
          <p className="summary__label">{summary.over === 1 ? 'día sobre el máximo' : 'días sobre el máximo'}</p>
        </div>
        <div>
          <p className="summary__big display num">{summary.alcoholDays}</p>
          <p className="summary__label">{summary.alcoholDays === 1 ? 'día con alcohol' : 'días con alcohol'}</p>
        </div>
        <div>
          <p className="summary__big display num">
            {summary.logged}
            <span className="summary__of">/{nDays}</span>
          </p>
          <p className="summary__label">días con registro</p>
        </div>
      </section>
      {effectiveGrouping !== grouping && <p className="muted" style={{ fontSize: 'var(--t-xs)' }}>Con menos de un mes de datos, agrupo por semana.</p>}

      {CHART_ORDER.filter((m) => shown.has(m)).map((m) => {
        if (m === 'impact') return renderImpact();
        if (m === 'drinks' || m === 'sugary') return renderDrinks(m);
        return renderMetric(m);
      })}

      <section className="chart-card panel">
        <div className="spread">
          <h2 className="section-title">Ácido úrico y brotes</h2>
          <Link className="btn btn--sm btn--soft" to="/salud">
            <HeartPulse /> Registrar
          </Link>
        </div>
        {uric.any ? (
          <>
            <LineChart title="Ácido úrico en mg/dL" buckets={series} points={uric.points} events={uric.events} target={limits.uricTarget} format={(v) => fmt(v, 1)} />
            <p className="muted" style={{ fontSize: 'var(--t-xs)' }}>Los triángulos marcan brotes. Toca la gráfica para ver el detalle.</p>
          </>
        ) : (
          <p className="muted">Sin resultados en este periodo. Registra tus análisis de ácido úrico o tus brotes para verlos junto a tus purinas.</p>
        )}
      </section>

      {summary.top.length > 0 && (
        <section className="panel">
          <h2 className="section-title" style={{ marginBottom: 'var(--s3)' }}>
            De dónde vinieron tus purinas
          </h2>
          <ol className="top-sources">
            {summary.top.map((s) => (
              <li key={s.key}>
                <span className="grow">
                  {s.name} <ImpactTag group={groupOf({ name: s.name, group: library.get(s.key)?.group ?? s.group })} />
                </span>
                <span className="top-sources__bar" style={{ width: `${(s.mg / summary.top[0].mg) * 38}%` }} aria-hidden="true" />
                <span className="num top-sources__mg">{fmt(s.mg)} mg</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="inline">
        <Link className="btn" to="/cronica">
          <ScrollText /> Crónicas semanales
        </Link>
        <button className="btn" onClick={() => setTable(!table)} aria-pressed={table}>
          <Table2 /> {table ? 'Ocultar tabla' : 'Ver tabla'}
        </button>
        <button className="btn" onClick={exportSeries}>
          <Download /> Resumen CSV
        </button>
        <button className="btn" onClick={exportMeals}>
          <Download /> Comidas CSV
        </button>
      </div>

      {table && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Periodo</th>
                {METRICS.filter((m) => shown.has(m)).map((m) => (
                  <th scope="col" key={m} className="num">
                    {metricLabel(m)}
                  </th>
                ))}
                {impactCols.map((c) => (
                  <th scope="col" key={c.key} className="num">
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {series.map((p) => (
                <tr key={p.key}>
                  <th scope="row">{bucketTitle(p, effectiveGrouping)}</th>
                  {METRICS.filter((m) => shown.has(m)).map((m) => (
                    <td key={m} className="num">
                      {p.values ? (m === 'water' ? fmtMl(p.values.water) : fmt(p.values[m], NUTRIENTS[m].digits)) : '–'}
                    </td>
                  ))}
                  {impactCols.map((c) => (
                    <td key={c.key} className="num">
                      {p.impact ? c.format(p.impact[c.key]) : '–'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
