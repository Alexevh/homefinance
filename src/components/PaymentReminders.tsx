import { useMemo, useState, type ComponentType, type SVGProps } from 'react';
import { paymentReminders, type PaymentReminder, type PendingFixed } from '../domain/analytics';
import { formatShortDate, formatMonth, isValidISODate, todayISO } from '../domain/dates';
import { convertToPrimary, formatRate, parseRate, quotePair, rateToInput } from '../domain/fx';
import { formatMoney, formatMoneyIn } from '../domain/money';
import type { Category, MonthKey, Operation } from '../domain/types';
import { useFinanceStore } from '../store/useFinanceStore';
import {
  IconAlertCircle,
  IconBell,
  IconBolt,
  IconCalendar,
  IconCar,
  IconCard,
  IconCart,
  IconCheckCircle,
  IconClock,
  IconDroplet,
  IconGraduation,
  IconHeartPulse,
  IconHome,
  IconLandmark,
  IconReceipt,
  IconShield,
  IconShirt,
  IconSofa,
  IconTv,
  IconUsers,
  IconWifi,
} from './Icons';
import { AmountInput, Modal } from './ui';

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

const BY_CATEGORY: Record<string, Icon> = {
  'exp-vivienda': IconHome,
  'exp-servicios': IconBolt,
  'exp-transporte': IconCar,
  'exp-salud': IconHeartPulse,
  'exp-educacion': IconGraduation,
  'exp-impuestos': IconLandmark,
  'exp-alimentos': IconCart,
  'exp-hijos': IconUsers,
  'exp-hogar': IconSofa,
  'exp-vestimenta': IconShirt,
  'exp-entretenimiento': IconTv,
};

/** Ícono para un pago: primero por palabras clave de la descripción, después por categoría. */
export function iconFor(description: string, category?: Category): Icon {
  const d = description.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (/\b(ute|luz|electric)/.test(d)) return IconBolt;
  if (/\b(ose|agua)\b/.test(d)) return IconDroplet;
  if (/\b(antel|internet|wifi|fibra|movistar|claro|tigo|celular|telefono)/.test(d)) return IconWifi;
  if (/\b(alquiler|gastos comunes|hipoteca|expensas)/.test(d)) return IconHome;
  if (/\b(seguro|suat|emergencia|sapp|ucm)/.test(d)) return IconShield;
  if (/\b(tarjeta|visa|master|oca|prestamo|cuota)/.test(d)) return IconCard;
  if (/\b(netflix|spotify|youtube|disney|hbo|max|prime|streaming)/.test(d)) return IconTv;
  if (/\b(bps|dgi|imm|intendencia|contribucion|patente|impuesto|irpf)/.test(d)) return IconLandmark;
  if (category && BY_CATEGORY[category.id]) return BY_CATEGORY[category.id];
  return IconReceipt;
}

const STATUS = {
  overdue: { Icon: IconAlertCircle, cls: 'overdue' },
  soon: { Icon: IconClock, cls: 'soon' },
  upcoming: { Icon: IconCalendar, cls: 'upcoming' },
} as const;

/** Importe de referencia de un gasto fijo pendiente (su último pago), o null si nunca se pagó. */
export function lastAmountText(p: PendingFixed): string | null {
  const o = p.last;
  if (!o) return null;
  return o.currency && o.originalAmount != null ? formatMoneyIn(o.originalAmount, o.currency) : formatMoney(o.amount);
}

/** Opciones para abrir el formulario de pago de un gasto fijo (sin importe: varía de un mes a otro). */
export function payPreset(p: PendingFixed, prevLabel: string) {
  const last = lastAmountText(p);
  return {
    preset: { type: 'expense' as const, description: p.fixed.description, categoryId: p.fixed.categoryId, recurring: true, reminderDay: p.fixed.reminderDay },
    presetCurrency: p.fixed.currency,
    hint: last ? `El último pago (${prevLabel}) fue de ${last}.` : undefined,
  };
}

export function statusText(r: { daysLeft: number }): string {
  if (r.daysLeft < 0) return r.daysLeft === -1 ? 'Venció ayer' : `Venció hace ${-r.daysLeft} días`;
  if (r.daysLeft === 0) return 'Vence hoy';
  if (r.daysLeft === 1) return 'Vence mañana';
  return `Vence en ${r.daysLeft} días`;
}

