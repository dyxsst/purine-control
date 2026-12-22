import { useMemo, useState } from 'react';
import { ArrowLeft, PencilLine, Plus, ScanBarcode, Search, Trash2 } from 'lucide-react';
import { NumberField, Sheet, guardClose } from '../../components/ui';
import { useApp } from '../../data/store';
import { NO_PURINE_DATA, PURINE_REFERENCE, REFERENCE_CITATION, purineTag, type PurineRef } from '../../data/purineReference';
import type { Ingredient, LibraryItem, MealMethod, Nutrients } from '../../lib/types';
import { NUTRIENT_KEYS } from '../../lib/types';
import { matchesQuery, normalizeKey } from '../../lib/normalize';
import { fmt, NUTRIENTS, NUTRIENT_ORDER, zeroNutrients } from '../../lib/nutrients';
import { scalePer100 } from '../../lib/recalc';
import { uid } from '../../lib/id';
import { analyzeMeal } from '../../ai/analyze';
import { useAI } from './hooks';
import BarcodeScanner from './BarcodeScanner';
import type { BarcodeResult } from './barcode';

export interface PickResult {
  ingredients: Ingredient[];
  upserts: LibraryItem[];
  name?: string;
  method: MealMethod;
}

type Candidate = { kind: 'pantry'; item: LibraryItem; note?: string } | { kind: 'reference'; ref: PurineRef };

function buildIngredient(item: LibraryItem, quantity: number, unit: string, grams: number): Ingredient {
  return {
    id: uid(8),
    name: item.name,
    key: item.key,
    quantity,
    unit,
    grams,
    per100: item.per100,
    nutrients: scalePer100(item.per100, grams),
    source: item.source === 'manual' ? 'manual' : item.source === 'barcode' ? 'barcode' : 'library',
    purineSource: item.purineSource,
  };
}

function BandTag({ mg, unknown }: { mg: number; unknown?: boolean }) {
  const t = purineTag(mg, unknown);
  return <span className={`tag tag--${t.tone}`}>{t.label}</span>;
}

