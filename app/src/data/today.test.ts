import { describe, expect, it } from 'vitest';
import { dayToShow, FRESH_START_MS } from './today';

const base = { selected: '2026-12-21', known: '2026-12-21', today: '2026-12-22', awayMs: 0, held: false };

describe('which day the diary shows', () => {
  it('moves to the new day when it was on "today"', () => {
    expect(dayToShow(base)).toEqual({ day: '2026-12-22', known: '2026-12-22' });
  });

  it('leaves a day the keeper chose, unless the app was away for an hour', () => {
    const past = { ...base, selected: '2026-12-10' };
    expect(dayToShow(past).day).toBe('2026-12-10');
    expect(dayToShow({ ...past, awayMs: FRESH_START_MS }).day).toBe('2026-12-22');
  });

  it('opens on today after an hour away on the same date too', () => {
    const sameDate = { ...base, known: '2026-12-22', selected: '2026-12-15' };
    expect(dayToShow({ ...sameDate, awayMs: 10 * 60_000 }).day).toBe('2026-12-15');
    expect(dayToShow({ ...sameDate, awayMs: FRESH_START_MS }).day).toBe('2026-12-22');
  });

  it('never changes the day under an open sheet or a half-written meal, and catches up later', () => {
    const held = dayToShow({ ...base, held: true, awayMs: 9 * FRESH_START_MS });
    expect(held).toEqual({ day: '2026-12-21', known: '2026-12-21' });
    expect(dayToShow({ ...base, known: held.known }).day).toBe('2026-12-22');
  });
});
