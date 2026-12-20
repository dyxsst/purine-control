import { describe, expect, it } from 'vitest';
import { parseLab } from './lab';

describe('parseLab (uric acid from a lab photo)', () => {
  const today = '2026-12-20';
  it('keeps mg/dL as printed', () => {
    expect(parseLab({ found: true, value: 6.4, unit: 'mg/dL', date: '2026-12-12', note: 'Lab' }, today)).toEqual({ value: 6.4, converted: undefined, date: '2026-12-12', note: 'Lab' });
  });
  it('converts µmol/L, also when the unit is missing but the number is large', () => {
    expect(parseLab({ found: true, value: 404, unit: 'umol/L', date: '' }, today)).toMatchObject({ value: 6.8, converted: { value: 404, unit: 'µmol/L' } });
    expect(parseLab({ found: true, value: 380, unit: 'unknown', date: '' }, today)?.value).toBe(6.4);
  });
  it('drops future or malformed dates', () => {
    expect(parseLab({ found: true, value: 7, unit: 'mg/dL', date: '2027-01-05' }, today)?.date).toBeUndefined();
    expect(parseLab({ found: true, value: 7, unit: 'mg/dL', date: '12/12/2026' }, today)?.date).toBeUndefined();
  });
  it('returns null when nothing usable was found', () => {
    expect(parseLab({ found: false, value: 0, unit: 'unknown', date: '' }, today)).toBeNull();
    expect(parseLab({ found: true, value: 70, unit: 'mg/dL', date: '' }, today)).toBeNull();
    expect(parseLab(undefined, today)).toBeNull();
  });
});