function AmountStep({ cand, mode, busy, onAdd }: { cand: Candidate; mode: 'meal' | 'add'; busy: boolean; onAdd: (qty: number, unit: string, grams: number) => void }) {
  const ai = useAI();
  const item = cand.kind === 'pantry' ? cand.item : null;
  const portions = Object.entries(item?.portions ?? {});
  const [unit, setUnit] = useState(portions[0]?.[0] ?? 'g');
  const [qty, setQty] = useState(portions.length ? 1 : 100);
  const per100: Nutrients = item ? item.per100 : { ...zeroNutrients(), purines: cand.kind === 'reference' ? cand.ref.mg : 0 };
  // ml counts as grams (close enough for drinks); other units use the pantry's learned portions.
  const byWeight = unit === 'g' || unit === 'ml';
  const grams = byWeight ? qty : (item?.portions?.[unit] ?? 1) * qty;
  const preview = scalePer100(per100, grams);
  const name = item ? item.name : cand.kind === 'reference' ? cand.ref.name : '';
  const noPurines = item?.purineSource === NO_PURINE_DATA;

  return (
    <div className="stack">
      <div className="amount-card">
        <p className="amount-card__name">{name}</p>
        <p className="inline">
          <BandTag mg={per100.purines} unknown={noPurines} />
          <span className="muted num" style={{ fontSize: 'var(--t-sm)' }}>
            {noPurines ? 'Sin dato de purinas' : `${fmt(per100.purines)} mg de purinas`} y {fmt(per100.calories)} kcal por 100 g
          </span>
        </p>
        {cand.kind === 'pantry' && cand.note && <p className="muted" style={{ fontSize: 'var(--t-xs)' }}>{cand.note}</p>}
        {cand.kind === 'reference' && (
          <p className="muted" style={{ fontSize: 'var(--t-xs)' }}>
            Purinas de {REFERENCE_CITATION}.{' '}
            {ai.available ? 'Calcularé calorías y macros con IA al añadirlo.' : 'Sin IA no tengo calorías ni macros: podrás completarlos en la despensa.'}
          </p>
        )}
      </div>
      <div className="field-row">
        <label className="field">
          <span>Cantidad</span>
          <NumberField value={qty} onValue={setQty} />
        </label>
        <label className="field">
          <span>Unidad</span>
          <select
            value={unit}
            onChange={(e) => {
              const u = e.target.value;
              setUnit(u);
              setQty(u === 'g' || u === 'ml' ? Math.round(grams) || 100 : 1);
            }}
          >
            <option value="g">gramos</option>
            <option value="ml">mililitros</option>
            {portions.map(([u, g]) => (
              <option key={u} value={u}>
                {u} ({g} g)
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="amount-preview num">
        {fmt(grams)} g: <strong>{fmt(preview.purines)} mg</strong> de purinas, {fmt(preview.calories)} kcal
      </p>
      <button className="btn btn--primary btn--block" disabled={busy || !(grams > 0)} onClick={() => onAdd(qty, unit, Math.round(grams * 10) / 10)}>
        {busy ? <span className="spinner" /> : <Plus />}
        {mode === 'add' ? 'Añadir a la comida' : 'Añadir al plato'}
      </button>
    </div>
  );
}

function ManualStep({ initialName, barcode, onCreate }: { initialName: string; barcode?: string; onCreate: (item: LibraryItem) => void }) {
  const [name, setName] = useState(initialName);
  const [values, setValues] = useState<Record<string, string>>({});
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        const per100 = zeroNutrients();
        for (const k of NUTRIENT_KEYS) per100[k] = Math.max(0, Number(values[k] || 0));
        const now = Date.now();
        onCreate({ key: normalizeKey(name), name: name.trim(), aliases: [], per100, source: 'manual', locked: true, barcode, uses: 0, lastUsed: now, updatedAt: now });
      }}
    >
      <label className="field">
        <span>Nombre</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="p. ej. Galletas de avena" required />
      </label>
      <p className="muted" style={{ fontSize: 'var(--t-sm)' }}>Valores por 100 g (los de la etiqueta, si la tienes):</p>
      <div className="nutrient-grid">
        {NUTRIENT_ORDER.map((k) => (
          <label className="field" key={k}>
            <span>
              {NUTRIENTS[k].label} ({NUTRIENTS[k].unit})
            </span>
            <input type="number" inputMode="decimal" min={0} step="any" value={values[k] ?? ''} onChange={(e) => setValues({ ...values, [k]: e.target.value })} />
          </label>
        ))}
      </div>
      <button className="btn btn--primary btn--block">Guardar en la despensa</button>
    </form>
  );
}

