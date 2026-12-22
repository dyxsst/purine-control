import { useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { create } from 'zustand';
import { dismissToast, useApp } from '../data/store';
import { BADGES } from '../lib/badges';
import { anySheetOpen, isTopSheet, onCloseRequest, pushSheet, removeSheet } from '../lib/sheets';
import Ember from './Ember';
import './ui.css';

// ---------------------------------------------------------------- Sheet

export function Sheet({
  title,
  subtitle,
  onClose,
  onBack,
  children,
  actions,
  wide,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  /** What the phone's back button does, when it isn't closing (a step inside the sheet). */
  onBack?: () => void;
  children: ReactNode;
  actions?: ReactNode;
  wide?: boolean;
}) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  // Parents usually pass a new onClose on every render. Keep the latest one in a ref so the open
  // effect below runs exactly once: re-running it moved focus out of the sheet and back on every
  // parent render, which made phones open and close the keyboard in a loop.
  const leaveRef = useRef(onBack ?? onClose);
  useEffect(() => {
    leaveRef.current = onBack ?? onClose;
  });
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const node = ref.current;
    const touch = window.matchMedia('(pointer: coarse)').matches;
    // Focus the dialog itself. A field marked data-autofocus gets focus only with a physical
    // keyboard; on phones that would pop the on-screen keyboard over the sheet.
    const field = touch ? null : node?.querySelector<HTMLElement>('[data-autofocus]');
    (field ?? node)?.focus({ preventScroll: true });
    const token = {};
    pushSheet(token);
    const stop = onCloseRequest(
      () => isTopSheet(token),
      () => leaveRef.current(),
    );
    document.body.style.overflow = 'hidden';
    return () => {
      stop();
      removeSheet(token);
      if (!anySheetOpen()) document.body.style.overflow = '';
      // Return focus where it was, except to a text field on a phone (it would reopen the keyboard).
      if (prev?.isConnected && !(touch && prev.matches('input, textarea, [contenteditable="true"]'))) prev.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <div className="sheet-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        className="sheet"
        style={wide ? { width: 'min(100%, 48rem)' } : undefined}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
      >
        <div className="sheet__grip" aria-hidden="true" />
        <div className="sheet__head">
          <div>
            <h2 className="sheet__title" id={id}>
              {title}
            </h2>
            {subtitle && <p className="muted" style={{ marginTop: 4, fontSize: 'var(--t-sm)' }}>{subtitle}</p>}
          </div>
          <button className="icon-btn icon-btn--quiet" data-close onClick={onClose} aria-label="Cerrar">
            <X />
          </button>
        </div>
        {children}
        {actions && <div className="sheet__actions">{actions}</div>}
      </div>
    </div>,
    document.body,
  );
}

// ---------------------------------------------------------------- Segmented control

// ---------------------------------------------------------------- NumberField

const showNumber = (n: number) => (Number.isFinite(n) ? String(Math.round(n * 100) / 100) : '');

/**
 * Number input for amounts. Accepts "1,5" as well as "1.5", and never sends an empty or
 * half-typed value: clearing the field to type a new amount no longer zeroes the ingredient.
 */
export function NumberField({
  value,
  onValue,
  min = 0,
  ...rest
}: { value: number; onValue: (n: number) => void; min?: number } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'min'>) {
  const [text, setText] = useState(() => showNumber(value));
  const [synced, setSynced] = useState(value);
  // The value changed from outside (another field, a recalculation): show it.
  if (value !== synced) {
    setSynced(value);
    setText(showNumber(value));
  }
  return (
    <input
      {...rest}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={text}
      onChange={(e) => {
        const t = e.target.value;
        setText(t);
        const n = Number(t.replace(',', '.').trim());
        if (t.trim() !== '' && Number.isFinite(n) && n >= min) {
          setSynced(n);
          onValue(n);
        }
      }}
      onBlur={() => setText(showNumber(synced))}
    />
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Meter

export function Meter({ ratio, status, tick, label }: { ratio: number; status: string; tick?: number; label?: string }) {
  const pct = Math.max(0, Math.min(1, ratio)) * 100;
  return (
    <div className="meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(ratio * 100)} aria-label={label}>
      <div className="meter__fill" data-status={status} style={{ width: `${pct}%` }} />
      {tick !== undefined && tick > 0 && tick < 1 && <div className="meter__tick" style={{ left: `${tick * 100}%` }} />}
    </div>
  );
}

// ---------------------------------------------------------------- Toasts

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone === 'danger' ? 'toast--danger' : ''}`}>
          <span className="toast__text">{t.text}</span>
          {t.action && (
            <button
              onClick={() => {
                t.action!.run();
                dismissToast(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Confirm (replaces window.confirm)

interface ConfirmReq {
  title: string;
  body?: string;
  confirm: string;
  tone?: 'danger' | 'primary';
  resolve: (ok: boolean) => void;
}

const useConfirm = create<{ req: ConfirmReq | null }>(() => ({ req: null }));

export function ask(opts: Omit<ConfirmReq, 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => useConfirm.setState({ req: { ...opts, resolve } }));
}

/**
 * The close handler for a sheet with something to lose: asks before dropping it, so a tap outside
 * or the back button doesn't throw away edits. "Cancelar" buttons can call onClose directly.
 */
export function guardClose(dirty: boolean, onClose: () => void, body = 'Los cambios que hiciste aquí se pierden.') {
  return () => {
    if (!dirty) return onClose();
    ask({ title: '¿Salir sin guardar?', body, confirm: 'Salir sin guardar', tone: 'danger' }).then((ok) => ok && onClose());
  };
}

export function ConfirmHost() {
  const req = useConfirm((s) => s.req);
  if (!req) return null;
  const done = (ok: boolean) => {
    req.resolve(ok);
    useConfirm.setState({ req: null });
  };
  return (
    <Sheet
      title={req.title}
      onClose={() => done(false)}
      actions={
        <>
          <button className="btn btn--quiet" onClick={() => done(false)}>
            Cancelar
          </button>
          <button className={`btn ${req.tone === 'danger' ? 'btn--danger' : 'btn--primary'}`} onClick={() => done(true)}>
            {req.confirm}
          </button>
        </>
      }
    >
      {req.body && <p style={{ color: 'var(--ink-2)' }}>{req.body}</p>}
    </Sheet>
  );
}

// ---------------------------------------------------------------- Badge celebration

const CONFETTI = Array.from({ length: 26 }, (_, i) => i);

export function Celebration() {
  const id = useApp((s) => s.celebrate);
  useEffect(() => {
    if (!id) return;
    const t = window.setTimeout(() => useApp.setState({ celebrate: null }), 4200);
    navigator.vibrate?.(40);
    return () => window.clearTimeout(t);
  }, [id]);
  if (!id) return null;
  const badge = BADGES.find((b) => b.id === id);
  return createPortal(
    <div className="celebrate" role="status" onClick={() => useApp.setState({ celebrate: null })}>
      <div className="celebrate__confetti" aria-hidden="true">
        {CONFETTI.map((i) => (
          <span key={i} style={{ '--i': i } as React.CSSProperties} />
        ))}
      </div>
      <div className="celebrate__card">
        <Ember mood="celebrando" size={150} />
        <p className="celebrate__kicker">Trofeo desbloqueado</p>
        <p className="celebrate__name">
          {badge?.emoji} {badge?.name}
        </p>
        <p className="muted">{badge?.how}</p>
      </div>
    </div>,
    document.body,
  );
}
