import { useMemo } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipProps } from 'recharts';
import { formatDate, formatMonth, formatShortDate } from '../domain/dates';
import { formatRate, quotePair } from '../domain/fx';
import { monthlyFxCost, rateHistory, rateStats, type RatePoint } from '../domain/fxHistory';
import { formatMoneyIn, formatPercent } from '../domain/money';
import type { ISODate } from '../domain/types';
import { useFinanceStore } from '../store/useFinanceStore';
import { Empty } from './ui';

const toTime = (d: ISODate) => new Date(`${d}T12:00:00`).getTime();
const fromTime = (t: number): ISODate => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function cssVar(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Tipo de cambio a lo largo del tiempo y costo en moneda principal de los gastos en la secundaria. */
export function FxCard({ from, to }: { from: ISODate; to: ISODate }) {
  const operations = useFinanceStore((s) => s.operations);
  const settings = useFinanceStore((s) => s.settings);
  const primary = settings.currency;
  const secondary = settings.secondaryCurrency;
  const [strong, weak] = quotePair(primary, secondary);

  const points = useMemo(() => rateHistory(operations, primary, secondary, from, to), [operations, primary, secondary, from, to]);
  const stats = rateStats(points);
  const monthly = useMemo(() => monthlyFxCost(operations, primary, secondary, from, to), [operations, primary, secondary, from, to]);
  const data = points.map((p) => ({ ...p, t: toTime(p.date) }));
  const c = { grid: cssVar('--grid'), text3: cssVar('--text-3'), line: cssVar('--series-current'), surface: cssVar('--surface') };

  const renderTooltip = ({ active, payload }: TooltipProps<number, string>) => {
    if (!active || !payload?.length) return null;
    const p = payload[0].payload as RatePoint;
    return (
      <div className="chart-tooltip">
        <div className="title">{formatDate(p.date)}</div>
        <div className="line">
          <span>1 {strong} =</span>
          <strong>{formatRate(p.rate)} {weak}</strong>
        </div>
        {p.count > 1 && <div className="small muted">Promedio de {p.count} operaciones</div>}
      </div>
    );
  };

  return (
    <div className="card">
      <div className="card-header">
        <h2>Tipo de cambio · 1 {strong} en {weak}</h2>
        <span className="hint">Según las cotizaciones que usaste al registrar operaciones</span>
      </div>
      {!stats ? (
        <Empty>No hay operaciones en {secondary} con tipo de cambio en este período.</Empty>
      ) : (
        <>
          <div className="proj-stats" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', marginTop: 0, marginBottom: 12 }}>
            <div>
              <div className="kpi-label">Último ({formatShortDate(stats.lastDate)})</div>
              <div className="kpi-value">{formatRate(stats.last)}</div>
            </div>
            <div><div className="kpi-label">Mínimo</div><div className="kpi-value">{formatRate(stats.min)}</div></div>
            <div><div className="kpi-label">Máximo</div><div className="kpi-value">{formatRate(stats.max)}</div></div>
            <div><div className="kpi-label">Promedio</div><div className="kpi-value">{formatRate(stats.avg)}</div></div>
            {Number.isFinite(stats.change) && (
              <div>
                <div className="kpi-label">Variación</div>
                <div className="kpi-value">{stats.change > 0 ? '+' : ''}{formatPercent(stats.change, 1)}</div>
              </div>
            )}
          </div>
          {data.length > 1 ? (
            <div style={{ height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke={c.grid} vertical={false} />
                  <XAxis
                    dataKey="t"
                    type="number"
                    scale="time"
                    domain={['dataMin', 'dataMax']}
                    tickFormatter={(t: number) => formatShortDate(fromTime(t))}
                    tick={{ fill: c.text3, fontSize: 12 }}
                    tickLine={false}
                    axisLine={{ stroke: c.grid }}
                    minTickGap={24}
                  />
                  <YAxis
                    domain={['auto', 'auto']}
                    tickFormatter={(v: number) => formatRate(v)}
                    tick={{ fill: c.text3, fontSize: 12 }}
                    tickLine={false}
                    axisLine={false}
                    width={56}
                  />
                  <Tooltip content={renderTooltip} cursor={{ stroke: c.text3, strokeDasharray: '3 3' }} />
                  <Line
                    type="monotone"
                    dataKey="rate"
                    stroke={c.line}
                    strokeWidth={2}
                    dot={{ r: 3, fill: c.line, strokeWidth: 0 }}
                    activeDot={{ r: 5, strokeWidth: 2, stroke: c.surface }}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="small muted">Hay una sola cotización en el período; se necesitan al menos dos para la gráfica.</p>
          )}

          {monthly.length > 0 && (
            <>
              <h3 style={{ margin: '18px 0 6px' }}>Lo que te costaron tus gastos en {secondary}</h3>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Mes</th>
                      <th className="num">Gastos en {secondary}</th>
                      <th className="num">Costo en {primary}</th>
                      <th className="num">TC promedio</th>
                    </tr>
                  </thead>
                  <tbody>
                    {monthly.map((m) => (
                      <tr key={m.month}>
                        <td>{formatMonth(m.month)}<div className="small muted">{m.count} gastos</div></td>
                        <td className="num">{formatMoneyIn(m.original, secondary)}</td>
                        <td className="num">{formatMoneyIn(m.converted, primary)}</td>
                        <td className="num">{m.avgRate.toLocaleString('es-UY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="small muted" style={{ marginTop: 6 }}>
                El TC promedio está ponderado por importe. Con el {strong} más {strong === primary ? 'bajo' : 'alto'}, los mismos gastos en {secondary} te cuestan más en {primary}.
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}
