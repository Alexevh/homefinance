/** Único punto de contacto del reino con Home Finance, y solo de lectura: arma el resumen que usan las reglas. */
import { budgetsForMonth, monthlyTotals, operationsInMonth, totalsByCategory } from '../domain/analytics';
import { addMonths, monthOf, monthRange } from '../domain/dates';
import { rateHistory } from '../domain/fxHistory';
import { accountStatus, savingsTotal } from '../domain/savings';
import type { AppData, MonthKey } from '../domain/types';
import type { KingdomSnapshot } from './types';

const earliest = (months: MonthKey[]) => months.reduce<MonthKey | null>((min, m) => (min && min <= m ? min : m), null);
const range = (from: MonthKey | null, to: MonthKey) => (from && from <= to ? monthRange(from, to) : []);

export function buildSnapshot(data: Omit<AppData, 'monthBalances' | 'fixedExpenses'>, today: MonthKey): KingdomSnapshot {
  const { operations, categories, budgets, savingsAccounts, savingsSnapshots, settings } = data;
  const { currency, secondaryCurrency, lastRate } = settings;

  // Cada mes se convierte con la cotización de entonces: si después sube el dólar, lo ya ganado no baja.
  const rates = rateHistory(operations, currency, secondaryCurrency);
  const rateIn = (month: MonthKey) => rates.filter((r) => monthOf(r.date) <= month).pop()?.rate ?? rates[0]?.rate ?? lastRate;

  const savings = range(earliest(savingsSnapshots.map((s) => s.month)), today).map((month) => {
    // Una cuenta eliminada cuenta hasta su último saldo; después, esa plata puede estar en otra cuenta.
    const open = savingsAccounts.filter((a) => !a.archived || savingsSnapshots.some((s) => s.accountId === a.id && s.month >= month));
    const { total, excluded } = savingsTotal(open.map((a) => accountStatus(a, savingsSnapshots, month)), currency, secondaryCurrency, rateIn(month));
    return { month, total, excluded };
  });

  const closed = range(earliest(budgets.filter((b) => b.amount > 0).map((b) => b.month)), addMonths(today, -1))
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
