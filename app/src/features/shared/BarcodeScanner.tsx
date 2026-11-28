import { useEffect, useRef, useState } from 'react';
import { ScanBarcode } from 'lucide-react';
import { getDetector, lookupBarcode, type BarcodeResult } from './barcode';
import { useApp } from '../../data/store';

/** Camera viewfinder with manual entry fallback. Calls onResult once per code. */
export default function BarcodeScanner({ onResult }: { onResult: (r: BarcodeResult) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<'starting' | 'on' | 'off'>('starting');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const library = useApp((s) => s.library);
  const doneRef = useRef(false);

  const resolve = async (value: string) => {
    if (doneRef.current) return;
    doneRef.current = true;
    setBusy(true);
    setError(null);
    try {
      onResult(await lookupBarcode(value, library));
    } catch {
      doneRef.current = false;
      setError('No pude consultar Open Food Facts. Revisa la conexión o escribe el código otra vez.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    let cancelled = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (cancelled) return;
        const video = videoRef.current!;
        video.srcObject = stream;
        await video.play();
        setCamera('on');
        const detector = await getDetector();
        const tick = async () => {
          if (cancelled || doneRef.current) return;
          try {
            const found = await detector.detect(video);
            const value = found.find((f) => /^\d{8,14}$/.test(f.rawValue))?.rawValue;
            if (value) {
              navigator.vibrate?.(30);
              setCode(value);
              resolve(value);
              return;
            }
          } catch {
            // frame not ready yet
          }
          timer = window.setTimeout(tick, 220);
        };
        tick();
      } catch {
        setCamera('off');
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="stack">
      <div className="scanner" data-state={camera}>
        <video ref={videoRef} playsInline muted aria-label="Vista de la cámara" />
        {camera !== 'on' && (
          <div className="scanner__msg">
            <ScanBarcode aria-hidden="true" />
            <p>{camera === 'starting' ? 'Abriendo la cámara…' : 'No hay cámara disponible. Escribe el código abajo.'}</p>
          </div>
        )}
        {camera === 'on' && <div className="scanner__frame" aria-hidden="true" />}
      </div>
      <form
        className="inline"
        onSubmit={(e) => {
          e.preventDefault();
          const v = code.replace(/\D/g, '');
          if (v.length >= 8) {
            doneRef.current = false;
            resolve(v);
          } else setError('El código debe tener al menos 8 dígitos.');
        }}
      >
        <label className="field grow">
          <span>Código de barras</span>
          <input inputMode="numeric" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} placeholder="7 501234 567890" />
        </label>
        <button className="btn btn--primary" style={{ alignSelf: 'end' }} disabled={busy}>
          {busy ? <span className="spinner" /> : 'Buscar'}
        </button>
      </form>
      {error && <p className="callout callout--danger">{error}</p>}
      <p className="muted" style={{ fontSize: 'var(--t-xs)' }}>
        Datos de productos de Open Food Facts (ODbL). Las etiquetas no traen purinas: se toman de la tabla de referencia o se estiman.
      </p>
    </div>
  );
}
