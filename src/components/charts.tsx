import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipProps,
} from 'recharts';
import type { CategoryTotal, DailyComparisonRow, MonthlyTotalsRow } from '../domain/analytics';
import { formatMonth, formatMonthShort } from '../domain/dates';
import { currencySymbol } from '../domain/fx';
import { formatMoney, formatPercent, getPrimaryCurrency } from '../domain/money';
import type { Cents } from '../domain/types';

/** Lee los tokens de color del tema actual (se actualiza con modo claro/oscuro). */
export function useThemeColors() {
  const read = () => {
    const cs = getComputedStyle(document.documentElement);
    const v = (n: string) => cs.getPropertyValue(n).trim();
    return {
      grid: v('--grid'),
      text2: v('--text-2'),
      text3: v('--text-3'),
      surface: v('--surface'),
      current: v('--series-current'),
      previous: v('--series-previous'),
      income: v('--income'),
      expense: v('--expense'),
    };
  };
  const [colors, setColors] = useState(read);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = () => setColors(read());
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return colors;
}

const compact = new Intl.NumberFormat('es-UY', { notation: 'compact', maximumFractionDigits: 1 });
const axisMoney = (cents: number) => `${currencySymbol(getPrimaryCurrency())} ${compact.format(cents / 100)}`;

/* ---------------- Distribución por categoría ---------------- */

