import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { IconPlus, IconUpload } from '../components/Icons';
import { OperationList } from '../components/OperationList';
import { Empty, MonthPicker } from '../components/ui';
import { filterOperations, sortByDateDesc, totals } from '../domain/analytics';
import { currentMonth, formatMonth, isValidMonth, monthEnd, monthStart, todayISO, monthOf } from '../domain/dates';
import { formatMoney } from '../domain/money';
import type { OperationType } from '../domain/types';
import { useFinanceStore } from '../store/useFinanceStore';

export function OperationsPage() {
  const [params, setParams] = useSearchParams();
  const operations = useFinanceStore((s) => s.operations);
  const categories = useFinanceStore((s) => s.categories);
  const openQuickAdd = useFinanceStore((s) => s.openQuickAdd);

  const all = params.get('mes') === 'todos';
  const pm = params.get('mes');
  const month = pm && isValidMonth(pm) ? pm : currentMonth();
  const type = (params.get('tipo') as OperationType | null) ?? 'all';
  const categoryId = params.get('categoria') ?? 'all';
  const search = params.get('q') ?? '';

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '' || v === 'all') next.delete(k);
      else next.set(k, v);
    }
    setParams(next, { replace: true });
  };

  const filtered = useMemo(
    () =>
      sortByDateDesc(
        filterOperations(operations, {
          type,
          categoryId,
          search,
          from: all ? undefined : monthStart(month),
          to: all ? undefined : monthEnd(month),
        }),
      ),
    [operations, type, categoryId, search, month, all],
  );
  const t = totals(filtered);

  const categoryOptions = categories
    .filter((c) => type === 'all' || c.type === type)
    .sort((a, b) => Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name, 'es'));

  const today = todayISO();

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Movimientos</h1>
          <p className="subtitle">Registrá, editá y consultá tus ingresos y gastos</p>
        </div>
        <div className="row">
          <Link to="/importar" className="btn"><IconUpload /> Importar</Link>
          <button className="btn" onClick={() => openQuickAdd({ preset: { type: 'income', date: !all && monthOf(today) !== month ? `${month}-01` : today } })}>
            <IconPlus /> Ingreso
          </button>
          <button className="btn btn-primary" onClick={() => openQuickAdd({ preset: { type: 'expense', date: !all && monthOf(today) !== month ? `${month}-01` : today } })}>
            <IconPlus /> Gasto
          </button>
        </div>
      </div>

      <div className="card">
        <div className="filters">
          <div className="field" style={{ width: 'auto' }}>
            <span className="field-label">Período</span>
            <div className="row">
              {all ? (
                <button className="btn" onClick={() => update({ mes: null })}>Ver por mes</button>
              ) : (
                <>
                  <MonthPicker value={month} onChange={(m) => update({ mes: m })} />
                  <button className="btn btn-sm btn-ghost" onClick={() => update({ mes: 'todos' })}>Todas las fechas</button>
                </>
              )}
            </div>
          </div>
          <div className="field">
            <label htmlFor="f-type">Tipo</label>
            <select id="f-type" className="select" value={type} onChange={(e) => update({ tipo: e.target.value, categoria: null })}>
              <option value="all">Todos</option>
              <option value="expense">Gastos</option>
              <option value="income">Ingresos</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="f-cat">Categoría</label>
            <select id="f-cat" className="select" value={categoryId} onChange={(e) => update({ categoria: e.target.value })}>
              <option value="all">Todas</option>
              {categoryOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.archived ? ' (eliminada)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="field grow">
            <label htmlFor="f-q">Buscar</label>
            <input id="f-q" className="input" type="search" placeholder="Descripción u observaciones" value={search} onChange={(e) => update({ q: e.target.value })} />
          </div>
        </div>

        <div className="row small" style={{ gap: 16, color: 'var(--text-2)', marginBottom: 4 }}>
          <span>{filtered.length} movimientos {all ? '' : `en ${formatMonth(month).toLowerCase()}`}</span>
          <span className="spacer" />
          {type !== 'expense' && <span>Ingresos: <strong className="positive">{formatMoney(t.income)}</strong></span>}
          {type !== 'income' && <span>Gastos: <strong className="negative">{formatMoney(t.expense)}</strong></span>}
          {type === 'all' && <span>Neto: <strong>{t.income - t.expense < 0 ? '−' : ''}{formatMoney(Math.abs(t.income - t.expense))}</strong></span>}
        </div>

        {filtered.length === 0 ? (
          <Empty
            action={
              operations.length === 0 ? (
                <button className="btn btn-primary" onClick={() => openQuickAdd()}>
                  <IconPlus /> Registrar la primera operación
                </button>
              ) : undefined
            }
          >
            {operations.length === 0 ? 'Aún no registraste operaciones.' : 'No hay movimientos que coincidan con los filtros.'}
          </Empty>
        ) : (
          <OperationList operations={filtered} groupByDay />
        )}
      </div>
    </>
  );
}
