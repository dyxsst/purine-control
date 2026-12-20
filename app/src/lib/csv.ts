import type { Day, Ingredient } from './types';
import { dayMeals } from './stats';
import { MEAL_LABELS } from './nutrients';

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(',')).join('\r\n');
}

export function download(filename: string, content: string, type = 'text/csv;charset=utf-8') {
  // BOM so Excel opens accents (á, ñ) correctly.
  const blob = new Blob([type.startsWith('text/csv') ? '﻿' : '', content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** One row per ingredient: the raw diary, ready for a spreadsheet or the doctor. */
export function mealsCsv(days: Day[], groupLabel?: (i: Ingredient) => string): string {
  const rows: (string | number)[][] = [
    [
      'fecha',
      'comida',
      'tipo',
      'ingrediente',
      'cantidad',
      'unidad',
      'gramos',
      'purinas_mg',
      'calorias_kcal',
      'proteina_g',
      'carbohidratos_g',
      'grasa_g',
      'fibra_g',
      'sodio_mg',
      'azucar_g',
      'agua_del_dia_ml',
      ...(groupLabel ? ['grupo_impacto'] : []),
    ],
  ];
  for (const d of [...days].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const m of dayMeals(d).sort((a, b) => a.createdAt - b.createdAt)) {
      for (const i of m.ingredients) {
        const n = i.nutrients;
        rows.push([
          d.date,
          m.name,
          MEAL_LABELS[m.type].label,
          i.name,
          i.quantity,
          i.unit,
          i.grams,
          n.purines,
          n.calories,
          n.protein,
          n.carbs,
          n.fat,
          n.fiber,
          n.sodium,
          n.sugar,
          d.waterMl,
          ...(groupLabel ? [groupLabel(i)] : []),
        ]);
      }
    }
  }
  return toCsv(rows);
}
