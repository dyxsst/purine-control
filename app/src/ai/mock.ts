// DEV ONLY: canned Gemini answers so the AI flows can be exercised without a network.
// Enabled with localStorage['pc.mockAI'] = '1' while running `npm run dev`. Never bundled in production.
import { AIError, type AIErrorKind, type AIRequest } from './provider';
import { AMEND_SCHEMA, LAB_SCHEMA, MEALS_SCHEMA, MEAL_SCHEMA, ORACLE_SCHEMA, PURINE_ESTIMATE_SCHEMA, REPORT_SCHEMA } from './schemas';
import { classifyByName } from '../data/impact';
import { matchReference } from './resolve';

const p = (calories: number, purines: number, protein: number, carbs: number, fat: number, fiber: number, sodium: number, sugar: number) => ({
  calories,
  purines,
  protein,
  carbs,
  fat,
  fiber,
  sodium,
  sugar,
});

const ing = (name: string, quantity: number, unit: string, grams: number, per100g: ReturnType<typeof p>, referenceId = '', pantryKey = '') => ({
  name,
  pantryKey,
  referenceId,
  quantity,
  unit,
  grams,
  fromLabel: false,
  confidence: 'media',
  per100g,
  group: classifyByName(name),
  abv: /cerveza/i.test(name) ? 5 : 0,
});

