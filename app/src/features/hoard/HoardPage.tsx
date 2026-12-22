import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, GlassWater, Pencil, Plus, Refrigerator, Sparkles, Trash2, Utensils } from 'lucide-react';
import Ember from '../../components/Ember';
import { NumberField, Seg, Sheet, ask, guardClose } from '../../components/ui';
import { deleteHoardItem, drinkFrom, logFromHoard, loggedToast, putHoardItem, putLibrary } from '../../data/actions';
import { toast, useApp } from '../../data/store';
import { analyzeMeal } from '../../ai/analyze';
import { uid } from '../../lib/id';
import { fmt, fmtMl } from '../../lib/nutrients';
import { mealTotals, withAmount } from '../../lib/recalc';
import type { HoardBottle, HoardMeal, Ingredient, LibraryItem, MealType } from '../../lib/types';
import { useAI, useHoard } from '../shared/hooks';
import IngredientPicker from '../shared/IngredientPicker';
import MealTypePicker from '../diary/MealTypePicker';
import { longDate } from '../../lib/dates';
import { mealTypeForNow } from '../../lib/mealType';
import '../lair/lair.css';

const BOTTLE_EMOJI = ['🥛', '🍶', '🏆', '🧃', '☕', '🫖', '🍵', '🥤', '🧉', '💧'];

function MealEditorSheet({ item, onClose }: { item: HoardMeal; onClose: () => void }) {
  const [name, setName] = useState(item.name);
  const [ings, setIngs] = useState<Ingredient[]>(item.ingredients);
  const [upserts, setUpserts] = useState<LibraryItem[]>([]);
  const [adding, setAdding] = useState(false);
  const totals = mealTotals(ings);
  const isNew = !item.createdAt;
  const setIng = (idx: number, next: Ingredient) => setIngs(ings.map((x, i) => (i === idx ? next : x)));
  // A new meal that already has ingredients took an AI request or some picking: don't drop it silently.
  const dirty = name !== item.name || ings !== item.ingredients || (isNew && ings.length > 0);
  return (
    <Sheet
      title={isNew ? 'Nueva comida para el tesoro' : 'Editar comida guardada'}
      onClose={guardClose(dirty, onClose)}
      actions={
        <>
          <button className="btn btn--quiet" onClick={onClose}>
            Cancelar
          </button>
          <button
            className="btn btn--primary"
            disabled={!name.trim() || !ings.length}
            onClick={() => {
              const t = Date.now();
              putHoardItem({ ...item, name: name.trim(), ingredients: ings, totals, createdAt: item.createdAt || t, updatedAt: t });
              putLibrary(upserts);
              toast(isNew ? `«${name.trim()}» quedó en el tesoro` : 'Cambios guardados', { tone: 'ok' });
              onClose();
            }}
          >
            Guardar
          </button>
        </>
      }
    >
      <div className="stack">
        <label className="field">
          <span>Nombre</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="p. ej. Sándwich de mantequilla de maní" />
        </label>
        <div className="spread">
          <p className="field-label">Ingredientes</p>
          <p className="num muted" style={{ fontSize: 'var(--t-sm)' }}>
            {fmt(totals.purines)} mg, {fmt(totals.calories)} kcal
          </p>
        </div>
        {ings.length > 0 && (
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
        )}
        <button className="btn btn--soft btn--sm" style={{ justifySelf: 'start' }} onClick={() => setAdding(true)}>
          <Plus /> Añadir ingrediente
        </button>
      </div>
      {adding && (
        <IngredientPicker
          mode="add"
          onClose={() => setAdding(false)}
          onDone={(r) => {
            setIngs((l) => [...l, ...r.ingredients]);
            setUpserts((u) => [...u, ...r.upserts]);
            setAdding(false);
          }}
        />
      )}
    </Sheet>
  );
}

