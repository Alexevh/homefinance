import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { IconCheckCircle, IconEdit, IconPlus, IconTrash } from '../components/Icons';
import { iconFor, payPreset, statusText } from '../components/PaymentReminders';
import { ConfirmDialog, Empty, Modal } from '../components/ui';
import { dueDateIn, lastPayment, opDate, paymentInMonth, reminderStatus } from '../domain/analytics';
import { currentMonth, formatShortDate, formatMonth, todayISO } from '../domain/dates';
import { CURRENCIES, currencySymbol } from '../domain/fx';
import { formatMoney, formatMoneyIn } from '../domain/money';
import type { FixedExpense, Operation } from '../domain/types';
import { useFinanceStore } from '../store/useFinanceStore';

const amountText = (o: Operation) => (o.currency && o.originalAmount != null ? formatMoneyIn(o.originalAmount, o.currency) : formatMoney(o.amount));

/** ABM de gastos fijos: listado con el estado de este mes, alta, edición, pausa y baja. */
export function FixedExpensesPage() {
  const fixed = useFinanceStore((s) => s.fixedExpenses);
  const operations = useFinanceStore((s) => s.operations);
  const categories = useFinanceStore((s) => s.categories);
  const saveFixed = useFinanceStore((s) => s.saveFixedExpense);
  const openQuickAdd = useFinanceStore((s) => s.openQuickAdd);
  const toast = useFinanceStore((s) => s.toast);
  const [editing, setEditing] = useState<FixedExpense | 'new' | null>(null);
  const [toDelete, setToDelete] = useState<FixedExpense | null>(null);
  const month = currentMonth();
  const today = todayISO();
  const catById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const rows = useMemo(
    () =>
      [...fixed]
        .sort((a, b) => Number(b.active) - Number(a.active) || (a.reminderDay ?? 99) - (b.reminderDay ?? 99) || a.description.localeCompare(b.description, 'es'))
        .map((f) => {
          const paid = paymentInMonth(f, operations, month);
          const last = lastPayment(f, operations);
          const due = dueDateIn(f, month);
          const st = due && !paid ? reminderStatus(due, today) : null;
          return { f, paid, last, due, st };
        }),
    [fixed, operations, month, today],
  );
  const active = rows.filter((r) => r.f.active);
  const estimate = active.reduce((s, r) => s + (r.paid?.amount ?? r.last?.amount ?? 0), 0);
  const paidCount = active.filter((r) => r.paid).length;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Gastos fijos</h1>
          <p className="subtitle">Los que se repiten todos los meses (el importe puede variar). Se usan para la proyección y los recordatorios de pago.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setEditing('new')}>
          <IconPlus /> Nuevo gasto fijo
        </button>
      </div>

      <div className="stack">
        {active.length > 0 && (
          <div className="grid grid-kpi" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
            <div className="card">
              <div className="kpi-label">Gastos fijos activos</div>
              <div className="kpi-value">{active.length}</div>
            </div>
            <div className="card">
              <div className="kpi-label">Total mensual aproximado</div>
              <div className="kpi-value">≈ {formatMoney(estimate)}</div>
              <div className="kpi-sub">Con el último pago de cada uno</div>
            </div>
            <div className="card">
              <div className="kpi-label">Pagados en {formatMonth(month).toLowerCase()}</div>
              <div className={`kpi-value ${paidCount === active.length ? 'positive' : ''}`}>
                {paidCount} de {active.length}
              </div>
            </div>
          </div>
        )}

        <div className="card">
          {rows.length === 0 ? (
            <Empty action={<button className="btn btn-primary" onClick={() => setEditing('new')}><IconPlus /> Agregar el primero</button>}>
              Agregá tus gastos fijos (alquiler, UTE, OSE, Antel, gastos comunes, colegio…). Cada mes vas a ver cuáles te faltan pagar.
            </Empty>
          ) : (
            <ul className="fixed-list">
              {rows.map(({ f, paid, last, due, st }) => {
                const cat = catById.get(f.categoryId);
                const Icon = iconFor(f.description, cat);
                const color = cat?.color ?? '#5f6b7a';
                return (
                  <li key={f.id} className={`fixed-item${f.active ? '' : ' paused'}`}>
                    <span className="reminder-icon" style={{ color, background: `${color}1f` }} aria-hidden>
                      <Icon />
                    </span>
                    <div className="fixed-main">
                      <div className="reminder-desc">{f.description}</div>
                      <div className="small muted">
                        {cat?.name ?? 'Sin categoría'} · {f.currency}
                        {f.reminderDay ? ` · vence el ${f.reminderDay} de cada mes` : ' · sin recordatorio'}
                      </div>
                      <div className="small muted">{last ? `Último pago: ${amountText(last)} el ${formatShortDate(opDate(last))}` : 'Todavía sin pagos registrados'}</div>
                    </div>
                    <div className="fixed-status">
                      {!f.active ? (
                        <span className="badge">Pausado</span>
                      ) : paid ? (
                        <span className="badge ok"><IconCheckCircle /> Pagado {amountText(paid)}</span>
                      ) : st ? (
                        <span className={`badge ${st.status === 'overdue' ? 'over' : st.status === 'soon' ? 'warning' : 'estimate'}`}>
                          {statusText(st)} · {formatShortDate(due!)}
                        </span>
                      ) : (
                        <span className="badge warning">Pendiente</span>
                      )}
                    </div>
                    <div className="fixed-actions">
                      {f.active && !paid && (
                        <button
                          className="btn btn-sm btn-primary"
                          onClick={() => openQuickAdd(payPreset({ fixed: f, last, estimate: last?.amount ?? 0 }, last ? formatShortDate(opDate(last)) : ''))}
                        >
                          Pagar
                        </button>
                      )}
                      <button className="icon-btn" aria-label={`Editar ${f.description}`} onClick={() => setEditing(f)}><IconEdit /></button>
                      <button className="icon-btn" aria-label={`Eliminar ${f.description}`} onClick={() => setToDelete(f)}><IconTrash /></button>
                    </div>
                    {f.active ? null : (
                      <button
                        className="btn btn-ghost btn-sm fixed-resume"
                        onClick={async () => {
                          await saveFixed({ ...f, active: true });
                          toast(`"${f.description}" reactivado`);
                        }}
                      >
                        Reactivar
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <p className="small muted" style={{ marginTop: 12 }}>
            Los pagos se reconocen solos: un gasto de la misma categoría con la misma descripción (o la misma primera palabra,
            como “UTE diciembre”) cuenta como el pago del mes. Para ver todos los pagos de un gasto fijo, buscalo en{' '}
            <Link to="/movimientos?mes=todos">Movimientos</Link>.
          </p>
        </div>
      </div>

      {editing && <FixedDialog fixed={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {toDelete && (
        <ConfirmDialog
          title="Eliminar gasto fijo"
          message={
            <>
              Se eliminará <strong>{toDelete.description}</strong> de tus gastos fijos. Los pagos ya registrados se conservan como
              gastos normales. Si solo querés dejar de verlo por un tiempo, podés <strong>pausarlo</strong> desde “Editar”.
            </>
          }
          confirmLabel="Eliminar"
          danger
          onCancel={() => setToDelete(null)}
          onConfirm={async () => {
            await useFinanceStore.getState().deleteFixedExpense(toDelete.id);
            toast(`"${toDelete.description}" eliminado de tus gastos fijos`);
            setToDelete(null);
          }}
        />
      )}
    </>
  );
}

function FixedDialog({ fixed, onClose }: { fixed: FixedExpense | null; onClose: () => void }) {
  const categories = useFinanceStore((s) => s.categories);
  const settings = useFinanceStore((s) => s.settings);
  const all = useFinanceStore((s) => s.fixedExpenses);
  const save = useFinanceStore((s) => s.saveFixedExpense);
  const toast = useFinanceStore((s) => s.toast);
  const expenseCats = categories.filter((c) => c.type === 'expense' && (!c.archived || c.id === fixed?.categoryId)).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const currencies = [...new Set([settings.currency, ...(settings.multiCurrency ? [settings.secondaryCurrency] : []), ...(fixed ? [fixed.currency] : [])])];
  const [description, setDescription] = useState(fixed?.description ?? '');
  const [categoryId, setCategoryId] = useState(fixed?.categoryId ?? '');
  const [currency, setCurrency] = useState(fixed?.currency ?? settings.currency);
  const [remind, setRemind] = useState(!!fixed?.reminderDay);
  const [reminderDay, setReminderDay] = useState(fixed?.reminderDay ?? 10);
  const [active, setActive] = useState(fixed?.active ?? true);
  const [errors, setErrors] = useState<{ description?: string; categoryId?: string }>({});

  async function submit() {
    const e: typeof errors = {};
    if (!description.trim()) e.description = 'Ingresá una descripción.';
    if (!categoryId) e.categoryId = 'Elegí una categoría.';
    const dup = all.find((f) => f.id !== fixed?.id && f.categoryId === categoryId && f.description.trim().toLowerCase() === description.trim().toLowerCase());
    if (dup) e.description = 'Ya existe un gasto fijo igual en esa categoría.';
    setErrors(e);
    if (Object.keys(e).length) return;
    await save({ id: fixed?.id, description, categoryId, currency, reminderDay: remind ? reminderDay : undefined, active });
    toast(fixed ? 'Gasto fijo actualizado' : 'Gasto fijo agregado');
    onClose();
  }

  return (
    <Modal
      title={fixed ? 'Editar gasto fijo' : 'Nuevo gasto fijo'}
      onClose={onClose}
      width={480}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" onClick={submit}>Guardar</button>
        </>
      }
    >
      <form className="form-grid" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <div className="field full">
          <label htmlFor="fx-desc">Descripción</label>
          <input id="fx-desc" className={`input${errors.description ? ' invalid' : ''}`} value={description} maxLength={200} autoFocus placeholder="Ej.: UTE" onChange={(e) => setDescription(e.target.value)} />
          {errors.description ? <span className="field-error">{errors.description}</span> : <span className="small muted">Usá el nombre con el que registrás el pago: así se reconoce solo.</span>}
        </div>
        <div className="field">
          <label htmlFor="fx-cat">Categoría</label>
          <select id="fx-cat" className={`select${errors.categoryId ? ' invalid' : ''}`} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Elegir…</option>
            {expenseCats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {errors.categoryId && <span className="field-error">{errors.categoryId}</span>}
        </div>
        <div className="field">
          <label htmlFor="fx-cur">Moneda en que se paga</label>
          <select id="fx-cur" className="select" value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {currencies.map((c) => (
              <option key={c} value={c}>{c} {currencySymbol(c)} · {CURRENCIES.find((x) => x.code === c)?.label ?? c}</option>
            ))}
          </select>
        </div>
        <div className="full row" style={{ gap: 10 }}>
          <label className="row" style={{ flexWrap: 'nowrap', cursor: 'pointer', gap: 8 }}>
            <input type="checkbox" checked={remind} onChange={(e) => setRemind(e.target.checked)} />
            <span style={{ fontWeight: 500 }}>Recordarme el pago</span>
          </label>
          {remind && (
            <label className="row" style={{ flexWrap: 'nowrap', gap: 6 }}>
              <span className="small muted">día límite</span>
              <select className="select" style={{ width: 'auto', minHeight: 32, padding: '4px 8px' }} value={reminderDay} onChange={(e) => setReminderDay(Number(e.target.value))} aria-label="Día límite de pago">
                {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
              <span className="small muted">de cada mes</span>
            </label>
          )}
        </div>
        {fixed && (
          <label className="full row" style={{ flexWrap: 'nowrap', cursor: 'pointer', gap: 8 }}>
            <input type="checkbox" checked={!active} onChange={(e) => setActive(!e.target.checked)} />
            <span>
              <span style={{ fontWeight: 500 }}>Pausado</span>
              <span className="small muted"> · no se proyecta ni se recuerda hasta que lo reactives</span>
            </span>
          </label>
        )}
        {fixed && (description.trim() !== fixed.description || categoryId !== fixed.categoryId) && (
          <p className="full small muted">Si cambiás la descripción o la categoría, los pagos se reconocerán con los datos nuevos.</p>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
