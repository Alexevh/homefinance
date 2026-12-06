import { useMemo, type ComponentType, type SVGProps } from 'react';
import { paymentReminders, type PaymentReminder, type PendingFixed } from '../domain/analytics';
import { formatShortDate, formatMonth } from '../domain/dates';
import { formatMoney, formatMoneyIn } from '../domain/money';
import type { Category, MonthKey } from '../domain/types';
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

/** Pagos de gastos fijos con recordatorio que todavía no se registraron este mes. */
export function PaymentRemindersCard({ month, today }: { month: MonthKey; today: string }) {
  const operations = useFinanceStore((s) => s.operations);
  const categories = useFinanceStore((s) => s.categories);
  const fixedExpenses = useFinanceStore((s) => s.fixedExpenses);
  const openQuickAdd = useFinanceStore((s) => s.openQuickAdd);
  const reminders = useMemo(() => paymentReminders(operations, fixedExpenses, month, today), [operations, fixedExpenses, month, today]);
  const catById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const overdue = reminders.filter((r) => r.status === 'overdue').length;
  const soon = reminders.filter((r) => r.status === 'soon').length;
  const total = reminders.reduce((s, r) => s + r.item.estimate, 0);

  function pay(r: PaymentReminder) {
    // Sin importe: el gasto es fijo pero el monto varía.
    openQuickAdd(payPreset(r.item, r.item.last ? formatShortDate(r.item.last.chargeDate ?? r.item.last.date) : ''));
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
            <div className="small muted">Ya registraste todos los pagos con recordatorio de {formatMonth(month).toLowerCase()}.</div>
          </div>
        </div>
      ) : (
        <ul className="reminder-grid">
          {reminders.map((r) => {
            const f = r.item.fixed;
            const cat = catById.get(f.categoryId);
            const Icon = iconFor(f.description, cat);
            const color = cat?.color ?? '#5f6b7a';
            const st = STATUS[r.status];
            const last = lastAmountText(r.item);
            return (
              <li key={f.id} className={`reminder-item ${st.cls}`}>
                <span className="reminder-icon" style={{ color, background: `${color}1f` }} aria-hidden>
                  <Icon />
                </span>
                <div className="reminder-main">
                  <div className="reminder-desc" title={f.description}>{f.description}</div>
                  <div className={`reminder-status ${st.cls}`}>
                    <st.Icon aria-hidden />
                    <span>{statusText(r)} · {formatShortDate(r.dueDate)}</span>
                  </div>
                  <div className="small muted">{last ? `Último pago: ${last}` : 'Todavía sin pagos registrados'}</div>
                </div>
                <button className="btn btn-sm btn-primary" onClick={() => pay(r)}>Pagar</button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
