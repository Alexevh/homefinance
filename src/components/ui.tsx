import { useEffect, useRef, useState, type ReactNode } from 'react';
import { addMonths, formatMonth } from '../domain/dates';
import { centsToInput, parseAmount } from '../domain/money';
import type { Cents, MonthKey } from '../domain/types';
import { IconChevronLeft, IconChevronRight, IconX } from './Icons';

export function Modal({
  title,
  onClose,
  children,
  footer,
  width,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Solo cierra el diálogo superior.
      const all = document.querySelectorAll('.modal');
      if (all[all.length - 1] === ref.current) onClose();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} ref={ref} style={width ? { maxWidth: width } : undefined}>
        <div className="modal-header">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar">
            <IconX />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Confirmar',
  danger,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      title={title}
      onClose={onCancel}
      width={420}
      footer={
        <>
          <button className="btn" onClick={onCancel}>Cancelar</button>
          <button className={danger ? 'btn btn-danger-solid' : 'btn btn-primary'} onClick={onConfirm} autoFocus>
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="muted" style={{ color: 'var(--text-2)' }}>{message}</div>
    </Modal>
  );
}

export function MonthPicker({ value, onChange, max }: { value: MonthKey; onChange: (m: MonthKey) => void; max?: MonthKey }) {
  const next = addMonths(value, 1);
  return (
    <div className="month-picker">
      <button className="icon-btn" onClick={() => onChange(addMonths(value, -1))} aria-label="Mes anterior">
        <IconChevronLeft />
      </button>
      <span className="label">{formatMonth(value)}</span>
      <button className="icon-btn" onClick={() => onChange(next)} disabled={!!max && next > max} aria-label="Mes siguiente">
        <IconChevronRight />
      </button>
    </div>
  );
}

/** Input de importe en formato uruguayo; emite centésimos o null. */
export function AmountInput({
  value,
  onChange,
  id,
  className = 'input',
  placeholder = '0',
  autoFocus,
  invalid,
  ariaLabel,
}: {
  value: Cents | null;
  onChange: (v: Cents | null, raw: string) => void;
  id?: string;
  className?: string;
  placeholder?: string;
  autoFocus?: boolean;
  invalid?: boolean;
  ariaLabel?: string;
}) {
  const [raw, setRaw] = useState(value != null && value !== 0 ? centsToInput(value) : '');
  const lastEmitted = useRef<Cents | null>(value);
  useEffect(() => {
    // Sincroniza si el valor cambia desde afuera.
    if (value !== lastEmitted.current) {
      setRaw(value != null && value !== 0 ? centsToInput(value) : '');
      lastEmitted.current = value;
    }
  }, [value]);
  return (
    <input
      id={id}
      className={`${className}${invalid ? ' invalid' : ''}`}
      inputMode="decimal"
      autoComplete="off"
      placeholder={placeholder}
      value={raw}
      autoFocus={autoFocus}
      aria-label={ariaLabel}
      onChange={(e) => {
        const r = e.target.value;
        setRaw(r);
        const v = r.trim() === '' ? null : parseAmount(r);
        lastEmitted.current = v;
        onChange(v, r);
      }}
    />
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  full,
}: {
  options: { value: T; label: string; className?: string }[];
  value: T;
  onChange: (v: T) => void;
  full?: boolean;
}) {
  return (
    <div className={`segmented${full ? ' full' : ''}`} role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className={`${value === o.value ? 'active' : ''} ${o.className ?? ''}`}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <div>{children}</div>
      {action}
    </div>
  );
}
