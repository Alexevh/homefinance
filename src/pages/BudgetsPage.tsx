import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { IconAlert, IconCheck } from '../components/Icons';
import { AmountInput, ConfirmDialog, Empty, MonthPicker } from '../components/ui';
import {
  budgetStatus,
  budgetsForMonth,
  categoryAverages,
  elapsedDays,
  operationsInMonth,
  projectMonth,
  totalsByCategory,
  type BudgetStatus,
} from '../domain/analytics';
import { currentMonth, daysInMonth, formatMonth, isValidMonth, todayISO } from '../domain/dates';
import { formatMoney, formatPercent } from '../domain/money';
import type { Cents, MonthKey } from '../domain/types';
import { useFinanceStore } from '../store/useFinanceStore';

export function BudgetsPage() {
  const [params, setParams] = useSearchParams();
  const pm = params.get('mes');
  const month: MonthKey = pm && isValidMonth(pm) ? pm : currentMonth();
  return (
    <>
      <div className="page-header">
        <div>
          <h1>Presupuestos y previsiones</h1>
          <p className="subtitle">Definí límites mensuales por categoría y seguí cuánto llevás gastado</p>
        </div>
        <MonthPicker value={month} onChange={(m) => setParams(m === currentMonth() ? {} : { mes: m }, { replace: true })} />
      </div>
      <BudgetEditor key={month} month={month} />
    </>
  );
}

