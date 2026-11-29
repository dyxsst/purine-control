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
  generate<T>(req: AIRequest, model: string): Promise<T>;
}

export type AIErrorKind = 'unavailable' | 'offline' | 'busy' | 'timeout' | 'auth' | 'model' | 'quota' | 'invalid' | 'empty' | 'unknown';

export class AIError extends Error {
  kind: AIErrorKind;
  /** HTTP status from Gemini or Firebase, when there was one. */
  status?: number;
  /** Raw technical message, for the diagnostics log. */
  detail?: string;
  constructor(kind: AIErrorKind, message: string, extra?: { status?: number; detail?: string }) {
    super(message);
    this.kind = kind;
    this.status = extra?.status;
    this.detail = extra?.detail;
  }
}

/** Problems that usually clear up on their own: keep the meal as pending and try again later. */
export const TRANSIENT_AI_ERRORS: ReadonlySet<AIErrorKind> = new Set<AIErrorKind>(['offline', 'busy', 'timeout', 'quota']);

/** Longest wait for one answer. The SDK default is 3 minutes, too long to hold a phone open. */
const REQUEST_TIMEOUT_MS = 60_000;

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

/**
 * Gemini 3 and later think at HIGH by default, which made a simple meal take a minute or more.
 * Reading a meal needs little reasoning, so ask for LOW. 2.x models take budgets, not levels.
 */
export function thinkingFor(model: string): { thinkingLevel: 'LOW' } | undefined {
  return /^gemini-(?:[3-9]|\d{2,})/.test(model) ? { thinkingLevel: 'LOW' } : undefined;
}

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

function httpStatus(err: unknown): number | undefined {
  const e = err as { customErrorData?: { status?: number }; status?: number; message?: string } | undefined;
  const s = e?.customErrorData?.status ?? e?.status;
  if (typeof s === 'number' && s > 0) return s;
  // Firebase AI: "Error fetching from …: [503 Service Unavailable] …"; own key: "503 {…}"
  const m = /\[(\d{3})\b|^(\d{3})\b/.exec(String(e?.message ?? ''));
  return m ? Number(m[1] ?? m[2]) : undefined;
}

/**
 * Maps SDK and HTTP failures to something the person can act on. Every HTTP error from Firebase AI
 * arrives as code "fetch-error", so the status decides, not the wording: a busy or rate-limited
 * model is not "no connection".
 */
export function classifyError(err: unknown): AIError {
  if (err instanceof AIError) return err;
  const e = err as { name?: string; message?: string; code?: string } | undefined;
  const msg = String(e?.message ?? err);
  const status = httpStatus(err);
  const x = { status, detail: msg.replace(/\s+/g, ' ').slice(0, 300) };
  if (e?.name === 'AbortError') return new AIError('timeout', 'La IA tardó demasiado en responder.', x);
  if (status === 429 || /resource[_ ]exhausted|quota/i.test(msg)) return new AIError('quota', 'La IA llegó a su límite de uso por ahora.', x);
  if (status && status >= 500) return new AIError('busy', 'La IA está saturada en este momento.', x);
  if (status === 401 || status === 403 || /app[- ]?check|api-not-enabled|unauthenticated|permission[_ ]denied|api[- ]?key/i.test(msg + (e?.code ?? '')))
    return new AIError('auth', 'La IA rechazó la solicitud: revisa App Check y Firebase AI Logic.', x);
  if (status === 404 || /no longer available|is not supported|not found/i.test(msg)) return new AIError('model', 'El modelo de IA no está disponible. Cámbialo en Guarida → Inteligencia.', x);
  if (status === 400) return new AIError('invalid', 'La IA rechazó la solicitud.', x);
  if (isOffline() || /failed to fetch|networkerror|network error|load failed|error fetching/i.test(msg)) return new AIError('offline', 'Sin conexión con la IA.', x);
  return new AIError('unknown', 'La IA no pudo analizar esto. Inténtalo de nuevo.', x);
}

// ---------------------------------------------------------------- diagnostics

export interface AILogEntry {
  at: number;
  model: string;
  ms: number;
  ok: boolean;
  kind?: AIErrorKind;
  status?: number;
  detail?: string;
}

const LOG_STORAGE = 'pc.aiLog';

export function readAILog(): AILogEntry[] {
  try {
    return JSON.parse(localStorage.getItem(LOG_STORAGE) ?? '[]') as AILogEntry[];
  } catch {
    return [];
  }
}

function logAI(entry: AILogEntry) {
  try {
    localStorage.setItem(LOG_STORAGE, JSON.stringify([entry, ...readAILog()].slice(0, 10)));
  } catch {
    // storage full or blocked: diagnostics are optional
  }
}

const firebaseProvider: AIProvider = {
  id: 'firebase',
  async generate<T>(req: AIRequest, model: string): Promise<T> {
    const { app } = await loadFirebase();
    const { getAI, getGenerativeModel, GoogleAIBackend } = await import('firebase/ai');
    const ai = getAI(app, { backend: new GoogleAIBackend() });
    const thinking = thinkingFor(model);
    const gm = getGenerativeModel(ai, {
      model,
      systemInstruction: req.system,
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: req.schema, ...(thinking ? { thinkingConfig: thinking } : {}) },
    });
    const parts = req.parts.map((p) =>
      'text' in p ? { type: 'text' as const, text: p.text } : { type: 'inlineData' as const, inlineData: { mimeType: p.inline.mimeType, data: p.inline.data } },
    );
    const res = await gm.generateContent(parts, { timeout: REQUEST_TIMEOUT_MS });
    return parseJson<T>(res.response.text());
  },
};

