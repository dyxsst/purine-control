// Canonical keys for pantry lookups.
// v1 stripped every non a–z character, so "té" became "t" and "piña" became "pia".
// v2 folds accents first, drops filler words and reduces Spanish plurals to a shared stem,
// so "Frijoles", "frijol" and "FRIJÓL" all land on the same key.

const STOP_WORDS = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'un', 'una', 'unos', 'unas', 'al']);

function stem(word: string): string {
  let w = word;
  if (w.length <= 3) return w;
  if (w.endsWith('ces')) w = `${w.slice(0, -3)}c`; // nueces -> nuec (matches nuez -> nuec)
  else if (w.endsWith('ies')) w = w.slice(0, -2); // ajies -> aji
  else if (w.endsWith('s')) w = w.slice(0, -1); // huevos -> huevo, frijoles -> frijole
  if (w.length > 3 && w.endsWith('e') && !/[aeiou]e$/.test(w)) w = w.slice(0, -1); // frijole -> frijol, tomate -> tomat
  if (w.endsWith('z')) w = `${w.slice(0, -1)}c`; // nuez -> nuec, arroz -> arroc
  return w;
}

export function foldText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeKey(input: string): string {
  const words = foldText(input || '')
    .split(' ')
    .filter((w) => w && !STOP_WORDS.has(w))
    .map(stem);
  const key = words.join('_').slice(0, 80);
  if (key) return key;
  // Names made only of symbols or non-Latin script still need a stable key.
  let h = 0;
  for (const ch of input || '?') h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `item_${h.toString(36)}`;
}

/** Loose search match used by autocomplete and the pantry search box. */
export function matchesQuery(text: string, query: string): boolean {
  const q = foldText(query);
  if (!q) return true;
  const t = foldText(text);
  return q.split(' ').every((part) => t.includes(part));
}