export default function IngredientPicker({
  mode,
  onClose,
  onDone,
  initialItem,
  initialQuery = '',
  startWith = 'search',
}: {
  mode: 'meal' | 'add';
  onClose: () => void;
  onDone: (r: PickResult) => void;
  initialItem?: LibraryItem;
  initialQuery?: string;
  startWith?: 'search' | 'barcode';
}) {
  const library = useApp((s) => s.library);
  const ai = useAI();
  const firstView = initialItem ? 'amount' : startWith;
  const [view, setView] = useState<'search' | 'amount' | 'barcode' | 'manual' | 'missing'>(firstView);
  const [query, setQuery] = useState(initialQuery);
  const [cand, setCand] = useState<Candidate | null>(initialItem ? { kind: 'pantry', item: initialItem } : null);
  const [picked, setPicked] = useState<{ ingredient: Ingredient; upsert: LibraryItem }[]>([]);
  const [mealName, setMealName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usedBarcode, setUsedBarcode] = useState(startWith === 'barcode');
  const [missingCode, setMissingCode] = useState<string | undefined>();

  const results = useMemo(() => {
    const items = [...library.values()];
    const q = query.trim();
    const pantry = q
      ? items.filter((i) => matchesQuery([i.name, ...i.aliases].join(' '), q)).slice(0, 20)
      : items.sort((a, b) => (b.lastUsed || 0) - (a.lastUsed || 0)).slice(0, 12);
    const inPantry = new Set(items.map((i) => i.key));
    const refs = q ? PURINE_REFERENCE.filter((r) => !inPantry.has(normalizeKey(r.name)) && matchesQuery([r.name, ...r.aliases].join(' '), q)).slice(0, 10) : [];
    return { pantry, refs };
  }, [library, query]);

  const finish = (list: { ingredient: Ingredient; upsert: LibraryItem }[]) => {
    const upserts = new Map<string, LibraryItem>();
    for (const p of list) {
      const prev = upserts.get(p.upsert.key);
      upserts.set(p.upsert.key, prev ? { ...p.upsert, uses: prev.uses + 1 } : p.upsert);
    }
    const names = list.map((p) => p.ingredient.name);
    const fallback = names.length <= 2 ? names.join(' y ') : `${names.slice(0, 2).join(', ')} y más`;
    onDone({
      ingredients: list.map((p) => p.ingredient),
      upserts: [...upserts.values()],
      name: mealName.trim() || fallback,
      method: usedBarcode ? 'barcode' : 'manual',
    });
  };

  const add = async (qty: number, unit: string, grams: number) => {
    if (!cand) return;
    setError(null);
    let entry: { ingredient: Ingredient; upsert: LibraryItem };
    if (cand.kind === 'pantry') {
      entry = { ingredient: buildIngredient(cand.item, qty, unit, grams), upsert: { ...cand.item, uses: (cand.item.uses || 0) + 1, lastUsed: Date.now() } };
    } else if (ai.available) {
      setBusy(true);
      try {
        const r = await analyzeMeal({ text: `${grams} g de ${cand.ref.name} (${cand.ref.basis})`, images: [] }, library);
        entry = { ingredient: r.ingredients[0], upsert: r.upserts.find((u) => u.key === r.ingredients[0].key) ?? r.upserts[0] };
      } catch (err) {
        setError((err as Error).message);
        return;
      } finally {
        setBusy(false);
      }
    } else {
      const now = Date.now();
      const item: LibraryItem = {
        key: normalizeKey(cand.ref.name),
        name: cand.ref.name,
        aliases: cand.ref.aliases,
        per100: { ...zeroNutrients(), purines: cand.ref.mg },
        source: 'reference',
        purineSource: REFERENCE_CITATION,
        uses: 1,
        lastUsed: now,
        updatedAt: now,
      };
      entry = { ingredient: buildIngredient(item, qty, unit, grams), upsert: item };
    }
    if (mode === 'add') {
      onDone({ ingredients: [entry.ingredient], upserts: [entry.upsert], method: usedBarcode ? 'barcode' : 'manual' });
      return;
    }
    setPicked((p) => [...p, entry]);
    setCand(null);
    setQuery('');
    setView('search');
  };

  const onBarcode = (r: BarcodeResult) => {
    setUsedBarcode(true);
    if (r.kind === 'missing') {
      setMissingCode(r.code);
      setView('missing');
      return;
    }
    const note = r.kind === 'new' ? [r.purineNote, r.servingLabel ? `Porción en la etiqueta: ${r.servingLabel}.` : ''].filter(Boolean).join(' ') : undefined;
    setCand({ kind: 'pantry', item: r.item, note });
    setView('amount');
  };

  const back = view !== 'search' && (
    <button className="btn btn--quiet btn--sm" onClick={() => setView('search')}>
      <ArrowLeft /> Volver
    </button>
  );

  const close = guardClose(picked.length > 0, onClose, picked.length === 1 ? 'El ingrediente que elegiste no se anota.' : `Los ${picked.length} ingredientes que elegiste no se anotan.`);

  const title = view === 'barcode' ? 'Escanear código' : view === 'manual' ? 'Crear ingrediente' : mode === 'add' ? 'Añadir ingrediente' : 'Armar desde la despensa';

  return (
    <Sheet
      title={title}
      onClose={close}
      onBack={view === 'search' || view === firstView ? undefined : () => setView('search')}
      actions={
        mode === 'meal' && picked.length > 0 && view === 'search' ? (
          <button className="btn btn--primary btn--block" onClick={() => finish(picked)}>
            Anotar comida ({fmt(picked.reduce((s, p) => s + p.ingredient.nutrients.purines, 0))} mg de purinas)
          </button>
        ) : undefined
      }
    >
      {back}
      {error && <p className="callout callout--danger" style={{ marginTop: 8 }}>{error}</p>}

      {view === 'search' && (
        <div className="stack">
          {mode === 'meal' && picked.length > 0 && (
            <div className="stack-sm">
              <label className="field">
                <span>Nombre de la comida (opcional)</span>
                <input value={mealName} onChange={(e) => setMealName(e.target.value)} placeholder="p. ej. Desayuno de siempre" />
              </label>
              <div className="rows">
                {picked.map((p, i) => (
                  <div className="row" key={p.ingredient.id}>
                    <div className="row__main">
                      <p className="row__title">{p.ingredient.name}</p>
                      <p className="row__sub num">
                        {fmt(p.ingredient.grams)} g, {fmt(p.ingredient.nutrients.purines)} mg de purinas
                      </p>
                    </div>
                    <button className="icon-btn icon-btn--quiet" aria-label={`Quitar ${p.ingredient.name}`} onClick={() => setPicked(picked.filter((_, j) => j !== i))}>
                      <Trash2 />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
          <label className="search">
            <Search aria-hidden="true" />
            <input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar en la despensa y la tabla de purinas" aria-label="Buscar ingrediente" data-autofocus />
          </label>
          <div className="inline">
            <button className="btn btn--soft btn--sm" onClick={() => setView('barcode')}>
              <ScanBarcode /> Escanear código
            </button>
            <button className="btn btn--soft btn--sm" onClick={() => setView('manual')}>
              <PencilLine /> Crear a mano
            </button>
          </div>
          {results.pantry.length > 0 && (
            <div className="stack-sm">
              <p className="field-label">{query.trim() ? 'En tu despensa' : 'Usados hace poco'}</p>
              <div className="rows">
                {results.pantry.map((i) => (
                  <button className="row" key={i.key} onClick={() => (setCand({ kind: 'pantry', item: i }), setView('amount'))}>
                    <div className="row__main">
                      <p className="row__title">{i.name}</p>
                      <p className="row__sub num">
                        {i.purineSource === NO_PURINE_DATA ? 'Sin dato de purinas' : `${fmt(i.per100.purines)} mg de purinas por 100 g`}
                      </p>
                    </div>
                    <BandTag mg={i.per100.purines} unknown={i.purineSource === NO_PURINE_DATA} />
                  </button>
                ))}
              </div>
            </div>
          )}
          {results.refs.length > 0 && (
            <div className="stack-sm">
              <p className="field-label">Tabla de referencia de purinas</p>
              <div className="rows">
                {results.refs.map((r) => (
                  <button className="row" key={r.id} onClick={() => (setCand({ kind: 'reference', ref: r }), setView('amount'))}>
                    <div className="row__main">
                      <p className="row__title">{r.name}</p>
                      <p className="row__sub num">
                        {fmt(r.mg)} mg por 100 g, {r.basis}
                      </p>
                    </div>
                    <BandTag mg={r.mg} />
                  </button>
                ))}
              </div>
            </div>
          )}
          {!results.pantry.length && !results.refs.length && (
            <div className="empty">
              <p>{query.trim() ? `No encontré «${query.trim()}».` : 'Tu despensa todavía está vacía.'}</p>
              <p className="muted">{query.trim() ? 'Créalo a mano o escanea su código.' : 'Cada comida que anotes con IA la va llenando.'}</p>
            </div>
          )}
        </div>
      )}

      {view === 'amount' && cand && <AmountStep cand={cand} mode={mode} busy={busy} onAdd={add} />}
      {view === 'barcode' && <BarcodeScanner onResult={onBarcode} />}
      {view === 'manual' && (
        <ManualStep
          initialName={query}
          barcode={missingCode}
          onCreate={(item) => {
            setCand({ kind: 'pantry', item, note: 'Ingrediente nuevo, verificado por ti.' });
            setView('amount');
          }}
        />
      )}
      {view === 'missing' && (
        <div className="empty">
          <p>El código {missingCode} no está en Open Food Facts.</p>
          <p className="muted">Créalo a mano con los datos de la etiqueta, o cierra esto y tómale una foto a la etiqueta desde el diario.</p>
          <button className="btn btn--primary" onClick={() => setView('manual')}>
            <PencilLine /> Crear a mano
          </button>
        </div>
      )}
    </Sheet>
  );
}
