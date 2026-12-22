import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useApp } from '../../data/store';
import { addDays, dowLetter, eachDay, fromKey, longDate, startOfWeek, todayKey } from '../../lib/dates';
import { evaluate, ruleFor } from '../../lib/limits';
import { dayTotals, isLogged } from '../../lib/stats';

/** The dot's color in words, for screen readers. */
const STATUS_WORDS: Record<string, string> = { none: 'sin registro', ok: 'dentro del límite de purinas', warn: 'en aviso de purinas', danger: 'sobre el máximo de purinas' };

export default function WeekStrip({ date, onPick }: { date: string; onPick: (d: string) => void }) {
  const days = useApp((s) => s.days);
  const limits = useApp((s) => s.user.limits);
  const start = startOfWeek(date);
  const today = todayKey();

  return (
    <div className="week">
      <button className="icon-btn icon-btn--quiet" onClick={() => onPick(addDays(date, -7))} aria-label="Semana anterior">
        <ChevronLeft />
      </button>
      <ol className="week__days">
        {eachDay(start, addDays(start, 6)).map((k) => {
          const d = days.get(k);
          const status = isLogged(d) ? evaluate(ruleFor('purines', limits), dayTotals(d).purines).status : 'none';
          return (
            <li key={k}>
              <button
                className="week__day"
                aria-pressed={k === date}
                aria-current={k === today ? 'date' : undefined}
                aria-label={`${longDate(k)}, ${STATUS_WORDS[status] ?? ''}`}
                onClick={() => onPick(k)}
              >
                <span className="week__dow">{dowLetter(k)}</span>
                <span className="week__num num">{fromKey(k).getDate()}</span>
                <span className="week__dot" data-status={status} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ol>
      <button className="icon-btn icon-btn--quiet" onClick={() => onPick(addDays(date, 7))} aria-label="Semana siguiente">
        <ChevronRight />
      </button>
    </div>
  );
}
