import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CategoryDeltaCard } from '../components/CategoryDeltaCard';
import { CategoryDonut } from '../components/charts';
import { IconAlert, IconBell, IconCheckCircle, IconPlus } from '../components/Icons';
import { OperationList } from '../components/OperationList';
import { PaymentRemindersCard, lastAmountText, payPreset } from '../components/PaymentReminders';
import { SavingsCard } from '../components/SavingsCard';
import { AmountInput, Empty, Modal, MonthPicker } from '../components/ui';
import {
  budgetStatus,
  budgetsForMonth,
  closingBalance,
  fixedVariableSplit,
  hasPaymentReminders,
  paymentReminders,
  unpaidInMonth,
  monthSummary,
  operationsInMonth,
  projectMonth,
  sortByDateDesc,
  totalsByCategory,
  type MonthSummary,
  type FixedVariableSplit,
  type PaymentReminder,
  type PendingFixed,
  opDate,
  type Projection,
} from '../domain/analytics';
import { addMonths, currentMonth, formatMonth, formatShortDate, isValidMonth, monthOf, todayISO } from '../domain/dates';
import { formatMoney, formatPercent, getPrimaryCurrency } from '../domain/money';
import type { Cents, MonthKey } from '../domain/types';
import { useFinanceStore } from '../store/useFinanceStore';

export function DashboardPage() {
  const [params, setParams] = useSearchParams();
  const paramMonth = params.get('mes');
  const month: MonthKey = paramMonth && isValidMonth(paramMonth) ? paramMonth : currentMonth();
  const setMonth = (m: MonthKey) => setParams(m === currentMonth() ? {} : { mes: m }, { replace: true });

  const operations = useFinanceStore((s) => s.operations);
  const categories = useFinanceStore((s) => s.categories);
  const balances = useFinanceStore((s) => s.monthBalances);
  const budgets = useFinanceStore((s) => s.budgets);
  const openQuickAdd = useFinanceStore((s) => s.openQuickAdd);
  const fixedExpenses = useFinanceStore((s) => s.fixedExpenses);
  const navigate = useNavigate();
  const today = todayISO();

  const summary = useMemo(() => monthSummary(operations, balances, month, today), [operations, balances, month, today]);
  const monthOps = useMemo(() => operationsInMonth(operations, month), [operations, month]);
  const byCategory = useMemo(() => totalsByCategory(monthOps, categories, 'expense'), [monthOps, categories]);
  const split = useMemo(() => fixedVariableSplit(operations, fixedExpenses, month), [operations, fixedExpenses, month]);
  // Pagos pendientes: solo si hay recordatorios configurados y el mes no está cerrado.
  const unpaid = useMemo(() => unpaidInMonth(operations, month), [operations, month]);
  const remindersConfigured = useMemo(() => hasPaymentReminders(fixedExpenses, operations), [fixedExpenses, operations]);
  const showReminders = remindersConfigured && month >= monthOf(today);
  const reminders = useMemo(() => paymentReminders(operations, fixedExpenses, month, today), [operations, fixedExpenses, month, today]);
  const projection = useMemo(
    () => projectMonth(operations, month, today, summary.funds, fixedExpenses),
    [operations, month, today, summary.funds, fixedExpenses],
  );
  const recent = useMemo(() => sortByDateDesc(monthOps).slice(0, 8), [monthOps]);
  const isCurrent = month === monthOf(today);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Resumen del mes</h1>
          <p className="subtitle">{isCurrent ? 'Situación financiera al día de hoy' : `Datos de ${formatMonth(month)}`}</p>
        </div>
        <div className="row">
          <MonthPicker value={month} onChange={setMonth} />
          {!isCurrent && (
            <button className="btn btn-sm" onClick={() => setMonth(currentMonth())}>Mes actual</button>
          )}
        </div>
      </div>

      <div className="stack">
        <KpiRow summary={summary} reminders={reminders} remindersConfigured={remindersConfigured} unpaid={unpaid} />

        {showReminders && (
          <div id="pagos-pendientes" style={{ scrollMarginTop: 16 }}>
            <PaymentRemindersCard month={month} today={today} />
          </div>
        )}

        <div className="grid grid-3-2">
          <div className="card">
            <div className="card-header">
              <h2>Gastos por categoría</h2>
              <span className="hint">Tocá una categoría para ver sus operaciones</span>
            </div>
            {byCategory.length === 0 ? (
              <Empty
                action={
                  <button className="btn btn-primary" onClick={() => openQuickAdd({ preset: { type: 'expense' } })}>
                    <IconPlus /> Registrar gasto
                  </button>
                }
              >
                No hay gastos registrados en {formatMonth(month).toLowerCase()}.
              </Empty>
            ) : (
              <CategoryDonut
                data={byCategory}
                total={summary.expense}
                onSelect={(id) => navigate(`/movimientos?mes=${month}&tipo=expense&categoria=${encodeURIComponent(id)}`)}
              />
            )}
          </div>
          <IncomeCard summary={summary} month={month} />
        </div>

        <div className="grid grid-2">
          <SavingsCard month={month} />
          <BudgetAlerts month={month} budgets={budgets} byCategory={byCategory} />
        </div>

        <div className="grid grid-3-2">
          <CategoryDeltaCard month={month} today={today} />
          <ProjectionCard projection={projection} funds={summary.funds} split={split} />
        </div>

        <div className="card">
          <div className="card-header">
            <h2>Movimientos recientes</h2>
            <Link to={`/movimientos?mes=${month}`} className="small">Ver todos</Link>
          </div>
          {recent.length === 0 ? <Empty>Sin movimientos este mes.</Empty> : <OperationList operations={recent} />}
        </div>
      </div>
    </>
  );
}

