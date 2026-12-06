/**
 * Lógica de negocio pura: todos los widgets se calculan aquí a partir de los datos persistidos.
 * Todos los importes son centésimos enteros; las divisiones se redondean al final.
 */
import { addMonths, dayOf, daysInMonth, monthOf } from './dates';
import type { Budget, Category, Cents, ISODate, MonthBalance, MonthKey, Operation, OperationType } from './types';

export interface Totals {
  income: Cents;
  expense: Cents;
}

export function operationsInMonth(ops: Operation[], month: MonthKey): Operation[] {
  return ops.filter((o) => monthOf(o.date) === month);
}

export function totals(ops: Operation[]): Totals {
  let income = 0;
  let expense = 0;
  for (const o of ops) {
    if (o.type === 'income') income += o.amount;
    else expense += o.amount;
  }
  return { income, expense };
}

/** Días del mes ya transcurridos respecto de `today` (incluye hoy). */
export function elapsedDays(month: MonthKey, today: ISODate): number {
  const tm = monthOf(today);
  if (month < tm) return daysInMonth(month);
  if (month > tm) return 0;
  return dayOf(today);
}

export function openingBalanceOf(balances: MonthBalance[], month: MonthKey): Cents {
  return balances.find((b) => b.month === month)?.openingBalance ?? 0;
}

/** Saldo al cierre de un mes = saldo inicial + ingresos − gastos. */
export function closingBalance(ops: Operation[], balances: MonthBalance[], month: MonthKey): Cents {
  const t = totals(operationsInMonth(ops, month));
  return openingBalanceOf(balances, month) + t.income - t.expense;
}

export interface MonthSummary {
  month: MonthKey;
  opening: Cents;
  income: Cents;
  expense: Cents;
  /** Fondos del mes = saldo inicial + ingresos. */
  funds: Cents;
  /** Disponible = fondos − gastos. */
  available: Cents;
  /** Gastos / fondos (NaN si no hay fondos). */
  consumedRatio: number;
  /** Días usados en la comparación con el mes anterior. */
  comparedDays: number;
  previousExpenseComparable: Cents;
  expenseDiff: Cents;
  /** Variación relativa (NaN si el mes anterior no tuvo gastos). */
  expenseDiffRatio: number;
  isPartial: boolean;
}

/** Gastos de un mes hasta el día `day` inclusive. */
export function expenseUpToDay(ops: Operation[], month: MonthKey, day: number): Cents {
  let total = 0;
  for (const o of ops) {
    if (o.type === 'expense' && monthOf(o.date) === month && dayOf(o.date) <= day) total += o.amount;
  }
  return total;
}

export function monthSummary(
  ops: Operation[],
  balances: MonthBalance[],
  month: MonthKey,
  today: ISODate,
): MonthSummary {
  const t = totals(operationsInMonth(ops, month));
  const opening = openingBalanceOf(balances, month);
  const funds = opening + t.income;
  const elapsed = elapsedDays(month, today);
  const isPartial = elapsed < daysInMonth(month);
  const prev = addMonths(month, -1);
  // Comparación justa: mismos días transcurridos (acotado al largo del mes anterior).
  const comparedDays = isPartial ? Math.min(elapsed, daysInMonth(prev)) : daysInMonth(prev);
  const currentComparable = isPartial ? expenseUpToDay(ops, month, elapsed) : t.expense;
  const previousExpenseComparable = expenseUpToDay(ops, prev, comparedDays);
  const expenseDiff = currentComparable - previousExpenseComparable;
  return {
    month,
    opening,
    income: t.income,
    expense: t.expense,
    funds,
    available: funds - t.expense,
    consumedRatio: funds > 0 ? t.expense / funds : NaN,
    comparedDays,
    previousExpenseComparable,
    expenseDiff,
    expenseDiffRatio: previousExpenseComparable > 0 ? expenseDiff / previousExpenseComparable : NaN,
    isPartial,
  };
}

export interface CategoryTotal {
  categoryId: string;
  name: string;
  color: string;
  archived: boolean;
  amount: Cents;
  count: number;
  ratio: number;
}

export function totalsByCategory(ops: Operation[], categories: Category[], type: OperationType): CategoryTotal[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const acc = new Map<string, { amount: number; count: number }>();
  let total = 0;
  for (const o of ops) {
    if (o.type !== type) continue;
    const a = acc.get(o.categoryId) ?? { amount: 0, count: 0 };
    a.amount += o.amount;
    a.count += 1;
    acc.set(o.categoryId, a);
    total += o.amount;
  }
  return [...acc.entries()]
    .map(([categoryId, { amount, count }]) => {
      const c = byId.get(categoryId);
      return {
        categoryId,
        name: c?.name ?? 'Sin categoría',
        color: c?.color ?? '#8a8f98',
        archived: c?.archived ?? false,
        amount,
        count,
        ratio: total > 0 ? amount / total : 0,
      };
    })
    .sort((a, b) => b.amount - a.amount);
}

