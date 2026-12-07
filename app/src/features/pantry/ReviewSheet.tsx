import { useState } from 'react';
import { BadgeCheck, Merge } from 'lucide-react';
import { Seg, Sheet } from '../../components/ui';
import { mergePantryItems, repairDayKeys, updatePantryItem, type PropagateScope } from '../../data/actions';
import type { DuplicateGroup, TableFix } from '../../data/pantryReview';
import { REFERENCE_CITATION } from '../../data/purineReference';
import { toast, useApp } from '../../data/store';
import { fmt } from '../../lib/nutrients';
import type { LibraryItem } from '../../lib/types';

const BASIS: Record<string, string> = { crudo: 'crudo', cocido: 'cocido', seco: 'seco', 'tal cual': '' };
const basisOf = (refName: string, basis: string) => (BASIS[basis] && !refName.toLowerCase().includes(BASIS[basis]) ? `, ${BASIS[basis]}` : '');
const mg = (n: number) => fmt(n, n < 10 ? 1 : 0);

/**
 * Applies the pantry review: measured purines for entries named like a reference food, and one
 * entry per food for duplicates. Verified entries never show up here.
 */
export default function ReviewSheet({ fixes: allFixes, groups: allGroups, onClose }: { fixes: TableFix[]; groups: DuplicateGroup[]; onClose: () => void }) {
  // Frozen at open: the lists would otherwise shrink while the changes land.
  const [plan] = useState(() => ({ fixes: allFixes, groups: allGroups }));
  const [fixOn, setFixOn] = useState(() => new Set(allFixes.map((f) => f.item.key)));
  const [groupOn, setGroupOn] = useState(() => new Set(allGroups.map((g) => g.primary.key)));
  const [scope, setScope] = useState<PropagateScope>('all');
  const [progress, setProgress] = useState('');
  const online = useApp((s) => s.online);
  const busy = !!progress;
  const nFix = plan.fixes.filter((f) => fixOn.has(f.item.key)).length;
  const nGroup = plan.groups.filter((g) => groupOn.has(g.primary.key)).length;

  const toggle = (set: Set<string>, key: string) => {
    const next = new Set(set);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  };

  const apply = async () => {
    try {
      setProgress('Preparando…');
      await repairDayKeys();
      const updated = new Map<string, LibraryItem>();
      const fixes = plan.fixes.filter((f) => fixOn.has(f.item.key));
      for (const [i, f] of fixes.entries()) {
        setProgress(`Ajustando ${f.item.name} (${i + 1} de ${fixes.length})`);
        const patch: Partial<LibraryItem> = {
          per100: { ...f.item.per100, purines: f.ref.mg },
          purineSource: REFERENCE_CITATION,
          source: f.item.source === 'label' ? 'label' : 'reference',
        };
        await updatePantryItem(f.item, patch, scope);
        updated.set(f.item.key, { ...f.item, ...patch });
      }
      const groups = plan.groups.filter((g) => groupOn.has(g.primary.key));
      for (const [i, g] of groups.entries()) {
        setProgress(`Uniendo ${g.primary.name} (${i + 1} de ${groups.length})`);
        await mergePantryItems(
          updated.get(g.primary.key) ?? g.primary,
          g.others.map((o) => updated.get(o.key) ?? o),
          false,
        );
      }
      toast(`Listo: ajusté ${fixes.length} ${fixes.length === 1 ? 'ingrediente' : 'ingredientes'} y uní ${groups.length} ${groups.length === 1 ? 'grupo' : 'grupos'}.`, { tone: 'ok' });
      onClose();
    } catch (err) {
      console.error(err);
      toast('No pude terminar la revisión. Lo que alcancé a cambiar quedó guardado; vuelve a abrirla para seguir.', { tone: 'danger' });
      setProgress('');
    }
  };

  return (
    <Sheet
      title="Revisar la despensa"
      subtitle="Compara tus ingredientes con la tabla de purinas medidas y junta los repetidos. Los que verificaste no se tocan."
      onClose={busy ? () => undefined : onClose}
      actions={
        busy ? (
          <p className="review__progress" role="status">
            <span className="spinner" /> {progress}
          </p>
        ) : (
          <>
            <button className="btn btn--quiet" onClick={onClose}>
              Cancelar
            </button>
            <button className="btn btn--primary" onClick={apply} disabled={!online || (!nFix && !nGroup)}>
              Aplicar {nFix + nGroup} {nFix + nGroup === 1 ? 'cambio' : 'cambios'}
            </button>
          </>
        )
      }
    >
      <div className="stack">
        {!online && <p className="callout callout--warn">Necesitas conexión para aplicar la revisión.</p>}

        {plan.fixes.length > 0 && (
          <section className="stack review__section">
            <div className="spread">
              <h3 className="review__title">
                <BadgeCheck aria-hidden="true" /> Usar la tabla de referencia ({plan.fixes.length})
              </h3>
              <button className="btn btn--quiet btn--sm" onClick={() => setFixOn(fixOn.size ? new Set() : new Set(plan.fixes.map((f) => f.item.key)))}>
                {fixOn.size ? 'Ninguno' : 'Todos'}
              </button>
            </div>
            <p className="muted review__hint">Purinas medidas en laboratorio (Kaneko et al., 2014) para alimentos con el mismo nombre. Solo cambian las purinas.</p>
            <ul className="rows review__list">
              {plan.fixes.map((f) => (
                <li key={f.item.key}>
                  <label className="row">
                    <input type="checkbox" checked={fixOn.has(f.item.key)} onChange={() => setFixOn(toggle(fixOn, f.item.key))} disabled={busy} />
                    <div className="row__main">
                      <p className="row__title">{f.item.name}</p>
                      <p className="row__sub">
                        {f.ref.name}
                        {basisOf(f.ref.name, f.ref.basis)}; usado {f.item.uses} {f.item.uses === 1 ? 'vez' : 'veces'}
                      </p>
                    </div>
                    <span className="review__change num">
                      <s>{mg(f.item.per100.purines)}</s> → <strong>{mg(f.ref.mg)}</strong> mg
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <Seg
              label="Comidas anteriores"
              value={scope}
              onChange={setScope}
              options={[
                { value: 'all', label: 'Todas' },
                { value: 'month', label: 'Últimos 30 días' },
                { value: 'none', label: 'Ninguna' },
              ]}
            />
            <p className="muted review__hint">
              {scope === 'all' ? 'Tu historial se recalcula con los valores nuevos.' : scope === 'month' ? 'Se recalculan las comidas de los últimos 30 días.' : 'Solo las comidas nuevas usan los valores nuevos.'}
            </p>
          </section>
        )}

        {plan.groups.length > 0 && (
          <section className="stack review__section">
            <div className="spread">
              <h3 className="review__title">
                <Merge aria-hidden="true" /> Juntar repetidos ({plan.groups.length})
              </h3>
              <button className="btn btn--quiet btn--sm" onClick={() => setGroupOn(groupOn.size ? new Set() : new Set(plan.groups.map((g) => g.primary.key)))}>
                {groupOn.size ? 'Ninguno' : 'Todos'}
              </button>
            </div>
            <p className="muted review__hint">Cada grupo queda como un solo ingrediente, y todas sus comidas pasan a usarlo.</p>
            <ul className="rows review__list">
              {plan.groups.map((g) => (
                <li key={g.primary.key}>
                  <label className="row">
                    <input type="checkbox" checked={groupOn.has(g.primary.key)} onChange={() => setGroupOn(toggle(groupOn, g.primary.key))} disabled={busy} />
                    <div className="row__main">
                      <p className="row__title">{g.primary.name}</p>
                      <p className="row__sub">Junta: {g.others.map((o) => o.name).join(', ')}</p>
                    </div>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Sheet>
  );
}
