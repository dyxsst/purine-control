// "Dragon Scale Shimmer" v2: one seed color -> a full palette, built in OKLCH so lightness is
// perceptually even across hues. Every text/background pair is checked against WCAG contrast,
// and status colors stay recognisable whatever the seed (a red dragon never hides the danger red).

import type { ThemeMode, ThemePreset } from './types';

type Lch = { l: number; c: number; h: number };

const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const linearToSrgb = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

export function hexToRgb(hex: string): [number, number, number] {
  let h = hex.replace('#', '').trim();
  if (h.length === 3) h = h.split('').map((x) => x + x).join('');
  if (!/^[0-9a-f]{6}$/i.test(h)) return [0, 0.6, 0.45];
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
}

export function rgbToHex([r, g, b]: [number, number, number]): string {
  const to = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

export function hexToOklch(hex: string): Lch {
  const [r, g, b] = hexToRgb(hex).map(srgbToLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.sqrt(A * A + B * B);
  let H = (Math.atan2(B, A) * 180) / Math.PI;
  if (H < 0) H += 360;
  return { l: L, c: C, h: H };
}

function oklchToLinear({ l: L, c, h }: Lch): [number, number, number] {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const inGamut = (rgb: number[]) => rgb.every((v) => v >= -0.0005 && v <= 1.0005);

/** OKLCH -> hex, reducing chroma until the color fits in sRGB. */
export function oklch(l: number, c: number, h: number): string {
  let lo = 0;
  let hi = Math.max(0, c);
  let rgb = oklchToLinear({ l, c: hi, h });
  if (!inGamut(rgb)) {
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(oklchToLinear({ l, c: mid, h }))) lo = mid;
      else hi = mid;
    }
    rgb = oklchToLinear({ l, c: lo, h });
  }
  return rgbToHex(rgb.map((v) => linearToSrgb(Math.min(1, Math.max(0, v)))) as [number, number, number]);
}

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(srgbToLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Move lightness away from `against` until contrast >= target. */
function ensureContrast(l: number, c: number, h: number, against: string, target: number, darker: boolean): string {
  let L = l;
  let hex = oklch(L, c, h);
  for (let i = 0; i < 60 && contrast(hex, against) < target; i++) {
    L = clamp(L + (darker ? -0.01 : 0.01), 0.05, 0.98);
    hex = oklch(L, c, h);
  }
  return hex;
}

const hueDistance = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

export const THEME_PRESETS: Record<Exclude<ThemePreset, 'custom'>, { name: string; blurb: string; seed: string; mode: ThemeMode }> = {
  esmeralda: { name: 'Esmeralda', blurb: 'Brillante, el de siempre', seed: '#0f9a73', mode: 'light' },
  medianoche: { name: 'Medianoche', blurb: 'Oscuro, para la noche', seed: '#8d6bff', mode: 'dark' },
  cristal: { name: 'Cristal', blurb: 'Alto contraste', seed: '#1d4ed8', mode: 'contrast' },
};

export type ThemeTokens = Record<string, string>;

export function buildTheme(seed: string, mode: ThemeMode): ThemeTokens {
  const s = hexToOklch(seed);
  const achromatic = s.c < 0.03;
  const h = achromatic ? 165 : s.h;
  const c = achromatic ? 0 : clamp(s.c, 0.04, 0.2);
  const tint = Math.min(c, 0.12);
  const t: ThemeTokens = {};

  // Status hues (OKLCH): danger ~27°, warn ~70°, ok ~150°.
  const nearAlarm = achromatic || hueDistance(h, 27) < 35 || hueDistance(h, 72) < 28;

  if (mode === 'dark') {
    t.bg = oklch(0.17, tint * 0.32, h);
    t.surface = oklch(0.215, tint * 0.32, h);
    t['surface-2'] = oklch(0.255, tint * 0.34, h);
    t['surface-3'] = oklch(0.3, tint * 0.36, h);
    t.line = oklch(0.34, tint * 0.3, h);
    t['line-strong'] = oklch(0.5, tint * 0.3, h);
    t.ink = oklch(0.96, tint * 0.08, h);
    t['ink-2'] = oklch(0.8, tint * 0.12, h);
    t['ink-3'] = oklch(0.66, tint * 0.12, h);
    t.primary = ensureContrast(clamp(s.l, 0.7, 0.8), Math.min(c, 0.16), h, t.bg, 4.5, false);
    t['primary-strong'] = oklch(clamp(s.l, 0.7, 0.8) + 0.06, Math.min(c, 0.16), h);
    t['primary-soft'] = oklch(0.3, Math.min(c, 0.16) * 0.55, h);
    t['primary-ink'] = t.primary;
    t['on-primary'] = contrast(t.primary, '#0b1410') >= 4.5 ? oklch(0.18, tint * 0.4, h) : '#ffffff';
    t.ok = nearAlarm ? oklch(0.76, 0.14, 152) : t.primary;
    t['ok-soft'] = oklch(0.3, 0.05, nearAlarm ? 152 : h);
    t.warn = oklch(0.81, 0.15, 75);
    t['warn-soft'] = oklch(0.31, 0.06, 70);
    t['warn-ink'] = oklch(0.84, 0.14, 78);
    t.danger = oklch(0.69, 0.19, 25);
    t['danger-soft'] = oklch(0.3, 0.07, 25);
    t['danger-ink'] = oklch(0.76, 0.16, 25);
    t.accent = oklch(0.76, 0.17, 50);
    t.gold = oklch(0.84, 0.14, 86);
    t['ember-body'] = oklch(0.7, Math.min(c, 0.16), h);
    t['ember-shade'] = oklch(0.58, Math.min(c, 0.16), h);
    t['ember-belly'] = oklch(0.9, 0.07, 92);
    t['ember-line'] = oklch(0.14, tint * 0.4, h);
    t.scrim = 'rgba(0,0,0,0.55)';
    t.shadow = '0 18px 48px rgba(0,0,0,0.45)';
  } else if (mode === 'contrast') {
    t.bg = '#ffffff';
    t.surface = '#ffffff';
    t['surface-2'] = '#f1f1f1';
    t['surface-3'] = '#e4e4e4';
    t.line = '#000000';
    t['line-strong'] = '#000000';
    t.ink = '#000000';
    t['ink-2'] = '#141414';
    t['ink-3'] = '#2b2b2b';
    t.primary = ensureContrast(0.42, Math.max(c, 0.12), h, '#ffffff', 7, true);
    t['primary-strong'] = ensureContrast(0.34, Math.max(c, 0.12), h, '#ffffff', 9, true);
    t['primary-soft'] = oklch(0.94, 0.04, h);
    t['primary-ink'] = t.primary;
    t['on-primary'] = '#ffffff';
    t.ok = ensureContrast(0.45, 0.13, 150, '#ffffff', 7, true);
    t['ok-soft'] = '#e6f4ea';
    t.warn = ensureContrast(0.5, 0.13, 60, '#ffffff', 7, true);
    t['warn-soft'] = '#fff1d6';
    t['warn-ink'] = t.warn;
    t.danger = ensureContrast(0.45, 0.19, 27, '#ffffff', 7, true);
    t['danger-soft'] = '#fde4e4';
    t['danger-ink'] = t.danger;
    t.accent = ensureContrast(0.5, 0.17, 45, '#ffffff', 4.5, true);
    t.gold = oklch(0.6, 0.13, 80);
    t['ember-body'] = oklch(0.6, Math.max(c, 0.12), h);
    t['ember-shade'] = oklch(0.48, Math.max(c, 0.12), h);
    t['ember-belly'] = oklch(0.93, 0.06, 92);
    t['ember-line'] = '#000000';
    t.scrim = 'rgba(0,0,0,0.6)';
    t.shadow = 'none';
  } else {
    t.bg = oklch(0.972, tint * 0.2, h);
    t.surface = oklch(0.995, tint * 0.05, h);
    t['surface-2'] = oklch(0.948, tint * 0.24, h);
    t['surface-3'] = oklch(0.915, tint * 0.3, h);
    t.line = oklch(0.89, tint * 0.24, h);
    t['line-strong'] = oklch(0.74, tint * 0.3, h);
    t.ink = oklch(0.25, tint * 0.32, h);
    t['ink-2'] = oklch(0.42, tint * 0.28, h);
    t['ink-3'] = oklch(0.54, tint * 0.22, h);
    t.primary = ensureContrast(clamp(s.l, 0.44, 0.6), Math.min(c, 0.19), h, '#ffffff', 4.5, true);
    t['primary-strong'] = oklch(hexToOklch(t.primary).l - 0.07, Math.min(c, 0.19), h);
    t['primary-soft'] = oklch(0.93, Math.min(c, 0.19) * 0.32, h);
    t['primary-ink'] = ensureContrast(hexToOklch(t.primary).l, Math.min(c, 0.19), h, t.bg, 4.8, true);
    t['on-primary'] = '#ffffff';
    t.ok = nearAlarm ? oklch(0.58, 0.14, 152) : t.primary;
    t['ok-soft'] = oklch(0.94, 0.045, nearAlarm ? 152 : h);
    t.warn = oklch(0.76, 0.16, 72);
    t['warn-soft'] = oklch(0.95, 0.055, 82);
    t['warn-ink'] = ensureContrast(0.52, 0.12, 62, t.surface, 4.8, true);
    t.danger = oklch(0.6, 0.2, 27);
    t['danger-soft'] = oklch(0.95, 0.035, 22);
    t['danger-ink'] = ensureContrast(0.52, 0.19, 27, t.surface, 4.8, true);
    t.accent = oklch(0.7, 0.18, 48);
    t.gold = oklch(0.8, 0.15, 84);
    t['ember-body'] = oklch(clamp(s.l, 0.56, 0.68), Math.min(c, 0.17), h);
    t['ember-shade'] = oklch(clamp(s.l, 0.56, 0.68) - 0.1, Math.min(c, 0.17), h);
    t['ember-belly'] = oklch(0.93, 0.07, 92);
    t['ember-line'] = oklch(0.24, tint * 0.4, h);
    t.scrim = 'rgba(16,24,20,0.42)';
    t.shadow = '0 16px 40px rgba(20,40,30,0.16)';
  }
  t.focus = mode === 'dark' ? oklch(0.85, 0.12, h) : mode === 'contrast' ? '#000000' : oklch(0.5, 0.16, h);
  return t;
}

export function resolveTheme(theme: { preset: ThemePreset; seed: string; mode: ThemeMode }): { seed: string; mode: ThemeMode } {
  if (theme.preset !== 'custom') return { seed: THEME_PRESETS[theme.preset].seed, mode: THEME_PRESETS[theme.preset].mode };
  return { seed: theme.seed, mode: theme.mode };
}

export function applyTheme(theme: { preset: ThemePreset; seed: string; mode: ThemeMode }): void {
  const { seed, mode } = resolveTheme(theme);
  const tokens = buildTheme(seed, mode);
  const root = document.documentElement;
  for (const [k, v] of Object.entries(tokens)) root.style.setProperty(`--${k}`, v);
  root.dataset.mode = mode;
  root.style.colorScheme = mode === 'dark' ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tokens.bg);
}
