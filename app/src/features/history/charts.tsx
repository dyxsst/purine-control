import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import type { SeriesPoint } from '../../lib/stats';

// Small, dependency-free SVG charts. Rules followed: one series per chart (no dual axes),
// thin marks with rounded data-ends on a shared baseline, recessive grid, a crosshair
// tooltip on hover/tap, and state (over the limit) shown with color + hatch + text.

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(320);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(240, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

const PAD = { top: 14, right: 8, bottom: 26, left: 40 };

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const exp = 10 ** Math.floor(Math.log10(v));
  const f = v / exp;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * exp;
}

function labelEvery(n: number, width: number): number {
  const fit = Math.max(2, Math.floor((width - PAD.left - PAD.right) / 34));
  return Math.max(1, Math.ceil(n / fit));
}

export interface Threshold {
  value: number;
  label: string;
  kind: 'max' | 'warn' | 'goal';
}

export interface BarChartProps {
  title: string;
  points: SeriesPoint[];
  value: (p: SeriesPoint) => number | null;
  format: (v: number) => string;
  thresholds: Threshold[];
  /** Bars above this value are drawn as "over the limit". */
  overAt?: number;
  tooltipTitle: (p: SeriesPoint) => string;
  tooltipExtra?: (p: SeriesPoint) => string | null;
}

export function BarChart({ title, points, value, format, thresholds, overAt, tooltipTitle, tooltipExtra }: BarChartProps) {
  const [wrapRef, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const height = 172;
  const innerW = width - PAD.left - PAD.right;
  const innerH = height - PAD.top - PAD.bottom;
  const values = points.map(value);
  const top = niceMax(Math.max(1, ...values.map((v) => v ?? 0), ...thresholds.map((t) => t.value * 1.08)));
  const band = innerW / Math.max(1, points.length);
  const barW = Math.max(3, Math.min(28, band * 0.62));
  const y = (v: number) => PAD.top + innerH - (v / top) * innerH;
  const every = labelEvery(points.length, width);
  const ticks = [0, top / 2, top];

  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left - PAD.left;
    const i = Math.floor(x / band);
    setHover(i >= 0 && i < points.length ? i : null);
  };

  const h = hover !== null ? points[hover] : null;
  const hv = hover !== null ? values[hover] : null;
  const tipLeft = hover !== null ? Math.min(Math.max(PAD.left + band * hover + band / 2, 90), width - 90) : 0;

  return (
    <div className="chart" ref={wrapRef}>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={title}
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={() => setHover(null)}
        style={{ touchAction: 'pan-y' }}
      >
        <defs>
          <pattern id="hatch-over" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="var(--danger)" />
            <rect width="2" height="6" fill="rgba(255,255,255,0.35)" />
          </pattern>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={1} />
            <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end" className="chart__axis">
              {format(t)}
            </text>
          </g>
        ))}
        {hover !== null && <rect x={PAD.left + band * hover} y={PAD.top} width={band} height={innerH} fill="var(--surface-3)" opacity={0.7} />}
        {points.map((p, i) => {
          const v = values[i];
          const cx = PAD.left + band * i + band / 2;
          if (v === null) {
            return <rect key={p.key} x={cx - barW / 2} y={y(0) - 3} width={barW} height={3} rx={1.5} fill="var(--line-strong)" opacity={0.5} />;
          }
          const over = overAt !== undefined && v > overAt;
          const barTop = y(v);
          const hgt = Math.max(2, y(0) - barTop);
          const r = Math.min(4, barW / 2, hgt);
          const d = `M${cx - barW / 2},${y(0)} V${barTop + r} Q${cx - barW / 2},${barTop} ${cx - barW / 2 + r},${barTop} H${cx + barW / 2 - r} Q${cx + barW / 2},${barTop} ${cx + barW / 2},${barTop + r} V${y(0)} Z`;
          return <path key={p.key} d={d} fill={over ? 'url(#hatch-over)' : 'var(--primary)'} opacity={hover === null || hover === i ? 1 : 0.55} />;
        })}
        {thresholds.map((t) => (
          <g key={t.kind}>
            <line
              x1={PAD.left}
              x2={width - PAD.right}
              y1={y(t.value)}
              y2={y(t.value)}
              stroke={t.kind === 'max' ? 'var(--danger)' : t.kind === 'warn' ? 'var(--warn)' : 'var(--ink-3)'}
              strokeWidth={t.kind === 'max' ? 2 : 1.5}
              strokeDasharray={t.kind === 'max' ? undefined : '5 4'}
            />
            <text
              x={width - PAD.right - 2}
              // When two reference lines sit close together, the lower one gets its label underneath.
              y={thresholds.some((o) => o !== t && o.value > t.value && Math.abs(y(o.value) - y(t.value)) < 15) ? y(t.value) + 13 : y(t.value) - 4}
              textAnchor="end"
              className="chart__ref"
            >
              {t.label}
            </text>
          </g>
        ))}
        {points.map((p, i) =>
          i % every === 0 ? (
            <text key={p.key} x={PAD.left + band * i + band / 2} y={height - 8} textAnchor="middle" className="chart__axis">
              {p.label}
            </text>
          ) : null,
        )}
      </svg>
      {h && (
        <div className="chart__tip" style={{ left: tipLeft }} role="status">
          <p className="chart__tip-title">{tooltipTitle(h)}</p>
          <p className="chart__tip-value num">
            {hv === null ? 'Sin registro' : format(hv)}
            {hv !== null && overAt !== undefined && hv > overAt && <span className="tag tag--danger">Sobre el máximo</span>}
          </p>
          {tooltipExtra?.(h) && <p className="chart__tip-extra">{tooltipExtra(h)}</p>}
        </div>
      )}
    </div>
  );
}

