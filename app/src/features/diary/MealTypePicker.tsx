import { MEAL_LABELS } from '../../lib/nutrients';
import type { MealType } from '../../lib/types';
import { MEAL_TYPES } from '../../lib/types';

export default function MealTypePicker({ value, onChange }: { value: MealType; onChange: (t: MealType) => void }) {
  return (
    <div className="mealtype" role="group" aria-label="Tipo de comida">
      {MEAL_TYPES.map((t) => (
        <button key={t} type="button" aria-pressed={t === value} onClick={() => onChange(t)}>
          <span className="mealtype__emoji" aria-hidden="true">
            {MEAL_LABELS[t].emoji}
          </span>
          <span>{MEAL_LABELS[t].label}</span>
        </button>
      ))}
    </div>
  );
}
