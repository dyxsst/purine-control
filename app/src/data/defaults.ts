import type { HoardBottle, Profile, UserDoc } from '../lib/types';
import { computeLimits } from '../lib/limits';
import { THEME_PRESETS } from '../lib/theme';
import { uid } from '../lib/id';

export const DEFAULT_PROFILE: Profile = {
  name: '',
  sex: 'male',
  age: 35,
  weightKg: 75,
  heightCm: 172,
  activity: 'moderate',
  conditions: [],
  foodNotes: '',
};

const prefersDark = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches;

export function defaultUser(): UserDoc {
  const now = Date.now();
  const preset = prefersDark() ? 'medianoche' : 'esmeralda';
  return {
    profile: { ...DEFAULT_PROFILE },
    limits: computeLimits(DEFAULT_PROFILE),
    settings: {
      theme: { preset, seed: THEME_PRESETS[preset].seed, mode: THEME_PRESETS[preset].mode },
      badges: {},
      savePhotos: true,
    },
    createdAt: now,
    updatedAt: now,
  };
}

export function defaultBottles(): HoardBottle[] {
  const now = Date.now();
  return [
    { id: uid(), kind: 'bottle', name: 'Vaso', emoji: '🥛', ml: 250, uses: 0, createdAt: now, updatedAt: now },
    { id: uid(), kind: 'bottle', name: 'Botella', emoji: '🍶', ml: 500, uses: 0, createdAt: now, updatedAt: now },
    { id: uid(), kind: 'bottle', name: 'Cáliz del dragón', emoji: '🏆', ml: 750, uses: 0, createdAt: now, updatedAt: now },
  ];
}

export const CONDITION_LABELS: Record<Profile['conditions'][number], string> = {
  gout: 'Gota',
  hyperuricemia: 'Ácido úrico alto',
  diabetes: 'Diabetes',
  kidney_disease: 'Enfermedad renal',
  hypertension: 'Presión alta',
  vegetarian: 'Vegetariano',
  vegan: 'Vegano',
};
