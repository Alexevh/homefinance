import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LineLegend, MonthlyTotalsChart } from '../components/charts';
import { FxCard } from '../components/FxCard';
import { OperationList } from '../components/OperationList';
import { Empty } from '../components/ui';
import { earliestMonth, filterOperations, monthlyTotals, operationsInMonth, sortByDateDesc, totals, totalsByCategory } from '../domain/analytics';
import { addMonths, currentMonth, formatMonth, isValidISODate, monthEnd, monthOf, monthRange, monthStart, todayISO } from '../domain/dates';
import { formatMoney, formatPercent } from '../domain/money';
import type { MonthKey, OperationType } from '../domain/types';
import { useFinanceStore } from '../store/useFinanceStore';

type Preset = 'month' | '3m' | '6m' | '12m' | 'year' | 'all' | 'custom';

function presetRange(p: Preset, first: MonthKey | null): { from: string; to: string } {
  const cm = currentMonth();
  const end = monthEnd(cm);
  switch (p) {
    case 'month': return { from: monthStart(cm), to: end };
    case '3m': return { from: monthStart(addMonths(cm, -2)), to: end };
    case '6m': return { from: monthStart(addMonths(cm, -5)), to: end };
    case '12m': return { from: monthStart(addMonths(cm, -11)), to: end };
    case 'year': return { from: `${cm.slice(0, 4)}-01-01`, to: `${cm.slice(0, 4)}-12-31` };
    case 'all':
    default: return { from: monthStart(first ?? cm), to: end };
  }
}

