import { useEffect } from 'react';
import { CalendarDays } from 'lucide-react';
import Ember from '../../components/Ember';
import { analyzeAllPending } from '../../data/pending';
import { ensureRange } from '../../data/session';
import { useApp } from '../../data/store';
import { addDays, longDate, relativeDay, startOfWeek, todayKey } from '../../lib/dates';
import { useAI, useDaySummary } from '../shared/hooks';
import Composer from './Composer';
import LairHero from './LairHero';
import MealList from './MealList';
import PendingBanner from './PendingBanner';
import StatusPanel from './StatusPanel';
import WeekStrip from './WeekStrip';
import './diary.css';

function greeting(name: string): string {
  const h = new Date().getHours();
  const who = name ? `, ${name}` : '';
  if (h < 5) return `Buenas noches${who}`;
  if (h < 12) return `Buenos días${who}`;
  if (h < 19) return `¡Qué xopá${who}!`;
  return `Buenas noches${who}`;
}

export default function DiaryPage() {
  const date = useApp((s) => s.selectedDate);
  const name = useApp((s) => s.user.profile.name);
  const { meals, totals, water } = useDaySummary(date);
  const ai = useAI();
  const resumedAt = useApp((s) => s.resumedAt);
  const setDate = (d: string) => useApp.setState({ selectedDate: d });

  useEffect(() => {
    const start = startOfWeek(date);
    ensureRange(start, addDays(start, 6)).catch(() => undefined);
  }, [date]);

  useEffect(() => {
    if (ai.available && ai.online) analyzeAllPending();
  }, [ai.available, ai.online, resumedAt]);

  const rel = relativeDay(date);
  const today = todayKey();

  return (
    <div className="page diary">
      <header className="page-head">
        <div>
          <p className="page-sub">{date === today ? greeting(name) : rel ?? 'Otro día del diario'}</p>
          <h1 className="page-title">{longDate(date)}</h1>
        </div>
        <div className="inline">
          {date !== today && (
            <button className="btn btn--sm btn--soft" onClick={() => setDate(today)}>
              Hoy
            </button>
          )}
          <label className="icon-btn icon-btn--quiet date-jump" aria-label="Ir a una fecha">
            <CalendarDays />
            <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </label>
        </div>
      </header>
      <WeekStrip date={date} onPick={setDate} />
      <PendingBanner date={date} />
      <LairHero date={date} />
      <Composer date={date} />
      {meals.length ? (
        <MealList date={date} meals={meals} />
      ) : (
        <div className="empty diary__empty">
          <Ember mood="curioso" size={96} />
          <p>{date === today ? 'Nada anotado hoy todavía.' : 'Este día está en blanco.'}</p>
          <p className="muted">Escribe, dicta o fotografía lo que comiste y Ember calcula las purinas.</p>
        </div>
      )}
      <StatusPanel totals={totals} water={water} />
    </div>
  );
}