export interface LinePoint {
  index: number;
  value: number;
  label: string;
}

export interface EventMark {
  index: number;
  label: string;
}

/** Uric acid readings on the same buckets as the bar charts above, with flare-ups as markers. */
export function LineChart({
  title,
  buckets,
  points,
  events,
  target,
  format,
}: {
  title: string;
  buckets: SeriesPoint[];
  points: LinePoint[];
  events: EventMark[];
  target?: number;
  format: (v: number) => string;
}) {
  const [wrapRef, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const height = 150;
  const laneH = events.length ? 22 : 0;
  const innerW = width - PAD.left - PAD.right;
  const innerH = height - PAD.top - PAD.bottom - laneH;
  const vals = points.map((p) => p.value);
  const lo = Math.floor(Math.min(target ?? 99, ...vals, 99) - 1);
  const hi = Math.ceil(Math.max(target ?? 0, ...vals, 0) + 1);
  const band = innerW / Math.max(1, buckets.length);
  const x = (i: number) => PAD.left + band * i + band / 2;
  const y = (v: number) => PAD.top + innerH - ((v - lo) / Math.max(1, hi - lo)) * innerH;
  const every = labelEvery(buckets.length, width);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.index)},${y(p.value)}`).join(' ');

  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const i = Math.floor((e.clientX - rect.left - PAD.left) / band);
    setHover(i >= 0 && i < buckets.length ? i : null);
  };
  const hp = hover !== null ? points.find((p) => p.index === hover) : undefined;
  const he = hover !== null ? events.filter((e) => e.index === hover) : [];
  const tipLeft = hover !== null ? Math.min(Math.max(x(hover), 90), width - 90) : 0;

  return (
    <div className="chart" ref={wrapRef}>
      <svg width={width} height={height} role="img" aria-label={title} onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} style={{ touchAction: 'pan-y' }}>
        {[lo, (lo + hi) / 2, hi].map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--line)" />
            <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end" className="chart__axis">
              {format(t)}
            </text>
          </g>
        ))}
        {hover !== null && <rect x={PAD.left + band * hover} y={PAD.top} width={band} height={innerH + laneH} fill="var(--surface-3)" opacity={0.7} />}
        {target !== undefined && (
          <g>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(target)} y2={y(target)} stroke="var(--ink-3)" strokeDasharray="5 4" strokeWidth={1.5} />
            <text x={width - PAD.right - 2} y={y(target) - 4} textAnchor="end" className="chart__ref">
              meta {format(target)}
            </text>
          </g>
        )}
        {points.length > 1 && <path d={path} fill="none" stroke="var(--primary)" strokeWidth={2} strokeLinejoin="round" />}
        {points.map((p) => (
          <circle key={p.index} cx={x(p.index)} cy={y(p.value)} r={5} fill="var(--primary)" stroke="var(--surface)" strokeWidth={2} />
        ))}
        {events.map((e, i) => (
          <g key={i} transform={`translate(${x(e.index)} ${PAD.top + innerH + laneH / 2 + 2})`}>
            <path d="M0,-7 L6,5 L-6,5 Z" fill="var(--danger)" stroke="var(--surface)" strokeWidth={1.5} />
          </g>
        ))}
        {buckets.map((b, i) =>
          i % every === 0 ? (
            <text key={b.key} x={x(i)} y={height - 8} textAnchor="middle" className="chart__axis">
              {b.label}
            </text>
          ) : null,
        )}
      </svg>
      {hover !== null && (hp || he.length > 0) && (
        <div className="chart__tip" style={{ left: tipLeft }} role="status">
          {hp && (
            <>
              <p className="chart__tip-title">{hp.label}</p>
              <p className="chart__tip-value num">{format(hp.value)} mg/dL</p>
            </>
          )}
          {he.map((e, i) => (
            <p key={i} className="chart__tip-extra">
              ▲ {e.label}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

export interface StackSeries {
  key: string;
  label: string;
  /** CSS color for the fill and the legend key. */
  fill: string;
  value: (p: SeriesPoint) => number | null;
}

/**
 * Bars split into parts that add up (purines by impact level). The first series sits on the
 * baseline so it stays comparable across bars; parts are separated by a 2px surface gap and only
 * the top part gets rounded corners.
 */
export function StackedBarChart({
  title,
  points,
  series,
  format,
  thresholds,
  overAt,
  tooltipTitle,
  tooltipExtra,
}: {
  title: string;
  points: SeriesPoint[];
  series: StackSeries[];
  format: (v: number) => string;
  thresholds: Threshold[];
  overAt?: number;
  tooltipTitle: (p: SeriesPoint) => string;
  tooltipExtra?: (p: SeriesPoint) => string | null;
}) {
  const [wrapRef, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const height = 172;
  const innerW = width - PAD.left - PAD.right;
  const innerH = height - PAD.top - PAD.bottom;
  const parts = points.map((p) => series.map((s) => s.value(p)));
  const totals = parts.map((vs) => (vs.every((v) => v === null) ? null : vs.reduce<number>((a, v) => a + (v ?? 0), 0)));
  const top = niceMax(Math.max(1, ...totals.map((v) => v ?? 0), ...thresholds.map((t) => t.value * 1.08)));
  const band = innerW / Math.max(1, points.length);
  const barW = Math.max(3, Math.min(28, band * 0.62));
  const y = (v: number) => PAD.top + innerH - (v / top) * innerH;
  const every = labelEvery(points.length, width);
  const ticks = [0, top / 2, top];
  const GAP = 2;

  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const i = Math.floor((e.clientX - rect.left - PAD.left) / band);
    setHover(i >= 0 && i < points.length ? i : null);
  };

  const h = hover !== null ? points[hover] : null;
  const ht = hover !== null ? totals[hover] : null;
  const tipLeft = hover !== null ? Math.min(Math.max(PAD.left + band * hover + band / 2, 90), width - 90) : 0;

  return (
    <div className="chart" ref={wrapRef}>
      <ul className="chart__legend">
        {series.map((s) => (
          <li key={s.key}>
            <i style={{ background: s.fill }} aria-hidden="true" />
            {s.label}
          </li>
        ))}
      </ul>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={title}
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={() => setHover(null)}
        style={{ touchAction: 'pan-y' }}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={1} />
            <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end" className="chart__axis">
              {format(t)}
            </text>
          </g>
        ))}
        {hover !== null && <rect x={PAD.left + band * hover} y={PAD.top} width={band} height={innerH} fill="var(--surface-3)" opacity={0.7} />}
        {points.map((p, i) => {
          const cx = PAD.left + band * i + band / 2;
          const x0 = cx - barW / 2;
          if (totals[i] === null) return <rect key={p.key} x={x0} y={y(0) - 3} width={barW} height={3} rx={1.5} fill="var(--line-strong)" opacity={0.5} />;
          const vs = parts[i].map((v) => v ?? 0);
          const lastIdx = vs.reduce((last, v, k) => (v > 0 ? k : last), -1);
          let base = 0;
          let px = y(0);
          return (
            <g key={p.key} opacity={hover === null || hover === i ? 1 : 0.55}>
              {vs.map((v, k) => {
                if (v <= 0) return null;
                base += v;
                const yTop = y(base);
                const bottom = px;
                px = yTop;
                const segTop = Math.min(bottom - 1, yTop + (k === lastIdx ? 0 : GAP));
                const hgt = Math.max(1, bottom - segTop);
                if (k !== lastIdx) return <rect key={series[k].key} x={x0} y={segTop} width={barW} height={hgt} fill={series[k].fill} />;
                const r = Math.min(4, barW / 2, hgt);
                const d = `M${x0},${bottom} V${segTop + r} Q${x0},${segTop} ${x0 + r},${segTop} H${x0 + barW - r} Q${x0 + barW},${segTop} ${x0 + barW},${segTop + r} V${bottom} Z`;
                return <path key={series[k].key} d={d} fill={series[k].fill} />;
              })}
            </g>
          );
        })}
        {thresholds.map((t) => (
          <g key={t.kind}>
            <line
              x1={PAD.left}
              x2={width - PAD.right}
              y1={y(t.value)}
              y2={y(t.value)}
              stroke={t.kind === 'max' ? 'var(--danger)' : t.kind === 'warn' ? 'var(--warn)' : 'var(--ink-3)'}
              strokeWidth={t.kind === 'max' ? 2 : 1.5}
              strokeDasharray={t.kind === 'max' ? undefined : '5 4'}
            />
            <text
              x={width - PAD.right - 2}
              y={thresholds.some((o) => o !== t && o.value > t.value && Math.abs(y(o.value) - y(t.value)) < 15) ? y(t.value) + 13 : y(t.value) - 4}
              textAnchor="end"
              className="chart__ref"
            >
              {t.label}
            </text>
          </g>
        ))}
        {points.map((p, i) =>
          i % every === 0 ? (
            <text key={p.key} x={PAD.left + band * i + band / 2} y={height - 8} textAnchor="middle" className="chart__axis">
              {p.label}
            </text>
          ) : null,
        )}
      </svg>
      {h && (
        <div className="chart__tip" style={{ left: tipLeft }} role="status">
          <p className="chart__tip-title">{tooltipTitle(h)}</p>
          {ht === null ? (
            <p className="chart__tip-value">Sin registro</p>
          ) : (
            <>
              <p className="chart__tip-value num">
                {format(ht)} en total
                {overAt !== undefined && ht > overAt && <span className="tag tag--danger">Sobre el máximo</span>}
              </p>
              <ul className="chart__tip-parts">
                {series.map((s, k) => (
                  <li key={s.key}>
                    <i style={{ background: s.fill }} aria-hidden="true" />
                    {s.label} <b className="num">{format(parts[hover!][k] ?? 0)}</b>
                  </li>
                ))}
              </ul>
            </>
          )}
          {tooltipExtra?.(h) && <p className="chart__tip-extra">{tooltipExtra(h)}</p>}
        </div>
      )}
    </div>
  );
}
