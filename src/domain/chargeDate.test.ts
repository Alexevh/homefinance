import { describe, expect, it } from 'vitest';
import { dailyComparison, filterOperations, monthSummary, monthlyTotals, opDate, operationsInMonth, sortByDateDesc } from './analytics';
import { defaultCategories } from './defaults';
import { buildExport, parseImport } from './importExport';
import type { Operation } from './types';
import { DEFAULT_SETTINGS } from './types';

const op = (id: string, p: Partial<Operation>): Operation => ({
  id, type: 'expense', description: id, amount: 1000, categoryId: 'exp-otros', date: '2026-11-20', createdAt: '', updatedAt: '', ...p,
});

describe('fecha de pago (compras con tarjeta pagadas el mes siguiente)', () => {
  const ops = [
    op('tarjeta', { date: '2026-11-20', chargeDate: '2026-12-05', amount: 5000 }),
    op('efectivo', { date: '2026-11-25', amount: 1000 }),
    op('sueldo', { type: 'income', date: '2026-12-01', amount: 100000, categoryId: 'inc-sueldo' }),
  ];

  it('se contabiliza en el mes de pago, no en el de la compra', () => {
    expect(opDate(ops[0])).toBe('2026-12-05');
    expect(operationsInMonth(ops, '2026-12').map((o) => o.id).sort()).toEqual(['sueldo', 'tarjeta']);
    expect(operationsInMonth(ops, '2026-11').map((o) => o.id)).toEqual(['efectivo']);
    const dic = monthSummary(ops, [], '2026-12', '2026-12-10');
    expect(dic).toMatchObject({ expense: 5000, income: 100000, available: 95000 });
    expect(monthlyTotals(ops, ['2026-11', '2026-12']).map((m) => m.expense)).toEqual([1000, 5000]);
    expect(dailyComparison(ops, '2026-12', '2026-12-10')[4].current).toBe(5000); // día 5
  });

  it('filtros y orden usan la fecha de pago', () => {
    expect(filterOperations(ops, { from: '2026-12-01', to: '2026-12-31' }).map((o) => o.id).sort()).toEqual(['sueldo', 'tarjeta']);
    expect(sortByDateDesc(ops).map((o) => o.id)).toEqual(['tarjeta', 'sueldo', 'efectivo']);
  });

  it('se conserva al exportar e importar', () => {
    const data = { categories: defaultCategories(), operations: ops, budgets: [], monthBalances: [], savingsAccounts: [], savingsSnapshots: [], fixedExpenses: [], settings: DEFAULT_SETTINGS };
    const res = parseImport(JSON.stringify(buildExport(data)));
    expect(res.ok && res.data.operations[0].chargeDate).toBe('2026-12-05');
  });
});
