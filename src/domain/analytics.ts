/**
 * Lógica de negocio pura: todos los widgets se calculan aquí a partir de los datos persistidos.
 * Todos los importes son centésimos enteros; las divisiones se redondean al final.
 */
import { addMonths, dayOf, daysInMonth, monthOf } from './dates';
import type { Budget, Category, Cents, ISODate, MonthBalance, MonthKey, Operation, OperationType } from './types';

/**
 * Fecha en la que se contabiliza una operación: la fecha de pago si existe (p. ej. compras con tarjeta
 * pagadas el mes siguiente), si no la fecha de la operación. Todos los cálculos mensuales usan esta fecha.
 */
export function opDate(o: Operation): ISODate {
  return o.chargeDate ?? o.date;
}

export interface Totals {
  income: Cents;
  expense: Cents;
}

export function operationsInMonth(ops: Operation[], month: MonthKey): Operation[] {
  return ops.filter((o) => monthOf(opDate(o)) === month);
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
    if (o.type === 'expense' && monthOf(opDate(o)) === month && dayOf(opDate(o)) <= day) total += o.amount;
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
    if (o.type === 'expense' && monthOf(opDate(o)) === month) perDay[dayOf(opDate(o))] += o.amount;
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
  /**
   * 'live' = mes en curso con proyección, 'nodata' = mes en curso sin gastos fijos marcados el mes anterior,
   * 'closed' = mes cerrado (valor real), 'future' = aún no comenzó.
   */
  status: 'live' | 'nodata' | 'closed' | 'future';
  spent: Cents;
  elapsed: number;
  daysInMonth: number;
  /** Gasto previsto al cierre = gastado + gastos fijos pendientes (solo 'live'; en 'closed' es el gasto real). */
  projected: Cents | null;
  /** Mes usado como referencia para los gastos fijos. */
  previousMonth: MonthKey;
  /** Gastos fijos del mes anterior que todavía no se registraron este mes. */
  pending: Operation[];
  pendingTotal: Cents;
  /** Ritmo diario promedio (dato real). */
  dailyRate: Cents;
  /** Gasto diario disponible en lo que resta del mes, descontando los fijos pendientes (dato real, no estimación). */
  dailyAllowance: Cents | null;
}

/** Descripción normalizada para comparar: minúsculas, sin acentos, números ni signos. */
function recurringKey(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * ¿`b` es el mismo gasto fijo que `a`? Misma categoría y misma descripción normalizada,
 * o misma primera palabra significativa ("UTE noviembre" ≈ "UTE diciembre").
 */
export function sameRecurring(a: Operation, b: Operation): boolean {
  if (a.categoryId !== b.categoryId) return false;
  const ka = recurringKey(a.description);
  const kb = recurringKey(b.description);
  if (ka && ka === kb) return true;
  const fa = ka.split(' ')[0] ?? '';
  return fa.length >= 3 && fa === (kb.split(' ')[0] ?? '');
}

/** Gastos fijos del mes anterior que todavía no tienen su equivalente registrado en `month`. */
export function pendingRecurring(ops: Operation[], month: MonthKey): Operation[] {
  const prev = addMonths(month, -1);
  const previous = ops.filter((o) => o.type === 'expense' && o.recurring && monthOf(opDate(o)) === prev);
  const current = ops.filter((o) => o.type === 'expense' && monthOf(opDate(o)) === month);
  const used = new Set<string>();
  const pending: Operation[] = [];
  for (const p of previous) {
    // Cada gasto del mes actual cubre a lo sumo un fijo del mes anterior.
    const match = current.find((c) => !used.has(c.id) && sameRecurring(p, c));
    if (match) used.add(match.id);
    else pending.push(p);
  }
  return pending;
}

/** ¿El mes anterior tiene gastos marcados como fijos? Sin eso no hay base para proyectar. */
export function hasRecurringIn(ops: Operation[], month: MonthKey): boolean {
  return ops.some((o) => o.type === 'expense' && o.recurring && monthOf(opDate(o)) === month);
}

/**
 * Proyección al cierre del mes: lo gastado hasta hoy + los gastos fijos del mes anterior que aún no
 * se registraron este mes (UTE, alquiler, gastos comunes…). Si el mes anterior no tiene gastos fijos
 * marcados, no se proyecta (mejor sin dato que un dato malo).
 *
 * `reference` define si hay gastos fijos en el mes anterior (por defecto, las mismas operaciones):
 * permite proyectar una categoría usando la disponibilidad de datos del total.
 */
export function projectMonth(
  ops: Operation[],
  month: MonthKey,
  today: ISODate,
  funds: Cents,
  reference: Operation[] = ops,
): Projection {
  const dim = daysInMonth(month);
  const elapsed = elapsedDays(month, today);
  const spent = totals(operationsInMonth(ops, month)).expense;
  const previousMonth = addMonths(month, -1);
  const base = { spent, elapsed, daysInMonth: dim, previousMonth, pending: [] as Operation[], pendingTotal: 0 };
  if (elapsed === 0) return { ...base, status: 'future', projected: null, dailyRate: 0, dailyAllowance: null };
  const dailyRate = Math.round(expenseUpToDay(ops, month, elapsed) / elapsed);
  if (elapsed >= dim) return { ...base, status: 'closed', projected: spent, dailyRate, dailyAllowance: null };

  const remainingDays = dim - elapsed + 1; // incluye hoy
  if (!hasRecurringIn(reference, previousMonth)) {
    const dailyAllowance = funds > 0 ? Math.max(0, Math.floor((funds - spent) / remainingDays)) : null;
    return { ...base, status: 'nodata', projected: null, dailyRate, dailyAllowance };
  }
  const pending = pendingRecurring(ops, month);
  const pendingTotal = pending.reduce((s, o) => s + o.amount, 0);
  const projected = spent + pendingTotal;
  const dailyAllowance = funds > 0 ? Math.max(0, Math.floor((funds - projected) / remainingDays)) : null;
  return { ...base, status: 'live', projected, pending, pendingTotal, dailyRate, dailyAllowance };
}

export interface MonthlyTotalsRow extends Totals {
  month: MonthKey;
  balance: Cents;
}

export function monthlyTotals(ops: Operation[], months: MonthKey[]): MonthlyTotalsRow[] {
  const map = new Map<MonthKey, Totals>(months.map((m) => [m, { income: 0, expense: 0 }]));
  for (const o of ops) {
    const t = map.get(monthOf(opDate(o)));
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
  for (const o of ops) if (min === null || opDate(o) < min) min = opDate(o);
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
    if (o.type !== 'expense' || !set.has(monthOf(opDate(o)))) continue;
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
    if (f.from && opDate(o) < f.from) return false;
    if (f.to && opDate(o) > f.to) return false;
    if (q && !o.description.toLowerCase().includes(q) && !(o.notes ?? '').toLowerCase().includes(q)) return false;
    return true;
  });
}

