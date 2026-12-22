import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, BadgeCheck, Merge, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import { NumberField, Seg, Sheet, ask, guardClose } from '../../components/ui';
import { deletePantryItem, mergePantryItems, putLibrary, updatePantryItem, type PropagateScope } from '../../data/actions';
import { getRepo, toast, useApp } from '../../data/store';
import { NO_PURINE_DATA, PURINE_REFERENCE, REFERENCE_CITATION, purineTag, type RefGroup } from '../../data/purineReference';
import { analyzeMeal } from '../../ai/analyze';
import { addDays, todayKey } from '../../lib/dates';
import { matchesQuery, normalizeKey } from '../../lib/normalize';
import { fmt, NUTRIENT_ORDER, NUTRIENTS, zeroNutrients } from '../../lib/nutrients';
import type { LibraryItem, Nutrients } from '../../lib/types';
import { stamp } from '../../lib/id';
import { defaultAbv, groupOf, IMPACT_GROUP_KEYS, IMPACT_GROUPS, IMPACT_LEVELS, type ImpactGroup } from '../../data/impact';
import { useAI } from '../shared/hooks';
import { ImpactTag } from '../shared/Impact';
import { duplicateGroups, tableFixes } from '../../data/pantryReview';
import ReviewSheet from './ReviewSheet';
import '../lair/lair.css';
import './pantry.css';

const SOURCE_LABEL: Record<LibraryItem['source'], string> = {
  library: 'Despensa',
  reference: 'Referencia',
  ai: 'Estimado con IA',
  label: 'Etiqueta',
  barcode: 'Código de barras',
  manual: 'Verificado',
  import: 'De la versión 1',
};

function Band({ mg, unknown }: { mg: number; unknown?: boolean }) {
  const t = purineTag(mg, unknown);
  return <span className={`tag tag--${t.tone}`}>{t.label}</span>;
}

