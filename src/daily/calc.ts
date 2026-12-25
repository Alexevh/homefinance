/** Cálculos del seguimiento diario. Funciones puras; importes en centésimos. */
import { dayOf, daysInMonth, monthOf } from '../domain/dates';
import type { Cents, ISODate } from '../domain/types';
import type { DailyCategory, DailyExpense, DailyMonth } from './types';

export interface Spending {
  spent: Cents;
  /** Proporción del gasto total del mes. */
  share: number;
  dailyAverage: Cents;
  /** Gasto estimado al cierre al ritmo actual (en un mes cerrado, el gasto real). */
  projected: Cents;
}

export interface Metrics extends Spending {
  /** 0 = sin presupuesto: los campos siguientes son null. */
  budget: Cents;
  /** Negativo si se superó el presupuesto. */
  available: Cents | null;
  ratio: number | null;
  /** Proyección − presupuesto (positivo: exceso). */
  projectedDiff: Cents | null;
  /** Null también en meses cerrados y si el presupuesto está superado. */
  dailyAllowance: Cents | null;
}

export interface CategoryRow extends Spending {
  category: DailyCategory;
}

/**
 * Categorías que comparten un presupuesto de Home Finance. Si varias están asociadas a la misma
 * categoría, el presupuesto es uno solo y se compara contra la suma de todas.
 */
export interface GroupRow extends Metrics {
  key: string;
  name: string;
  /** Hay más de una categoría con este presupuesto. */
  shared: boolean;
  categories: CategoryRow[];
}

export interface MonthSummary extends Metrics {
  count: number;
  days: number;
  /** Días transcurridos, incluido hoy. */
  elapsed: number;
  /** Días que quedan, incluido hoy (0 si el mes está cerrado). */
  remaining: number;
  closed: boolean;
  groups: GroupRow[];
}

export const sumExpenses = (es: DailyExpense[]): Cents => es.reduce((s, e) => s + e.amount, 0);

export function summarize(m: DailyMonth, today: ISODate): MonthSummary {
  const days = daysInMonth(m.month);
  const closed = m.month < monthOf(today);
  const elapsed = closed ? days : dayOf(today);
  const remaining = closed ? 0 : days - elapsed + 1;
  const total = sumExpenses(m.expenses);

  const spending = (spent: Cents): Spending => ({
    spent,
    share: total > 0 ? spent / total : 0,
    dailyAverage: Math.round(spent / elapsed),
    projected: Math.round((spent * days) / elapsed),
  });
  const metrics = (spent: Cents, budget: Cents): Metrics => {
    const s = spending(spent);
    if (budget <= 0) return { ...s, budget: 0, available: null, ratio: null, projectedDiff: null, dailyAllowance: null };
    const available = budget - spent;
    return {
      ...s,
      budget,
      available,
      ratio: spent / budget,
      projectedDiff: s.projected - budget,
      // Se redondea hacia abajo para que gastarlo todos los días no supere el presupuesto.
      dailyAllowance: remaining > 0 && available >= 0 ? Math.floor(available / remaining) : null,
    };
  };

  const spentBy = new Map<string, Cents>();
  for (const e of m.expenses) spentBy.set(e.categoryId, (spentBy.get(e.categoryId) ?? 0) + e.amount);

  const refs = new Map(m.budgets.map((b) => [b.homeCategoryId, b]));
  const members = new Map<string, DailyCategory[]>();
  for (const c of m.categories) {
    // Una asociación a una categoría que ya no existe equivale a no tenerla.
    const key = c.homeCategoryId && refs.has(c.homeCategoryId) ? c.homeCategoryId : `cat:${c.id}`;
    members.set(key, [...(members.get(key) ?? []), c]);
  }
  const groups = [...members].map(([key, cats]): GroupRow => {
    const ref = refs.get(key);
    const rows = cats
      .map((category): CategoryRow => ({ category, ...spending(spentBy.get(category.id) ?? 0) }))
      .sort((a, b) => b.spent - a.spent || a.category.name.localeCompare(b.category.name, 'es'));
    const shared = rows.length > 1;
    return {
      key,
      name: shared ? ref!.name : cats[0].name,
      shared,
      categories: rows,
      ...metrics(rows.reduce((s, r) => s + r.spent, 0), ref?.amount ?? 0),
    };
  });

  return {
    ...metrics(total, groups.reduce((s, g) => s + g.budget, 0)),
    count: m.expenses.length,
    days,
    elapsed,
    remaining,
    closed,
    groups: groups.sort((a, b) => b.spent - a.spent || a.name.localeCompare(b.name, 'es')),
  };
}

export interface PacePoint {
  day: number;
  /** Null en los días que todavía no llegaron. */
  actual: Cents | null;
  /** Presupuesto repartido en partes iguales; null si no hay presupuesto. */
  ideal: Cents | null;
}

/** Gasto acumulado por día frente al presupuesto acumulado teórico. */
export function paceSeries(m: DailyMonth, today: ISODate, budget: Cents, categoryIds?: Set<string>): PacePoint[] {
  const days = daysInMonth(m.month);
  const elapsed = m.month < monthOf(today) ? days : dayOf(today);
  const byDay = new Map<number, Cents>();
  for (const e of m.expenses) {
    if (categoryIds && !categoryIds.has(e.categoryId)) continue;
    byDay.set(dayOf(e.date), (byDay.get(dayOf(e.date)) ?? 0) + e.amount);
  }
  let acc = 0;
  return Array.from({ length: days }, (_, i) => {
    const day = i + 1;
    acc += byDay.get(day) ?? 0;
    return { day, actual: day <= elapsed ? acc : null, ideal: budget > 0 ? Math.round((budget * day) / days) : null };
  });
}

export interface ExpenseFilters {
  categoryId?: string;
  date?: ISODate;
  search?: string;
}

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function filterExpenses(es: DailyExpense[], f: ExpenseFilters): DailyExpense[] {
  const q = fold(f.search?.trim() ?? '');
  return es.filter(
    (e) =>
      (!f.categoryId || e.categoryId === f.categoryId) &&
      (!f.date || e.date === f.date) &&
      (!q || fold(e.description ?? '').includes(q)),
  );
}

export interface DayGroup {
  date: ISODate;
  total: Cents;
  expenses: DailyExpense[];
}

export function groupByDay(es: DailyExpense[], order: 'desc' | 'asc' = 'desc'): DayGroup[] {
  const dir = order === 'asc' ? 1 : -1;
  const sorted = [...es].sort((a, b) => dir * (a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt)));
  const out: DayGroup[] = [];
  for (const e of sorted) {
    let g = out[out.length - 1];
    if (g?.date !== e.date) out.push((g = { date: e.date, total: 0, expenses: [] }));
    g.total += e.amount;
    g.expenses.push(e);
  }
  return out;
}
