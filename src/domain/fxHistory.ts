/**
 * Historial de tipo de cambio, armado con las cotizaciones que el usuario usó al registrar operaciones.
 * Todas las cotizaciones están expresadas como "1 moneda fuerte = X moneda débil" del par principal/secundaria.
 */
import { monthOf } from './dates';
import { convertToPrimary, quotePair } from './fx';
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
  /** Gastos en la moneda secundaria (en esa moneda): los registrados en ella y los pagados en la principal con cotización. */
  original: Cents;
  /** Lo que costaron en la moneda principal. */
  converted: Cents;
  /** Cotización efectiva promedio, ponderada por importe ("1 fuerte = X débil"). */
  avgRate: number;
  count: number;
  /** Mes anterior con datos con el que se compara (si hay). */
  prevMonth?: MonthKey;
  /**
   * Variación del costo en moneda principal respecto del mes anterior, separada en dos partes que suman el total:
   * `spendEffect` por gastar más o menos en la moneda secundaria (valuado a la cotización del mes anterior) y
   * `fxEffect` por el cambio de cotización. Positivo = costó más.
   */
  spendEffect?: Cents;
  fxEffect?: Cents;
}

/** Importe en moneda secundaria de un gasto: el original, o el de la principal convertido con su cotización. */
function secondaryAmount(o: Operation, primary: string, secondary: string): Cents | null {
  if (o.currency === secondary && o.originalAmount != null) return o.originalAmount;
  if (o.rate != null && o.rate > 0 && (o.currency === primary || o.currency === undefined)) return convertToPrimary(o.amount, primary, secondary, o.rate);
  return null;
}

/**
 * Costo mensual, en moneda principal, de los gastos en la moneda secundaria: los registrados en ella y los
 * registrados en la principal con tipo de cambio (p. ej. una factura en pesos debitada de una cuenta en dólares).
 */
export function monthlyFxCost(ops: Operation[], primary: string, secondary: string, from?: ISODate, to?: ISODate): MonthlyFxCost[] {
  const [strong] = quotePair(primary, secondary);
  const acc = new Map<MonthKey, { original: number; converted: number; count: number }>();
  for (const o of ops) {
    if (o.type !== 'expense') continue;
    const original = secondaryAmount(o, primary, secondary);
    if (original == null) continue;
    if ((from && opDate(o) < from) || (to && opDate(o) > to)) continue;
    const m = monthOf(opDate(o));
    const a = acc.get(m) ?? { original: 0, converted: 0, count: 0 };
    a.original += original;
    a.converted += o.amount;
    a.count += 1;
    acc.set(m, a);
  }
  const rows = [...acc.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([month, a]): MonthlyFxCost => {
      const r = a.converted > 0 ? (strong === primary ? a.original / a.converted : a.converted / a.original) : 0;
      return { month, ...a, avgRate: Math.round(r * 10000) / 10000 };
    });
  // Comparación con el mes anterior: costo a la cotización de ese mes vs. costo real.
  rows.forEach((m, i) => {
    const prev = rows[i + 1];
    if (!prev || prev.original <= 0 || prev.converted <= 0) return;
    // Cotización efectiva exacta del mes anterior, como "moneda principal por unidad de secundaria".
    const prevUnit = prev.converted / prev.original;
    const atPrevRate = Math.round(m.original * prevUnit);
    m.prevMonth = prev.month;
    m.spendEffect = atPrevRate - prev.converted;
    m.fxEffect = m.converted - atPrevRate;
  });
  return rows;
}
