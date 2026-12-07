// Pantry review: values that disagree with the reference table, and entries that are the same food.
import { findReference } from '../ai/resolve';
import { normalizeKey } from '../lib/normalize';
import type { LibraryItem } from '../lib/types';
import { REFERENCE_CITATION, type PurineRef } from './purineReference';

export interface TableFix {
  item: LibraryItem;
  ref: PurineRef;
}

export interface DuplicateGroup {
  primary: LibraryItem;
  others: LibraryItem[];
}

const verified = (i: LibraryItem) => !!i.locked || i.source === 'manual';

/**
 * Entries named exactly like a reference food (or one of its aliases) whose purines came from an
 * estimate and differ from the measured value by more than 10%. Verified entries are left alone.
 */
export function tableFixes(items: Iterable<LibraryItem>): TableFix[] {
  const out: TableFix[] = [];
  for (const item of items) {
    if (verified(item) || item.purineSource === REFERENCE_CITATION) continue;
    const ref = findReference(item.name);
    if (!ref) continue;
    if (Math.abs(item.per100.purines - ref.mg) <= Math.max(1, ref.mg * 0.1)) continue;
    out.push({ item, ref });
  }
  return out.sort((a, b) => (b.item.uses ?? 0) - (a.item.uses ?? 0));
}

// Words that describe how a food was cut or cooked without changing what it is (after normalizeKey).
const QUALIFIERS = new Set([
  'crudo', 'cruda', 'fresco', 'fresca', 'picado', 'picada', 'rallado', 'rallada', 'salteado', 'salteada',
  'cocido', 'cocida', 'hervido', 'hervida', 'asado', 'asada', 'entero', 'entera', 'parrilla', 'plancha',
]);

/** The food a name refers to, without notes in parentheses, text after a comma or preparation words. */
export function coreName(name: string): string {
  const base = name.replace(/\([^)]*\)/g, ' ').split(',')[0];
  return normalizeKey(base)
    .split('_')
    .filter((w) => w && !QUALIFIERS.has(w))
    .sort()
    .join('_');
}

const hasRef = (i: LibraryItem) => (findReference(i.name) ? 1 : 0);

/** Who survives a merge: a verified entry, then one named like a reference food, then the most used. */
function rank(a: LibraryItem, b: LibraryItem): number {
  return (
    Number(verified(b)) - Number(verified(a)) ||
    hasRef(b) - hasRef(a) ||
    (b.uses ?? 0) - (a.uses ?? 0) ||
    a.name.length - b.name.length
  );
}

/**
 * Entries that name the same food ("Cebolla", "Cebolla (cruda)", "Cebolla, salteada"). Only entries
 * whose calories stay within 15% of the survivor's join the group, so "Puré de papa" never folds
 * into "Papa" and a fried version never folds into the plain one.
 */
export function duplicateGroups(items: Iterable<LibraryItem>): DuplicateGroup[] {
  const byCore = new Map<string, LibraryItem[]>();
  for (const it of items) {
    const core = coreName(it.name);
    if (!core || core.startsWith('item_')) continue;
    const list = byCore.get(core);
    if (list) list.push(it);
    else byCore.set(core, [it]);
  }
  const groups: DuplicateGroup[] = [];
  for (const list of byCore.values()) {
    if (list.length < 2) continue;
    const [primary, ...rest] = [...list].sort(rank);
    const kcal = primary.per100.calories;
    const others = rest.filter((o) => !verified(o) && Math.abs(o.per100.calories - kcal) <= Math.max(15, kcal * 0.15));
    if (others.length) groups.push({ primary, others });
  }
  const weight = (g: DuplicateGroup) => [g.primary, ...g.others].reduce((s, i) => s + (i.uses ?? 0), 0);
  return groups.sort((a, b) => weight(b) - weight(a));
}
