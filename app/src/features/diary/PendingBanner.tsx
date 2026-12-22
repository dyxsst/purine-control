import { useMemo, useState } from 'react';
import { Clock, Sparkles } from 'lucide-react';
import { analyzeAllPending } from '../../data/pending';
import { useApp } from '../../data/store';
import { shortDate } from '../../lib/dates';

const plural = (n: number) => (n === 1 ? '1 comida pendiente' : `${n} comidas pendientes`);

/** Every pending meal in the loaded diary, with one button to analyze them all. */
export default function PendingBanner({ date }: { date: string }) {
  // A string, so the selector result is stable between renders: "2026-12-04:2|2026-12-05:1".
  const summary = useApp((s) => {
    const parts: string[] = [];
    for (const d of s.days.values()) {
      const n = Object.values(d.meals ?? {}).filter((m) => m.status === 'pending').length;
      if (n) parts.push(`${d.date}:${n}`);
    }
    return parts.sort().join('|');
  });
  const days = useMemo(() => (summary ? summary.split('|').map((p) => ({ date: p.slice(0, 10), n: Number(p.slice(11)) })) : []), [summary]);
  const [busy, setBusy] = useState(false);
  const total = days.reduce((a, d) => a + d.n, 0);
  if (!total) return null;

  const run = async () => {
    setBusy(true);
    await analyzeAllPending({ manual: true });
    setBusy(false);
  };

  return (
    <section className="pending-banner" aria-label="Comidas pendientes de analizar">
      <p className="pending-banner__head">
        <Clock aria-hidden="true" />
        <span>{plural(total)} de analizar</span>
        {/* Never disabled for AI or connection problems: a tap explains them instead. */}
        <button className="btn btn--sm btn--primary" onClick={run} disabled={busy} aria-busy={busy}>
          {busy ? <span className="spinner" /> : <Sparkles />} {busy ? 'Analizando…' : total === 1 ? 'Analizar' : 'Analizar todas'}
        </button>
      </p>
      {days.length > 1 || days[0].date !== date ? (
        <div className="pending-banner__days">
          {days.map((d) => (
            <button key={d.date} className="chip" aria-current={d.date === date ? 'date' : undefined} onClick={() => useApp.setState({ selectedDate: d.date })}>
              {shortDate(d.date)}: {d.n}
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}