function KpiRow({
  summary,
  reminders,
  remindersConfigured,
  unpaid,
}: {
  summary: MonthSummary;
  unpaid: number;
  reminders: PaymentReminder[];
  remindersConfigured: boolean;
}) {
  const ratio = summary.consumedRatio;
  const meterClass = !Number.isFinite(ratio) ? '' : ratio >= 1 ? 'over' : ratio >= 0.8 ? 'warning' : '';
  return (
    <div className="grid grid-kpi">
      <div className="card">
        <div className="kpi-label">Dinero disponible</div>
        <div className={`kpi-value ${summary.available < 0 ? 'negative' : ''}`}>{formatMoney(summary.available)}</div>
        <div className="kpi-sub">
          {summary.opening !== 0 ? `Saldo inicial + ingresos − gastos` : 'Ingresos − gastos del mes'}
        </div>
      </div>
      <div className="card kpi-income">
        <div className="kpi-label">Ingresos del mes</div>
        <div className="kpi-value">{formatMoney(summary.income)}</div>
        <div className="kpi-sub">
          {summary.opening !== 0 ? `+ ${formatMoney(summary.opening)} de saldo inicial` : 'Sin saldo inicial'}
        </div>
      </div>
      <div className="card kpi-expense">
        <div className="kpi-label">Gastos del mes</div>
        <div className="kpi-value">{formatMoney(summary.expense)}</div>
        <div className="kpi-sub">{unpaid > 0 ? `Incluye ${formatMoney(unpaid)} a pagar` : 'Acumulado del mes'}</div>
      </div>
      <div className="card">
        <div className="kpi-label">Fondos consumidos</div>
        <div className={`kpi-value ${ratio >= 1 ? 'negative' : ''}`}>{formatPercent(ratio)}</div>
        <div className={`meter ${meterClass}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Number.isFinite(ratio) ? Math.round(ratio * 100) : 0} aria-label="Porcentaje de fondos consumidos">
          <span style={{ width: `${Number.isFinite(ratio) ? Math.min(100, ratio * 100) : 0}%` }} />
        </div>
        {!Number.isFinite(ratio) && <div className="kpi-sub">Registrá ingresos para calcularlo</div>}
      </div>
      <PendingPaymentsKpi reminders={reminders} configured={remindersConfigured} />
    </div>
  );
}

/** Indicador "Por pagar": total estimado de pagos pendientes con recordatorio, vencidos y el próximo. */
function PendingPaymentsKpi({ reminders, configured }: { reminders: PaymentReminder[]; configured: boolean }) {
  const total = reminders.reduce((s, r) => s + r.amount, 0);
  const overdue = reminders.filter((r) => r.status === 'overdue').length;
  const next = reminders.find((r) => r.status !== 'overdue');
  const goToList = () => document.getElementById('pagos-pendientes')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <div
      className={`card kpi-pay${configured && reminders.length ? ' clickable' : ''}`}
      onClick={configured && reminders.length ? goToList : undefined}
      role={configured && reminders.length ? 'button' : undefined}
      tabIndex={configured && reminders.length ? 0 : undefined}
      onKeyDown={(e) => e.key === 'Enter' && goToList()}
      title={configured && reminders.length ? 'Ver pagos pendientes' : undefined}
    >
      <div className="kpi-label row" style={{ gap: 6 }}>
        <IconBell width={15} height={15} /> Por pagar
      </div>
      {!configured ? (
        <>
          <div className="kpi-value muted">—</div>
          <div className="kpi-sub">
            Configurá vencimientos en <Link to="/fijos" onClick={(e) => e.stopPropagation()}>Gastos fijos</Link> o al registrar un gasto
          </div>
        </>
      ) : reminders.length === 0 ? (
        <>
          <div className="kpi-value positive row" style={{ gap: 6 }}>
            <IconCheckCircle width={22} height={22} /> Al día
          </div>
          <div className="kpi-sub">No hay pagos pendientes este mes</div>
        </>
      ) : (
        <>
          <div className={`kpi-value ${overdue ? 'negative' : ''}`}>≈ {formatMoney(total)}</div>
          <div className="kpi-sub">
            {reminders.length} {reminders.length === 1 ? 'pago' : 'pagos'}
            {overdue > 0 && <span className="negative"> · {overdue} vencido{overdue > 1 ? 's' : ''}</span>}
            {next && ` · próximo: ${next.description} el ${formatShortDate(next.dueDate)}`}
          </div>
        </>
      )}
    </div>
  );
}

function ProjectionCard({ projection: p, funds, split }: { projection: Projection; funds: Cents; split: FixedVariableSplit }) {
  const prevName = formatMonth(p.previousMonth).toLowerCase();
  return (
    <div className="card">
      <div className="card-header">
        <h2>Proyección al cierre</h2>
        {p.status === 'live' && <span className="badge estimate">Estimación</span>}
        {p.status === 'closed' && <span className="badge">Mes cerrado · valor real</span>}
      </div>
      {p.status === 'future' && <Empty>Este mes aún no comenzó.</Empty>}
      {p.status === 'nodata' && (
        <>
          <Empty action={<Link to="/fijos" className="btn btn-sm">Definir gastos fijos</Link>}>
            Para proyectar el cierre, cargá tus gastos fijos (UTE, alquiler, gastos comunes…): vas a ver cuáles te faltan
            pagar este mes y cuánto suman.
          </Empty>
          <ProjectionStats p={p} funds={funds} />
          {p.dailyAllowance != null && (
            <p className="small" style={{ marginTop: 12, color: 'var(--text-2)' }}>
              Para no exceder tus fondos podés gastar hasta <strong>{formatMoney(p.dailyAllowance)}</strong> por día.
            </p>
          )}
        </>
      )}
      {(p.status === 'live' || p.status === 'closed') && p.projected != null && (
        <ProjectionBody p={p} projected={p.projected} funds={funds} />
      )}
      {p.status !== 'future' && <FixedVariableBlock split={split} prevName={prevName} closed={p.status === 'closed'} />}
    </div>
  );
}

/** Gastos fijos (pagados + pendientes) vs variables, comparados con el mes anterior. */
function FixedVariableBlock({ split: s, prevName, closed }: { split: FixedVariableSplit; prevName: string; closed: boolean }) {
  if (!s.hasFixed) {
    return (
      <div className="fv">
        <h3>Fijos vs. variables</h3>
        <p className="small muted" style={{ marginTop: 4 }}>
          Marcá tus gastos fijos con la casilla “Gasto fijo” para ver cuánto de tu gasto es obligatorio y cuánto variable.
        </p>
      </div>
    );
  }
  const pending = closed ? 0 : s.pendingFixed;
  const total = Math.max(1, s.fixed + pending + s.variable);
  const varDiff = s.variable - s.previousVariable;
  const pct = (v: number) => `${(v / total) * 100}%`;
  return (
    <div className="fv">
      <h3>Fijos vs. variables</h3>
      <div className="fv-bar" aria-hidden>
        {s.fixed > 0 && <span className="fv-fixed" style={{ width: pct(s.fixed) }} />}
        {pending > 0 && <span className="fv-pending" style={{ width: pct(pending) }} />}
        {s.variable > 0 && <span className="fv-variable" style={{ width: pct(s.variable) }} />}
      </div>
      <div className="fv-rows">
        <span className="sw fv-fixed" />
        <span>
          Fijos{pending > 0 && <span className="small muted"> · + {formatMoney(pending)} pendientes (estimado)</span>}
        </span>
        <strong>{formatMoney(s.fixed)}</strong>
        <span className="sw fv-variable" />
        <span>
          Variables
          {s.previousVariable > 0 && (
            <span className="small muted">
              {' '}· {formatMoney(s.previousVariable)} en todo {prevName}
              {closed && (
                <span className={varDiff > 0 ? 'negative' : varDiff < 0 ? 'positive' : ''}>
                  {' '}({varDiff > 0 ? '+' : ''}{formatPercent(varDiff / s.previousVariable)})
                </span>
              )}
            </span>
          )}
        </span>
        <strong>{formatMoney(s.variable)}</strong>
      </div>
      {s.previousFixed > 0 && (
        <p className="small muted" style={{ marginTop: 6 }}>
          En {prevName}: fijos {formatMoney(s.previousFixed)} · variables {formatMoney(s.previousVariable)}.
        </p>
      )}
    </div>
  );
}

function ProjectionBody({ p, projected, funds }: { p: Projection; projected: Cents; funds: Cents }) {
  const categories = useFinanceStore((s) => s.categories);
  const openQuickAdd = useFinanceStore((s) => s.openQuickAdd);
  const live = p.status === 'live';
  const scale = Math.max(projected, funds, p.spent, 1);
  const over = funds > 0 && projected > funds;
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? '';

  function register(p: PendingFixed) {
    // El importe queda vacío: el gasto es fijo, pero el monto puede variar de un mes a otro.
    openQuickAdd(payPreset(p, p.last ? formatShortDate(opDate(p.last)) : ''));
  }

  return (
    <>
      <div className="kpi-label">{live ? 'Gasto previsto al finalizar el mes' : 'Gasto total del mes'}</div>
      <div className={`kpi-value ${over ? 'negative' : ''}`}>{formatMoney(projected)}</div>
      <div className="proj-bar" aria-hidden>
        {live && <div className={`projected ${over ? 'over' : ''}`} style={{ width: `${(projected / scale) * 100}%` }} />}
        <div className="spent" style={{ width: `${(p.spent / scale) * 100}%` }} />
        {funds > 0 && <div className="limit" style={{ left: `calc(${(funds / scale) * 100}% - 1px)` }} title="Fondos disponibles" />}
      </div>
      <div className="small muted">
        Barra sólida: gastado · {live ? 'rayada: con fijos pendientes · ' : ''}
        {funds > 0 ? 'línea: fondos del mes' : 'sin fondos registrados'}
      </div>
      <ProjectionStats p={p} funds={funds} />
      {live && (
        <>
          <p className="small" style={{ marginTop: 12, color: 'var(--text-2)' }}>
            Lo gastado hasta hoy más los gastos fijos que todavía no registraste este mes
            {p.pending.length ? ` (≈ ${formatMoney(p.pendingTotal)}, con el importe de su último pago)` : ''}.{' '}
            {funds > 0 &&
              (over ? (
                <span className="negative">Superarías tus fondos por {formatMoney(projected - funds)}.</span>
              ) : (
                <>Te quedarían aprox. <strong>{formatMoney(funds - projected)}</strong> al cierre.</>
              ))}
            {p.dailyAllowance != null && (
              <> Para no exceder tus fondos podés gastar hasta <strong>{formatMoney(p.dailyAllowance)}</strong> por día en gastos variables.</>
            )}
          </p>
          {p.pending.length > 0 ? (
            <>
              <h3 style={{ margin: '14px 0 4px' }}>Gastos fijos pendientes</h3>
              <ul className="op-list">
                {p.pending.map((pf) => (
                  <li key={pf.fixed.id} className="op-item" style={{ gridTemplateColumns: '1fr auto auto' }}>
                    <div className="op-main">
                      <div className="op-desc">{pf.fixed.description}</div>
                      <div className="op-meta">{catName(pf.fixed.categoryId)}{pf.last ? ` · último pago ${formatShortDate(opDate(pf.last))}` : ' · sin pagos registrados'}</div>
                    </div>
                    <span className="op-amount muted" style={{ fontWeight: 500 }}>{lastAmountText(pf) ? `≈ ${lastAmountText(pf)}` : '—'}</span>
                    <button className="btn btn-sm" onClick={() => register(pf)}>Registrar</button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="small positive" style={{ marginTop: 8 }}>Ya registraste todos tus gastos fijos de este mes.</p>
          )}
        </>
      )}
    </>
  );
}

function ProjectionStats({ p, funds }: { p: Projection; funds: Cents }) {
  return (
    <div className="proj-stats">
      <div>
        <div className="kpi-label">Gastado {p.status === 'closed' ? '' : 'hasta hoy'}</div>
        <div className="kpi-value">{formatMoney(p.spent)}</div>
      </div>
      <div>
        <div className="kpi-label">Fondos del mes</div>
        <div className="kpi-value">{funds > 0 ? formatMoney(funds) : '—'}</div>
      </div>
      <div>
        <div className="kpi-label">Promedio diario</div>
        <div className="kpi-value">{formatMoney(p.dailyRate)}</div>
      </div>
    </div>
  );
}

function IncomeCard({ summary, month }: { summary: MonthSummary; month: MonthKey }) {
  const openQuickAdd = useFinanceStore((s) => s.openQuickAdd);
  const operations = useFinanceStore((s) => s.operations);
  const balances = useFinanceStore((s) => s.monthBalances);
  const [editing, setEditing] = useState(false);
  return (
    <div className="card">
      <div className="card-header">
        <h2>Ingresos y disponible</h2>
        <button className="btn btn-sm" onClick={() => openQuickAdd({ preset: { type: 'income', date: defaultDateFor(month) } })}>
          <IconPlus /> Ingreso
        </button>
      </div>
      <table className="table">
        <tbody>
          <tr>
            <td>
              Saldo inicial
              <div className="small muted">Dinero que ya tenías al comenzar el mes</div>
            </td>
            <td className="num">
              {formatMoney(summary.opening)}{' '}
              <button className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>Editar</button>
            </td>
          </tr>
          <tr>
            <td>+ Ingresos del mes</td>
            <td className="num positive">{formatMoney(summary.income)}</td>
          </tr>
          <tr>
            <td>− Gastos acumulados</td>
            <td className="num negative">{formatMoney(summary.expense)}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <td>= Disponible</td>
            <td className={`num ${summary.available < 0 ? 'negative' : ''}`}>{formatMoney(summary.available)}</td>
          </tr>
        </tfoot>
      </table>
      {summary.available < 0 && (
        <div className="alert error" style={{ marginTop: 12 }}>
          <IconAlert width={18} height={18} />
          <span>Los gastos superan los fondos del mes.</span>
        </div>
      )}
      {editing && (
        <OpeningBalanceDialog
          month={month}
          current={summary.opening}
          suggested={closingBalance(operations, balances, addMonths(month, -1))}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  );
}

function defaultDateFor(month: MonthKey) {
  const t = todayISO();
  return monthOf(t) === month ? t : `${month}-01`;
}

function OpeningBalanceDialog({ month, current, suggested, onClose }: { month: MonthKey; current: Cents; suggested: Cents; onClose: () => void }) {
  const setOpeningBalance = useFinanceStore((s) => s.setOpeningBalance);
  const toast = useFinanceStore((s) => s.toast);
  const [value, setValue] = useState<Cents | null>(current);
  const [raw, setRaw] = useState('');
  const invalid = value == null && raw.trim() !== '';
  async function save(v: Cents) {
    await setOpeningBalance(month, v);
    toast('Saldo inicial actualizado');
    onClose();
  }
  return (
    <Modal
      title={`Saldo inicial · ${formatMonth(month)}`}
      onClose={onClose}
      width={440}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={invalid} onClick={() => save(value ?? 0)}>Guardar</button>
        </>
      }
    >
      <div className="stack" style={{ gap: 12 }}>
        <p className="small" style={{ color: 'var(--text-2)' }}>
          Es el dinero con el que comenzás el mes (por ejemplo, lo que te sobró del mes anterior o efectivo disponible). No se
          contabiliza como ingreso, solo se suma a los fondos disponibles.
        </p>
        <div className="field">
          <label htmlFor="opening">Importe ({getPrimaryCurrency()})</label>
          <AmountInput id="opening" className="input amount-input" value={value} autoFocus invalid={invalid} onChange={(v, r) => { setValue(v); setRaw(r); }} />
          {invalid && <span className="field-error">Importe inválido.</span>}
        </div>
        {suggested > 0 && suggested !== current && (
          <button className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setValue(suggested)}>
            Usar saldo al cierre de {formatMonth(addMonths(month, -1)).toLowerCase()}: {formatMoney(suggested)}
          </button>
        )}
      </div>
    </Modal>
  );
}

function BudgetAlerts({
  month,
  budgets,
  byCategory,
}: {
  month: MonthKey;
  budgets: ReturnType<typeof useFinanceStore.getState>['budgets'];
  byCategory: ReturnType<typeof totalsByCategory>;
}) {
  const categories = useFinanceStore((s) => s.categories);
  const { byCategory: budgetMap } = useMemo(() => budgetsForMonth(budgets, month), [budgets, month]);
  const rows = useMemo(() => {
    const spent = new Map(byCategory.map((c) => [c.categoryId, c.amount]));
    return categories
      .filter((c) => budgetMap.has(c.id) && !c.archived)
      .map((c) => {
        const budget = budgetMap.get(c.id)!;
        const s = spent.get(c.id) ?? 0;
        return { c, budget, spent: s, ratio: s / budget, status: budgetStatus(s, budget) };
      })
      .sort((a, b) => b.ratio - a.ratio);
  }, [categories, budgetMap, byCategory]);

  return (
    <div className="card">
      <div className="card-header">
        <h2>Presupuestos</h2>
        <Link to={`/presupuestos?mes=${month}`} className="small">Administrar</Link>
      </div>
      {rows.length === 0 ? (
        <Empty action={<Link to={`/presupuestos?mes=${month}`} className="btn">Definir presupuestos</Link>}>
          No definiste presupuestos por categoría.
        </Empty>
      ) : (
        <div className="stack" style={{ gap: 12 }}>
          {rows.slice(0, 6).map((r) => (
            <div key={r.c.id}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="row" style={{ gap: 8, minWidth: 0 }}>
                  <span className="op-dot" style={{ background: r.c.color }} />
                  <span style={{ fontWeight: 500 }}>{r.c.name}</span>
                  {r.status === 'over' && <span className="badge over"><IconAlert /> Excedido</span>}
                  {r.status === 'reached' && <span className="badge over"><IconAlert /> Límite alcanzado</span>}
                  {r.status === 'warning' && <span className="badge warning"><IconAlert /> Cerca del límite</span>}
                </span>
                <span className="small" style={{ color: 'var(--text-2)' }}>
                  {formatMoney(r.spent)} / {formatMoney(r.budget)}
                </span>
              </div>
              <div className={`meter ${r.status}`}>
                <span style={{ width: `${Math.min(100, r.ratio * 100)}%` }} />
              </div>
            </div>
          ))}
          {rows.length > 6 && <p className="small muted">y {rows.length - 6} más…</p>}
        </div>
      )}
    </div>
  );
}
