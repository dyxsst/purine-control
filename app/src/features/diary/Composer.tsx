import { useMemo, useRef, useState } from 'react';
import { Camera, Clock, ImagePlus, Mic, MicOff, Refrigerator, ScanBarcode, Sparkles, X } from 'lucide-react';
import { cloneIngredients, logFromHoard, logMeal } from '../../data/actions';
import { completePending, inFlight, isStillWaiting, keepPendingMedia } from '../../data/pending';
import { toast, useApp } from '../../data/store';
import { analyzeMeal } from '../../ai/analyze';
import { TRANSIENT_AI_ERRORS, type AIError } from '../../ai/provider';
import { encodeImage, thumbnailFromDataUrl, type EncodedAudio, type EncodedImage } from '../../lib/media';
import { matchesQuery } from '../../lib/normalize';
import { fmt } from '../../lib/nutrients';
import type { LibraryItem, MealMethod, MealType } from '../../lib/types';
import IngredientPicker, { type PickResult } from '../shared/IngredientPicker';
import MealTypePicker from './MealTypePicker';
import RepeatChips from './RepeatChips';
import { useAI, useHoard, useRecentMeals } from '../shared/hooks';
import { useVoice } from '../shared/useVoice';

export function mealTypeForNow(d = new Date()): MealType {
  const h = d.getHours() + d.getMinutes() / 60;
  if (h >= 4 && h < 11) return 'breakfast';
  if (h >= 11 && h < 16) return 'lunch';
  if (h >= 18 && h < 23) return 'dinner';
  return 'snack';
}

type Suggestion =
  | { kind: 'hoard'; id: string; label: string; sub: string; run: () => void }
  | { kind: 'history'; id: string; label: string; sub: string; run: () => void }
  | { kind: 'pantry'; id: string; label: string; sub: string; item: LibraryItem };