function BudgetEditor({ month }: { month: MonthKey }) {
  const categories = useFinanceStore((s) => s.categories);
  const operations = useFinanceStore((s) => s.operations);
  const budgets = useFinanceStore((s) => s.budgets);
  const fixedExpenses = useFinanceStore((s) => s.fixedExpenses);
  const setMonthBudgets = useFinanceStore((s) => s.setMonthBudgets);
  const clearMonthBudgets = useFinanceStore((s) => s.clearMonthBudgets);
  const toast = useFinanceStore((s) => s.toast);
  const today = todayISO();

  const expenseCats = useMemo(
    () => categories.filter((c) => c.type === 'expense' && !c.archived).sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [categories],
  );
  const { sourceMonth, byCategory: effective } = useMemo(() => budgetsForMonth(budgets, month), [budgets, month]);
  const inherited = sourceMonth !== null && sourceMonth !== month;
  const ownMonth = sourceMonth === month;

  const [draft, setDraft] = useState<Map<string, Cents | null>>(() => new Map(expenseCats.map((c) => [c.id, effective.get(c.id) ?? null])));
  const [confirmClear, setConfirmClear] = useState(false);
  const dirty = expenseCats.some((c) => (draft.get(c.id) ?? 0) !== (effective.get(c.id) ?? 0));

  const spentByCat = useMemo(() => new Map(totalsByCategory(operationsInMonth(operations, month), categories, 'expense').map((r) => [r.categoryId, r.amount])), [operations, categories, month]);
  const averages = useMemo(() => categoryAverages(operations, month, 3), [operations, month]);
  const elapsed = elapsedDays(month, today);
  const dim = daysInMonth(month);
  const isLive = elapsed > 0 && elapsed < dim;
  // Solo se proyecta si hay gastos fijos definidos (mismo criterio que el dashboard).
  const canProject = isLive && projectMonth(operations, month, today, 0, fixedExpenses).status === 'live';

  /** Proyección por categoría: gastado + fijos pendientes de esa categoría. */
  const projectionFor = (catId: string): Cents | null => {
    if (!canProject) return null;
    return projectMonth(
      operations.filter((o) => o.categoryId === catId),
      month,
      today,
      0,
      fixedExpenses.filter((f) => f.categoryId === catId),
      { available: true },
    ).projected;
  };

  const rows = expenseCats.map((c) => {
    const budget = draft.get(c.id) ?? 0;
    const spent = spentByCat.get(c.id) ?? 0;
    return { c, budget, spent, status: budgetStatus(spent, budget), avg: averages.byCategory.get(c.id) ?? 0, proj: projectionFor(c.id) };
  });
  const totalBudget = rows.reduce((s, r) => s + r.budget, 0);
  const totalSpent = rows.reduce((s, r) => s + (r.budget > 0 ? r.spent : 0), 0);
  const totalProj = rows.reduce((s, r) => s + (r.budget > 0 ? (r.proj ?? r.spent) : 0), 0);
  const alerts = rows.filter((r) => r.budget > 0 && (r.status === 'over' || r.status === 'reached'));
  const unbudgetedSpent = rows.reduce((s, r) => s + (r.budget > 0 ? 0 : r.spent), 0);

  async function save() {
    await setMonthBudgets(
      month,
      expenseCats.map((c) => ({ categoryId: c.id, amount: draft.get(c.id) ?? 0 })),
    );
    toast(`Presupuestos de ${formatMonth(month).toLowerCase()} guardados`);
  }

  function applyAverages() {
    setDraft(new Map(expenseCats.map((c) => {
      const avg = averages.byCategory.get(c.id);
      // Redondea a centenas de pesos para un presupuesto más limpio.
      return [c.id, avg ? Math.ceil(avg / 10000) * 10000 : null];
    })));
  }

  if (expenseCats.length === 0) {
    return <div className="card"><Empty>Creá categorías de gasto para poder asignarles presupuesto.</Empty></div>;
  }

  return (
    <div className="stack">
      <div className="grid grid-kpi" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
        <div className="card"><div className="kpi-label">Presupuesto total</div><div className="kpi-value">{formatMoney(totalBudget)}</div></div>
        <div className="card">
          <div className="kpi-label">Gastado en categorías presupuestadas</div>
          <div className={`kpi-value ${totalBudget > 0 && totalSpent > totalBudget ? 'negative' : ''}`}>{formatMoney(totalSpent)}</div>
          {totalBudget > 0 && (
            <div className={`meter ${budgetStatus(totalSpent, totalBudget)}`}><span style={{ width: `${Math.min(100, (totalSpent / totalBudget) * 100)}%` }} /></div>
          )}
        </div>
        {canProject && (
          <div className="card">
            <div className="kpi-label">Proyección al cierre <span className="badge estimate">Estimación</span></div>
            <div className={`kpi-value ${totalBudget > 0 && totalProj > totalBudget ? 'negative' : ''}`}>{formatMoney(totalProj)}</div>
          </div>
        )}
        <div className="card">
          <div className="kpi-label">Gastos sin presupuesto</div>
          <div className="kpi-value">{formatMoney(unbudgetedSpent)}</div>
        </div>
      </div>

      {alerts.length > 0 && (
        <div className="alert error">
          <IconAlert width={18} height={18} />
          <span>
            {alerts.length === 1 ? 'Una categoría alcanzó o superó' : `${alerts.length} categorías alcanzaron o superaron`} su límite:{' '}
            {alerts.map((a) => a.c.name).join(', ')}.
          </span>
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <h2>Presupuesto por categoría · {formatMonth(month)}</h2>
          <div className="row">
            {averages.months > 0 && (
              <button className="btn btn-sm" onClick={applyAverages} title="Completa con el promedio de gasto de los meses anteriores">
                Usar promedios
              </button>
            )}
            {ownMonth && (
              <button className="btn btn-sm btn-danger" onClick={() => setConfirmClear(true)}>Quitar de este mes</button>
            )}
          </div>
        </div>

        {inherited && (
          <div className="alert info" style={{ marginBottom: 12 }}>
            <span>
              Se muestran los presupuestos de <strong>{formatMonth(sourceMonth!)}</strong>, que se aplican a los meses siguientes
              hasta que definas otros. Al guardar, quedarán fijados para {formatMonth(month).toLowerCase()} en adelante.
            </span>
          </div>
        )}
        {!sourceMonth && (
          <p className="small muted" style={{ marginBottom: 8 }}>
            Los presupuestos que guardes se aplicarán también a los meses siguientes, hasta que los cambies.
          </p>
        )}

        <div>
          {rows.map((r) => (
            <BudgetRow
              key={r.c.id}
              name={r.c.name}
              color={r.c.color}
              budget={draft.get(r.c.id) ?? null}
              spent={r.spent}
              status={r.status}
              avg={r.avg}
              avgMonths={averages.months}
              projection={r.proj}
              onChange={(v) => setDraft((d) => new Map(d).set(r.c.id, v))}
            />
          ))}
        </div>

        <div className="row" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
          {dirty && <span className="small muted">Hay cambios sin guardar</span>}
          <button className="btn" disabled={!dirty} onClick={() => setDraft(new Map(expenseCats.map((c) => [c.id, effective.get(c.id) ?? null])))}>
            Descartar
          </button>
          <button className="btn btn-primary" disabled={!dirty && !inherited} onClick={save}>
            <IconCheck /> Guardar presupuestos
          </button>
        </div>
        <p className="small muted" style={{ marginTop: 12 }}>
          Los promedios y proyecciones son <strong>estimaciones</strong> basadas en tu historial; no son valores reales. La proyección
          suma lo gastado hasta hoy y los gastos fijos que todavía no registraste este mes.
          {isLive && !canProject && ' Como todavía no definiste gastos fijos, no se muestran proyecciones.'}
        </p>
      </div>

      {confirmClear && (
        <ConfirmDialog
          title="Quitar presupuestos del mes"
          message={`Se eliminarán los presupuestos definidos para ${formatMonth(month).toLowerCase()}. El mes pasará a usar los del mes anterior que tenga presupuestos, si existe.`}
          confirmLabel="Quitar"
          danger
          onCancel={() => setConfirmClear(false)}
          onConfirm={async () => {
            await clearMonthBudgets(month);
            setConfirmClear(false);
            toast('Presupuestos eliminados');
          }}
        />
      )}
    </div>
  );
}

function BudgetRow({
  name,
  color,
  budget,
  spent,
  status,
  avg,
  avgMonths,
  projection,
  onChange,
}: {
  name: string;
  color: string;
  budget: Cents | null;
  spent: Cents;
  status: BudgetStatus;
  avg: Cents;
  avgMonths: number;
  projection: Cents | null;
  onChange: (v: Cents | null) => void;
}) {
  const b = budget ?? 0;
  const ratio = b > 0 ? spent / b : 0;
  const projOver = projection != null && b > 0 && projection > b;
  return (
    <div className="budget-row">
      <div className="cat">
        <span className="op-dot" style={{ background: color }} />
        <span>{name}</span>
      </div>
      <AmountInput value={budget} onChange={(v) => onChange(v)} placeholder="Sin límite" ariaLabel={`Presupuesto para ${name}`} />
      <div className="progress">
        <div className="progress-text">
          <span>
            {formatMoney(spent)} {b > 0 ? `de ${formatMoney(b)}` : 'gastado'}
          </span>
          {b > 0 && <span>{spent <= b ? `Quedan ${formatMoney(b - spent)}` : `Excedido ${formatMoney(spent - b)}`}</span>}
        </div>
        <div className={`meter ${status}`} style={{ marginTop: 6 }}>
          <span style={{ width: `${b > 0 ? Math.min(100, ratio * 100) : 0}%` }} />
        </div>
        <div className="ref">
          {avgMonths > 0 ? `Promedio ${avgMonths === 1 ? 'último mes' : `últimos ${avgMonths} meses`}: ${formatMoney(avg)}` : 'Sin historial previo'}
          {projection != null && (
            <span className={projOver ? 'negative' : ''}> · Proyección: {formatMoney(projection)}</span>
          )}
        </div>
      </div>
      <div className="status">
        {b === 0 ? (
          <span className="badge">Sin límite</span>
        ) : status === 'over' ? (
          <span className="badge over"><IconAlert /> Excedido {formatPercent(ratio)}</span>
        ) : status === 'reached' ? (
          <span className="badge over"><IconAlert /> Límite alcanzado</span>
        ) : status === 'warning' ? (
          <span className="badge warning"><IconAlert /> {formatPercent(ratio)}</span>
        ) : projOver ? (
          <span className="badge warning" title="Al ritmo actual superarías el límite (estimación)"><IconAlert /> En riesgo</span>
        ) : (
          <span className="badge ok"><IconCheck /> {formatPercent(ratio)}</span>
        )}
      </div>
    </div>
  );
}
