import { useState } from 'react';
import { IconEdit, IconTrash } from '../../components/Icons';
import { ConfirmDialog, Modal } from '../../components/ui';
import { formatDate } from '../../domain/dates';
import { formatRate } from '../../domain/fx';
import { formatMoneyIn } from '../../domain/money';
import { groupByDay } from '../calc';
import { useDailyStore } from '../store';
import { paymentLabel, type DailyExpense, type DailyMonth } from '../types';
import { attempt } from './attempt';
import { ExpenseForm } from './ExpenseForm';

/** Gastos agrupados por día. En los meses cerrados (`readOnly`) no hay acciones. */
export function ExpenseList({ month, expenses, order, readOnly }: { month: DailyMonth; expenses: DailyExpense[]; order?: 'desc' | 'asc'; readOnly?: boolean }) {
  const deleteExpense = useDailyStore((s) => s.deleteExpense);
  const [editing, setEditing] = useState<DailyExpense | null>(null);
  const [deleting, setDeleting] = useState<DailyExpense | null>(null);
  const catById = new Map(month.categories.map((c) => [c.id, c]));
  const money = (e: DailyExpense) => (e.fx ? formatMoneyIn(e.fx.originalAmount, e.fx.currency) : formatMoneyIn(e.amount, month.currency));
  const title = (e: DailyExpense) => e.description ?? catById.get(e.categoryId)?.name ?? 'Gasto';

  return (
    <>
      <ul className="op-list">
        {groupByDay(expenses, order).flatMap((g) => [
          <li key={g.date} className="day-header">
            <span>{formatDate(g.date)}</span>
            <span>{formatMoneyIn(g.total, month.currency)}</span>
          </li>,
          ...g.expenses.map((e) => {
            const c = catById.get(e.categoryId);
            const meta = [e.description && c?.name, e.method && paymentLabel(e.method)].filter(Boolean).join(' · ');
            return (
              <li key={e.id} className="op-item">
                <span className="op-dot" style={{ background: c?.color }} aria-hidden />
                <div className="op-main">
                  <div className="op-desc" title={title(e)}>{title(e)}</div>
                  {meta && <div className="op-meta">{meta}</div>}
                </div>
                <span className="op-amount">
                  {money(e)}
                  {e.fx && <span className="op-orig">≈ {formatMoneyIn(e.amount, month.currency)} · TC {formatRate(e.fx.rate)}</span>}
                </span>
                {!readOnly && (
                  <div className="op-actions">
                    <button className="icon-btn" aria-label={`Editar ${title(e)}`} onClick={() => setEditing(e)}><IconEdit /></button>
                    <button className="icon-btn" aria-label={`Eliminar ${title(e)}`} onClick={() => setDeleting(e)}><IconTrash /></button>
                  </div>
                )}
              </li>
            );
          }),
        ])}
      </ul>
      {editing && (
        <Modal title="Editar gasto" onClose={() => setEditing(null)}>
          <ExpenseForm editing={editing} onSaved={() => setEditing(null)} />
        </Modal>
      )}
      {deleting && (
        <ConfirmDialog
          title="Eliminar gasto"
          message={`¿Eliminar "${title(deleting)}" por ${money(deleting)}? Esta acción no se puede deshacer.`}
          confirmLabel="Eliminar"
          danger
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            await attempt(() => deleteExpense(deleting.id), 'Gasto eliminado');
            setDeleting(null);
          }}
        />
      )}
    </>
  );
}