/** Orden cronológico descendente (más reciente primero). */
export function sortByDateDesc(ops: Operation[]): Operation[] {
  return [...ops].sort((a, b) => {
    const da = opDate(a);
    const db = opDate(b);
    return da === db ? b.createdAt.localeCompare(a.createdAt) : db.localeCompare(da);
  });
}

/* ------------------------------------------------------------------ */
/* Cambios por categoría respecto del mes anterior                    */
/* ------------------------------------------------------------------ */

export interface CategoryDelta {
  categoryId: string;
  name: string;
  color: string;
  current: Cents;
  previous: Cents;
  /** current − previous (positivo = se gastó más). */
  delta: Cents;
}

export interface CategoryDeltas {
  rows: CategoryDelta[];
  currentTotal: Cents;
  previousTotal: Cents;
  /** 'sameDays': mismo período (primeros N días de cada mes); 'full': mes anterior completo. */
  mode: 'sameDays' | 'full';
  /** Días comparados en modo 'sameDays'. */
  days: number;
}

/**
 * Gasto por categoría del mes vs el mes anterior, ordenado por impacto (|diferencia|).
 * En modo 'sameDays' (útil con el mes en curso) se comparan los primeros N días de ambos meses.
 */
export function categoryDeltas(
  ops: Operation[],
  categories: Category[],
  month: MonthKey,
  today: ISODate,
  mode: 'sameDays' | 'full',
): CategoryDeltas {
  const prev = addMonths(month, -1);
  const elapsed = elapsedDays(month, today);
  const partial = elapsed < daysInMonth(month);
  const effectiveMode = partial ? mode : 'full';
  const days = effectiveMode === 'sameDays' ? Math.min(elapsed, daysInMonth(prev)) : daysInMonth(prev);
  const byId = new Map(categories.map((c) => [c.id, c]));
  const acc = new Map<string, { current: number; previous: number }>();
  let currentTotal = 0;
  let previousTotal = 0;
  for (const o of ops) {
    if (o.type !== 'expense') continue;
    const d = opDate(o);
    const m = monthOf(d);
    const day = dayOf(d);
    if (m === month) {
      if (effectiveMode === 'sameDays' && day > elapsed) continue;
      const a = acc.get(o.categoryId) ?? { current: 0, previous: 0 };
      a.current += o.amount;
      acc.set(o.categoryId, a);
      currentTotal += o.amount;
    } else if (m === prev) {
      if (effectiveMode === 'sameDays' && day > days) continue;
      const a = acc.get(o.categoryId) ?? { current: 0, previous: 0 };
      a.previous += o.amount;
      acc.set(o.categoryId, a);
      previousTotal += o.amount;
    }
  }
  const rows = [...acc.entries()]
    .map(([categoryId, a]) => {
      const c = byId.get(categoryId);
      return {
        categoryId,
        name: c?.name ?? 'Sin categoría',
        color: c?.color ?? '#8a8f98',
        current: a.current,
        previous: a.previous,
        delta: a.current - a.previous,
      };
    })
    .filter((r) => r.delta !== 0)
    .sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta) || x.name.localeCompare(y.name, 'es'));
  return { rows, currentTotal, previousTotal, mode: effectiveMode, days };
}

