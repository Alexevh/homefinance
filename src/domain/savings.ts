/**
 * Ahorros: cuentas con saldos registrados mes a mes (en la moneda de cada cuenta).
 * La tendencia compara el saldo del mes con el del mes anterior (o el último registrado antes).
 */
import { addMonths } from './dates';
import { convertToPrimary } from './fx';
import type { Cents, MonthKey, SavingsAccount, SavingsSnapshot } from './types';

export type Trend = 'up' | 'down' | 'flat';

export interface AccountValue {
  amount: Cents;
  month: MonthKey;
}

/** Último saldo registrado en o antes de `month`. */
export function valueAt(snapshots: SavingsSnapshot[], accountId: string, month: MonthKey): AccountValue | null {
  let best: SavingsSnapshot | null = null;
  for (const s of snapshots) {
    if (s.accountId === accountId && s.month <= month && (!best || s.month > best.month)) best = s;
  }
  return best ? { amount: best.amount, month: best.month } : null;
}

export interface AccountStatus {
  account: SavingsAccount;
  /** Saldo vigente en el mes (registrado ese mes o arrastrado del último registro). */
  current: AccountValue | null;
  /** ¿Se registró el saldo en este mes? */
  updatedThisMonth: boolean;
  /** Saldo de referencia del mes anterior (o último registrado antes). */
  previous: AccountValue | null;
  /** Solo si se registró este mes y hay un saldo anterior. */
  trend: Trend | null;
  diff: Cents | null;
}

export function accountStatus(account: SavingsAccount, snapshots: SavingsSnapshot[], month: MonthKey): AccountStatus {
  const current = valueAt(snapshots, account.id, month);
  const updatedThisMonth = current?.month === month;
  const previous = valueAt(snapshots, account.id, addMonths(month, -1));
  let trend: Trend | null = null;
  let diff: Cents | null = null;
  if (updatedThisMonth && current && previous) {
    diff = current.amount - previous.amount;
    trend = diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat';
  }
  return { account, current, updatedThisMonth, previous, trend, diff };
}

export interface SavingsTotal {
  /** Total en la moneda principal (cuentas convertibles). */
  total: Cents;
  /** Total del mes anterior con la misma cotización (para aislar la variación real). */
  previousTotal: Cents | null;
  trend: Trend | null;
  /** Monedas que no se pudieron convertir (sin tipo de cambio). */
  excluded: string[];
}

/**
 * Total de ahorros en la moneda principal. Las cuentas en la moneda secundaria se convierten con `rate`
 * (la misma para ambos meses, para que la variación refleje ahorro y no tipo de cambio).
 */
export function savingsTotal(
  statuses: AccountStatus[],
  primary: string,
  secondary: string,
  rate: number | null,
): SavingsTotal {
  const excluded = new Set<string>();
  let total = 0;
  let previousTotal = 0;
  let hasPrevious = false;
  for (const s of statuses) {
    const cur = s.account.currency;
    const convertible = cur === primary || (cur === secondary && rate != null && rate > 0);
    if (!convertible) {
      if (s.current) excluded.add(cur);
      continue;
    }
    const conv = (c: Cents) => (cur === primary ? c : convertToPrimary(c, cur, primary, rate!));
    if (s.current) total += conv(s.current.amount);
    if (s.previous) {
      previousTotal += conv(s.previous.amount);
      hasPrevious = true;
    }
  }
  const trend: Trend | null = hasPrevious ? (total > previousTotal ? 'up' : total < previousTotal ? 'down' : 'flat') : null;
  return { total, previousTotal: hasPrevious ? previousTotal : null, trend, excluded: [...excluded] };
}

export const snapshotId = (month: MonthKey, accountId: string) => `${month}:${accountId}`;
