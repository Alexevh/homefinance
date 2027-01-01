/** Único punto de contacto del reino con Home Finance, y solo de lectura: arma el resumen que usan las reglas. */
import { budgetsForMonth, monthlyTotals, operationsInMonth, totalsByCategory } from '../domain/analytics';
import { addMonths, monthOf, monthRange } from '../domain/dates';
import { rateHistory } from '../domain/fxHistory';
import { accountStatus, savingsTotal } from '../domain/savings';
import type { AppData, Cents, MonthKey } from '../domain/types';
import type { KingdomSnapshot } from './types';

const earliest = (months: MonthKey[]) => months.reduce<MonthKey | null>((min, m) => (min && min <= m ? min : m), null);
const range = (from: MonthKey | null, to: MonthKey) => (from && from <= to ? monthRange(from, to) : []);

export type HomeData = Omit<AppData, 'monthBalances' | 'fixedExpenses'>;

const firstBudget = (d: HomeData) => earliest(d.budgets.filter((b) => b.amount > 0).map((b) => b.month));
const firstSaving = (d: HomeData) => earliest(d.savingsSnapshots.map((s) => s.month));

/** Años con reino, del actual hacia atrás. */
export function kingdomYears(data: HomeData, today: MonthKey): number[] {
  const current = Number(today.slice(0, 4));
  const first = earliest([firstBudget(data), firstSaving(data)].filter((m) => m !== null));
  const from = first ? Math.min(current, Number(first.slice(0, 4))) : current;
  return Array.from({ length: current - from + 1 }, (_, i) => current - i);
}

/** Mes cerrado en que lo ahorrado en el año llegó a la meta. Lo gastado bajo presupuesto da puntos, pero no es ahorro. */
export function savingsGoalMetIn(data: HomeData, year: number, goal: Cents, today: MonthKey): MonthKey | null {
  const { savings } = buildSnapshot(data, year, today);
  return savings.find((m) => m.total - savings[0].total >= goal)?.month ?? null;
}

/** Resumen de un año. Cada año tiene su propio reino, que empieza de cero. */
export function buildSnapshot(data: HomeData, year: number, today: MonthKey): KingdomSnapshot {
  const { operations, categories, budgets, savingsAccounts, savingsSnapshots, settings } = data;
  const { currency, secondaryCurrency, lastRate } = settings;

  const january = `${year}-01`;
  const december = `${year}-12`;
  const yearEnd = `${year - 1}-12`;
  const since = (first: MonthKey | null, from: MonthKey) => first && (first > from ? first : from);
  // Solo meses cerrados: en el mes en curso la plata todavía puede moverse, así que no da puntos ni cumple la meta.
  const lastClosed = addMonths(today, -1);
  const until = lastClosed < december ? lastClosed : december;

  // Todo el año se convierte con la cotización del comienzo: que se mueva el dólar no es ahorrar ni gastar ahorros.
  const rates = rateHistory(operations, currency, secondaryCurrency);
  const rate = rates.filter((r) => monthOf(r.date) <= yearEnd).pop()?.rate ?? rates[0]?.rate ?? lastRate;

  // Arranca en diciembre anterior (o en el primer saldo registrado): es el punto de partida del año.
  const savings = range(since(firstSaving(data), yearEnd), until).map((month) => {
    // Una cuenta eliminada cuenta hasta su último saldo; después, esa plata puede estar en otra cuenta.
    const open = savingsAccounts.filter((a) => !a.archived || savingsSnapshots.some((s) => s.accountId === a.id && s.month >= month));
    const { total, excluded } = savingsTotal(open.map((a) => accountStatus(a, savingsSnapshots, month)), currency, secondaryCurrency, rate);
    return { month, total, excluded };
  });

  const closed = range(since(firstBudget(data), january), until)
    // Un mes sin gastos registrados no es un mes de ahorro: es un mes sin datos.
    .filter((month) => monthlyTotals(operations, [month])[0].expense > 0);

  return {
    currency,
    savings: savings.map(({ month, total }) => ({ month, total })),
    excludedCurrencies: savings[savings.length - 1]?.excluded ?? [],
    budgets: closed.map((month) => {
      const spent = new Map(totalsByCategory(operationsInMonth(operations, month), categories, 'expense').map((t) => [t.categoryId, t.amount]));
      return {
        month,
        categories: [...budgetsForMonth(budgets, month).byCategory].flatMap(([id, budget]) => {
          const category = categories.find((c) => c.id === id);
          if (!category || (category.archived && !spent.has(id))) return [];
          return [{ name: category.name, budget, spent: spent.get(id) ?? 0 }];
        }),
      };
    }),
  };
}
