import { useState } from 'react';
import { Empty } from '../../components/ui';
import { monthStart } from '../../domain/dates';
import { formatMoneyIn } from '../../domain/money';
import { filterExpenses, sumExpenses } from '../calc';
import { ExpenseList } from '../components/ExpenseList';
import { selectCurrentMonth, useDailyStore } from '../store';

export function DailyMovements() {
  const month = useDailyStore(selectCurrentMonth)!;
  const today = useDailyStore((s) => s.today);
  const [categoryId, setCategoryId] = useState('');
  const [date, setDate] = useState('');
  const [search, setSearch] = useState('');
  const [order, setOrder] = useState<'desc' | 'asc'>('desc');
  const filtered = filterExpenses(month.expenses, { categoryId, date, search });
  const filtering = !!(categoryId || date || search.trim());
  const money = (v: number) => formatMoneyIn(v, month.currency);

  return (
    <div className="card">
      <div className="filters">
        <div className="field">
          <label htmlFor="daily-f-cat">Categoría</label>
          <select id="daily-f-cat" className="select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Todas</option>
            {month.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="daily-f-date">Día</label>
          <input id="daily-f-date" type="date" className="input" min={monthStart(month.month)} max={today} value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="field grow">
          <label htmlFor="daily-f-q">Buscar</label>
          <input id="daily-f-q" type="search" className="input" placeholder="Descripción" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="daily-f-order">Orden</label>
          <select id="daily-f-order" className="select" value={order} onChange={(e) => setOrder(e.target.value as 'desc' | 'asc')}>
            <option value="desc">Recientes primero</option>
            <option value="asc">Antiguos primero</option>
          </select>
        </div>
      </div>
      <div className="row small" style={{ gap: 16, color: 'var(--text-2)' }}>
        <span>{filtered.length} {filtered.length === 1 ? 'gasto' : 'gastos'}</span>
        {filtering && <button className="btn btn-sm btn-ghost" onClick={() => { setCategoryId(''); setDate(''); setSearch(''); }}>Quitar filtros</button>}
        <span className="spacer" />
        {filtering && <span>Filtrado: <strong>{money(sumExpenses(filtered))}</strong></span>}
        <span>Total del mes: <strong>{money(sumExpenses(month.expenses))}</strong></span>
      </div>
      {filtered.length ? (
        <ExpenseList month={month} expenses={filtered} order={order} />
      ) : (
        <Empty>{filtering ? 'No hay gastos que coincidan con los filtros.' : 'Todavía no registraste gastos este mes.'}</Empty>
      )}
    </div>
  );
}
