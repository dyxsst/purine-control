import { describe, expect, it } from 'vitest';
import { buildTheme, contrast, hexToOklch, oklch } from './theme';
import type { ThemeMode } from './types';

const SEEDS = ['#0f9a73', '#8d6bff', '#1d4ed8', '#e53935', '#ffd400', '#66bb6a', '#7b2cbf', '#000000', '#ffffff', '#ff7a00'];
const MODES: ThemeMode[] = ['light', 'dark', 'contrast'];

describe('theme engine', () => {
  it('round-trips colors through OKLCH', () => {
    for (const hex of ['#0f9a73', '#8d6bff', '#ff7a00']) {
      const c = hexToOklch(hex);
      expect(oklch(c.l, c.c, c.h)).toBe(hex);
    }
  });

  for (const seed of SEEDS) {
    for (const mode of MODES) {
      it(`${seed} ${mode}: text stays readable`, () => {
        const t = buildTheme(seed, mode);
        const min = mode === 'contrast' ? 7 : 4.5;
        expect(contrast(t.ink, t.bg)).toBeGreaterThanOrEqual(min);
        expect(contrast(t.ink, t.surface)).toBeGreaterThanOrEqual(min);
        expect(contrast(t['ink-2'], t.surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(t['on-primary'], t.primary)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(t['primary-ink'], t.bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(t['warn-ink'], t.surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(t['danger-ink'], t.surface)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it('a red dragon does not hide the "ok" state inside the danger red', () => {
    const t = buildTheme('#e53935', 'light');
    expect(t.ok).not.toBe(t.primary);
    expect(hexToOklch(t.ok).h).toBeGreaterThan(120);
  });
});
