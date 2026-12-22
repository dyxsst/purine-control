import type { MealType } from './types';

/** The meal the clock suggests, used as the starting choice in the composer. */
export function mealTypeForNow(d = new Date()): MealType {
  const h = d.getHours() + d.getMinutes() / 60;
  if (h >= 4 && h < 11) return 'breakfast';
  if (h >= 11 && h < 16) return 'lunch';
  if (h >= 18 && h < 23) return 'dinner';
  return 'snack';
}
