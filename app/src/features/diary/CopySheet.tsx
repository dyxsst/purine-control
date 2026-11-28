import { useState } from 'react';
import { Seg, Sheet } from '../../components/ui';
import { copyMeal } from '../../data/actions';
import { toast } from '../../data/store';
import { longDate, todayKey } from '../../lib/dates';
import { MEAL_LABELS } from '../../lib/nutrients';
import type { Meal, MealType } from '../../lib/types';
import { MEAL_TYPES } from '../../lib/types';

export default function CopySheet({ meal, onClose }: { meal: Meal; onClose: () => void }) {
  const [day, setDay] = useState(todayKey());
  const [type, setType] = useState<MealType>(meal.type);
  return (
    <Sheet
      title="Copiar comida"
      subtitle={meal.name}
      onClose={onClose}
      actions={
        <>
          <button className="btn btn--quiet" onClick={onClose}>
            Cancelar
          </button>
          <button
            className="btn btn--primary"
            onClick={() => {
              copyMeal(meal, day, type);
              toast(`Copiada al ${longDate(day).toLowerCase()}`, { tone: 'ok' });
              onClose();
            }}
          >
            Copiar
          </button>
        </>
      }
    >
      <div className="stack">
        <label className="field">
          <span>Día</span>
          <input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
        </label>
        <Seg label="Tipo de comida" value={type} onChange={setType} options={MEAL_TYPES.map((t) => ({ value: t, label: MEAL_LABELS[t].label }))} />
      </div>
    </Sheet>
  );
}