export function CategoryDonut({
  data,
  total,
  onSelect,
  height = 210,
}: {
  data: CategoryTotal[];
  total: Cents;
  onSelect?: (categoryId: string) => void;
  height?: number;
}) {
  const c = useThemeColors();
  const [active, setActive] = useState<string | null>(null);
  const hovered = data.find((d) => d.categoryId === active);
  return (
    <div className="pie-layout">
      <div className="pie-center" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="amount"
              nameKey="name"
              innerRadius="62%"
              outerRadius="96%"
              paddingAngle={data.length > 1 ? 1 : 0}
              stroke={c.surface}
              strokeWidth={2}
              isAnimationActive={false}
              onMouseEnter={(_, i) => setActive(data[i]?.categoryId ?? null)}
              onMouseLeave={() => setActive(null)}
              onClick={(_, i) => data[i] && onSelect?.(data[i].categoryId)}
              style={{ cursor: onSelect ? 'pointer' : undefined, outline: 'none' }}
            >
              {data.map((d) => (
                <Cell key={d.categoryId} fill={d.color} opacity={active && active !== d.categoryId ? 0.45 : 1} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="center-label">
          <div>
            <small>{hovered ? hovered.name : 'Total gastos'}</small>
            <strong>{formatMoney(hovered ? hovered.amount : total, { compact: true })}</strong>
            {hovered && <small>{formatPercent(hovered.ratio, 1)}</small>}
          </div>
        </div>
      </div>
      <ul className="legend" aria-label="Gastos por categoría">
        {data.map((d) => (
          <li
            key={d.categoryId}
            className={active === d.categoryId ? 'active' : ''}
            onMouseEnter={() => setActive(d.categoryId)}
            onMouseLeave={() => setActive(null)}
            onClick={() => onSelect?.(d.categoryId)}
            role={onSelect ? 'button' : undefined}
            tabIndex={onSelect ? 0 : undefined}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelect?.(d.categoryId)}
            title={onSelect ? `Ver operaciones de ${d.name}` : undefined}
          >
            <span className="swatch" style={{ background: d.color }} />
            <span className="name">{d.name}</span>
            <span className="amt">{formatMoney(d.amount)}</span>
            <span className="pct">{formatPercent(d.ratio, d.ratio < 0.1 ? 1 : 0)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------- Evolución diaria: mes actual vs anterior ---------------- */

export function DailyComparisonChart({
  rows,
  currentLabel,
  previousLabel,
  height = 260,
}: {
  rows: DailyComparisonRow[];
  currentLabel: string;
  previousLabel: string;
  height?: number;
}) {
  const c = useThemeColors();
  const renderTooltip = ({ active, payload, label }: TooltipProps<number, string>) => {
    if (!active || !payload?.length) return null;
    const row = payload[0].payload as DailyComparisonRow;
    const diff = row.current != null && row.previous != null ? row.current - row.previous : null;
    return (
      <div className="chart-tooltip">
        <div className="title">Día {label}</div>
        {row.current != null && (
          <div className="line">
            <span><i style={{ background: c.current }} />{currentLabel}</span>
            <strong>{formatMoney(row.current)}</strong>
          </div>
        )}
        {row.previous != null && (
          <div className="line">
            <span><i style={{ background: c.previous }} />{previousLabel}</span>
            <strong>{formatMoney(row.previous)}</strong>
          </div>
        )}
        {diff != null && (
          <div className="line" style={{ marginTop: 4 }}>
            <span>Diferencia</span>
            <strong className={diff > 0 ? 'negative' : diff < 0 ? 'positive' : ''}>
              {diff > 0 ? '+' : diff < 0 ? '−' : ''}
              {formatMoney(Math.abs(diff))}
            </strong>
          </div>
        )}
      </div>
    );
  };
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={c.grid} vertical={false} />
          <XAxis dataKey="day" tick={{ fill: c.text3, fontSize: 12 }} tickLine={false} axisLine={{ stroke: c.grid }} interval="preserveStartEnd" minTickGap={16} />
          <YAxis tickFormatter={axisMoney} tick={{ fill: c.text3, fontSize: 12 }} tickLine={false} axisLine={false} width={62} />
          <Tooltip content={renderTooltip} cursor={{ stroke: c.text3, strokeDasharray: '3 3' }} />
          <Line type="monotone" dataKey="previous" name={previousLabel} stroke={c.previous} strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: c.surface }} connectNulls={false} isAnimationActive={false} />
          <Line type="monotone" dataKey="current" name={currentLabel} stroke={c.current} strokeWidth={2} dot={false} activeDot={{ r: 5, strokeWidth: 2, stroke: c.surface }} connectNulls={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ---------------- Ingresos vs gastos por mes ---------------- */

export function MonthlyTotalsChart({ rows, height = 280, onSelect }: { rows: MonthlyTotalsRow[]; height?: number; onSelect?: (month: string) => void }) {
  const c = useThemeColors();
  const data = useMemo(() => rows.map((r) => ({ ...r, label: formatMonthShort(r.month) })), [rows]);
  const renderTooltip = ({ active, payload }: TooltipProps<number, string>) => {
    if (!active || !payload?.length) return null;
    const r = payload[0].payload as MonthlyTotalsRow;
    return (
      <div className="chart-tooltip">
        <div className="title">{formatMonth(r.month)}</div>
        <div className="line"><span><i style={{ background: c.income }} />Ingresos</span><strong>{formatMoney(r.income)}</strong></div>
        <div className="line"><span><i style={{ background: c.expense }} />Gastos</span><strong>{formatMoney(r.expense)}</strong></div>
        <div className="line" style={{ marginTop: 4 }}>
          <span>Resultado</span>
          <strong className={r.balance < 0 ? 'negative' : 'positive'}>{r.balance < 0 ? '−' : '+'}{formatMoney(Math.abs(r.balance))}</strong>
        </div>
      </div>
    );
  };
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
          barGap={2}
          barCategoryGap="22%"
          onClick={(e) => {
            const m = (e?.activePayload?.[0]?.payload as MonthlyTotalsRow | undefined)?.month;
            if (m) onSelect?.(m);
          }}
          style={{ cursor: onSelect ? 'pointer' : undefined }}
        >
          <CartesianGrid stroke={c.grid} vertical={false} />
          <XAxis dataKey="label" tick={{ fill: c.text3, fontSize: 12 }} tickLine={false} axisLine={{ stroke: c.grid }} interval="preserveStartEnd" />
          <YAxis tickFormatter={axisMoney} tick={{ fill: c.text3, fontSize: 12 }} tickLine={false} axisLine={false} width={62} />
          <Tooltip content={renderTooltip} cursor={{ fill: c.grid, opacity: 0.6 }} />
          <Bar dataKey="income" name="Ingresos" fill={c.income} radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false} />
          <Bar dataKey="expense" name="Gastos" fill={c.expense} radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function LineLegend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <div className="line-legend">
      {items.map((i) => (
        <span key={i.label}>
          <i className={i.dashed ? 'dashed' : ''} style={{ borderColor: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}
