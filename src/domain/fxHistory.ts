/**
 * Historial de tipo de cambio, armado con las cotizaciones que el usuario usó al registrar operaciones.
 * Todas las cotizaciones están expresadas como "1 moneda fuerte = X moneda débil" del par principal/secundaria.
 */
import { monthOf } from './dates';
import { quotePair } from './fx';
import { opDate } from './analytics';
import type { Cents, ISODate, MonthKey, Operation } from './types';

export interface RatePoint {
  date: ISODate;
  /** Promedio de las cotizaciones usadas ese día. */
  rate: number;
  count: number;
}

/** Operaciones cuya cotización corresponde al par principal/secundaria. */
function pairOps(ops: Operation[], primary: string, secondary: string): Operation[] {
  return ops.filter(
    (o) => o.rate != null && o.rate > 0 && o.originalAmount != null && (o.currency === secondary || o.currency === primary),
  );
}

export function rateHistory(ops: Operation[], primary: string, secondary: string, from?: ISODate, to?: ISODate): RatePoint[] {
  const byDay = new Map<ISODate, { sum: number; count: number }>();
  for (const o of pairOps(ops, primary, secondary)) {
    if ((from && opDate(o) < from) || (to && opDate(o) > to)) continue;
    const d = byDay.get(opDate(o)) ?? { sum: 0, count: 0 };
    d.sum += o.rate!;
    d.count += 1;
    byDay.set(opDate(o), d);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, { sum, count }]) => ({ date, rate: Math.round((sum / count) * 10000) / 10000, count }));
}

export interface RateStats {
  last: number;
  lastDate: ISODate;
  min: number;
  max: number;
  avg: number;
  /** Variación entre la primera y la última cotización del período (NaN si hay una sola). */
  change: number;
}

export function rateStats(points: RatePoint[]): RateStats | null {
  if (points.length === 0) return null;
  const rates = points.map((p) => p.rate);
  const first = rates[0];
  const last = rates[rates.length - 1];
  return {
    last,
    lastDate: points[points.length - 1].date,
    min: Math.min(...rates),
    max: Math.max(...rates),
    avg: Math.round((rates.reduce((a, b) => a + b, 0) / rates.length) * 10000) / 10000,
    change: points.length > 1 ? (last - first) / first : NaN,
  };
}

export interface MonthlyFxCost {
  month: MonthKey;
  /** Gastos registrados en la moneda secundaria (en esa moneda). */
  original: Cents;
  /** Lo que costaron en la moneda principal. */
  converted: Cents;
  /** Cotización efectiva promedio, ponderada por importe ("1 fuerte = X débil"). */
  avgRate: number;
  count: number;
}

/** Costo mensual, en moneda principal, de los gastos registrados en la moneda secundaria. */
export function monthlyFxCost(ops: Operation[], primary: string, secondary: string, from?: ISODate, to?: ISODate): MonthlyFxCost[] {
  const [strong] = quotePair(primary, secondary);
  const acc = new Map<MonthKey, { original: number; converted: number; count: number }>();
  for (const o of ops) {
    if (o.type !== 'expense' || o.currency !== secondary || o.originalAmount == null) continue;
    if ((from && opDate(o) < from) || (to && opDate(o) > to)) continue;
    const m = monthOf(opDate(o));
    const a = acc.get(m) ?? { original: 0, converted: 0, count: 0 };
    a.original += o.originalAmount;
    a.converted += o.amount;
    a.count += 1;
    acc.set(m, a);
  }
  return [...acc.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([month, a]) => {
      const r = a.converted > 0 ? (strong === primary ? a.original / a.converted : a.converted / a.original) : 0;
      return { month, ...a, avgRate: Math.round(r * 10000) / 10000 };
    });
}