export function HistoryPage() {
  const operations = useFinanceStore((s) => s.operations);
  const categories = useFinanceStore((s) => s.categories);
  const multiCurrency = useFinanceStore((s) => s.settings.multiCurrency);
  const hasFx = useFinanceStore((s) => s.operations.some((o) => o.rate != null));
  const navigate = useNavigate();
  const first = useMemo(() => earliestMonth(operations), [operations]);

  const [preset, setPreset] = useState<Preset>('6m');
  const [custom, setCustom] = useState(() => presetRange('6m', first));
  const [categoryId, setCategoryId] = useState('all');
  const [type, setType] = useState<OperationType | 'all'>('all');
  const [showList, setShowList] = useState(false);

  const range = preset === 'custom' ? custom : presetRange(preset, first);
  const validRange = isValidISODate(range.from) && isValidISODate(range.to) && range.from <= range.to;

  const filtered = useMemo(
    () => (validRange ? filterOperations(operations, { from: range.from, to: range.to, categoryId, type }) : []),
    [operations, range.from, range.to, categoryId, type, validRange],
  );
  const months = useMemo(() => (validRange ? monthRange(monthOf(range.from), monthOf(range.to)) : []), [range.from, range.to, validRange]);
  const monthly = useMemo(() => monthlyTotals(filtered, months), [filtered, months]);
  const t = totals(filtered);
  const expenseByCat = useMemo(() => totalsByCategory(filtered, categories, 'expense'), [filtered, categories]);
  const incomeByCat = useMemo(() => totalsByCategory(filtered, categories, 'income'), [filtered, categories]);
  // Promedio mensual solo sobre meses ya transcurridos dentro del rango.
  const elapsedMonths = months.filter((m) => m <= currentMonth() && (!first || m >= first)).length || 1;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Historial y análisis</h1>
          <p className="subtitle">Consultá cualquier período, compará meses e identificá dónde se va el dinero</p>
        </div>
      </div>

      <div className="stack">
        <div className="card">
          <div className="filters" style={{ marginBottom: 0 }}>
            <div className="field">
              <label htmlFor="h-preset">Período</label>
              <select
                id="h-preset"
                className="select"
                value={preset}
                onChange={(e) => {
                  const p = e.target.value as Preset;
                  if (p === 'custom') setCustom(range);
                  setPreset(p);
                }}
              >
                <option value="month">Mes actual</option>
                <option value="3m">Últimos 3 meses</option>
                <option value="6m">Últimos 6 meses</option>
                <option value="12m">Últimos 12 meses</option>
                <option value="year">Este año</option>
                <option value="all">Todo el historial</option>
                <option value="custom">Rango personalizado</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="h-from">Desde</label>
              <input id="h-from" type="date" className="input" value={range.from} onChange={(e) => { setPreset('custom'); setCustom({ ...range, from: e.target.value }); }} />
            </div>
            <div className="field">
              <label htmlFor="h-to">Hasta</label>
              <input id="h-to" type="date" className="input" value={range.to} onChange={(e) => { setPreset('custom'); setCustom({ ...range, to: e.target.value }); }} />
            </div>
            <div className="field">
              <label htmlFor="h-type">Tipo</label>
              <select id="h-type" className="select" value={type} onChange={(e) => { setType(e.target.value as OperationType | 'all'); setCategoryId('all'); }}>
                <option value="all">Ingresos y gastos</option>
                <option value="expense">Solo gastos</option>
                <option value="income">Solo ingresos</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="h-cat">Categoría</label>
              <select id="h-cat" className="select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="all">Todas</option>
                {categories
                  .filter((c) => type === 'all' || c.type === type)
                  .sort((a, b) => Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name, 'es'))
                  .map((c) => (
                    <option key={c.id} value={c.id}>{c.name}{c.archived ? ' (eliminada)' : ''}</option>
                  ))}
              </select>
            </div>
          </div>
          {!validRange && <p className="field-error" style={{ marginTop: 8 }}>El rango de fechas no es válido.</p>}
        </div>

        <div className="grid grid-kpi" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
          <div className="card kpi-income"><div className="kpi-label">Ingresos del período</div><div className="kpi-value">{formatMoney(t.income)}</div></div>
          <div className="card kpi-expense"><div className="kpi-label">Gastos del período</div><div className="kpi-value">{formatMoney(t.expense)}</div></div>
          <div className="card">
            <div className="kpi-label">Resultado</div>
            <div className={`kpi-value ${t.income - t.expense < 0 ? 'negative' : 'positive'}`}>{t.income - t.expense < 0 ? '−' : '+'}{formatMoney(Math.abs(t.income - t.expense))}</div>
            <div className="kpi-sub">{t.income > 0 ? `Ahorro: ${formatPercent((t.income - t.expense) / t.income)}` : ''}</div>
          </div>
          <div className="card"><div className="kpi-label">Gasto mensual promedio</div><div className="kpi-value">{formatMoney(Math.round(t.expense / elapsedMonths))}</div><div className="kpi-sub">{elapsedMonths} {elapsedMonths === 1 ? 'mes' : 'meses'}</div></div>
        </div>

        <div className="card">
          <div className="card-header">
            <h2>Evolución mensual</h2>
            <LineLegend items={[{ label: 'Ingresos', color: 'var(--income)' }, { label: 'Gastos', color: 'var(--expense)' }]} />
          </div>
          {filtered.length === 0 ? (
            <Empty>No hay operaciones en el período seleccionado.</Empty>
          ) : (
            <>
              <MonthlyTotalsChart rows={monthly} onSelect={(m) => navigate(`/?mes=${m}`)} />
              <details style={{ marginTop: 8 }}>
                <summary className="small" style={{ cursor: 'pointer', color: 'var(--text-2)' }}>Ver como tabla</summary>
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Mes</th><th className="num">Ingresos</th><th className="num">Gastos</th><th className="num">Resultado</th></tr></thead>
                    <tbody>
                      {[...monthly].reverse().map((r) => (
                        <tr key={r.month} className="clickable" onClick={() => navigate(`/?mes=${r.month}`)}>
                          <td>{formatMonth(r.month)}</td>
                          <td className="num">{formatMoney(r.income)}</td>
                          <td className="num">{formatMoney(r.expense)}</td>
                          <td className={`num ${r.balance < 0 ? 'negative' : ''}`}>{r.balance < 0 ? '−' : ''}{formatMoney(Math.abs(r.balance))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </>
          )}
        </div>

        <div className="grid grid-2">
          {type !== 'income' && (
            <CategoryRanking title="Gastos por categoría" subtitle="Ordenadas por mayor consumo" rows={expenseByCat} total={t.expense} months={elapsedMonths} />
          )}
          {type !== 'expense' && (
            <CategoryRanking title="Ingresos por categoría" rows={incomeByCat} total={t.income} months={elapsedMonths} />
          )}
        </div>

        {(multiCurrency || hasFx) && validRange && <FxCard from={range.from} to={range.to} />}

        <MonthComparison />

        <div className="card">
          <div className="card-header">
            <h2>Movimientos del período</h2>
            <button className="btn btn-sm" onClick={() => setShowList((v) => !v)}>
              {showList ? 'Ocultar' : `Mostrar ${filtered.length}`}
            </button>
          </div>
          {showList && (filtered.length ? <OperationList operations={sortByDateDesc(filtered)} groupByDay /> : <Empty>Sin movimientos.</Empty>)}
        </div>
      </div>
    </>
  );
}

function CategoryRanking({
  title,
  subtitle,
  rows,
  total,
  months,
}: {
  title: string;
  subtitle?: string;
  rows: ReturnType<typeof totalsByCategory>;
  total: number;
  months: number;
}) {
  const max = rows[0]?.amount ?? 1;
  return (
    <div className="card">
      <div className="card-header">
        <h2>{title}</h2>
        {subtitle && <span className="hint">{subtitle}</span>}
      </div>
      {rows.length === 0 ? (
        <Empty>Sin datos.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Categoría</th><th className="num">Total</th><th className="num">%</th><th className="num">Prom./mes</th></tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.categoryId}>
                  <td style={{ minWidth: 160 }}>
                    <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                      <span className="op-dot" style={{ background: r.color }} />
                      <span>{r.name}{r.archived ? ' (eliminada)' : ''}</span>
                      {i < 3 && rows.length > 3 && <span className="badge">#{i + 1}</span>}
                    </div>
                    <div className="meter" style={{ marginTop: 6, height: 4 }}>
                      <span style={{ width: `${(r.amount / max) * 100}%`, background: r.color }} />
                    </div>
                  </td>
                  <td className="num">{formatMoney(r.amount)}<div className="small muted">{r.count} mov.</div></td>
                  <td className="num">{formatPercent(r.ratio, 1)}</td>
                  <td className="num">{formatMoney(Math.round(r.amount / months))}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr><td>Total</td><td className="num">{formatMoney(total)}</td><td /><td className="num">{formatMoney(Math.round(total / months))}</td></tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}

function MonthComparison() {
  const operations = useFinanceStore((s) => s.operations);
  const categories = useFinanceStore((s) => s.categories);
  const cm = monthOf(todayISO());
  const [a, setA] = useState<MonthKey>(addMonths(cm, -1));
  const [b, setB] = useState<MonthKey>(cm);

  const data = useMemo(() => {
    const opsA = operationsInMonth(operations, a);
    const opsB = operationsInMonth(operations, b);
    const ta = totals(opsA);
    const tb = totals(opsB);
    const ca = new Map(totalsByCategory(opsA, categories, 'expense').map((r) => [r.categoryId, r]));
    const cb = new Map(totalsByCategory(opsB, categories, 'expense').map((r) => [r.categoryId, r]));
    const ids = [...new Set([...ca.keys(), ...cb.keys()])];
    const rows = ids
      .map((id) => {
        const ra = ca.get(id);
        const rb = cb.get(id);
        const va = ra?.amount ?? 0;
        const vb = rb?.amount ?? 0;
        return { id, name: (ra ?? rb)!.name, color: (ra ?? rb)!.color, va, vb, diff: vb - va };
      })
      .sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff));
    return { ta, tb, rows };
  }, [operations, categories, a, b]);

  const first = earliestMonth(operations) ?? cm;
  const options = monthRange(addMonths(first, 0) < addMonths(cm, -24) ? first : addMonths(cm, -24), addMonths(cm, 1)).reverse();
  const fmtDiff = (d: number) => `${d > 0 ? '+' : d < 0 ? '−' : ''}${formatMoney(Math.abs(d))}`;
  const pct = (va: number, vb: number) => (va > 0 ? `${vb - va > 0 ? '+' : ''}${formatPercent((vb - va) / va)}` : vb > 0 ? 'nuevo' : '—');

  return (
    <div className="card">
      <div className="card-header">
        <h2>Comparar meses</h2>
        <div className="row">
          <select className="select" style={{ width: 'auto' }} value={a} onChange={(e) => setA(e.target.value)} aria-label="Mes base">
            {options.map((m) => <option key={m} value={m}>{formatMonth(m)}</option>)}
          </select>
          <span className="muted">vs.</span>
          <select className="select" style={{ width: 'auto' }} value={b} onChange={(e) => setB(e.target.value)} aria-label="Mes a comparar">
            {options.map((m) => <option key={m} value={m}>{formatMonth(m)}</option>)}
          </select>
        </div>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr><th>Concepto</th><th className="num">{formatMonth(a)}</th><th className="num">{formatMonth(b)}</th><th className="num">Diferencia</th><th className="num">Var.</th></tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Ingresos</strong></td>
              <td className="num">{formatMoney(data.ta.income)}</td>
              <td className="num">{formatMoney(data.tb.income)}</td>
              <td className={`num ${data.tb.income - data.ta.income < 0 ? 'negative' : data.tb.income > data.ta.income ? 'positive' : ''}`}>{fmtDiff(data.tb.income - data.ta.income)}</td>
              <td className="num">{pct(data.ta.income, data.tb.income)}</td>
            </tr>
            <tr>
              <td><strong>Gastos</strong></td>
              <td className="num">{formatMoney(data.ta.expense)}</td>
              <td className="num">{formatMoney(data.tb.expense)}</td>
              <td className={`num ${data.tb.expense > data.ta.expense ? 'negative' : data.tb.expense < data.ta.expense ? 'positive' : ''}`}>{fmtDiff(data.tb.expense - data.ta.expense)}</td>
              <td className="num">{pct(data.ta.expense, data.tb.expense)}</td>
            </tr>
            {data.rows.map((r) => (
              <tr key={r.id}>
                <td style={{ paddingLeft: 22 }}>
                  <span className="row" style={{ gap: 8, flexWrap: 'nowrap' }}><span className="op-dot" style={{ background: r.color }} />{r.name}</span>
                </td>
                <td className="num">{formatMoney(r.va)}</td>
                <td className="num">{formatMoney(r.vb)}</td>
                <td className={`num ${r.diff > 0 ? 'negative' : r.diff < 0 ? 'positive' : ''}`}>{fmtDiff(r.diff)}</td>
                <td className="num">{pct(r.va, r.vb)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {b === cm && <p className="small muted" style={{ marginTop: 8 }}>{formatMonth(cm)} está en curso: sus valores son parciales.</p>}
    </div>
  );
}