const keyProvider: AIProvider = {
  id: 'key',
  async generate<T>(req: AIRequest, model: string): Promise<T> {
    const key = getOwnKey();
    if (!key) throw new AIError('unavailable', 'Falta tu clave de Gemini.');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const thinking = thinkingFor(model);
    const body = {
      systemInstruction: { parts: [{ text: req.system }] },
      contents: [
        {
          role: 'user',
          parts: req.parts.map((p) => ('text' in p ? { text: p.text } : { inlineData: { mimeType: p.inline.mimeType, data: p.inline.data } })),
        },
      ],
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: req.schema, ...(thinking ? { thinkingConfig: thinking } : {}) },
    };
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }).catch((err: unknown) => {
      // AbortSignal.timeout rejects with TimeoutError; treat it like the SDK's AbortError.
      if ((err as { name?: string })?.name === 'TimeoutError') throw new DOMException('timeout', 'AbortError');
      throw err;
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw Object.assign(new Error(`${res.status} ${detail.slice(0, 300)}`), { status: res.status });
    }
    const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
    const text = json.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? '').join('') ?? '';
    if (!text) throw new AIError('empty', 'La IA no devolvió respuesta.');
    return parseJson<T>(text);
  },
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function runAI<T>(req: AIRequest): Promise<T> {
  if (mockOn()) return (await import('./mock')).mockAI<T>(req);
  const status = aiStatus();
  if (!status.available) throw new AIError('unavailable', 'La IA no está conectada. Inicia sesión o agrega tu clave en Guarida → Inteligencia.');
  if (isOffline()) throw new AIError('offline', 'Sin conexión.');
  const provider = status.via === 'firebase' ? firebaseProvider : keyProvider;

  const attempt = async (model: string): Promise<T> => {
    const t0 = Date.now();
    try {
      const out = await provider.generate<T>(req, model);
      logAI({ at: t0, model, ms: Date.now() - t0, ok: true });
      return out;
    } catch (err) {
      const e = classifyError(err);
      logAI({ at: t0, model, ms: Date.now() - t0, ok: false, kind: e.kind, status: e.status, detail: e.detail ?? e.message });
      throw e;
    }
  };

  // One quick retry when the model is overloaded; when the main model is out of capacity
  // (busy or rate-limited), the light model answers instead of failing the meal.
  const main = modelName(req.tier);
  let err: AIError;
  try {
    return await attempt(main);
  } catch (e) {
    err = e as AIError;
  }
  if (err.kind === 'busy') {
    await sleep(1500);
    try {
      return await attempt(main);
    } catch (e) {
      err = e as AIError;
    }
  }
  const lite = modelName('lite');
  if (req.tier === 'main' && lite !== main && (err.kind === 'busy' || err.kind === 'quota')) return attempt(lite);
  throw err;
}
