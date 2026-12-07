import { describe, expect, it } from 'vitest';
import { coreName, duplicateGroups, tableFixes } from './pantryReview';
import { REFERENCE_CITATION } from './purineReference';
import type { LibraryItem, Nutrients } from '../lib/types';

const N = (purines: number, calories: number): Nutrients => ({ calories, purines, protein: 1, carbs: 1, fat: 1, fiber: 0, sodium: 0, sugar: 0 });
const item = (name: string, purines: number, calories: number, extra: Partial<LibraryItem> = {}): LibraryItem => ({
  key: name.toLowerCase().replace(/\W+/g, '_'),
  name,
  aliases: [],
  per100: N(purines, calories),
  source: 'import',
  uses: 1,
  lastUsed: 0,
  updatedAt: 0,
  ...extra,
});

describe('tableFixes', () => {
  it('lists estimates that disagree with the reference by more than 10%', () => {
    const fixes = tableFixes([item('Cebolla', 6.7, 40), item('Tomate', 3.2, 18), item('Pechuga de pollo', 175, 165, { source: 'manual' }), item('Arroz con pollo', 26, 127)]);
    expect(fixes.map((f) => [f.item.name, f.ref.mg])).toEqual([['Cebolla', 2.3]]);
  });

  it('skips entries already taken from the table', () => {
    expect(tableFixes([item('Cebolla', 9, 40, { purineSource: REFERENCE_CITATION })])).toEqual([]);
  });
});

describe('duplicateGroups', () => {
  it('ignores notes, text after a comma and preparation words', () => {
    expect(coreName('Cebolla (cruda)')).toBe(coreName('Cebolla, salteada'));
    expect(coreName('Pan blanco de molde')).toBe(coreName('Pan de molde blanco'));
    expect(coreName('Cebolla morada')).not.toBe(coreName('Cebolla'));
  });

  it('keeps the reference-named or most used entry and leaves different foods out', () => {
    const groups = duplicateGroups([
      item('Cebolla (cruda)', 10, 40, { uses: 1 }),
      item('Cebolla', 6.7, 40, { uses: 30 }),
      item('Cebolla, salteada', 17, 40, { uses: 1 }),
      item('Cebolla frita', 60, 400),
      item('Papa', 11, 88, { uses: 2 }),
      item('Papas hervidas', 10, 87, { uses: 5 }),
      item('Papa, frita', 20, 312),
    ]);
    const names = groups.map((g) => [g.primary.name, g.others.map((o) => o.name).sort()]);
    expect(names).toEqual([
      ['Cebolla', ['Cebolla (cruda)', 'Cebolla, salteada']],
      ['Papa', ['Papas hervidas']],
    ]);
  });

  it('never merges away a verified entry', () => {
    const groups = duplicateGroups([item('Tomate', 10, 18, { uses: 9 }), item('Tomate (cherry)', 3, 18, { source: 'manual', locked: true })]);
    expect(groups[0].primary.name).toBe('Tomate (cherry)');
  });
});
