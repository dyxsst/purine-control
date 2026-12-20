import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, RefreshCw, ScrollText, Sparkles } from 'lucide-react';
import Ember from '../../components/Ember';
import { scheduleBadgeCheck } from '../../data/actions';
import { ensureRange } from '../../data/session';
import { getRepo, toast, useApp } from '../../data/store';
import { writeWeeklyReport } from '../../ai/report';
import { eachDay, shortDate } from '../../lib/dates';
import { fmtCount, weekImpact } from '../../data/impact';
import { fmt, fmtMl } from '../../lib/nutrients';
import { lastFullWeek, weeklyStats } from '../../lib/stats';
import type { WeeklyReport, WeeklyStats } from '../../lib/types';
import { useAI } from '../shared/hooks';
import '../lair/lair.css';
import './report.css';

function StatsGrid({ s, max }: { s: WeeklyStats; max: number }) {
  return (
    <dl className="report-stats">
      <div>
        <dt>Purinas al día</dt>
        <dd className="num" data-over={s.avg.purines > max || undefined}>
          {fmt(s.avg.purines)} mg
        </dd>
      </div>
      <div>
        <dt>Días sobre el máximo</dt>
        <dd className="num">{s.purineDaysOver}</dd>
      </div>
      <div>
        <dt>Días con registro</dt>
        <dd className="num">{s.daysLogged}/7</dd>
      </div>
      <div>
        <dt>Agua al día</dt>
        <dd className="num">{fmtMl(s.avgWater)}</dd>
      </div>
      {s.impact && (
        <>
          <div>
            <dt>Alto impacto al día</dt>
            <dd className="num">{fmt(s.impact.high)} mg</dd>
          </div>
          <div>
            <dt>Alcohol en la semana</dt>
            <dd className="num">
              {fmtCount(s.impact.drinks)} {s.impact.drinks === 1 ? 'bebida' : 'bebidas'}
            </dd>
          </div>
        </>
      )}
    </dl>
  );
}

function ReportCard({ r, max }: { r: WeeklyReport; max: number }) {
  return (
    <article className="report panel">
      <p className="report__dates">
        Semana del {shortDate(r.start)} al {shortDate(r.end)}
      </p>
      <h2 className="report__title">{r.title}</h2>
      <p className="report__summary">{r.summary}</p>
      <StatsGrid s={r.stats} max={max} />
      {r.wins.length > 0 && (
        <div>
          <p className="field-label">Lo que salió bien</p>
          <ul className="report__list report__list--wins">
            {r.wins.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}
      {r.watch.length > 0 && (
        <div>
          <p className="field-label">Para vigilar</p>
          <ul className="report__list report__list--watch">
            {r.watch.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}
      {r.stats.topPurineSources.length > 0 && (
        <p className="muted" style={{ fontSize: 'var(--t-sm)' }}>
          Más purinas de: {r.stats.topPurineSources.map((t) => `${t.name} (${fmt(t.mg)} mg)`).join(', ')}.
        </p>
      )}
      {r.tip && (
        <p className="report__tip">
          <Sparkles aria-hidden="true" /> {r.tip}
        </p>
      )}
    </article>
  );
}

export default function ReportsPage() {
  const reports = useApp((s) => s.reports);
  const days = useApp((s) => s.days);
  const user = useApp((s) => s.user);
  const health = useApp((s) => s.health);
  const ai = useAI();
  const [busy, setBusy] = useState(false);
  const week = lastFullWeek();
  const existing = reports.find((r) => r.id === week.id);
  const sorted = useMemo(() => [...reports].sort((a, b) => b.start.localeCompare(a.start)), [reports]);
  const library = useApp((s) => s.library);
  const stats = useMemo<WeeklyStats>(
    () => ({ ...weeklyStats(days, week.start, user.limits, health), impact: weekImpact(eachDay(week.start, week.end).map((k) => days.get(k)), library) }),
    [days, week.start, week.end, user.limits, health, library],
  );

  useEffect(() => {
    ensureRange(week.start, week.end).catch(() => undefined);
  }, [week.start, week.end]);

  const write = async () => {
    setBusy(true);
    try {
      const r = await writeWeeklyReport({ id: week.id, start: week.start, end: week.end, stats, limits: user.limits, name: user.profile.name });
      await getRepo().putReport(r);
      scheduleBadgeCheck();
      toast('Crónica lista', { tone: 'ok' });
    } catch (err) {
      toast((err as Error).message, { tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page reports">
      <Link className="btn btn--quiet btn--sm" to="/pergamino" style={{ justifySelf: 'start' }}>
        <ArrowLeft /> Pergamino
      </Link>
      <header className="lair-hero">
        <Ember mood="satisfecho" size={96} />
        <div>
          <h1 className="page-title">Crónicas de Ember</h1>
          <p className="page-sub">Cada lunes, el resumen de la semana anterior contado por tu dragón.</p>
        </div>
      </header>

      {!existing && (
        <section className="lair-sec">
          <h2 className="lair-sec__title">
            <ScrollText aria-hidden="true" /> Semana del {shortDate(week.start)} al {shortDate(week.end)}
          </h2>
          {stats.daysLogged ? <StatsGrid s={stats} max={user.limits.purines.max} /> : <p className="muted">No hay comidas anotadas esa semana.</p>}
          <button className="btn btn--primary" onClick={write} disabled={busy || !ai.available || !stats.daysLogged}>
            {busy ? <span className="spinner" /> : <Sparkles />} Escribir la crónica
          </button>
          {!ai.available && <p className="muted" style={{ fontSize: 'var(--t-xs)' }}>Para que Ember la escriba hace falta la IA. Los números de arriba ya son tuyos.</p>}
        </section>
      )}
      {sorted.map((r) => (
        <div key={r.id} className="stack-sm">
          <ReportCard r={r} max={user.limits.purines.max} />
          {r.id === week.id && (
            <button className="btn btn--quiet btn--sm" style={{ justifySelf: 'start' }} onClick={write} disabled={busy || !ai.available}>
              {busy ? <span className="spinner" /> : <RefreshCw />} Reescribir con los datos actuales
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