/* ------------------------------------------------------------------ */
/* Gastos fijos vs variables                                          */
/* ------------------------------------------------------------------ */

export interface FixedVariableSplit {
  /** Gastos marcados como fijos registrados este mes. */
  fixed: Cents;
  /** Fijos del mes anterior aún no registrados este mes (estimación con el importe del mes pasado). */
  pendingFixed: Cents;
  /** El resto de los gastos del mes. */
  variable: Cents;
  /** Mes anterior completo. */
  previousFixed: Cents;
  previousVariable: Cents;
  /** ¿Hay gastos fijos marcados en alguno de los dos meses? (si no, la división no aporta). */
  hasFixed: boolean;
}

export function fixedVariableSplit(ops: Operation[], month: MonthKey): FixedVariableSplit {
  const prev = addMonths(month, -1);
  const prev2 = addMonths(month, -2);
  // Un gasto es fijo si está marcado o si corresponde a un fijo del mes anterior (aunque no se haya marcado).
  const recurringOf = (m: MonthKey) => ops.filter((o) => o.type === 'expense' && o.recurring && monthOf(opDate(o)) === m);
  const prevRecurring = recurringOf(prev);
  const prev2Recurring = recurringOf(prev2);
  const isFixed = (o: Operation, reference: Operation[]) => !!o.recurring || reference.some((p) => sameRecurring(p, o));
  let fixed = 0;
  let variable = 0;
  let previousFixed = 0;
  let previousVariable = 0;
  for (const o of ops) {
    if (o.type !== 'expense') continue;
    const m = monthOf(opDate(o));
    if (m === month) {
      if (isFixed(o, prevRecurring)) fixed += o.amount;
      else variable += o.amount;
    } else if (m === prev) {
      if (isFixed(o, prev2Recurring)) previousFixed += o.amount;
      else previousVariable += o.amount;
    }
  }
  const pendingFixed = pendingRecurring(ops, month).reduce((s, o) => s + o.amount, 0);
  return { fixed, pendingFixed, variable, previousFixed, previousVariable, hasFixed: fixed > 0 || previousFixed > 0 };
}

/* ------------------------------------------------------------------ */
/* Recordatorios de pago                                              */
/* ------------------------------------------------------------------ */

export type ReminderStatus = 'overdue' | 'soon' | 'upcoming';

export interface PaymentReminder {
  /** Gasto fijo del mes anterior que sirve de referencia (descripción, categoría, importe estimado). */
  op: Operation;
  dueDate: ISODate;
  /** Días hasta la fecha límite (negativo si ya venció). */
  daysLeft: number;
  status: ReminderStatus;
}

/** Días calendario entre dos fechas (b − a). */
export function daysUntil(from: ISODate, to: ISODate): number {
  const [y1, m1, d1] = from.split('-').map(Number);
  const [y2, m2, d2] = to.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

/** Días de anticipación con los que un pago pasa a "por vencer". */
export const REMINDER_SOON_DAYS = 3;

/**
 * Pagos pendientes del mes: gastos fijos con recordatorio del mes anterior que todavía no tienen
 * su equivalente registrado en `month`, con su fecha límite en este mes. Ordenados por fecha límite.
 */
export function paymentReminders(ops: Operation[], month: MonthKey, today: ISODate): PaymentReminder[] {
  const dim = daysInMonth(month);
  return pendingRecurring(ops, month)
    .filter((o) => o.reminderDay)
    .map((op) => {
      const day = Math.min(op.reminderDay!, dim);
      const dueDate = `${month}-${String(day).padStart(2, '0')}`;
      const daysLeft = daysUntil(today, dueDate);
      const status: ReminderStatus = daysLeft < 0 ? 'overdue' : daysLeft <= REMINDER_SOON_DAYS ? 'soon' : 'upcoming';
      return { op, dueDate, daysLeft, status };
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.op.description.localeCompare(b.op.description, 'es'));
}

/** ¿Hay algún gasto con recordatorio de pago configurado? */
export function hasPaymentReminders(ops: Operation[]): boolean {
  return ops.some((o) => o.type === 'expense' && o.recurring && o.reminderDay);
}
