import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Camera, Flame, FlaskConical, Pencil, ScrollText, Trash2 } from 'lucide-react';
import Ember from '../../components/Ember';
import { Sheet, ask, guardClose } from '../../components/ui';
import { deleteHealthEntry, putHealthEntry } from '../../data/actions';
import { useApp } from '../../data/store';
import { readUricFromPhoto } from '../../ai/lab';
import type { AIError } from '../../ai/provider';
import { fmtCount, windowImpact } from '../../data/impact';
import { ensureRange } from '../../data/session';
import { addDays, longDate, todayKey } from '../../lib/dates';
import { encodeImage } from '../../lib/media';
import { useAI } from '../shared/hooks';
import { fmt } from '../../lib/nutrients';
import type { HealthEntry } from '../../lib/types';
import '../lair/lair.css';
import './health.css';

const JOINTS = ['Dedo gordo del pie', 'Tobillo', 'Rodilla', 'Empeine', 'Talón', 'Muñeca', 'Dedos de la mano', 'Codo'];

type Draft = Omit<HealthEntry, 'id' | 'createdAt' | 'updatedAt'> & { id?: string; createdAt?: number };

function EntrySheet({ draft, onClose }: { draft: Draft; onClose: () => void }) {
  const [d, setD] = useState<Draft>(draft);
  const uric = d.kind === 'uric';
  const ai = useAI();
  const fileRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [readNote, setReadNote] = useState<{ tone: 'info' | 'warn'; text: string } | null>(null);

  const readPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setReading(true);
    setReadNote(null);
    try {
      // Lab reports are small print: keep more pixels than a food photo.
      const r = await readUricFromPhoto(await encodeImage(file, 1800, 0.86), todayKey());
      if (!r) {
        setReadNote({ tone: 'warn', text: 'No encontré un resultado de ácido úrico en sangre en la foto. Escríbelo a mano.' });
        return;
      }
      setD((cur) => ({ ...cur, value: r.value, date: r.date ?? cur.date, notes: cur.notes || r.note || undefined }));
      const parts = [`Leí ${fmt(r.value, 1)} mg/dL`];
      if (r.converted) parts.push(`(convertido de ${fmt(r.converted.value, 0)} µmol/L)`);
      const when = r.date ? longDate(r.date) : '';
      parts.push(r.date ? `del ${when.charAt(0).toLowerCase()}${when.slice(1)}.` : 'sin fecha: revisa la fecha.');
      setReadNote({ tone: 'info', text: `${parts.join(' ')} Revisa antes de guardar.` });
    } catch (err) {
      setReadNote({ tone: 'warn', text: (err as AIError).message || 'No pude leer la foto.' });
    } finally {
      setReading(false);
    }
  };
  const valid = uric ? Number(d.value) > 0 && Number(d.value) < 30 : (d.severity ?? 0) >= 1;
  return (
    <Sheet
      title={uric ? 'Resultado de ácido úrico' : 'Brote'}
      onClose={guardClose(d !== draft, onClose)}
      actions={
        <>
          <button className="btn btn--quiet" onClick={onClose}>
            Cancelar
          </button>
          <button
            className="btn btn--primary"
            disabled={!valid}
            onClick={() => {
              putHealthEntry({ ...d, value: uric ? Math.round(Number(d.value) * 10) / 10 : undefined });
              onClose();
            }}
          >
            Guardar
          </button>
        </>
      }
    >
      <div className="stack">
        {uric && (
          <div className="stack-sm">
            <button type="button" className="btn btn--soft" style={{ justifySelf: 'start' }} disabled={!ai.available || reading} onClick={() => fileRef.current?.click()}>
              {reading ? <span className="spinner" /> : <Camera />} {reading ? 'Leyendo el resultado…' : 'Leer foto del resultado'}
            </button>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={readPhoto} aria-label="Foto del resultado" />
            {!ai.available && <small className="muted">La lectura de fotos necesita la IA activa (Guarida, IA).</small>}
            {readNote && (
              <p className={`callout ${readNote.tone === 'warn' ? 'callout--warn' : ''}`} role="status">
                {readNote.text}
              </p>
            )}
          </div>
        )}
        <label className="field">
          <span>Fecha</span>
          <input type="date" value={d.date} max={todayKey()} onChange={(e) => e.target.value && setD({ ...d, date: e.target.value })} />
        </label>
        {uric ? (
          <label className="field">
            <span>Ácido úrico en sangre (mg/dL)</span>
            <input type="number" inputMode="decimal" step="0.1" min={0} value={d.value ?? ''} onChange={(e) => setD({ ...d, value: e.target.value === '' ? undefined : Number(e.target.value) })} placeholder="p. ej. 6.4" />
            <small>Si tu laboratorio da µmol/L, divide entre 59,5. La foto lo convierte sola.</small>
          </label>
        ) : (
          <>
            <label className="field">
              <span>Intensidad: {d.severity ?? 5} de 10</span>
              <input type="range" min={1} max={10} value={d.severity ?? 5} onChange={(e) => setD({ ...d, severity: Number(e.target.value) })} />
            </label>
            <div className="field">
              <span>¿Dónde?</span>
              <div className="toggles">
                {JOINTS.map((j) => (
                  <button key={j} type="button" className="chip" aria-pressed={d.location === j} onClick={() => setD({ ...d, location: d.location === j ? undefined : j })}>
                    {j}
                  </button>
                ))}
              </div>
              <input className="input" value={JOINTS.includes(d.location ?? '') ? '' : (d.location ?? '')} onChange={(e) => setD({ ...d, location: e.target.value || undefined })} placeholder="Otro lugar" aria-label="Otro lugar" />
            </div>
          </>
        )}
        <label className="field">
          <span>Notas</span>
          <textarea rows={2} value={d.notes ?? ''} onChange={(e) => setD({ ...d, notes: e.target.value || undefined })} placeholder={uric ? 'Laboratorio, si estabas en ayunas…' : 'Qué comiste el día antes, cuánto duró…'} />
        </label>
      </div>
    </Sheet>
  );
}

