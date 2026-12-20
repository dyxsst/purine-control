// Domain model for Purine Control v2.
// Storage layout (Firestore and the local demo store share it):
//   users/{uid}                 -> UserDoc
//   users/{uid}/days/{date}     -> Day (one "page" of the diary per local date)
//   users/{uid}/library/{key}   -> LibraryItem (the pantry: per-100 g values)
//   users/{uid}/hoard/{id}      -> HoardItem (saved meals and bottles)
//   users/{uid}/health/{id}     -> HealthEntry (uric acid labs, flare-ups)
//   users/{uid}/reports/{week}  -> WeeklyReport

export const NUTRIENT_KEYS = ['calories', 'purines', 'protein', 'carbs', 'fat', 'fiber', 'sodium', 'sugar'] as const;
export type NutrientKey = (typeof NUTRIENT_KEYS)[number];
export type Nutrients = Record<NutrientKey, number>;

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

/** Where an ingredient's per-100 g values came from. */
export type ValueSource =
  | 'library' // reused from the pantry (consistency rule)
  | 'reference' // purines from the published reference table
  | 'ai' // estimated by Gemini
  | 'label' // read from a nutrition label photo
  | 'barcode' // Open Food Facts
  | 'manual' // typed or corrected by the keeper
  | 'import'; // came from v1

export type Confidence = 'alta' | 'media' | 'baja';

/** Which way a food pushes gout risk; see data/impact.ts for the evidence. */
export type ImpactGroup = 'organ' | 'red_meat' | 'seafood' | 'poultry' | 'alcohol' | 'sugary' | 'plants' | 'grains' | 'eggs' | 'dairy' | 'protective' | 'other';

export interface Ingredient {
  id: string;
  name: string;
  key: string;
  quantity: number;
  unit: string;
  grams: number;
  per100: Nutrients;
  nutrients: Nutrients;
  source: ValueSource;
  purineSource?: string;
  confidence?: Confidence;
  /** Grams per one unit, kept so the weight can be rebuilt after the quantity passes through 0. */
  perUnit?: number;
  group?: ImpactGroup;
  /** Alcohol by volume (%), for alcoholic drinks. */
  abv?: number;
}

export type MealMethod = 'ai' | 'ai-photo' | 'ai-voice' | 'hoard' | 'history' | 'copy' | 'manual' | 'oracle' | 'barcode' | 'import';

export interface Meal {
  id: string;
  type: MealType;
  name: string;
  description?: string;
  ingredients: Ingredient[];
  totals: Nutrients;
  method: MealMethod;
  /** Small JPEG data URLs kept as a visual memory (max 3, ~15 KB each). */
  photos?: string[];
  /** 'pending' = saved offline / AI unavailable, waiting for analysis. */
  status?: 'ok' | 'pending';
  /** Imported v1 meal logged before the Dec 2, 2025 gram-weight fix. */
  legacy?: boolean;
  note?: string;
  createdAt: number;
  updatedAt: number;
}

export interface Day {
  date: string; // YYYY-MM-DD (local)
  meals: Record<string, Meal>;
  waterMl: number;
  /** Library keys used by any meal that day; lets us find meals to update when a pantry value changes. */
  keys: string[];
  updatedAt: number;
}

export interface LibraryItem {
  key: string;
  name: string;
  aliases: string[];
  per100: Nutrients;
  source: ValueSource;
  purineSource?: string;
  barcode?: string;
  /** Verified by the keeper: AI and labels never overwrite it. */
  locked?: boolean;
  /** Learned portion weights, e.g. { unidad: 50, taza: 158 }. */
  portions?: Record<string, number>;
  group?: ImpactGroup;
  /** Alcohol by volume (%), for alcoholic drinks. */
  abv?: number;
  uses: number;
  lastUsed: number;
  updatedAt: number;
}

export interface HoardMeal {
  id: string;
  kind: 'meal';
  name: string;
  emoji?: string;
  type?: MealType;
  ingredients: Ingredient[];
  totals: Nutrients;
  uses: number;
  createdAt: number;
  updatedAt: number;
}

export interface HoardBottle {
  id: string;
  kind: 'bottle';
  name: string;
  emoji?: string;
  ml: number;
  uses: number;
  createdAt: number;
  updatedAt: number;
}

export type HoardItem = HoardMeal | HoardBottle;

export interface HealthEntry {
  id: string;
  date: string;
  kind: 'uric' | 'flare';
  /** Serum uric acid in mg/dL (kind = 'uric'). */
  value?: number;
  /** 1–10 (kind = 'flare'). */
  severity?: number;
  location?: string;
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

export interface WeeklyStats {
  daysLogged: number;
  meals: number;
  avg: Nutrients;
  avgWater: number;
  purineDaysOver: number;
  purineDaysWarn: number;
  waterDaysMet: number;
  topPurineSources: { name: string; mg: number }[];
  flares: number;
  uric?: number;
  /** Purines by impact level (daily average) and the week's alcohol and sugary drinks. */
  impact?: {
    high: number;
    medium: number;
    low: number;
    drinks: number;
    drinkDays: number;
    sugary: number;
    sugaryDays: number;
  };
}

export interface WeeklyReport {
  id: string; // ISO week, e.g. 2026-W48
  start: string;
  end: string;
  stats: WeeklyStats;
  title: string;
  summary: string;
  wins: string[];
  watch: string[];
  tip: string;
  createdAt: number;
}

export type Sex = 'male' | 'female' | 'other';
export type Activity = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type Condition = 'gout' | 'hyperuricemia' | 'diabetes' | 'kidney_disease' | 'hypertension' | 'vegetarian' | 'vegan';

export interface Profile {
  name: string;
  sex: Sex;
  age: number;
  weightKg: number;
  heightCm: number;
  activity: Activity;
  conditions: Condition[];
  /** Free text for the Oracle: likes, dislikes, allergies to avoid. */
  foodNotes: string;
}

export interface Limits {
  calories: { warn: number; max: number };
  purines: { warn: number; max: number };
  protein: { target: number };
  carbs: { target: number };
  fat: { target: number };
  fiber: { target: number };
  sodium: { max: number };
  sugar: { max: number };
  water: { target: number };
  uricTarget: number;
  /** Standard drinks of alcohol a day (missing in accounts created before December 2026). */
  drinks?: { warn: number; max: number };
  /** 355 ml servings of sugar-sweetened drinks and juices a day. */
  sugaryDrinks?: { warn: number; max: number };
}

export type ThemePreset = 'esmeralda' | 'medianoche' | 'cristal' | 'custom';
export type ThemeMode = 'light' | 'dark' | 'contrast';

export interface Settings {
  theme: { preset: ThemePreset; seed: string; mode: ThemeMode };
  /** Earned badges: id -> timestamp. */
  badges: Record<string, number>;
  savePhotos: boolean;
  /** Optional model overrides, in case Google renames them before the app is rebuilt. */
  ai?: { model?: string; liteModel?: string };
  importedV1?: { at: number; counts: Record<string, number>; wiped?: boolean };
  onboarded?: boolean;
}

export interface UserDoc {
  profile: Profile;
  limits: Limits;
  settings: Settings;
  createdAt: number;
  updatedAt: number;
}
