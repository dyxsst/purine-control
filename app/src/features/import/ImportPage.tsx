import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CloudDownload, Download, ShieldAlert, Trash2 } from 'lucide-react';
import Ember from '../../components/Ember';
import { ask } from '../../components/ui';
import { saveSettings } from '../../data/actions';
import { fetchV1, mapV1, v1Candidates, wipeV1, V1_APP_ID, type V1Dump } from '../../data/importV1';
import { getRepo, toast, useApp } from '../../data/store';
import { download } from '../../lib/csv';
import { shortDate } from '../../lib/dates';
import { fmt } from '../../lib/nutrients';
import { stamp } from '../../lib/id';
import '../lair/lair.css';

export default function ImportPage() {
  const imported = useApp((s) => s.user.settings.importedV1);
  const [dump, setDump] = useState<V1Dump | null>(null);
  const [who, setWho] = useState<string>('');
  const [step, setStep] = useState<'idle' | 'loading' | 'ready' | 'importing' | 'done' | 'wiping'>('idle');
  const [progress, setProgress] = useState('');
  const [error, setError] = useState<string | null>(null);

  const candidates = dump ? v1Candidates(dump) : [];
  const mapped = dump && who ? mapV1(dump, who) : null;

  const fetchIt = async () => {
    setStep('loading');
    setError(null);
    try {
      const d = await fetchV1();
      setDump(d);
      download(`purine-control-v1-original-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(d, null, 1), 'application/json');
      const c = v1Candidates(d);
      setWho(c[0]?.id ?? '');
      setStep('ready');
    } catch (err) {
      setError(
        (err as Error).message === 'timeout'
          ? 'InstantDB no respondió. Revisa la conexión; si el servicio ya cerró, ya no hay forma de recuperar esos datos desde aquí.'
          : 'No pude leer la base de datos de la versión 1. Revisa la conexión e inténtalo de nuevo.',
      );
      setStep('idle');
    }
  };

  const importIt = async () => {
    if (!mapped) return;
    setStep('importing');
    setError(null);
    try {
      const repo = getRepo();
      setProgress('Perfil, límites y tema…');
      await repo.saveUser(mapped.user);
      setProgress(`Diario: ${mapped.counts.days} días…`);
      await repo.putDays(mapped.days);
      setProgress(`Despensa: ${mapped.counts.library} ingredientes…`);
      await repo.putLibrary(mapped.library);
      setProgress('Tesoro…');
      const existing = useApp.getState().hoard;
      for (const h of mapped.hoard) {
        const dup = existing.some((e) => e.kind === h.kind && e.name.toLowerCase() === h.name.toLowerCase() && (h.kind !== 'bottle' || (e.kind === 'bottle' && e.ml === h.ml)));
        if (!dup) await repo.putHoard(h);
      }
      saveSettings({ importedV1: { at: stamp(), counts: mapped.counts } });
      setStep('done');
      toast('¡Importación lista!', { tone: 'ok' });
    } catch {
      setError('Se cortó la importación. Puedes repetirla: lo ya copiado se reemplaza, no se duplica.');
      setStep('ready');
    }
  };

  const wipeIt = async () => {
    if (!dump) return;
    const ok = await ask({
      title: '¿Borrar los datos de la versión 1?',
      body: 'Se borran todos los registros de la base de InstantDB de la versión 1, incluidos los que hubiera creado otra persona en el sitio público. Ya descargaste una copia del original.',
      confirm: 'Borrar la versión 1',
      tone: 'danger',
    });
    if (!ok) return;
    setStep('wiping');
    try {
      const n = await wipeV1(dump);
      saveSettings({ importedV1: { ...(imported ?? { at: stamp(), counts: mapped?.counts ?? {} }), wiped: true } });
      toast(`Borré ${n} registros de la versión 1`, { tone: 'ok' });
    } catch {
      toast('No pude borrar la versión 1. Inténtalo de nuevo.', { tone: 'danger' });
    } finally {
      setStep('done');
    }
  };

  return (
    <div className="page lair-page">
      <Link className="btn btn--quiet btn--sm" to="/guarida" style={{ justifySelf: 'start' }}>
        <ArrowLeft /> Guarida
      </Link>
      <header className="lair-hero">
        <Ember mood="acaparando" size={96} />
        <div>
          <h1 className="page-title">Traer la versión 1</h1>
          <p className="page-sub">Desde InstantDB, que apaga sus servidores el 31 de agosto de 2027.</p>
        </div>
      </header>

      {imported && step === 'idle' && (
        <p className="callout callout--ok">
          Ya importaste el {new Date(imported.at).toLocaleDateString('es-PA')}
          {imported.wiped ? ' y borraste la copia vieja.' : '. Puedes repetirlo sin duplicar nada.'}
        </p>
      )}

      <section className="lair-sec">
        <h2 className="lair-sec__title">
          <ShieldAlert aria-hidden="true" /> Por qué conviene hacerlo ya
        </h2>
        <p>La versión 1 no tenía inicio de sesión: cualquiera con el enlace público podía ver y cambiar tus comidas y tu perfil. Al importar, tus datos quedan protegidos por tu cuenta y puedes borrar la copia vieja.</p>
        <p className="muted" style={{ fontSize: 'var(--t-xs)' }}>
          App ID de la versión 1: <code>{V1_APP_ID}</code>
        </p>
      </section>

      {(step === 'idle' || step === 'loading') && (
        <button className="btn btn--primary btn--big" onClick={fetchIt} disabled={step === 'loading'}>
          {step === 'loading' ? <span className="spinner" /> : <CloudDownload />} Buscar mis datos de la versión 1
        </button>
      )}
      {error && <p className="callout callout--danger">{error}</p>}

      {dump && mapped && step !== 'idle' && step !== 'loading' && (
        <section className="lair-sec">
          <h2 className="lair-sec__title">
            <CloudDownload aria-hidden="true" /> Lo que encontré
          </h2>
          {candidates.length > 1 && (
            <label className="field">
              <span>Hay varios perfiles. ¿Cuál es el tuyo?</span>
              <select value={who} onChange={(e) => setWho(e.target.value)} disabled={step !== 'ready'}>
                {candidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.meals} comidas)
                  </option>
                ))}
              </select>
            </label>
          )}
          <ul className="import-counts">
            <li>
              <strong className="num">{fmt(mapped.counts.meals)}</strong> comidas en {fmt(mapped.counts.days)} días
              {mapped.range && (
                <span className="muted">
                  {' '}
                  (del {shortDate(mapped.range[0])} al {shortDate(mapped.range[1])})
                </span>
              )}
            </li>
            <li>
              <strong className="num">{fmt(mapped.counts.library)}</strong> ingredientes para la despensa
            </li>
            <li>
              <strong className="num">{fmt(mapped.counts.hoardMeals)}</strong> comidas guardadas y <strong className="num">{fmt(mapped.counts.bottles)}</strong> botellas
            </li>
            <li>
              <strong className="num">{fmt(mapped.counts.waterDays)}</strong> días con agua registrada
            </li>
          </ul>
          {mapped.counts.legacy > 0 && (
            <p className="callout callout--warn">
              {mapped.counts.legacy} comidas son de antes del 2 de diciembre de 2025, cuando la versión 1 calculaba mal los gramos. Las marco para que las revises.
            </p>
          )}
          <p className="muted" style={{ fontSize: 'var(--t-xs)' }}>
            Ya descargué una copia del original en tu dispositivo.{' '}
            <button className="link-btn" onClick={() => download('purine-control-v1-original.json', JSON.stringify(dump, null, 1), 'application/json')}>
              <Download /> Descargarla otra vez
            </button>
          </p>
          {step !== 'done' && step !== 'wiping' && (
            <button className="btn btn--primary btn--big" onClick={importIt} disabled={step === 'importing' || !mapped.counts.meals && !mapped.counts.library}>
              {step === 'importing' ? (
                <>
                  <span className="spinner" /> {progress}
                </>
              ) : (
                'Importar a mi guarida'
              )}
            </button>
          )}
        </section>
      )}

      {(step === 'done' || step === 'wiping') && (
        <section className="lair-sec">
          <h2 className="lair-sec__title">
            <Trash2 aria-hidden="true" /> Último paso: cerrar la puerta vieja
          </h2>
          <p>Tus datos ya están aquí. Borra la copia de InstantDB para que nadie más pueda verla por el enlace público.</p>
          <div className="inline">
            <button className="btn btn--danger" onClick={wipeIt} disabled={step === 'wiping' || !!imported?.wiped}>
              {step === 'wiping' ? <span className="spinner" /> : <Trash2 />} {imported?.wiped ? 'Versión 1 borrada' : 'Borrar los datos de la versión 1'}
            </button>
            <Link className="btn" to="/">
              Ir al diario
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
