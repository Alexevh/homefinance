import { useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipProps } from 'recharts';
import { LineLegend, useThemeColors } from '../../components/charts';
import { currencySymbol } from '../../domain/fx';
import { formatMoneyIn } from '../../domain/money';
import type { ISODate } from '../../domain/types';
import { paceSeries, type MonthSummary, type PacePoint } from '../calc';
import type { DailyMonth } from '../types';

const compact = new Intl.NumberFormat('es-UY', { notation: 'compact', maximumFractionDigits: 1 });

/** Gasto acumulado frente al presupuesto repartido por día, global o de una categoría. */
export function PaceCard({ month, summary, today }: { month: DailyMonth; summary: MonthSummary; today: ISODate }) {
  const c = useThemeColors();
  const [selected, setSelected] = useState('');
  const options = summary.groups.flatMap((g) => [
    { value: g.key, label: g.shared ? `${g.name} (todas)` : g.name, budget: g.budget, ids: g.categories.map((r) => r.category.id), shared: false },
    ...(g.shared ? g.categories.map((r) => ({ value: `cat:${r.category.id}`, label: `– ${r.category.name}`, budget: 0, ids: [r.category.id], shared: g.budget > 0 })) : []),
  ]);
  const option = options.find((o) => o.value === selected);
  const budget = option ? option.budget : summary.budget;
  const rows = paceSeries(month, today, budget, option && new Set(option.ids));
  const money = (v: number) => formatMoneyIn(v, month.currency);

  const tooltip = ({ active, payload }: TooltipProps<number, string>) => {
    const p = payload?.[0]?.payload as PacePoint | undefined;
    if (!active || !p) return null;
    const diff = p.actual != null && p.ideal != null ? p.actual - p.ideal : null;
    return (
      <div className="chart-tooltip">
        <div className="title">Día {p.day}</div>
        {p.actual != null && <div className="line"><span><i style={{ background: c.current }} />Gastado</span><strong>{money(p.actual)}</strong></div>}
        {p.ideal != null && <div className="line"><span><i style={{ background: c.previous }} />Presupuesto</span><strong>{money(p.ideal)}</strong></div>}
        {diff != null && (
          <div className="line" style={{ marginTop: 4 }}>
            <span>{diff > 0 ? 'Por encima' : 'Por debajo'}</span>
            <strong className={diff > 0 ? 'negative' : 'positive'}>{money(Math.abs(diff))}</strong>
          </div>
        )}
      </div>
    );
  };
  const axis = { tick: { fill: c.text3, fontSize: 12 }, tickLine: false };

  return (
    <div className="card">
      <div className="card-header">
        <h2>Evolución del gasto acumulado</h2>
        <select className="select" style={{ width: 'auto', maxWidth: 240 }} aria-label="Categoría de la gráfica" value={option ? selected : ''} onChange={(e) => setSelected(e.target.value)}>
          <option value="">Todas las categorías</option>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
      <div style={{ height: 260 }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={c.grid} vertical={false} />
            <XAxis dataKey="day" {...axis} axisLine={{ stroke: c.grid }} interval="preserveStartEnd" minTickGap={16} />
            <YAxis tickFormatter={(v: number) => `${currencySymbol(month.currency)} ${compact.format(v / 100)}`} {...axis} axisLine={false} width={62} />
            <Tooltip content={tooltip} cursor={{ stroke: c.text3, strokeDasharray: '3 3' }} />
            {budget > 0 && <Line dataKey="ideal" stroke={c.previous} strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: c.surface }} isAnimationActive={false} />}
            {/* El día 1 hay un solo punto: sin marcador no se vería. */}
            <Line dataKey="actual" stroke={c.current} strokeWidth={2} dot={summary.elapsed === 1 ? { r: 4, fill: c.current } : false} activeDot={{ r: 5, strokeWidth: 2, stroke: c.surface }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div style={{ marginTop: 8 }}>
        <LineLegend items={[{ label: 'Gasto acumulado', color: c.current }, ...(budget > 0 ? [{ label: 'Presupuesto repartido por día', color: c.previous, dashed: true }] : [])]} />
        {budget <= 0 && (
          <p className="small muted" style={{ marginTop: 4 }}>
            {option?.shared ? 'Comparte su presupuesto con otras categorías: elegí la opción “(todas)” para compararlo.' : 'Sin presupuesto para comparar.'}
          </p>
        )}
      </div>
    </div>
  );
}
