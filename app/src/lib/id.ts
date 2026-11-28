const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** Random id safe for Firestore document ids and field paths. */
export function uid(length = 20): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let out = '';
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return out;
}

/** Current timestamp (kept out of components so render stays pure for the React compiler lint). */
export function stamp(): number {
  return Date.now();
}