function EditSheet({ item, onClose }: { item: LibraryItem; onClose: () => void }) {
  const [name, setName] = useState(item.name);
  const [aliases, setAliases] = useState(item.aliases.join(', '));
  const [values, setValues] = useState<Nutrients>(item.per100);
  const [portions, setPortions] = useState<[string, string][]>(Object.entries(item.portions ?? {}).map(([u, g]) => [u, String(g)]));
  const [locked, setLocked] = useState(!!item.locked);
  const inferred = groupOf({ name: item.name });
  const [group, setGroup] = useState<ImpactGroup>(groupOf(item));
  const [abv, setAbv] = useState(item.abv !== undefined ? String(item.abv) : '');
  const [scope, setScope] = useState<PropagateScope>('none');
  const [counts, setCounts] = useState<Record<PropagateScope, number> | null>(null);
  const [busy, setBusy] = useState(false);
  const form = JSON.stringify([name, aliases, values, portions, locked, group, abv]);
  const [saved] = useState(form);

  useEffect(() => {
    getRepo()
      .getDaysWithKey(item.key)
      .then((days) => {
        const count = (from: string) => days.filter((d) => d.date >= from).reduce((n, d) => n + Object.values(d.meals).filter((m) => m.ingredients.some((i) => i.key === item.key)).length, 0);
        setCounts({ none: 0, week: count(addDays(todayKey(), -6)), month: count(addDays(todayKey(), -29)), all: count('0000') });
      })
      .catch(() => setCounts(null));
  }, [item.key]);

  const per100: Nutrients = zeroNutrients();
  for (const k of NUTRIENT_ORDER) per100[k] = Math.max(0, values[k] || 0);
  const changedValues = NUTRIENT_ORDER.some((k) => per100[k] !== item.per100[k]);

  const save = async () => {
    setBusy(true);
    try {
      const patch: Partial<LibraryItem> = {
        name: name.trim() || item.name,
        aliases: aliases
          .split(',')
          .map((a) => a.trim())
          .filter(Boolean),
        per100,
        portions: Object.fromEntries(portions.filter(([u, g]) => u.trim() && Number(g) > 0).map(([u, g]) => [u.trim().toLowerCase(), Math.round(Number(g))])),
        locked: locked || undefined,
        // Keep the group explicit only when it was set before or differs from the name rules.
        group: item.group || group !== inferred ? group : undefined,
        abv: group === 'alcohol' && Number(abv) > 0 && Number(abv) < 80 ? Math.round(Number(abv) * 10) / 10 : undefined,
        source: changedValues ? 'manual' : item.source,
        purineSource: per100.purines !== item.per100.purines ? 'Corregido por ti' : item.purineSource,
      };
      const n = await updatePantryItem(item, patch, changedValues || patch.name !== item.name ? scope : 'none');
      toast(n ? `Guardado. Actualicé ${n} ${n === 1 ? 'comida' : 'comidas'}.` : 'Guardado. Las próximas comidas usan estos valores.', { tone: 'ok' });
      onClose();
    } catch {
      toast('No pude guardar. Revisa la conexión.', { tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      title={item.name}
      subtitle={`${SOURCE_LABEL[item.source]}${item.purineSource ? `. Purinas: ${item.purineSource}` : ''}`}
      onClose={guardClose(form !== saved, onClose)}
      actions={
        <>
          <button
            className="btn btn--danger"
            onClick={async () => {
              if (await ask({ title: `¿Sacar «${item.name}» de la despensa?`, body: 'Las comidas ya anotadas conservan sus valores. La próxima vez que lo comas, la IA lo estimará de nuevo.', confirm: 'Sacar', tone: 'danger' })) {
                deletePantryItem(item);
                onClose();
              }
            }}
          >
            <Trash2 />
          </button>
          <button className="btn btn--quiet" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn--primary" onClick={save} disabled={busy}>
            {busy ? <span className="spinner" /> : null} Guardar
          </button>
        </>
      }
    >
      <div className="stack">
        <label className="field">
          <span>Nombre</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span>Otros nombres (separados por coma)</span>
          <input value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="p. ej. banano, banana" />
        </label>
        <div className="field-row">
          <label className="field">
            <span>Impacto en la gota</span>
            <select className="input" value={group} onChange={(e) => setGroup(e.target.value as ImpactGroup)}>
              {IMPACT_GROUP_KEYS.map((g) => (
                <option key={g} value={g}>
                  {IMPACT_GROUPS[g].label} ({IMPACT_LEVELS[IMPACT_GROUPS[g].level].short.toLowerCase()})
                </option>
              ))}
            </select>
          </label>
          {group === 'alcohol' && (
            <label className="field">
              <span>Alcohol (% vol.)</span>
              <input type="number" inputMode="decimal" min={0} max={80} step="any" value={abv} placeholder={String(defaultAbv(name))} onChange={(e) => setAbv(e.target.value)} />
            </label>
          )}
        </div>
        <p className="muted" style={{ fontSize: 'var(--t-xs)', marginTop: -8 }}>
          {IMPACT_GROUPS[group].why} Cambiarlo afecta también a las comidas ya anotadas.
        </p>
        <p className="field-label">Valores por 100 g</p>
        <div className="nutrient-grid">
          {NUTRIENT_ORDER.map((k) => (
            <label className="field" key={k}>
              <span>
                {NUTRIENTS[k].label} ({NUTRIENTS[k].unit})
              </span>
              <NumberField value={values[k]} onValue={(n) => setValues({ ...values, [k]: n })} />
            </label>
          ))}
        </div>
        <div className="stack-sm">
          <p className="field-label">Porciones</p>
          {portions.map(([u, g], i) => (
            <div className="inline" key={i}>
              <input className="input grow" value={u} onChange={(e) => setPortions(portions.map((p, j) => (j === i ? [e.target.value, p[1]] : p)))} placeholder="unidad, taza, rebanada…" aria-label="Porción" />
              <input className="input" style={{ width: 90 }} type="number" inputMode="decimal" value={g} onChange={(e) => setPortions(portions.map((p, j) => (j === i ? [p[0], e.target.value] : p)))} aria-label="Gramos" />
              <span className="muted">g</span>
              <button className="icon-btn icon-btn--quiet" onClick={() => setPortions(portions.filter((_, j) => j !== i))} aria-label="Quitar porción">
                <Trash2 />
              </button>
            </div>
          ))}
          <button className="btn btn--soft btn--sm" style={{ justifySelf: 'start' }} onClick={() => setPortions([...portions, ['', '']])}>
            <Plus /> Añadir porción
          </button>
        </div>
        <label className="switch-row">
          <input type="checkbox" checked={locked} onChange={(e) => setLocked(e.target.checked)} />
          <span>
            Verificado por mí
            <small>La IA y las etiquetas nunca cambiarán estos valores.</small>
          </span>
        </label>
        {changedValues && (
          <div className="stack-sm">
            <p className="field-label">¿Aplicar a comidas ya anotadas?</p>
            <Seg
              label="Aplicar a comidas anteriores"
              value={scope}
              onChange={setScope}
              options={[
                { value: 'none', label: 'No' },
                { value: 'week', label: `7 días${counts ? ` (${counts.week})` : ''}` },
                { value: 'month', label: `30 días${counts ? ` (${counts.month})` : ''}` },
                { value: 'all', label: `Todas${counts ? ` (${counts.all})` : ''}` },
              ]}
            />
          </div>
        )}
      </div>
    </Sheet>
  );
}

function MergeSheet({ items, onClose, onDone }: { items: LibraryItem[]; onClose: () => void; onDone: () => void }) {
  const [primary, setPrimary] = useState(items[0].key);
  const [average, setAverage] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet
      title={`Fusionar ${items.length} ingredientes`}
      subtitle="Útil para duplicados, como «Chicken» y «Pollo»."
      onClose={onClose}
      actions={
        <>
          <button className="btn btn--quiet" onClick={onClose}>
            Cancelar
          </button>
          <button
            className="btn btn--primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const p = items.find((i) => i.key === primary)!;
                const n = await mergePantryItems(
                  p,
                  items.filter((i) => i.key !== primary),
                  average,
                );
                toast(`Fusionados en «${p.name}». Actualicé ${n} ${n === 1 ? 'comida' : 'comidas'}.`, { tone: 'ok' });
                onDone();
              } catch {
                toast('No pude fusionar. Revisa la conexión.', { tone: 'danger' });
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? <span className="spinner" /> : <Merge />} Fusionar
          </button>
        </>
      }
    >
      <div className="stack">
        <p className="field-label">¿Cuál se queda con su nombre?</p>
        <div className="rows">
          {items.map((i) => (
            <label className="row" key={i.key}>
              <input type="radio" name="primary" checked={primary === i.key} onChange={() => setPrimary(i.key)} style={{ accentColor: 'var(--primary)' }} />
              <div className="row__main">
                <p className="row__title">{i.name}</p>
                <p className="row__sub num">
                  {fmt(i.per100.purines)} mg de purinas, {fmt(i.per100.calories)} kcal por 100 g; usado {i.uses} veces
                </p>
              </div>
            </label>
          ))}
        </div>
        <Seg
          label="Valores"
          value={average ? 'avg' : 'keep'}
          onChange={(v) => setAverage(v === 'avg')}
          options={[
            { value: 'keep', label: 'Usar los del elegido' },
            { value: 'avg', label: 'Promediar todos' },
          ]}
        />
        <p className="muted" style={{ fontSize: 'var(--t-sm)' }}>Todas las comidas que usen cualquiera de ellos pasan al elegido y se recalculan.</p>
      </div>
    </Sheet>
  );
}

const REF_GROUPS: RefGroup[] = ['Carnes', 'Vísceras', 'Embutidos', 'Pescados', 'Mariscos', 'Huevos y lácteos', 'Legumbres y soya', 'Cereales', 'Verduras', 'Hongos', 'Frutas', 'Salsas y otros'];

function ReferenceTable({ query }: { query: string }) {
  const library = useApp((s) => s.library);
  const ai = useAI();
  const [adding, setAdding] = useState<string | null>(null);
  const rows = PURINE_REFERENCE.filter((r) => !query.trim() || matchesQuery([r.name, ...r.aliases, r.group].join(' '), query));

  const add = async (id: string) => {
    const ref = PURINE_REFERENCE.find((r) => r.id === id)!;
    setAdding(id);
    try {
      if (ai.available) {
        const r = await analyzeMeal({ text: `100 g de ${ref.name} (${ref.basis})`, images: [] }, library);
        putLibrary(r.upserts);
      } else {
        const now = stamp();
        putLibrary([{ key: normalizeKey(ref.name), name: ref.name, aliases: ref.aliases, per100: { ...zeroNutrients(), purines: ref.mg }, source: 'reference', purineSource: REFERENCE_CITATION, uses: 0, lastUsed: now, updatedAt: now }]);
      }
      toast(`«${ref.name}» está en tu despensa`, { tone: 'ok' });
    } catch (err) {
      toast((err as Error).message, { tone: 'danger' });
    } finally {
      setAdding(null);
    }
  };

  return (
    <div className="stack">
      <p className="muted" style={{ fontSize: 'var(--t-sm)' }}>
        Purinas totales en mg por 100 g, medidas por HPLC ({REFERENCE_CITATION}). Cuando la IA reconoce uno de estos alimentos, usa este valor en vez de adivinar.
      </p>
      {REF_GROUPS.map((g) => {
        const list = rows.filter((r) => r.group === g);
        if (!list.length) return null;
        return (
          <div key={g} className="stack-sm">
            <h3 className="ref-group">{g}</h3>
            <div className="rows">
              {list.map((r) => {
                const inPantry = library.has(normalizeKey(r.name));
                return (
                  <div className="row" key={r.id}>
                    <div className="row__main">
                      <p className="row__title">{r.name}</p>
                      <p className="row__sub">
                        {r.basis}
                        {r.note ? `. ${r.note}` : ''}
                      </p>
                    </div>
                    <span className="num ref-mg">{fmt(r.mg, r.mg < 10 ? 1 : 0)} mg</span>
                    <Band mg={r.mg} />
                    <button className="icon-btn icon-btn--quiet" disabled={inPantry || adding === r.id} onClick={() => add(r.id)} aria-label={inPantry ? `${r.name} ya está en tu despensa` : `Añadir ${r.name} a la despensa`}>
                      {adding === r.id ? <span className="spinner" /> : inPantry ? <BadgeCheck /> : <Plus />}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

type Filter = 'all' | 'verified' | 'estimated' | 'high';

export default function PantryPage() {
  const library = useApp((s) => s.library);
  const [tab, setTab] = useState<'pantry' | 'reference'>('pantry');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<'uses' | 'purines' | 'az'>('uses');
  const [groupFilter, setGroupFilter] = useState<ImpactGroup | 'all'>('all');
  const [editing, setEditing] = useState<LibraryItem | null>(null);
  const [merging, setMerging] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [showMerge, setShowMerge] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const review = useMemo(() => ({ fixes: tableFixes(library.values()), groups: duplicateGroups(library.values()) }), [library]);
  const reviewParts = [
    review.fixes.length && `${review.fixes.length} ${review.fixes.length === 1 ? 'valor distinto' : 'valores distintos'} a la tabla de referencia`,
    review.groups.length && `${review.groups.length} ${review.groups.length === 1 ? 'grupo' : 'grupos'} de repetidos`,
  ].filter(Boolean);

  const items = useMemo(() => {
    let list = [...library.values()];
    if (query.trim()) list = list.filter((i) => matchesQuery([i.name, ...i.aliases].join(' '), query));
    if (filter === 'verified') list = list.filter((i) => i.locked || i.source === 'manual');
    if (filter === 'estimated') list = list.filter((i) => i.source === 'ai' || i.source === 'import');
    if (filter === 'high') list = list.filter((i) => i.per100.purines > 100);
    if (groupFilter !== 'all') list = list.filter((i) => groupOf(i) === groupFilter);
    return list.sort((a, b) => (sort === 'purines' ? b.per100.purines - a.per100.purines : sort === 'az' ? a.name.localeCompare(b.name, 'es') : b.uses - a.uses || a.name.localeCompare(b.name, 'es')));
  }, [library, query, filter, sort, groupFilter]);
  const groupCounts = useMemo(() => {
    const c = new Map<ImpactGroup, number>();
    for (const i of library.values()) c.set(groupOf(i), (c.get(groupOf(i)) ?? 0) + 1);
    return c;
  }, [library]);

  return (
    <div className="page pantry">
      <Link className="btn btn--quiet btn--sm" to="/guarida" style={{ justifySelf: 'start' }}>
        <ArrowLeft /> Guarida
      </Link>
      <header className="page-head">
        <div>
          <h1 className="page-title">La despensa</h1>
          <p className="page-sub">Lo que Ember ya sabe de cada ingrediente. Corrige un valor aquí y las comidas nuevas lo usan.</p>
        </div>
      </header>
      <Seg
        label="Vista"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'pantry', label: `Tu despensa (${library.size})` },
          { value: 'reference', label: 'Tabla de purinas' },
        ]}
      />
      {tab === 'pantry' && reviewParts.length > 0 && (
        <div className="callout review-callout">
          <p>Hay {reviewParts.join(' y ')}.</p>
          <button className="btn btn--sm btn--primary" onClick={() => setReviewing(true)}>
            <BadgeCheck /> Revisar
          </button>
        </div>
      )}
      {reviewing && <ReviewSheet fixes={review.fixes} groups={review.groups} onClose={() => setReviewing(false)} />}
      <label className="search">
        <Search aria-hidden="true" />
        <input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tab === 'pantry' ? 'Buscar ingrediente' : 'Buscar alimento o grupo'} aria-label="Buscar" />
      </label>

      {tab === 'reference' ? (
        <ReferenceTable query={query} />
      ) : (
        <>
          <div className="spread" style={{ flexWrap: 'wrap' }}>
            <div className="toggles">
              {(
                [
                  ['all', 'Todos'],
                  ['estimated', 'Estimados'],
                  ['verified', 'Verificados'],
                  ['high', 'Más de 100 mg'],
                ] as [Filter, string][]
              ).map(([f, l]) => (
                <button key={f} className="chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                  {l}
                </button>
              ))}
            </div>
            <div className="inline">
              <select className="input" style={{ width: 'auto', minHeight: 36 }} value={groupFilter} onChange={(e) => setGroupFilter(e.target.value as typeof groupFilter)} aria-label="Grupo">
                <option value="all">Todos los grupos</option>
                {IMPACT_GROUP_KEYS.filter((g) => groupCounts.get(g)).map((g) => (
                  <option key={g} value={g}>
                    {IMPACT_GROUPS[g].label} ({groupCounts.get(g)})
                  </option>
                ))}
              </select>
              <select className="input" style={{ width: 'auto', minHeight: 36 }} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Ordenar">
                <option value="uses">Más usados</option>
                <option value="purines">Más purinas</option>
                <option value="az">A–Z</option>
              </select>
            </div>
          </div>
          <div className="inline">
            <button className={`btn btn--sm ${merging ? 'btn--primary' : ''}`} onClick={() => (setMerging(!merging), setSelected([]))} disabled={library.size < 2}>
              <Merge /> {merging ? 'Cancelar fusión' : 'Fusionar duplicados'}
            </button>
            {merging && (
              <button className="btn btn--sm btn--primary" disabled={selected.length < 2} onClick={() => setShowMerge(true)}>
                Fusionar {selected.length}
              </button>
            )}
          </div>
          {items.length ? (
            <div className="rows">
              {items.map((i) => (
                <button
                  key={i.key}
                  className="row"
                  aria-pressed={merging ? selected.includes(i.key) : undefined}
                  onClick={() => (merging ? setSelected((s) => (s.includes(i.key) ? s.filter((k) => k !== i.key) : [...s, i.key])) : setEditing(i))}
                >
                  {merging && <input type="checkbox" readOnly checked={selected.includes(i.key)} tabIndex={-1} style={{ accentColor: 'var(--primary)', width: 18, height: 18 }} />}
                  <div className="row__main">
                    <p className="row__title">
                      {i.name} {i.locked && <BadgeCheck className="verified" aria-label="Verificado" />}
                      <ImpactTag group={groupOf(i)} />
                    </p>
                    <p className="row__sub num">
                      {IMPACT_GROUPS[groupOf(i)].label}. {i.purineSource === NO_PURINE_DATA ? 'Sin dato de purinas' : `${fmt(i.per100.purines)} mg de purinas`} y {fmt(i.per100.calories)} kcal por 100 g. {SOURCE_LABEL[i.source]}
                      {i.uses ? `, usado ${i.uses} ${i.uses === 1 ? 'vez' : 'veces'}` : ''}
                    </p>
                  </div>
                  <Band mg={i.per100.purines} unknown={i.purineSource === NO_PURINE_DATA} />
                </button>
              ))}
            </div>
          ) : (
            <div className="empty">
              <Sparkles />
              <p>{library.size ? 'Nada coincide con ese filtro.' : 'Tu despensa está vacía.'}</p>
              <p className="muted">Cada comida que anotes con IA agrega sus ingredientes aquí. También puedes traerlos desde la tabla de purinas.</p>
            </div>
          )}
        </>
      )}
      {editing && <EditSheet item={editing} onClose={() => setEditing(null)} />}
      {showMerge && (
        <MergeSheet
          items={selected.map((k) => library.get(k)!).filter(Boolean)}
          onClose={() => setShowMerge(false)}
          onDone={() => {
            setShowMerge(false);
            setMerging(false);
            setSelected([]);
          }}
        />
      )}
    </div>
  );
}