export interface DailyComparisonRow {
  day: number;
  current: Cents | null;
  previous: Cents | null;
}

/** Gasto acumulado por día. `uptoDay` corta la serie (días futuros = null). */
export function cumulativeDaily(ops: Operation[], month: MonthKey, uptoDay: number): (Cents | null)[] {
  const dim = daysInMonth(month);
  const perDay = new Array<number>(dim + 1).fill(0);
  for (const o of ops) {
    if (o.type === 'expense' && monthOf(o.date) === month) perDay[dayOf(o.date)] += o.amount;
  }
  const out: (Cents | null)[] = [];
  let run = 0;
  for (let d = 1; d <= dim; d++) {
    run += perDay[d];
    out.push(d <= uptoDay ? run : null);
  }
  return out;
}

export function dailyComparison(ops: Operation[], month: MonthKey, today: ISODate): DailyComparisonRow[] {
  const prev = addMonths(month, -1);
  const cur = cumulativeDaily(ops, month, elapsedDays(month, today));
  const pre = cumulativeDaily(ops, prev, daysInMonth(prev));
  const len = Math.max(cur.length, pre.length);
  const rows: DailyComparisonRow[] = [];
  for (let i = 0; i < len; i++) {
    rows.push({ day: i + 1, current: cur[i] ?? null, previous: pre[i] ?? null });
  }
  return rows;
}

export interface Projection {
  /** 'live' = mes en curso (estimación), 'closed' = mes cerrado (valor real), 'future' = sin datos. */
  status: 'live' | 'closed' | 'future';
  spent: Cents;
  elapsed: number;
  daysInMonth: number;
  /** Estimación principal del gasto al cierre. */
  projected: Cents;
  /** Método usado para `projected`. */
  method: 'linear' | 'history';
  /** Estimación lineal pura (gasto hasta hoy / días × días del mes). */
  linear: Cents;
  /** Meses anteriores usados como referencia (método 'history'). */
  historyMonths: number;
  /** Ritmo diario promedio. */
  dailyRate: Cents;
  /** Gasto diario sugerido para no superar los fondos en lo que resta del mes. */
  dailyAllowance: Cents | null;
}

/**
 * Proyección al cierre del mes.
 * - Lineal: ritmo diario actual extendido al resto del mes.
 * - Con historial (si hay meses anteriores con gastos): lo que se suele gastar en el resto
 *   del mes según los últimos meses, ajustado por el ritmo actual frente a ese historial.
 *   Así un gasto grande a principio de mes (p. ej. alquiler) no se extrapola a todos los días.
 */
export function projectMonth(ops: Operation[], month: MonthKey, today: ISODate, funds: Cents, historyMonths = 3): Projection {
  const dim = daysInMonth(month);
  const elapsed = elapsedDays(month, today);
  const spent = totals(operationsInMonth(ops, month)).expense;
  const base = { spent, elapsed, daysInMonth: dim, linear: spent, method: 'linear' as const, historyMonths: 0 };
  if (elapsed === 0) {
    return { ...base, status: 'future', projected: spent, dailyRate: 0, dailyAllowance: null };
  }
  const dailyRate = Math.round(spent / elapsed);
  if (elapsed >= dim) {
    return { ...base, status: 'closed', projected: spent, dailyRate, dailyAllowance: null };
  }
  // Los gastos con fecha futura dentro del mes ya están en `spent`;
  // el ritmo se calcula con lo gastado hasta hoy para no inflarlo.
  const spentToDate = expenseUpToDay(ops, month, elapsed);
  const scheduled = spent - spentToDate;
  const rate = spentToDate / elapsed;
  const linear = Math.max(spent, Math.round(spentToDate + rate * (dim - elapsed) + scheduled));

  // Historial: meses anteriores con gastos, comparando la misma fracción del mes.
  const first = earliestMonth(ops);
  let histToDate = 0;
  let histRest = 0;
  let used = 0;
  for (let i = 1; i <= historyMonths; i++) {
    const m = addMonths(month, -i);
    if (!first || m < first) break;
    const total = totals(operationsInMonth(ops, m)).expense;
    if (total === 0) continue;
    const d = Math.min(daysInMonth(m), Math.round((elapsed / dim) * daysInMonth(m)));
    const toDate = expenseUpToDay(ops, m, d);
    histToDate += toDate;
    histRest += total - toDate;
    used++;
  }
  let projected = linear;
  let method: Projection['method'] = 'linear';
  if (used > 0) {
    const pace = histToDate > 0 ? Math.min(2, Math.max(0.5, spentToDate / histToDate)) : 1;
    projected = Math.max(spent, Math.round(spentToDate + (histRest / used) * pace));
    method = 'history';
  }
  const remainingDays = dim - elapsed + 1; // incluye hoy
  const dailyAllowance = funds > 0 ? Math.max(0, Math.floor((funds - spent) / remainingDays)) : null;
  return {
    status: 'live', spent, elapsed, daysInMonth: dim, projected, method, linear, historyMonths: used,
    dailyRate: Math.round(rate), dailyAllowance,
  };
}

