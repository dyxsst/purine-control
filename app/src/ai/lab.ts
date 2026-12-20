import type { EncodedImage } from '../lib/media';
import { LAB_SYSTEM } from './prompts';
import { runAI } from './provider';
import { LAB_SCHEMA } from './schemas';

/** 1 mg/dL of uric acid is 59.48 µmol/L (molar mass 168.1 g/mol). */
export const UMOL_PER_MGDL = 59.48;

export interface LabReading {
  /** mg/dL, rounded to one decimal. */
  value: number;
  /** The value and unit as printed, when it had to be converted. */
  converted?: { value: number; unit: 'µmol/L' };
  date?: string;
  note: string;
}

interface RawLab {
  found?: boolean;
  value?: number;
  unit?: string;
  date?: string;
  note?: string;
}

/** Checks the model's answer: plausible value, mg/dL, and a real date that isn't in the future. */
export function parseLab(raw: RawLab | undefined, today: string): LabReading | null {
  const v = Number(raw?.value);
  if (!raw?.found || !(v > 0)) return null;
  const umol = raw.unit === 'umol/L' || (raw.unit !== 'mg/dL' && v >= 30);
  const mg = umol ? v / UMOL_PER_MGDL : v;
  if (!(mg >= 0.5 && mg <= 25)) return null;
  const d = raw.date ?? '';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && d <= today && d >= '1990-01-01' ? d : undefined;
  return { value: Math.round(mg * 10) / 10, converted: umol ? { value: v, unit: 'µmol/L' } : undefined, date, note: (raw.note ?? '').slice(0, 80) };
}

export async function readUricFromPhoto(image: EncodedImage, today: string): Promise<LabReading | null> {
  const raw = await runAI<RawLab>({
    tier: 'main',
    system: LAB_SYSTEM,
    parts: [{ text: `Hoy es ${today}.` }, { inline: { mimeType: image.mimeType, data: image.base64 } }],
    schema: LAB_SCHEMA,
  });
  return parseLab(raw, today);
}