/** What the 4 weeks before a result looked like: high-impact purines and drinks. */
function BeforeLine({ w }: { w?: ReturnType<typeof windowImpact> }) {
  if (!w || !w.logged) return null;
  return (
    <p className="row__sub before-line">
      4 semanas antes: {fmt(w.highPerDay)} mg/día de alto impacto, {fmtCount(w.drinksPerWeek)} {Math.round(w.drinksPerWeek * 10) === 10 ? 'bebida' : 'bebidas'} y{' '}
      {fmtCount(w.sugaryPerWeek)} {Math.round(w.sugaryPerWeek * 10) === 10 ? 'azucarada' : 'azucaradas'} por semana ({w.logged} de {w.days} días anotados).
    </p>
  );
}

export default function HealthPage() {
  const health = useApp((s) => s.health);
  const target = useApp((s) => s.user.limits.uricTarget);
  const [draft, setDraft] = useState<Draft | null>(null);
  const sorted = useMemo(() => [...health].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt), [health]);
  const uric = useMemo(() => sorted.filter((h) => h.kind === 'uric' && typeof h.value === 'number'), [sorted]);
  const last = uric[0];
  const prev = uric[1];
  const flares = sorted.filter((h) => h.kind === 'flare');
  const days = useApp((s) => s.days);
  const library = useApp((s) => s.library);
  const uricDates = uric.map((h) => h.date).join(',');

  // Load the 4 weeks before each result, for the "before this result" line.
  useEffect(() => {
    let alive = true;
    (async () => {
      for (const date of new Set(uricDates.split(',').filter(Boolean))) {
        if (!alive) return;
        await ensureRange(addDays(date, -28), addDays(date, -1)).catch(() => undefined);
      }
    })();
    return () => {
      alive = false;
    };
  }, [uricDates]);

  const before = useMemo(() => {
    const out = new Map<string, ReturnType<typeof windowImpact>>();
    for (const h of uric) if (!out.has(h.date)) out.set(h.date, windowImpact(days, addDays(h.date, -28), addDays(h.date, -1), library));
    return out;
  }, [uric, days, library]);

  return (
    <div className="page health">
      <Link className="btn btn--quiet btn--sm" to="/guarida" style={{ justifySelf: 'start' }}>
        <ArrowLeft /> Guarida
      </Link>
      <header className="lair-hero">
        <Ember mood={last && last.value! <= target ? 'feliz' : 'curioso'} size={96} />
        <div>
          <h1 className="page-title">Bitácora de salud</h1>
          <p className="page-sub">Tus análisis y brotes, junto a lo que comes.</p>
        </div>
      </header>

      <section className="uric-card">
        <div>
          <p className="field-label">Último ácido úrico</p>
          {last ? (
            <>
              <p className="uric-card__value display num" data-over={last.value! > target || undefined}>
                {fmt(last.value!, 1)}
                <span>mg/dL</span>
              </p>
              <p className="muted" style={{ fontSize: 'var(--t-sm)' }}>
                {longDate(last.date)}. Meta: menos de {fmt(target, 1)}.
                {prev && ` ${last.value! < prev.value! ? 'Bajó' : last.value! > prev.value! ? 'Subió' : 'Igual'} desde ${fmt(prev.value!, 1)}.`}
              </p>
            </>
          ) : (
            <p className="muted">Todavía no registras ningún resultado.</p>
          )}
        </div>
        <div className="uric-card__actions">
          <button className="btn btn--primary" onClick={() => setDraft({ kind: 'uric', date: todayKey() })}>
            <FlaskConical /> Resultado
          </button>
          <button className="btn" onClick={() => setDraft({ kind: 'flare', date: todayKey(), severity: 5 })}>
            <Flame /> Brote
          </button>
        </div>
      </section>

      <p className="callout">
        <ScrollText />
        <span>
          En <Link to="/pergamino">el pergamino</Link> verás estos registros junto a tus purinas diarias.
          {flares.length > 0 && ` Llevas ${flares.length} ${flares.length === 1 ? 'brote registrado' : 'brotes registrados'}.`}
        </span>
      </p>

      {sorted.length > 0 && (
        <div className="rows">
          {sorted.map((h) => (
            <div className="row" key={h.id}>
              <span className={`health-icon ${h.kind}`} aria-hidden="true">
                {h.kind === 'uric' ? <FlaskConical /> : <Flame />}
              </span>
              <div className="row__main">
                <p className="row__title">{h.kind === 'uric' ? `${fmt(h.value ?? 0, 1)} mg/dL` : `Brote ${h.severity ?? '?'}/10${h.location ? `, ${h.location.toLowerCase()}` : ''}`}</p>
                <p className="row__sub">
                  {longDate(h.date)}
                  {h.notes ? `. ${h.notes}` : ''}
                </p>
                {h.kind === 'uric' && <BeforeLine w={before.get(h.date)} />}
              </div>
              <div className="row__end">
                <button className="icon-btn icon-btn--quiet" onClick={() => setDraft(h)} aria-label="Editar">
                  <Pencil />
                </button>
                <button className="icon-btn icon-btn--quiet" onClick={async () => (await ask({ title: '¿Borrar este registro?', confirm: 'Borrar', tone: 'danger' })) && deleteHealthEntry(h)} aria-label="Borrar">
                  <Trash2 />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="muted" style={{ fontSize: 'var(--t-xs)' }}>
        Esta bitácora es para ti y tu médico. No reemplaza una consulta: ante un brote fuerte o fiebre, busca atención.
      </p>
      {draft && <EntrySheet draft={draft} onClose={() => setDraft(null)} />}
    </div>
  );
}
