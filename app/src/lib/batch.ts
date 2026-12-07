/**
 * Groups items so one AI request carries at most `maxMeals` meals and `maxMedia` photos or
 * recordings, keeping the order. A single item over the media limit still gets its own group.
 */
export function chunkPending<T extends { media: number }>(items: T[], maxMeals = 5, maxMedia = 8): T[][] {
  const out: T[][] = [];
  let cur: T[] = [];
  let media = 0;
  for (const it of items) {
    if (cur.length && (cur.length >= maxMeals || media + it.media > maxMedia)) {
      out.push(cur);
      cur = [];
      media = 0;
    }
    cur.push(it);
    media += it.media;
  }
  if (cur.length) out.push(cur);
  return out;
}
