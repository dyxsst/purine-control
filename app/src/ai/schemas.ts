// JSON Schemas sent as `responseJsonSchema`. Every field is required and "no value" is an
// empty string, which keeps the schema inside the subset Gemini enforces reliably.

const num = (description: string) => ({ type: 'number', description });
const str = (description: string) => ({ type: 'string', description });

export const PER100_SCHEMA = {
  type: 'object',
  description: 'Values per 100 g of the food as eaten.',
  properties: {
    calories: num('kcal per 100 g'),
    purines: num('mg of total purines per 100 g'),
    protein: num('g per 100 g'),
    carbs: num('g per 100 g'),
    fat: num('g per 100 g'),
    fiber: num('g per 100 g'),
    sodium: num('mg per 100 g'),
    sugar: num('g per 100 g'),
  },
  required: ['calories', 'purines', 'protein', 'carbs', 'fat', 'fiber', 'sodium', 'sugar'],
};

const INGREDIENT_PROPS = {
  name: str('Generic ingredient name in Spanish, singular, e.g. "Pechuga de pollo".'),
  pantryKey: str('Exact key from the PANTRY list when it is the same food; otherwise "".'),
  referenceId: str('Exact id from the REFERENCE list when it is the same food and form; otherwise "".'),
  quantity: num('Amount in the unit below.'),
  unit: str('Spanish unit: g, ml, taza, cucharada, cucharadita, unidad, rebanada, porción, lata, vaso, botella.'),
  grams: num('Edible weight in grams as eaten.'),
  fromLabel: { type: 'boolean', description: 'True only if per100g was read from a nutrition label in the images.' },
  confidence: { type: 'string', enum: ['alta', 'media', 'baja'] },
  per100g: PER100_SCHEMA,
  group: {
    type: 'string',
    enum: ['organ', 'red_meat', 'seafood', 'poultry', 'alcohol', 'sugary', 'plants', 'grains', 'eggs', 'dairy', 'protective', 'other'],
    description: 'Gout impact group of this ingredient; see the rules.',
  },
  abv: num('Alcohol by volume in % for alcoholic drinks (beer about 5, wine 12, spirits 40); 0 for everything else.'),
};

const INGREDIENT_REQUIRED = Object.keys(INGREDIENT_PROPS);

export const INGREDIENT_SCHEMA = { type: 'object', properties: INGREDIENT_PROPS, required: INGREDIENT_REQUIRED };

export const MEAL_SCHEMA = {
  type: 'object',
  properties: {
    mealName: str('Short Spanish name for the whole meal, max 40 characters, no emojis.'),
    note: str('Short Spanish note about an important assumption, or "".'),
    ingredients: { type: 'array', items: INGREDIENT_SCHEMA },
  },
  required: ['mealName', 'note', 'ingredients'],
};

/** Several pending meals in one request; each entry carries back the id it was given. */
export const MEALS_SCHEMA = {
  type: 'object',
  properties: {
    meals: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: str('The meal id exactly as given, e.g. "m1".'),
          ...MEAL_SCHEMA.properties,
        },
        required: ['id', ...MEAL_SCHEMA.required],
      },
    },
  },
  required: ['meals'],
};

export const AMEND_SCHEMA = {
  type: 'object',
  properties: {
    mealName: str('Updated Spanish meal name, or "" to keep the current one.'),
    note: str('Short Spanish note, or "".'),
    ops: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          op: { type: 'string', enum: ['keep', 'update', 'remove', 'add'] },
          index: { type: 'integer', description: 'Index of the existing ingredient; -1 for add.' },
          ...INGREDIENT_PROPS,
        },
        required: ['op', 'index', ...INGREDIENT_REQUIRED],
      },
    },
  },
  required: ['mealName', 'note', 'ops'],
};

export const ORACLE_SCHEMA = {
  type: 'object',
  properties: {
    options: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: ['familiar', 'giro', 'aventura'] },
          name: str('Spanish dish name, max 40 characters.'),
          pitch: str('One or two playful Spanish sentences selling the dish.'),
          steps: { type: 'array', items: { type: 'string' }, description: '3 to 5 short Spanish cooking steps.' },
          ingredients: { type: 'array', items: INGREDIENT_SCHEMA },
        },
        required: ['kind', 'name', 'pitch', 'steps', 'ingredients'],
      },
    },
  },
  required: ['options'],
};

export const REPORT_SCHEMA = {
  type: 'object',
  properties: {
    title: str('Playful Spanish title, max 48 characters.'),
    summary: str('Two or three Spanish sentences in Ember the dragon voice.'),
    wins: { type: 'array', items: { type: 'string' }, description: 'Up to 3 short Spanish wins.' },
    watch: { type: 'array', items: { type: 'string' }, description: 'Up to 3 short Spanish things to watch.' },
    tip: str('One concrete Spanish tip for next week.'),
  },
  required: ['title', 'summary', 'wins', 'watch', 'tip'],
};

export const PURINE_ESTIMATE_SCHEMA = {
  type: 'object',
  properties: {
    purinesPer100g: num('Best estimate of total purines in mg per 100 g.'),
    referenceId: str('Matching REFERENCE id if the product is essentially that food, otherwise "".'),
    confidence: { type: 'string', enum: ['alta', 'media', 'baja'] },
    note: str('Very short Spanish note on the basis of the estimate.'),
  },
  required: ['purinesPer100g', 'referenceId', 'confidence', 'note'],
};

/** A uric acid result read from a photo of a lab report. */
export const LAB_SCHEMA = {
  type: 'object',
  properties: {
    found: { type: 'boolean', description: 'True only if the image shows a blood (serum or plasma) uric acid result.' },
    value: num('The uric acid result exactly as printed, or 0.'),
    unit: { type: 'string', enum: ['mg/dL', 'umol/L', 'unknown'] },
    date: str('Date the sample was taken, or else the report date, as YYYY-MM-DD; "" if none is visible.'),
    note: str('Very short Spanish note, e.g. the lab name, or "".'),
  },
  required: ['found', 'value', 'unit', 'date', 'note'],
};