export default function Composer({ date }: { date: string }) {
  const [type, setType] = useState<MealType>(mealTypeForNow);
  const [text, setText] = useState('');
  const [images, setImages] = useState<EncodedImage[]>([]);
  const [audio, setAudio] = useState<EncodedAudio | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picker, setPicker] = useState<null | { start: 'search' | 'barcode'; item?: LibraryItem }>(null);
  const [focus, setFocus] = useState(false);
  const [active, setActive] = useState(-1);
  const baseText = useRef('');
  // The analysis on its way. "Guardar para después" detaches it: the meal is saved as pending at
  // once, and if the answer still arrives, it completes that pending meal.
  const job = useRef<{ detached: boolean; pendingId: string; savePending: (why: string) => string } | null>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  const library = useApp((s) => s.library);
  const savePhotos = useApp((s) => s.user.settings.savePhotos);
  const ai = useAI();
  const { meals: hoardMeals } = useHoard();
  const recent = useRecentMeals();

  const voice = useVoice({
    onTranscript: (t) => setText(`${baseText.current}${baseText.current && t ? ' ' : ''}${t}`),
    onAudio: (a) => setAudio(a),
  });

  const reset = () => {
    setText('');
    setImages([]);
    setAudio(null);
    setError(null);
  };

  const suggestions: Suggestion[] = useMemo(() => {
    const q = text.trim();
    if (q.length < 2 || images.length || audio) return [];
    const out: Suggestion[] = [];
    for (const h of hoardMeals.filter((m) => matchesQuery(m.name, q)).slice(0, 3)) {
      out.push({
        kind: 'hoard',
        id: `h-${h.id}`,
        label: h.name,
        sub: `Del tesoro: ${fmt(h.totals.purines)} mg de purinas`,
        run: () => {
          logFromHoard(h, date, type);
          toast(`Anotado del tesoro: ${h.name}`, { tone: 'ok' });
          reset();
        },
      });
    }
    const seen = new Set(out.map((s) => s.label.toLowerCase()));
    for (const r of recent.filter((m) => matchesQuery(m.name, q) && !seen.has(m.name.toLowerCase())).slice(0, 3)) {
      out.push({
        kind: 'history',
        id: `r-${r.meal.id}`,
        label: r.name,
        sub: `Ya lo comiste: ${fmt(r.meal.totals.purines)} mg de purinas`,
        run: () => {
          logMeal(date, { type, name: r.meal.name, ingredients: cloneIngredients(r.meal.ingredients), method: 'history', photos: r.meal.photos });
          toast(`Anotado otra vez: ${r.name}`, { tone: 'ok' });
          reset();
        },
      });
    }
    for (const item of [...library.values()].filter((i) => matchesQuery([i.name, ...i.aliases].join(' '), q)).slice(0, 3)) {
      out.push({ kind: 'pantry', id: `p-${item.key}`, label: item.name, sub: `De la despensa: ${fmt(item.per100.purines)} mg por 100 g`, item });
    }
    return out;
  }, [text, images.length, audio, hoardMeals, recent, library, date, type]);

  const choose = (s: Suggestion) => {
    setActive(-1);
    if (s.kind === 'pantry') setPicker({ start: 'search', item: s.item });
    else s.run();
  };

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    try {
      const encoded = await Promise.all([...files].slice(0, 4 - images.length).map((f) => encodeImage(f)));
      setImages((prev) => [...prev, ...encoded].slice(0, 4));
    } catch {
      setError('No pude leer esa imagen. Prueba con otra.');
    }
  };

  const submit = async () => {
    if (busy || (!text.trim() && !images.length && !audio)) return;
    setError(null);
    const method: MealMethod = images.length ? 'ai-photo' : audio ? 'ai-voice' : 'ai';
    const photos = savePhotos && images.length ? await Promise.all(images.slice(0, 3).map((i) => thumbnailFromDataUrl(i.dataUrl).catch(() => ''))) : undefined;

    const savePending = (why: string) => {
      const meal = logMeal(date, {
        type,
        name: text.trim().slice(0, 40) || `Pendiente: ${images.length ? 'comida con fotos' : 'nota de voz'}`,
        description: text.trim() || undefined,
        ingredients: [],
        method,
        photos: photos?.filter(Boolean),
        status: 'pending',
      });
      keepPendingMedia(meal.id, { images, audio: audio ?? undefined });
      toast(why, { tone: 'warn' });
      reset();
      return meal.id;
    };

    if (!ai.available) return void savePending('La guardé como pendiente. Conecta la IA en Guarida para analizarla.');
    if (!navigator.onLine) return void savePending('Sin conexión: la guardé como pendiente y la analizo al volver.');

    const current = { detached: false, pendingId: '', savePending };
    job.current = current;
    setBusy(true);
    try {
      const r = await analyzeMeal({ text, images, audio: audio ?? undefined }, library);
      if (current.detached) {
        if (completePending(current.pendingId, r)) toast(`Analicé «${r.name}»`, { tone: 'ok' });
        return;
      }
      const meal = logMeal(
        date,
        { type, name: r.name, description: text.trim() || undefined, ingredients: r.ingredients, method, photos: photos?.filter(Boolean), note: r.note, status: 'ok' },
        r.upserts,
      );
      toast(`Anotado: ${meal.name}, ${fmt(meal.totals.purines)} mg de purinas`, { tone: 'ok' });
      reset();
    } catch (err) {
      const e = err as AIError;
      if (current.detached) {
        // It stays pending; say so unless "Analizar todas" already took care of it.
        if (isStillWaiting(current.pendingId)) toast(`${e.message || 'No pude analizarla.'} Sigue pendiente: toca «Analizar» cuando quieras.`, { tone: 'warn' });
        return;
      }
      if (TRANSIENT_AI_ERRORS.has(e.kind)) savePending(`${e.message} La guardé como pendiente y la analizo más tarde.`);
      else setError(e.message || 'No pude analizar la comida.');
    } finally {
      if (current.detached) inFlight.delete(current.pendingId);
      if (job.current === current) {
        job.current = null;
        setBusy(false);
      }
    }
  };

  const saveForLater = () => {
    const current = job.current;
    if (!current || current.detached) return;
    current.detached = true;
    current.pendingId = current.savePending('La guardé como pendiente. Si la IA responde en el próximo minuto, la completo sola.');
    inFlight.add(current.pendingId);
    job.current = null;
    setBusy(false);
  };

  const onPicked = (r: PickResult) => {
    const meal = logMeal(date, { type, name: r.name || 'Comida', ingredients: r.ingredients, method: r.method }, r.upserts);
    toast(`Anotado: ${meal.name}, ${fmt(meal.totals.purines)} mg de purinas`, { tone: 'ok' });
    setPicker(null);
    reset();
  };

  const showSuggestions = focus && suggestions.length > 0;

  return (
    <section className="composer" aria-labelledby="composer-title">
      <h2 id="composer-title" className="composer__title">
        ¿Qué devoró tu dragón?
      </h2>
      <MealTypePicker value={type} onChange={setType} />
      {!busy && !text.trim() && !images.length && !audio && <RepeatChips date={date} type={type} />}
      <div className="composer__box">
        <textarea
          className="composer__input"
          rows={2}
          value={text}
          placeholder={images.length ? 'Agrega contexto o anota así' : 'p. ej. 2 huevos revueltos, una tortilla y café con leche'}
          onChange={(e) => {
            setText(e.target.value);
            setActive(-1);
          }}
          onFocus={() => setFocus(true)}
          onBlur={() => window.setTimeout(() => setFocus(false), 160)}
          onKeyDown={(e) => {
            if (showSuggestions && e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((a) => Math.min(suggestions.length - 1, a + 1));
            } else if (showSuggestions && e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => Math.max(-1, a - 1));
            } else if (e.key === 'Enter' && showSuggestions && active >= 0) {
              e.preventDefault();
              choose(suggestions[active]);
            } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              submit();
            } else if (e.key === 'Escape') setFocus(false);
          }}
          disabled={busy}
          aria-label="Describe tu comida"
          aria-autocomplete="list"
          aria-expanded={showSuggestions}
        />
        {showSuggestions && (
          <ul className="suggest" role="listbox" aria-label="Sugerencias">
            {suggestions.map((s, i) => (
              <li key={s.id} role="option" aria-selected={i === active}>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => choose(s)}>
                  <span className="suggest__label">{s.label}</span>
                  <span className="suggest__sub">{s.sub}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {(images.length > 0 || audio) && (
          <div className="composer__attachments">
            {images.map((img, i) => (
              <div className="thumb" key={i}>
                <img src={img.dataUrl} alt={`Foto ${i + 1}`} />
                <button onClick={() => setImages(images.filter((_, j) => j !== i))} aria-label={`Quitar foto ${i + 1}`}>
                  <X />
                </button>
              </div>
            ))}
            {audio && (
              <span className="chip">
                <Mic /> Nota de voz
                <button className="chip__x" onClick={() => setAudio(null)} aria-label="Quitar nota de voz">
                  <X />
                </button>
              </span>
            )}
          </div>
        )}
        {busy ? (
          <div className="composer__tools composer__tools--busy">
            <span className="composer__status" role="status">
              <span className="spinner" /> Analizando con IA…
            </span>
            <button className="btn btn--soft composer__go" onClick={saveForLater}>
              <Clock /> Guardar para después
            </button>
          </div>
        ) : (
          <div className="composer__tools">
            <button className="icon-btn icon-btn--quiet" onClick={() => cameraRef.current?.click()} aria-label="Tomar foto" disabled={busy || images.length >= 4}>
              <Camera />
            </button>
            <button className="icon-btn icon-btn--quiet" onClick={() => galleryRef.current?.click()} aria-label="Elegir fotos" disabled={busy || images.length >= 4}>
              <ImagePlus />
            </button>
            {voice.mode !== 'none' && (
              <button
                className="icon-btn icon-btn--quiet"
                aria-pressed={voice.listening}
                aria-label={voice.listening ? 'Detener dictado' : voice.mode === 'speech' ? 'Dictar' : 'Grabar nota de voz'}
                disabled={busy}
                onClick={() => {
                  if (voice.listening) voice.stop();
                  else {
                    baseText.current = text;
                    voice.start().catch(() => setError('No pude usar el micrófono.'));
                  }
                }}
              >
                {voice.listening ? <MicOff /> : <Mic />}
              </button>
            )}
            <button className="icon-btn icon-btn--quiet" onClick={() => setPicker({ start: 'barcode' })} aria-label="Escanear código de barras" disabled={busy}>
              <ScanBarcode />
            </button>
            <button className="icon-btn icon-btn--quiet" onClick={() => setPicker({ start: 'search' })} aria-label="Armar desde la despensa" disabled={busy}>
              <Refrigerator />
            </button>
            <button className="btn btn--primary composer__go" onClick={submit} disabled={!text.trim() && !images.length && !audio}>
              <Sparkles /> ¡Anótalo!
            </button>
          </div>
        )}
      </div>
      {voice.listening && <p className="composer__hint" role="status">Te escucho… {voice.mode === 'record' ? 'toca el micrófono para terminar.' : ''}</p>}
      {error && (
        <p className="callout callout--danger" role="alert">
          {error}
        </p>
      )}
      {!ai.available && (
        <p className="composer__hint">
          La IA no está conectada: lo que escribas queda pendiente hasta conectarla. Puedes armar la comida desde la despensa o con el código de barras.
        </p>
      )}
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (addFiles(e.target.files), (e.target.value = ''))} />
      <input ref={galleryRef} type="file" accept="image/*" multiple hidden onChange={(e) => (addFiles(e.target.files), (e.target.value = ''))} />
      {picker && (
        <IngredientPicker mode="meal" startWith={picker.start} initialItem={picker.item} onClose={() => setPicker(null)} onDone={onPicked} />
      )}
    </section>
  );
}
