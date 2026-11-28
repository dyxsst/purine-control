import { AI_MODELS, isFirebaseConfigured, loadFirebase } from '../data/firebase';
import { useApp } from '../data/store';

export type AIPart = { text: string } | { inline: { mimeType: string; data: string } };

export interface AIRequest {
  tier: 'main' | 'lite';
  system: string;
  parts: AIPart[];
  schema: Record<string, unknown>;
}

export interface AIProvider {
  id: 'firebase' | 'key';
  generate<T>(req: AIRequest): Promise<T>;
}

export type AIErrorKind = 'unavailable' | 'offline' | 'auth' | 'model' | 'quota' | 'invalid' | 'empty' | 'unknown';

export class AIError extends Error {
  kind: AIErrorKind;
  constructor(kind: AIErrorKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

const KEY_STORAGE = 'pc.geminiKey';
const VIA_STORAGE = 'pc.aiVia';

export function getOwnKey(): string {
  return localStorage.getItem(KEY_STORAGE) ?? '';
}
export function setOwnKey(key: string) {
  if (key) localStorage.setItem(KEY_STORAGE, key.trim());
  else localStorage.removeItem(KEY_STORAGE);
  useApp.setState((s) => ({ aiNonce: s.aiNonce + 1 }));
}
export function getPreferredVia(): 'firebase' | 'key' {
  return localStorage.getItem(VIA_STORAGE) === 'key' ? 'key' : 'firebase';
}
export function setPreferredVia(via: 'firebase' | 'key') {
  localStorage.setItem(VIA_STORAGE, via);
  useApp.setState((s) => ({ aiNonce: s.aiNonce + 1 }));
}

const mockOn = () => import.meta.env.DEV && typeof localStorage !== 'undefined' && localStorage.getItem('pc.mockAI') === '1';

export function aiStatus(): { available: boolean; via: 'firebase' | 'key' | null } {
  if (mockOn()) return { available: true, via: 'key' };
  const signedIn = useApp.getState().session.backend === 'firebase';
  const canFirebase = isFirebaseConfigured && signedIn;
  const hasKey = !!getOwnKey();
  if (canFirebase && (getPreferredVia() === 'firebase' || !hasKey)) return { available: true, via: 'firebase' };
  if (hasKey) return { available: true, via: 'key' };
  return { available: false, via: null };
}

function modelName(tier: 'main' | 'lite'): string {
  const ai = useApp.getState().user.settings.ai;
  if (tier === 'lite') return ai?.liteModel || AI_MODELS.lite;
  return ai?.model || AI_MODELS.main;
}

export function parseJson<T>(text: string): T {
  const clean = text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  try {
    return JSON.parse(clean) as T;
  } catch {
    throw new AIError('invalid', 'La IA respondió algo que no pude leer. Inténtalo de nuevo.');
  }
}

export function classifyError(err: unknown): AIError {
  if (err instanceof AIError) return err;
  const msg = String((err as { message?: string })?.message ?? err);
  const code = String((err as { code?: string })?.code ?? '');
  if (!navigator.onLine || /failed to fetch|network|fetch-error/i.test(msg)) return new AIError('offline', 'Sin conexión. Guardé la comida como pendiente.');
  if (/\b(401|403)\b|permission|api[- ]?key|app-check|unauthenticated/i.test(msg + code)) return new AIError('auth', 'La IA rechazó la solicitud: revisa la configuración de Firebase AI Logic o tu clave.');
  if (/\b404\b|not found|no longer available|is not supported/i.test(msg)) return new AIError('model', 'El modelo de IA no está disponible. Cámbialo en Guarida → Inteligencia.');
  if (/\b429\b|quota|rate|resource[_ ]exhausted/i.test(msg)) return new AIError('quota', 'Llegaste al límite de uso de la IA por ahora. Prueba en un rato.');
  return new AIError('unknown', 'La IA no pudo analizar esto. Inténtalo de nuevo.');
}

const firebaseProvider: AIProvider = {
  id: 'firebase',
  async generate<T>(req: AIRequest): Promise<T> {
    const { app } = await loadFirebase();
    const { getAI, getGenerativeModel, GoogleAIBackend } = await import('firebase/ai');
    const ai = getAI(app, { backend: new GoogleAIBackend() });
    const model = getGenerativeModel(ai, {
      model: modelName(req.tier),
      systemInstruction: req.system,
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: req.schema },
    });
    const parts = req.parts.map((p) =>
      'text' in p ? { type: 'text' as const, text: p.text } : { type: 'inlineData' as const, inlineData: { mimeType: p.inline.mimeType, data: p.inline.data } },
    );
    const res = await model.generateContent(parts);
    return parseJson<T>(res.response.text());
  },
};

const keyProvider: AIProvider = {
  id: 'key',
  async generate<T>(req: AIRequest): Promise<T> {
    const key = getOwnKey();
    if (!key) throw new AIError('unavailable', 'Falta tu clave de Gemini.');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName(req.tier))}:generateContent`;
    const body = {
      systemInstruction: { parts: [{ text: req.system }] },
      contents: [
        {
          role: 'user',
          parts: req.parts.map((p) => ('text' in p ? { text: p.text } : { inlineData: { mimeType: p.inline.mimeType, data: p.inline.data } })),
        },
      ],
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: req.schema },
    };
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`${res.status} ${detail.slice(0, 300)}`);
    }
    const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    if (!text) throw new AIError('empty', 'La IA no devolvió respuesta.');
    return parseJson<T>(text);
  },
};

export async function runAI<T>(req: AIRequest): Promise<T> {
  if (mockOn()) return (await import('./mock')).mockAI<T>(req);
  const status = aiStatus();
  if (!status.available) throw new AIError('unavailable', 'La IA no está conectada. Inicia sesión o agrega tu clave en Guarida → Inteligencia.');
  if (!navigator.onLine) throw new AIError('offline', 'Sin conexión. Guardé la comida como pendiente.');
  try {
    return await (status.via === 'firebase' ? firebaseProvider : keyProvider).generate<T>(req);
  } catch (err) {
    throw classifyError(err);
  }
}
