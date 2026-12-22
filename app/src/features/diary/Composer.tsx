import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, Camera, Clock, ImagePlus, Mic, MicOff, Refrigerator, ScanBarcode, Sparkles, X } from 'lucide-react';
import { cloneIngredients, logFromHoard, logMeal, loggedToast } from '../../data/actions';
import { clearDraft, hasDraft, resetMealType, useDraft } from '../../data/draft';
import { useApp } from '../../data/store';
import { saveDraftForLater, submitDraft } from '../../data/submitDraft';
import { longDate, todayKey } from '../../lib/dates';
import { encodeImage } from '../../lib/media';
import { matchesQuery } from '../../lib/normalize';
import { fmt } from '../../lib/nutrients';
import type { LibraryItem } from '../../lib/types';
import IngredientPicker, { type PickResult } from '../shared/IngredientPicker';
import MealTypePicker from './MealTypePicker';
import RepeatChips from './RepeatChips';
import { useAI, useHoard, useRecentMeals } from '../shared/hooks';
import { useVoice } from '../shared/useVoice';

type Suggestion =
  | { kind: 'hoard'; id: string; label: string; sub: string; run: () => void }
  | { kind: 'history'; id: string; label: string; sub: string; run: () => void }
  | { kind: 'pantry'; id: string; label: string; sub: string; item: LibraryItem };

export default function Composer({ date }: { date: string }) {
  const { type, text, images, audio, busy, error } = useDraft();
  const set = useDraft.setState;
  const [picker, setPicker] = useState<null | { start: 'search' | 'barcode'; item?: LibraryItem }>(null);
  const [focus, setFocus] = useState(false);
  const [active, setActive] = useState(-1);
  const baseText = useRef('');
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const library = useApp((s) => s.library);
  const ai = useAI();
  const { meals: hoardMeals } = useHoard();
  const recent = useRecentMeals();

  const voice = useVoice({
    onTranscript: (t) => set({ text: `${baseText.current}${baseText.current && t ? ' ' : ''}${t}` }),
    onAudio: (a) => set({ audio: a }),
  });

  // Coming back to the diary without a draft: suggest the meal of this hour again.
  useEffect(resetMealType, []);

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
          loggedToast(date, logFromHoard(h, date, type), 'undo', 'Anotado del tesoro');
          clearDraft();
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
          loggedToast(date, logMeal(date, { type, name: r.meal.name, ingredients: cloneIngredients(r.meal.ingredients), method: 'history', photos: r.meal.photos }), 'undo', 'Anotado otra vez');
          clearDraft();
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
      set((d) => ({ images: [...d.images, ...encoded].slice(0, 4), error: null }));
    } catch {
      set({ error: 'No pude leer esa imagen. Prueba con otra.' });
    }
  };

  const submit = () => submitDraft(date);

  const onPicked = (r: PickResult) => {
    const meal = logMeal(date, { type, name: r.name || 'Comida', ingredients: r.ingredients, method: r.method }, r.upserts);
    loggedToast(date, meal, 'undo');
    setPicker(null);
    clearDraft();
  };

  const drafting = hasDraft({ text, images, audio });
  const showSuggestions = focus && suggestions.length > 0;

  // "Anotar" in the bottom nav: on a phone this box starts below the day's status.
  const compose = useApp((s) => s.compose);
  useEffect(() => {
    if (!compose) return;
    useApp.setState({ compose: 0 });
    inputRef.current?.focus();
    // The section's top, so the meal type and the repeat chips stay visible above the keyboard.
    sectionRef.current?.scrollIntoView({ block: 'start' });
  }, [compose]);

  return (
    <section className="composer" aria-labelledby="composer-title" ref={sectionRef}>
      <h2 id="composer-title" className="composer__title">
        ¿Qué devoró tu dragón?
      </h2>
      {date !== todayKey() && (
        <p className="composer__day">
          <CalendarClock aria-hidden="true" />
          <span>Se anota el {longDate(date).toLowerCase()}</span>
          <button type="button" className="btn btn--sm" onClick={() => useApp.setState({ selectedDate: todayKey() })}>
            Pasar a hoy
          </button>
        </p>
      )}
      <MealTypePicker value={type} onChange={(t) => set({ type: t })} />
      {!busy && !drafting && <RepeatChips date={date} type={type} />}
      <div className="composer__box">
        <textarea
          ref={inputRef}
          className="composer__input"
          rows={2}
          value={text}
          placeholder={images.length ? 'Agrega contexto o anota así' : 'p. ej. 2 huevos revueltos, una tortilla y café con leche'}
          onChange={(e) => {
            set({ text: e.target.value, error: null });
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
                <button onClick={() => set({ images: images.filter((_, j) => j !== i) })} aria-label={`Quitar foto ${i + 1}`}>
                  <X />
                </button>
              </div>
            ))}
            {audio && (
              <span className="chip">
                <Mic /> Nota de voz
                <button className="chip__x" onClick={() => set({ audio: null })} aria-label="Quitar nota de voz">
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
            <button className="btn btn--soft composer__go" onClick={saveDraftForLater}>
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
                    voice.start().catch(() => set({ error: 'No pude usar el micrófono.' }));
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
            <button className="btn btn--primary composer__go" onClick={submit} disabled={!drafting}>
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