export interface MonthlyTotalsRow extends Totals {
  month: MonthKey;
  balance: Cents;
}

export function monthlyTotals(ops: Operation[], months: MonthKey[]): MonthlyTotalsRow[] {
  const map = new Map<MonthKey, Totals>(months.map((m) => [m, { income: 0, expense: 0 }]));
  for (const o of ops) {
    const t = map.get(monthOf(o.date));
    if (!t) continue;
    if (o.type === 'income') t.income += o.amount;
    else t.expense += o.amount;
  }
  return months.map((m) => {
    const t = map.get(m)!;
    return { month: m, ...t, balance: t.income - t.expense };
  });
}

export function earliestMonth(ops: Operation[]): MonthKey | null {
  let min: string | null = null;
  for (const o of ops) if (min === null || o.date < min) min = o.date;
  return min ? monthOf(min) : null;
}

/**
 * Promedio de gasto por categoría en los `n` meses anteriores a `month`
 * (solo cuenta meses desde el primer registro). Es una estimación de referencia.
 */
export function categoryAverages(
  ops: Operation[],
  month: MonthKey,
  n = 3,
): { months: number; byCategory: Map<string, Cents>; total: Cents } {
  const first = earliestMonth(ops);
  const months: MonthKey[] = [];
  for (let i = 1; i <= n; i++) {
    const m = addMonths(month, -i);
    if (first && m >= first) months.push(m);
  }
  const byCategory = new Map<string, Cents>();
  if (months.length === 0) return { months: 0, byCategory, total: 0 };
  const set = new Set(months);
  const sums = new Map<string, number>();
  let total = 0;
  for (const o of ops) {
    if (o.type !== 'expense' || !set.has(monthOf(o.date))) continue;
    sums.set(o.categoryId, (sums.get(o.categoryId) ?? 0) + o.amount);
    total += o.amount;
  }
  for (const [k, v] of sums) byCategory.set(k, Math.round(v / months.length));
  return { months: months.length, byCategory, total: Math.round(total / months.length) };
}

/**
 * Presupuestos vigentes para un mes: los del propio mes o, si no hay,
 * los del mes más reciente anterior que tenga presupuestos (herencia).
 */
export function budgetsForMonth(
  budgets: Budget[],
  month: MonthKey,
): { sourceMonth: MonthKey | null; byCategory: Map<string, Cents> } {
  let source: MonthKey | null = null;
  for (const b of budgets) {
    if (b.month <= month && (source === null || b.month > source)) source = b.month;
  }
  const byCategory = new Map<string, Cents>();
  if (source) for (const b of budgets) if (b.month === source && b.amount > 0) byCategory.set(b.categoryId, b.amount);
  return { sourceMonth: source, byCategory };
}

export type BudgetStatus = 'ok' | 'warning' | 'over' | 'reached';

export function budgetStatus(spent: Cents, budget: Cents): BudgetStatus {
  if (budget <= 0) return 'ok';
  if (spent > budget) return 'over';
  if (spent === budget) return 'reached';
  if (spent >= budget * 0.8) return 'warning';
  return 'ok';
}

export interface OperationFilters {
  type?: OperationType | 'all';
  categoryId?: string | 'all';
  from?: ISODate;
  to?: ISODate;
  search?: string;
}

export function filterOperations(ops: Operation[], f: OperationFilters): Operation[] {
  const q = f.search?.trim().toLowerCase();
  return ops.filter((o) => {
    if (f.type && f.type !== 'all' && o.type !== f.type) return false;
    if (f.categoryId && f.categoryId !== 'all' && o.categoryId !== f.categoryId) return false;
    if (f.from && o.date < f.from) return false;
    if (f.to && o.date > f.to) return false;
    if (q && !o.description.toLowerCase().includes(q) && !(o.notes ?? '').toLowerCase().includes(q)) return false;
    return true;
  });
}

/** Orden cronológico descendente (más reciente primero). */
export function sortByDateDesc(ops: Operation[]): Operation[] {
  return [...ops].sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)));
}
