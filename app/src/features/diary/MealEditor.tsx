import { useRef, useState } from 'react';
import { ImagePlus, Plus, RefreshCw, Sparkles, Trash2, X } from 'lucide-react';
import { NumberField, Seg, Sheet, ask, guardClose } from '../../components/ui';
import { moveMeal, putLibrary, saveMeal } from '../../data/actions';
import { toast, useApp } from '../../data/store';
import { amendMeal, analyzeMeal } from '../../ai/analyze';
import { encodeImage, type EncodedImage } from '../../lib/media';
import { fmt, MEAL_LABELS } from '../../lib/nutrients';
import { mealTotals, withAmount } from '../../lib/recalc';
import type { Ingredient, LibraryItem, Meal, MealType } from '../../lib/types';
import { MEAL_TYPES } from '../../lib/types';
import IngredientPicker from '../shared/IngredientPicker';
import { useAI } from '../shared/hooks';

const mergeUpserts = (a: LibraryItem[], b: LibraryItem[]) => [...new Map([...a, ...b].map((i) => [i.key, i])).values()];

export default function MealEditor({ date, meal, onClose }: { date: string; meal: Meal; onClose: () => void }) {
  const library = useApp((s) => s.library);
  const ai = useAI();
  const [name, setName] = useState(meal.name);
  const [type, setType] = useState<MealType>(meal.type);
  const [day, setDay] = useState(date);
  const [ings, setIngs] = useState<Ingredient[]>(meal.ingredients);
  const [note, setNote] = useState(meal.note);
  const [upserts, setUpserts] = useState<LibraryItem[]>([]);
  const [adding, setAdding] = useState(false);
  const [fixText, setFixText] = useState('');
  const [fixImages, setFixImages] = useState<EncodedImage[]>([]);
  const [busy, setBusy] = useState<null | 'fix' | 'redo'>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const before = meal.totals;
  const after = mealTotals(ings);
  const changed = before.purines !== after.purines || before.calories !== after.calories;

  const dirty =
    name !== meal.name || type !== meal.type || day !== date || ings !== meal.ingredients || note !== meal.note || !!fixText.trim() || fixImages.length > 0 || busy !== null;

  const setIng = (idx: number, next: Ingredient) => setIngs(ings.map((x, i) => (i === idx ? next : x)));

  const runFix = async () => {
    if (!fixText.trim() && !fixImages.length) return;
    setBusy('fix');
    setError(null);
    try {
      const r = await amendMeal({ ...meal, ingredients: ings }, fixText, fixImages, library);
      setIngs(r.ingredients);
      if (r.name && r.name !== meal.name) setName(r.name);
      setNote(r.note ?? note);
      setUpserts((u) => mergeUpserts(u, r.upserts));
      setFixText('');
      setFixImages([]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const redo = async () => {
    const ok = await ask({
      title: '¿Re-analizar desde la descripción?',
      body: `Volveré a analizar «${meal.description || meal.name}». Los ingredientes que ya están en tu despensa conservan sus valores.`,
      confirm: 'Re-analizar',
    });
    if (!ok) return;
    setBusy('redo');
    setError(null);
    try {
      const r = await analyzeMeal({ text: meal.description || meal.name, images: [] }, library);
      setIngs(r.ingredients);
      setNote(r.note);
      setUpserts((u) => mergeUpserts(u, r.upserts));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const save = () => {
    const next: Meal = { ...meal, name: name.trim() || meal.name, type, ingredients: ings, note, legacy: meal.legacy && ings === meal.ingredients ? meal.legacy : undefined, status: ings.length ? 'ok' : meal.status };
    if (day !== date) moveMeal(date, day, { ...next, totals: mealTotals(ings) });
    else saveMeal(date, next);
    putLibrary(upserts);
    toast(day !== date ? 'Comida movida' : 'Cambios guardados', { tone: 'ok' });
    onClose();
  };

  return (
    <Sheet
      title="Editar comida"
      onClose={guardClose(dirty, onClose)}
      wide
      actions={
        <>
          <button className="btn btn--quiet" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn--primary" onClick={save} disabled={!!busy}>
            Guardar cambios
          </button>
        </>
      }
    >
      <div className="stack">
        <label className="field">
          <span>Nombre</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <Seg label="Tipo de comida" value={type} onChange={setType} options={MEAL_TYPES.map((t) => ({ value: t, label: MEAL_LABELS[t].label }))} />
        <label className="field">
          <span>Día</span>
          <input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
          {day !== date && <small>La comida se moverá a ese día.</small>}
        </label>

        <div className="stack-sm">
          <div className="spread">
            <p className="field-label">Ingredientes</p>
            <p className="num muted" style={{ fontSize: 'var(--t-sm)' }}>
              <Delta before={before.purines} after={after.purines} unit="mg" show={changed} />, <Delta before={before.calories} after={after.calories} unit="kcal" show={changed} />
            </p>
          </div>
          <ul className="edit-ings">
            {ings.map((ing, idx) => (
              <li key={ing.id}>
                <span className="edit-ings__name">{ing.name}</span>
                <label className="edit-ings__field">
                  <span className="sr-only">Cantidad de {ing.name}</span>
                  <NumberField value={ing.quantity} onValue={(n) => setIng(idx, withAmount(ing, n))} />
                  <span>{ing.unit}</span>
                </label>
                {ing.unit !== 'g' && (
                  <label className="edit-ings__field">
                    <span className="sr-only">Gramos de {ing.name}</span>
                    <NumberField value={ing.grams} onValue={(n) => setIng(idx, withAmount(ing, ing.quantity, n))} />
                    <span>g</span>
                  </label>
                )}
                <span className="edit-ings__end">
                  <span className="edit-ings__pur num">
                    {fmt(ing.nutrients.purines)} mg
                    <small>{fmt(ing.nutrients.calories)} kcal</small>
                  </span>
                  <button className="icon-btn icon-btn--quiet" aria-label={`Quitar ${ing.name}`} onClick={() => setIngs(ings.filter((_, i) => i !== idx))}>
                    <Trash2 />
                  </button>
                </span>
              </li>
            ))}
          </ul>
          <button className="btn btn--soft btn--sm" style={{ justifySelf: 'start' }} onClick={() => setAdding(true)}>
            <Plus /> Añadir ingrediente
          </button>
        </div>

        <div className="fix">
          <p className="field-label">Corregir con IA</p>
          <p className="muted" style={{ fontSize: 'var(--t-sm)' }}>Explica qué cambió o adjunta la etiqueta: solo se recalcula lo que toques.</p>
          <textarea className="input" rows={2} value={fixText} onChange={(e) => setFixText(e.target.value)} placeholder="p. ej. eran 2 tortillas, no 1, y sin queso" disabled={!ai.available || !!busy} />
          {fixImages.length > 0 && (
            <div className="composer__attachments">
              {fixImages.map((img, i) => (
                <div className="thumb" key={i}>
                  <img src={img.dataUrl} alt={`Foto ${i + 1}`} />
                  <button onClick={() => setFixImages(fixImages.filter((_, j) => j !== i))} aria-label={`Quitar foto ${i + 1}`}>
                    <X />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="inline">
            <button className="btn btn--sm" onClick={() => fileRef.current?.click()} disabled={!ai.available || !!busy}>
              <ImagePlus /> Foto o etiqueta
            </button>
            <button className="btn btn--sm btn--primary" onClick={runFix} disabled={!ai.available || !!busy || (!fixText.trim() && !fixImages.length)}>
              {busy === 'fix' ? <span className="spinner" /> : <Sparkles />} Corregir
            </button>
            {(meal.description || meal.name) && (
              <button className="btn btn--sm btn--quiet" onClick={redo} disabled={!ai.available || !!busy}>
                {busy === 'redo' ? <span className="spinner" /> : <RefreshCw />} Re-analizar
              </button>
            )}
          </div>
          {!ai.available && <p className="muted" style={{ fontSize: 'var(--t-xs)' }}>Conecta la IA en Guarida para corregir con fotos o texto.</p>}
          {error && <p className="callout callout--danger">{error}</p>}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={async (e) => {
              const files = [...(e.target.files ?? [])].slice(0, 3);
              e.target.value = '';
              try {
                const enc = await Promise.all(files.map((f) => encodeImage(f)));
                setFixImages((p) => [...p, ...enc].slice(0, 3));
              } catch {
                setError('No pude leer esa imagen. Prueba con otra.');
              }
            }}
          />
        </div>
      </div>
      {adding && (
        <IngredientPicker
          mode="add"
          onClose={() => setAdding(false)}
          onDone={(r) => {
            setIngs((list) => [...list, ...r.ingredients]);
            setUpserts((u) => mergeUpserts(u, r.upserts));
            setAdding(false);
          }}
        />
      )}
    </Sheet>
  );
}

/** "198 → 212 mg" when the value changed in this edit, else just "212 mg". */
function Delta({ before, after, unit, show }: { before: number; after: number; unit: string; show: boolean }) {
  if (!show || before === after) return <>{`${fmt(after)} ${unit}`}</>;
  return (
    <>
      {fmt(before)} → <strong>{`${fmt(after)} ${unit}`}</strong>
    </>
  );
}