/** Pagos pendientes: gastos fijos con recordatorio aún no pagados y gastos registrados "a pagar". */
export function PaymentRemindersCard({ month, today }: { month: MonthKey; today: string }) {
  const operations = useFinanceStore((s) => s.operations);
  const categories = useFinanceStore((s) => s.categories);
  const fixedExpenses = useFinanceStore((s) => s.fixedExpenses);
  const openQuickAdd = useFinanceStore((s) => s.openQuickAdd);
  const reminders = useMemo(() => paymentReminders(operations, fixedExpenses, month, today), [operations, fixedExpenses, month, today]);
  const catById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const overdue = reminders.filter((r) => r.status === 'overdue').length;
  const soon = reminders.filter((r) => r.status === 'soon').length;
  const total = reminders.reduce((s, r) => s + r.amount, 0);
  const [paying, setPaying] = useState<Operation | null>(null);

  function pay(r: PaymentReminder) {
    if (r.kind === 'bill' && r.op) {
      // Gasto ya registrado: solo falta indicar cuándo se pagó.
      setPaying(r.op);
      return;
    }
    // Gasto fijo: se registra el pago (sin importe: el monto varía).
    const item = r.item!;
    openQuickAdd(payPreset(item, item.last ? formatShortDate(item.last.chargeDate ?? item.last.date) : ''));
  }

  return (
    <div className="card">
      <div className="card-header">
        <h2 className="row" style={{ gap: 8 }}>
          <span className="reminder-title-icon"><IconBell /></span>
          Pagos pendientes
        </h2>
        {reminders.length > 0 && (
          <span className="row small" style={{ gap: 6 }}>
            {overdue > 0 && <span className="badge over"><IconAlertCircle /> {overdue} vencido{overdue > 1 ? 's' : ''}</span>}
            {soon > 0 && <span className="badge warning"><IconClock /> {soon} por vencer</span>}
            <span className="muted">≈ {formatMoney(total)}</span>
          </span>
        )}
      </div>
      {reminders.length === 0 ? (
        <div className="reminder-done">
          <span className="reminder-done-icon"><IconCheckCircle /></span>
          <div>
            <strong>Todo al día</strong>
            <div className="small muted">No tenés pagos pendientes en {formatMonth(month).toLowerCase()}.</div>
          </div>
        </div>
      ) : (
        <ul className="reminder-grid">
          {reminders.map((r) => {
            const cat = catById.get(r.categoryId);
            const Icon = iconFor(r.description, cat);
            const color = cat?.color ?? '#5f6b7a';
            const st = STATUS[r.status];
            const last = r.item ? lastAmountText(r.item) : null;
            const billAmount = r.op ? (r.op.currency && r.op.originalAmount != null ? formatMoneyIn(r.op.originalAmount, r.op.currency) : formatMoney(r.op.amount)) : null;
            return (
              <li key={r.key} className={`reminder-item ${st.cls}`}>
                <span className="reminder-icon" style={{ color, background: `${color}1f` }} aria-hidden>
                  <Icon />
                </span>
                <div className="reminder-main">
                  <div className="reminder-desc" title={r.description}>{r.description}</div>
                  <div className={`reminder-status ${st.cls}`}>
                    <st.Icon aria-hidden />
                    <span>{statusText(r)} · {formatShortDate(r.dueDate)}</span>
                  </div>
                  <div className="small muted">
                    {r.kind === 'bill' ? `A pagar: ${billAmount}` : last ? `Último pago: ${last}` : 'Todavía sin pagos registrados'}
                  </div>
                </div>
                <button className="btn btn-sm btn-primary" onClick={() => pay(r)}>{r.kind === 'bill' ? 'Pagué' : 'Pagar'}</button>
              </li>
            );
          })}
        </ul>
      )}
      {paying && <MarkPaidDialog op={paying} onClose={() => setPaying(null)} />}
    </div>
  );
}

