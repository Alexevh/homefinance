import { useMemo, useState } from 'react';
import { formatDate, formatShortDate } from '../domain/dates';
import { opDate } from '../domain/analytics';
import { formatRate } from '../domain/fx';
import { formatMoney, formatMoneyIn } from '../domain/money';
import type { Operation } from '../domain/types';
import { useFinanceStore } from '../store/useFinanceStore';
import { IconEdit, IconTrash } from './Icons';
import { ConfirmDialog } from './ui';

/** Lista de operaciones (ya ordenadas), opcionalmente agrupadas por día. */
export function OperationList({ operations, groupByDay = false, limit }: { operations: Operation[]; groupByDay?: boolean; limit?: number }) {
  const categories = useFinanceStore((s) => s.categories);
  const primary = useFinanceStore((s) => s.settings.currency);
  const openQuickAdd = useFinanceStore((s) => s.openQuickAdd);
  const deleteOperation = useFinanceStore((s) => s.deleteOperation);
  const toast = useFinanceStore((s) => s.toast);
  const [toDelete, setToDelete] = useState<Operation | null>(null);
  const catById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const shown = limit ? operations.slice(0, limit) : operations;

  const items: JSX.Element[] = [];
  let lastDate = '';
  for (const o of shown) {
    const d = opDate(o);
    if (groupByDay && d !== lastDate) {
      lastDate = d;
      const dayOps = shown.filter((x) => opDate(x) === d);
      const net = dayOps.reduce((s, x) => s + (x.type === 'income' ? x.amount : -x.amount), 0);
      items.push(
        <li key={`h-${d}`} className="day-header">
          <span>{formatDate(d)}</span>
          <span>{net >= 0 ? '+' : '−'}{formatMoney(Math.abs(net))}</span>
        </li>,
      );
    }
    const c = catById.get(o.categoryId);
    items.push(
      <li key={o.id} className="op-item">
        <span className="op-dot" style={{ background: c?.color ?? '#8a8f98' }} aria-hidden />
        <div className="op-main">
          <div className="op-desc" title={o.notes || o.description}>{o.description}</div>
          <div className="op-meta">
            {c ? c.name : 'Sin categoría'}
            {c?.archived ? ' (eliminada)' : ''}
            {o.recurring ? ' · fijo' : ''}
            {o.unpaid && o.dueDate ? ` · a pagar, vence ${formatShortDate(o.dueDate)}` : ''}
            {!groupByDay && ` · ${formatShortDate(d)}`}
            {o.chargeDate && ` · compra ${formatShortDate(o.date)}`}
            {o.notes ? ` · ${o.notes}` : ''}
          </div>
        </div>
        <span className={`op-amount ${o.type}`}>
          {o.currency && o.currency !== primary && o.originalAmount != null ? (
            <>
              {o.type === 'income' ? '+' : '−'}
              {formatMoneyIn(o.originalAmount, o.currency)}
              <span className="op-orig" title={`Tipo de cambio ${formatRate(o.rate ?? 0)}`}>≈ {formatMoney(o.amount)} · TC {formatRate(o.rate ?? 0)}</span>
            </>
          ) : (
            <>
              {o.type === 'income' ? '+' : '−'}
              {formatMoney(o.amount)}
              {o.rate != null && <span className="op-orig" title={`Tipo de cambio ${formatRate(o.rate)}`}>TC {formatRate(o.rate)}</span>}
            </>
          )}
        </span>
        <div className="op-actions">
          <button className="icon-btn" aria-label={`Editar ${o.description}`} onClick={() => openQuickAdd({ editing: o })}>
            <IconEdit />
          </button>
          <button className="icon-btn" aria-label={`Eliminar ${o.description}`} onClick={() => setToDelete(o)}>
            <IconTrash />
          </button>
        </div>
      </li>,
    );
  }

  return (
    <>
      <ul className="op-list">{items}</ul>
      {toDelete && (
        <ConfirmDialog
          title="Eliminar operación"
          message={`¿Eliminar "${toDelete.description}" por ${toDelete.currency && toDelete.originalAmount != null ? formatMoneyIn(toDelete.originalAmount, toDelete.currency) : formatMoney(toDelete.amount)}? Esta acción no se puede deshacer.`}
          confirmLabel="Eliminar"
          danger
          onCancel={() => setToDelete(null)}
          onConfirm={async () => {
            await deleteOperation(toDelete.id);
            setToDelete(null);
            toast('Operación eliminada');
          }}
        />
      )}
    </>
  );
}