export async function mockAI<T>(req: AIRequest): Promise<T> {
  // localStorage['pc.mockFail'] = 'timeout' | 'busy' | 'quota' makes requests started while it is
  // set fail after the delay; localStorage['pc.mockDelay'] = ms simulates a slow model.
  const fail = localStorage.getItem('pc.mockFail') as AIErrorKind | null;
  await new Promise((r) => setTimeout(r, Number(localStorage.getItem('pc.mockDelay')) || 600));
  if (fail) throw new AIError(fail, fail === 'timeout' ? 'La IA tardó demasiado en responder.' : fail === 'quota' ? 'Se acabó la cuota de la IA por hoy.' : 'La IA está saturada.');
  const text = req.parts.map((x) => ('text' in x ? x.text : '')).join(' ');
  if (req.schema === MEAL_SCHEMA) {
    const said = /Texto del guardián: """([^"]*)"""/.exec(text)?.[1] ?? '';
    return {
      mealName: said ? said.charAt(0).toUpperCase() + said.slice(1, 40) : 'Arroz con pollo',
      note: 'Asumí 1 taza de arroz.',
      ingredients: [
        ing('Arroz blanco cocido', 1, 'taza', 158, p(130, 9, 2.7, 28.2, 0.3, 0.4, 1, 0.1), 'arroz_blanco_cocido'),
        ing('Pechuga de pollo', 120, 'g', 120, p(165, 141, 31, 0, 3.6, 0, 74, 0), 'pollo_pechuga'),
        ing('Aguacate', 0.5, 'unidad', 75, p(160, 18, 2, 8.5, 14.7, 6.7, 7, 0.7), 'aguacate'),
      ],
    } as T;
  }
  if (req.schema === MEALS_SCHEMA) {
    // One canned drink or plate per "MEAL mN" block.
    const blocks = [...text.matchAll(/MEAL (m\d+)[^\n]*\n(?:Texto del guardián: """([^"]*)""")?/g)];
    return {
      meals: blocks.map(([, id, said = '']) => ({
        id,
        mealName: said ? said.charAt(0).toUpperCase() + said.slice(1, 40) : 'Comida pendiente',
        note: '',
        ingredients: /cerveza|coca|refresco|jugo/i.test(said)
          ? [ing(said.slice(0, 30) || 'Bebida', 355, 'ml', 355, p(43, 6, 0.5, 3.6, 0, 0, 4, 0))]
          : [ing('Arroz blanco cocido', 1, 'taza', 158, p(130, 9, 2.7, 28.2, 0.3, 0.4, 1, 0.1), 'arroz_blanco_cocido'), ing('Pechuga de pollo', 120, 'g', 120, p(165, 141, 31, 0, 3.6, 0, 74, 0), 'pollo_pechuga')],
      })),
    } as T;
  }
  if (req.schema === AMEND_SCHEMA) {
    const n = (text.match(/^\d+ \|/gm) ?? []).length;
    return {
      mealName: '',
      note: 'Dupliqué la primera porción.',
      ops: Array.from({ length: n }, (_, i) => ({ ...ing('x', i === 0 ? 2 : 1, 'unidad', 0, p(0, 0, 0, 0, 0, 0, 0, 0)), op: i === 0 ? 'update' : 'keep', index: i, name: '' })),
    } as T;
  }
  if (req.schema === ORACLE_SCHEMA) {
    return {
      options: [
        {
          kind: 'familiar',
          name: 'Huevos revueltos con tortilla',
          pitch: 'Tu clásico de siempre, suave en purinas y con un toque de queso.',
          steps: ['Bate los huevos con sal.', 'Revuélvelos a fuego bajo.', 'Sirve con la tortilla caliente.'],
          ingredients: [ing('Huevo de gallina', 2, 'unidad', 100, p(143, 0, 12.6, 0.7, 9.5, 0, 142, 0.4), 'huevo'), ing('Tortilla de maíz frita', 1, 'unidad', 70, p(262, 14, 5.2, 33, 12, 3.5, 310, 0.6))],
        },
        {
          kind: 'giro',
          name: 'Tofu salteado con vegetales',
          pitch: 'Lo mismo de siempre pero a la plancha y con jengibre: más proteína, casi nada de purinas.',
          steps: ['Corta el tofu en cubos.', 'Saltéalo con ajo y jengibre.', 'Agrega vegetales y salsa de soya.'],
          ingredients: [ing('Tofu firme', 150, 'g', 150, p(144, 31, 15.8, 2.8, 8.7, 2.3, 14, 0.6), 'tofu_firme'), ing('Zanahoria', 80, 'g', 80, p(41, 2, 0.9, 9.6, 0.2, 2.8, 69, 4.7), 'zanahoria')],
        },
        {
          kind: 'aventura',
          name: 'Bowl de yogur con mango y avena',
          pitch: 'Fresco, tropical y con la cuenta de purinas en casi cero.',
          steps: ['Sirve el yogur.', 'Agrega mango picado y avena.', 'Termina con miel.'],
          ingredients: [ing('Yogur', 200, 'g', 200, p(61, 5, 3.5, 4.7, 3.3, 0, 46, 4.7), 'yogur'), ing('Mango', 100, 'g', 100, p(60, 4, 0.8, 15, 0.4, 1.6, 1, 13.7))],
        },
      ],
    } as T;
  }
  if (req.schema === REPORT_SCHEMA) {
    return {
      title: 'Una semana casi de fuego lento',
      summary: 'Anotaste casi todos los días y tu promedio de purinas quedó cerca del límite. El camarón del martes me dio calor, pero el resto de la semana fue tranquila.',
      wins: ['Anotaste 5 de 7 días.', 'Desayunos bajos en purinas toda la semana.'],
      watch: ['Un día pasado del máximo por mariscos.', 'Agua por debajo de la meta.'],
      tip: 'Si se antoja camarón, que sea media porción y acompáñalo con agua extra ese día.',
    } as T;
  }
  if (req.schema === PURINE_ESTIMATE_SCHEMA) {
    // Like the real model: pick a reference food when the product names one.
    const text = req.parts.map((x) => ('text' in x ? x.text : '')).join(' ');
    const ref = matchReference(/Producto: (.*)/.exec(text)?.[1] ?? '');
    if (ref) return { purinesPer100g: ref.mg, referenceId: ref.id, confidence: 'alta', note: `Coincide con ${ref.name} de la tabla de referencia.` } as T;
    return { purinesPer100g: 12, referenceId: '', confidence: 'baja', note: 'Estimado por tipo de producto.' } as T;
  }
  if (req.schema === LAB_SCHEMA) {
    // A report in µmol/L from two days ago, so the conversion shows.
    const d = new Date(Date.now() - 2 * 86400000);
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return { found: true, value: 404, unit: 'umol/L', date, note: 'Laboratorio de prueba' } as T;
  }
  return { ok: true } as T;
}
