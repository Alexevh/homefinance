import { useSearchParams } from 'react-router-dom';
import { IconChevronLeft, IconChevronRight } from '../../components/Icons';
import { Empty } from '../../components/ui';
import { formatMonth, formatMonthShort, monthOf } from '../../domain/dates';
import { formatMoneyIn, formatPercent } from '../../domain/money';
import { summarize, type MonthSummary } from '../calc';
import { CategoryTable } from '../components/CategoryTable';
import { ExpenseList } from '../components/ExpenseList';
import { PaceCard } from '../components/PaceCard';
import { useDailyStore } from '../store';
import type { DailyMonth } from '../types';

export function DailyHistory() {
  const months = useDailyStore((s) => s.months);
  const today = useDailyStore((s) => s.today);
  const [params, setParams] = useSearchParams();
  const closed = months.filter((m) => m.month < monthOf(today));
  if (closed.length === 0) {
    return <div className="card"><Empty>Todavía no hay meses cerrados. Al terminar {formatMonth(monthOf(today)).toLowerCase()} vas a poder consultarlo acá.</Empty></div>;
  }

  const found = closed.findIndex((m) => m.month === params.get('mes'));
  const index = found >= 0 ? found : closed.length - 1;
  const month = closed[index];
  const summary = summarize(month, today);
  const compared = months.find((m) => m.month === params.get('con') && m.month !== month.month);
  const update = (mes: string, con = compared?.month) => setParams({ mes, ...(con ? { con } : {}) }, { replace: true });
  const money = (v: number) => formatMoneyIn(v, month.currency);

  return (
    <div className="stack">
      <div className="card">
        <div className="card-header"><h2>Meses cerrados</h2><span className="hint">Elegí uno para ver el detalle</span></div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Mes</th><th className="num">Gastado</th><th className="num">Presupuesto</th><th className="num">Diferencia</th><th className="num">Consumido</th><th className="num">Gastos</th></tr>
            </thead>
            <tbody>
              {[...closed].reverse().map((m) => {
                const s = summarize(m, today);
                return (
                  <tr key={m.month} className={`clickable${m === month ? ' daily-selected' : ''}`} onClick={() => update(m.month)}>
                    <td><button className="daily-sort" aria-current={m === month}>{formatMonth(m.month)}</button></td>
                    <td className="num"><strong>{formatMoneyIn(s.spent, m.currency)}</strong></td>
                    <td className="num">{s.budget > 0 ? formatMoneyIn(s.budget, m.currency) : '—'}</td>
                    <td className="num"><Difference summary={s} currency={m.currency} /></td>
                    <td className="num">{s.ratio != null ? formatPercent(s.ratio) : '—'}</td>
                    <td className="num">{s.count}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="month-picker">
          <button className="icon-btn" aria-label="Mes cerrado anterior" disabled={index === 0} onClick={() => update(closed[index - 1].month)}><IconChevronLeft /></button>
          <span className="label">{formatMonth(month.month)}</span>
          <button className="icon-btn" aria-label="Mes cerrado siguiente" disabled={index === closed.length - 1} onClick={() => update(closed[index + 1].month)}><IconChevronRight /></button>
        </div>
        {months.length > 1 && (
          <label className="row small">
            Comparar con
            <select className="select" style={{ width: 'auto' }} value={compared?.month ?? ''} onChange={(e) => update(month.month, e.target.value)}>
              <option value="">Ninguno</option>
              {[...months].reverse().filter((m) => m !== month).map((m) => (
                <option key={m.month} value={m.month}>{formatMonth(m.month)}{m.month === monthOf(today) ? ' (en curso)' : ''}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="daily-kpis">
        <div className="card"><div className="kpi-label">Total gastado</div><div className="kpi-value">{money(summary.spent)}</div><div className="kpi-sub">{summary.count} {summary.count === 1 ? 'gasto' : 'gastos'}</div></div>
        <div className="card"><div className="kpi-label">Presupuesto de ese mes</div><div className="kpi-value">{summary.budget > 0 ? money(summary.budget) : '—'}</div><div className="kpi-sub">{summary.ratio != null ? `${formatPercent(summary.ratio)} consumido` : 'sin presupuesto'}</div></div>
        <div className="card"><div className="kpi-label">Diferencia</div><div className="kpi-value"><Difference summary={summary} currency={month.currency} /></div></div>
        <div className="card"><div className="kpi-label">Promedio diario</div><div className="kpi-value">{money(summary.dailyAverage)}</div></div>
      </div>

      {compared && <Comparison a={month} b={compared} today={today} />}
      <PaceCard key={month.month} month={month} summary={summary} today={today} />
      <CategoryTable summary={summary} currency={month.currency} />
      <div className="card">
        <div className="card-header" style={{ marginBottom: 0 }}><h2>Gastos</h2><span className="hint">Solo lectura</span></div>
        {summary.count ? <ExpenseList month={month} expenses={month.expenses} readOnly /> : <Empty>No se registraron gastos.</Empty>}
      </div>
    </div>
  );
}

function Difference({ summary: s, currency }: { summary: MonthSummary; currency: string }) {
  if (s.available == null) return <>—</>;
  return s.available < 0
    ? <span className="negative">{formatMoneyIn(-s.available, currency)} de más</span>
    : <span className="positive">{formatMoneyIn(s.available, currency)} sin usar</span>;
}

/** Dos meses lado a lado. Si están en monedas distintas no se calcula la diferencia. */
function Comparison({ a, b, today }: { a: DailyMonth; b: DailyMonth; today: string }) {
  const sa = summarize(a, today);
  const sb = summarize(b, today);
  const comparable = a.currency === b.currency;
  const spentIn = (s: MonthSummary, id: string) => s.groups.flatMap((g) => g.categories).find((r) => r.category.id === id)?.spent ?? 0;
  const names = new Map([...b.categories, ...a.categories].map((c) => [c.id, c.name]));
  const rows = [...names]
    .map(([id, name]) => ({ id, name, a: spentIn(sa, id), b: spentIn(sb, id) }))
    .filter((r) => r.a || r.b)
    .sort((x, y) => y.a - x.a || y.b - x.b);

  const cells = (va: number, vb: number) => {
    const diff = va - vb;
    return (
      <>
        <td className="num">{formatMoneyIn(va, a.currency)}</td>
        <td className="num">{formatMoneyIn(vb, b.currency)}</td>
        <td className={`num ${!comparable || diff === 0 ? '' : diff > 0 ? 'negative' : 'positive'}`}>
          {comparable ? `${diff > 0 ? '+' : diff < 0 ? '−' : ''}${formatMoneyIn(Math.abs(diff), a.currency)}` : '—'}
        </td>
      </>
    );
  };

  return (
    <div className="card">
      <div className="card-header">
        <h2>Comparación</h2>
        {!sb.closed && <span className="hint">{formatMonth(b.month)} todavía está en curso</span>}
        {!comparable && <span className="hint">Los meses están en monedas distintas</span>}
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Categoría</th><th className="num">{formatMonthShort(a.month)}</th><th className="num">{formatMonthShort(b.month)}</th><th className="num">Diferencia</th></tr></thead>
          <tbody>
            {rows.map((r) => <tr key={r.id}><td>{r.name}</td>{cells(r.a, r.b)}</tr>)}
            <tr><td>Promedio diario</td>{cells(sa.dailyAverage, sb.dailyAverage)}</tr>
          </tbody>
          <tfoot><tr><td>Total gastado</td>{cells(sa.spent, sb.spent)}</tr></tfoot>
        </table>
      </div>
    </div>
  );
}