/** Marca un gasto "a pagar" como pagado, indicando la fecha de pago. */
export function MarkPaidDialog({ op, onClose }: { op: Operation; onClose: () => void }) {
  const markPaid = useFinanceStore((s) => s.markPaid);
  const toast = useFinanceStore((s) => s.toast);
  const [date, setDate] = useState(todayISO());
  const settings = useFinanceStore((s) => s.settings);
  const primary = settings.currency;
  const secondary = settings.secondaryCurrency;
  const currency = op.currency ?? primary;
  const isForeign = currency !== primary;
  // Cotización del día del pago: obligatoria en moneda secundaria; opcional si se registró en la principal (factura en la secundaria debitada de la cuenta en la principal).
  const showRate = isForeign || settings.multiCurrency || op.rate != null;
  const initialRate = op.rate ?? (isForeign ? settings.lastRate : null);
  const [rate, setRate] = useState<number | null>(initialRate ?? null);
  const [rateRaw, setRateRaw] = useState(initialRate ? rateToInput(initialRate) : '');
  const withRate = isForeign || rateRaw.trim() !== '';
  const [strong, weak] = isForeign ? quotePair(currency, primary) : quotePair(primary, secondary);
  const invalidRate = withRate && rate == null;
  const registered = op.currency && op.originalAmount != null ? op.originalAmount : op.amount;
  const [paidAmount, setPaidAmount] = useState<number | null>(registered);
  const [rawAmount, setRawAmount] = useState('');
  const invalidAmount = paidAmount == null || paidAmount <= 0;
  const amount = op.currency && op.originalAmount != null ? formatMoneyIn(op.originalAmount, op.currency) : formatMoney(op.amount);
  return (
    <Modal
      title="Marcar como pagado"
      onClose={onClose}
      width={420}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button
            className="btn btn-primary"
            disabled={!isValidISODate(date) || invalidAmount || invalidRate}
            onClick={async () => {
              await markPaid(op.id, date, paidAmount !== registered ? paidAmount! : undefined, withRate ? rate! : undefined);
              toast(`"${op.description}" marcado como pagado`);
              onClose();
            }}
          >
            Confirmar pago
          </button>
        </>
      }
    >
      <div className="stack" style={{ gap: 12 }}>
        <p>
          <strong>{op.description}</strong> · {amount}
          {op.dueDate && <span className="muted"> · vencía el {formatShortDate(op.dueDate)}</span>}
        </p>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="paid-amount">Importe pagado ({currency})</label>
            <AmountInput
              id="paid-amount"
              className="input amount-input"
              value={paidAmount}
              invalid={paidAmount != null ? paidAmount <= 0 : rawAmount.trim() !== ''}
              onChange={(v, raw) => {
                setPaidAmount(v);
                setRawAmount(raw);
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="paid-date">Fecha de pago</label>
            <input id="paid-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>
        {showRate && (
          <div className="field">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <label htmlFor="paid-rate">{isForeign ? 'Tipo de cambio del día del pago' : `Tipo de cambio ${secondary} (opcional)`}</label>
              {!isForeign && !rateRaw.trim() && settings.lastRate && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setRate(settings.lastRate);
                    setRateRaw(rateToInput(settings.lastRate!));
                  }}
                >
                  Usar último ({formatRate(settings.lastRate)})
                </button>
              )}
            </div>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <span className="small" style={{ whiteSpace: 'nowrap', color: 'var(--text-2)' }}>1 {strong} =</span>
              <input
                id="paid-rate"
                className={`input${invalidRate && rateRaw.trim() ? ' invalid' : ''}`}
                inputMode="decimal"
                autoComplete="off"
                placeholder={isForeign ? '40,00' : 'Sin cotización'}
                value={rateRaw}
                style={{ maxWidth: 120, textAlign: 'right' }}
                onChange={(e) => {
                  setRateRaw(e.target.value);
                  setRate(parseRate(e.target.value));
                }}
              />
              <span className="small" style={{ color: 'var(--text-2)' }}>{weak}</span>
              <span className="spacer" />
              {paidAmount != null && paidAmount > 0 && rate != null && (
                <span className="small" style={{ whiteSpace: 'nowrap' }}>
                  ≈ <strong>{isForeign ? formatMoney(convertToPrimary(paidAmount, currency, primary, rate)) : formatMoneyIn(convertToPrimary(paidAmount, primary, secondary, rate), secondary)}</strong>
                </span>
              )}
            </div>
            {op.rate != null && <span className="small muted">Registrado con {formatRate(op.rate)}. Cambialo si el día del pago fue otro.</span>}
          </div>
        )}
        <p className="small muted">El gasto pasa a contarse en la fecha de pago.</p>
      </div>
    </Modal>
  );
}