function BottleSheet({ item, onClose }: { item: HoardBottle; onClose: () => void }) {
  const [name, setName] = useState(item.name);
  const [ml, setMl] = useState(item.ml);
  const [emoji, setEmoji] = useState(item.emoji ?? '🍶');
  return (
    <Sheet
      title={item.createdAt ? 'Editar botella' : 'Nueva botella'}
      onClose={onClose}
      actions={
        <>
          <button className="btn btn--quiet" onClick={onClose}>
            Cancelar
          </button>
          <button
            className="btn btn--primary"
            disabled={!name.trim() || !(ml > 0)}
            onClick={() => {
              const t = Date.now();
              putHoardItem({ ...item, name: name.trim(), ml, emoji, createdAt: item.createdAt || t, updatedAt: t });
              onClose();
            }}
          >
            Guardar
          </button>
        </>
      }
    >
      <div className="stack">
        <label className="field">
          <span>Nombre</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="p. ej. Bucio" />
        </label>
        <label className="field">
          <span>Capacidad (ml)</span>
          <input type="number" inputMode="numeric" min={1} step={50} value={ml} onChange={(e) => setMl(Number(e.target.value))} />
        </label>
        <div className="field">
          <span>Ícono</span>
          <div className="toggles">
            {BOTTLE_EMOJI.map((e) => (
              <button key={e} type="button" className="chip emoji-chip" aria-pressed={emoji === e} onClick={() => setEmoji(e)} aria-label={`Ícono ${e}`}>
                {e}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Sheet>
  );
}

function UseSheet({ item, onClose }: { item: HoardMeal; onClose: () => void }) {
  const [type, setType] = useState<MealType>(item.type ?? mealTypeForNow());
  const date = useApp((s) => s.selectedDate);
  return (
    <Sheet
      title={`Anotar «${item.name}»`}
      subtitle={`En el diario del ${longDate(date).toLowerCase()}`}
      onClose={onClose}
      actions={
        <button
          className="btn btn--primary btn--block"
          onClick={() => {
            loggedToast(date, logFromHoard(item, date, type), 'undo');
            onClose();
          }}
        >
          <Utensils /> Anotar
        </button>
      }
    >
      <MealTypePicker value={type} onChange={setType} />
    </Sheet>
  );
}

export default function HoardPage() {
  const { meals, bottles } = useHoard();
  const library = useApp((s) => s.library);
  const date = useApp((s) => s.selectedDate);
  const ai = useAI();
  const [tab, setTab] = useState<'meals' | 'bottles'>('meals');
  const [editMeal, setEditMeal] = useState<HoardMeal | null>(null);
  const [useMeal, setUseMeal] = useState<HoardMeal | null>(null);
  const [editBottle, setEditBottle] = useState<HoardBottle | null>(null);
  const [describe, setDescribe] = useState('');
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);

  const blankMeal = (): HoardMeal => ({ id: uid(), kind: 'meal', name: '', ingredients: [], totals: mealTotals([]), uses: 0, createdAt: 0, updatedAt: 0 });

  const fromText = async () => {
    if (!describe.trim()) return;
    setBusy(true);
    try {
      const r = await analyzeMeal({ text: describe, images: [] }, library);
      putLibrary(r.upserts);
      setEditMeal({ ...blankMeal(), name: r.name, ingredients: r.ingredients, totals: mealTotals(r.ingredients) });
      setDescribe('');
    } catch (err) {
      toast((err as Error).message, { tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page hoard">
      <Link className="btn btn--quiet btn--sm" to="/guarida" style={{ justifySelf: 'start' }}>
        <ArrowLeft /> Guarida
      </Link>
      <header className="lair-hero">
        <Ember mood="acaparando" size={96} />
        <div>
          <h1 className="page-title">El tesoro</h1>
          <p className="page-sub">Tus comidas de siempre y tus botellas, listas para anotar de un toque.</p>
        </div>
      </header>
      <Seg
        label="Colección"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'meals', label: `Comidas (${meals.length})` },
          { value: 'bottles', label: `Botellas (${bottles.length})` },
        ]}
      />

      {tab === 'meals' ? (
        <>
          <section className="lair-sec">
            <h2 className="lair-sec__title">
              <Plus aria-hidden="true" /> Guardar una comida nueva
            </h2>
            <div className="inline">
              <input className="input grow" value={describe} onChange={(e) => setDescribe(e.target.value)} placeholder="Descríbela, p. ej. 2 panes integrales con mantequilla de maní y jalea" disabled={!ai.available || busy} aria-label="Describe la comida" />
              <button className="btn btn--primary" onClick={fromText} disabled={!ai.available || busy || !describe.trim()}>
                {busy ? <span className="spinner" /> : <Sparkles />} Con IA
              </button>
            </div>
            <button className="btn btn--soft btn--sm" style={{ justifySelf: 'start' }} onClick={() => setPicking(true)}>
              <Refrigerator /> Armarla desde la despensa
            </button>
          </section>
          {meals.length ? (
            <div className="rows">
              {meals.map((m) => (
                <div className="row" key={m.id}>
                  <div className="row__main">
                    <p className="row__title">{m.name}</p>
                    <p className="row__sub num">
                      {fmt(m.totals.purines)} mg de purinas, {fmt(m.totals.calories)} kcal. {m.ingredients.map((i) => i.name).join(', ')}
                    </p>
                  </div>
                  <div className="row__end">
                    <button className="btn btn--sm btn--primary" onClick={() => setUseMeal(m)}>
                      Anotar
                    </button>
                    <button className="icon-btn icon-btn--quiet" onClick={() => setEditMeal(m)} aria-label={`Editar ${m.name}`}>
                      <Pencil />
                    </button>
                    <button
                      className="icon-btn icon-btn--quiet"
                      onClick={async () => (await ask({ title: `¿Sacar «${m.name}» del tesoro?`, confirm: 'Sacar', tone: 'danger' })) && deleteHoardItem(m)}
                      aria-label={`Borrar ${m.name}`}
                    >
                      <Trash2 />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty">
              <p>El tesoro está vacío.</p>
              <p className="muted">Guarda aquí tus comidas repetidas, o usa «Al tesoro» en cualquier comida del diario.</p>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="rows">
            {bottles.map((b) => (
              <div className="row" key={b.id}>
                <span className="bottle-emoji" aria-hidden="true">
                  {b.emoji ?? '🍶'}
                </span>
                <div className="row__main">
                  <p className="row__title">{b.name}</p>
                  <p className="row__sub">{fmtMl(b.ml)}</p>
                </div>
                <div className="row__end">
                  <button
                    className="btn btn--sm btn--primary"
                    onClick={() => {
                      drinkFrom(b, date);
                      toast(`+${fmtMl(b.ml)} de agua`, { tone: 'ok' });
                    }}
                  >
                    <GlassWater /> Tomar
                  </button>
                  <button className="icon-btn icon-btn--quiet" onClick={() => setEditBottle(b)} aria-label={`Editar ${b.name}`}>
                    <Pencil />
                  </button>
                  <button className="icon-btn icon-btn--quiet" onClick={() => deleteHoardItem(b)} aria-label={`Borrar ${b.name}`}>
                    <Trash2 />
                  </button>
                </div>
              </div>
            ))}
          </div>
          <button
            className="btn btn--soft"
            style={{ justifySelf: 'start' }}
            onClick={() => setEditBottle({ id: uid(), kind: 'bottle', name: '', ml: 500, emoji: '🍶', uses: 0, createdAt: 0, updatedAt: 0 })}
          >
            <Plus /> Nueva botella
          </button>
        </>
      )}

      {editMeal && <MealEditorSheet item={editMeal} onClose={() => setEditMeal(null)} />}
      {useMeal && <UseSheet item={useMeal} onClose={() => setUseMeal(null)} />}
      {editBottle && <BottleSheet item={editBottle} onClose={() => setEditBottle(null)} />}
      {picking && (
        <IngredientPicker
          mode="meal"
          onClose={() => setPicking(false)}
          onDone={(r) => {
            putLibrary(r.upserts);
            setPicking(false);
            setEditMeal({ ...blankMeal(), name: r.name ?? '', ingredients: r.ingredients, totals: mealTotals(r.ingredients) });
          }}
        />
      )}
    </div>
  );
}
