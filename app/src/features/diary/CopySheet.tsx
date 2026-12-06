import { useState } from 'react';
import { Seg, Sheet } from '../../components/ui';
import { copyMeal, moveMeal } from '../../data/actions';
import { copyPendingMedia } from '../../data/pending';
import { toast } from '../../data/store';
import { addDays, longDate, todayKey } from '../../lib/dates';
import { MEAL_LABELS } from '../../lib/nutrients';
import type { Meal, MealType } from '../../lib/types';
import { MEAL_TYPES } from '../../lib/types';

export type CopyMode = 'copy' | 'move';

/** Copy a meal to another day, or move it there (a meal logged on the wrong day). Pending meals too. */
export default function CopySheet({ date, meal, mode: initial, onClose }: { date: string; meal: Meal; mode: CopyMode; onClose: () => void }) {
  const [mode, setMode] = useState<CopyMode>(initial);
  // Moving usually fixes a meal logged on the wrong day, most often yesterday's.
  const [day, setDay] = useState(initial === 'move' ? (date === todayKey() ? addDays(date, -1) : todayKey()) : todayKey());
  const [type, setType] = useState<MealType>(meal.type);
  const same = mode === 'move' && day === date && type === meal.type;
  const where = longDate(day).toLowerCase();

  const run = () => {
    if (mode === 'move') {
      moveMeal(date, day, { ...meal, type });
      toast(day === date ? `Ahora es ${MEAL_LABELS[type].label.toLowerCase()}` : `Movida al ${where}`, { tone: 'ok' });
    } else {
      const copy = copyMeal(meal, day, type);
      if (meal.status === 'pending') copyPendingMedia(meal.id, copy.id);
      toast(`Copiada al ${where}`, { tone: 'ok' });
    }
    onClose();
  };

  return (
    <Sheet
      title={mode === 'move' ? 'Mover comida' : 'Copiar comida'}
      subtitle={meal.name}
      onClose={onClose}
      actions={
        <>
          <button className="btn btn--quiet" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn--primary" onClick={run} disabled={same}>
            {mode === 'move' ? 'Mover' : 'Copiar'}
          </button>
        </>
      }
    >
      <div className="stack">
        <Seg
          label="Qué hacer"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'move', label: 'Mover' },
            { value: 'copy', label: 'Copiar' },
          ]}
        />
        <p className="muted" style={{ fontSize: 'var(--t-sm)' }}>
          {mode === 'move' ? 'La comida sale de este día y pasa al que elijas.' : 'La comida se queda aquí y aparece también en el día que elijas.'}
          {meal.status === 'pending' ? ' Sigue pendiente de analizar.' : ''}
        </p>
        <label className="field">
          <span>Día</span>
          <input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
        </label>
        <Seg label="Tipo de comida" value={type} onChange={setType} options={MEAL_TYPES.map((t) => ({ value: t, label: MEAL_LABELS[t].label }))} />
      </div>
    </Sheet>
  );
}
