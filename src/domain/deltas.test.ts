import { describe, expect, it } from 'vitest';
import { categoryDeltas, fixedVariableSplit } from './analytics';
import { defaultCategories } from './defaults';
import type { FixedExpense, Operation } from './types';

const op = (id: string, p: Partial<Operation>): Operation => ({
  id, type: 'expense', description: id, amount: 0, categoryId: 'exp-otros', date: '2026-12-01', createdAt: '', updatedAt: '', ...p,
});
const cats = defaultCategories();
const fixed: FixedExpense[] = [
  { id: 'f-ute', description: 'UTE', categoryId: 'exp-servicios', currency: 'USD', active: true, createdAt: '' },
];

const ops = [
  op('n1', { categoryId: 'exp-alimentos', date: '2026-11-03', amount: 10000 }),
  op('n2', { categoryId: 'exp-alimentos', date: '2026-11-20', amount: 30000 }),
  op('n3', { categoryId: 'exp-transporte', date: '2026-11-04', amount: 5000 }),
  op('n4', { categoryId: 'exp-servicios', date: '2026-11-05', amount: 12000, recurring: true, description: 'UTE' }),
  op('d1', { categoryId: 'exp-alimentos', date: '2026-12-02', amount: 18500 }),
  op('d2', { categoryId: 'exp-transporte', date: '2026-12-03', amount: 2000 }),
  op('d3', { categoryId: 'exp-vestimenta', date: '2026-12-05', amount: 3200 }),
  op('d4', { categoryId: 'exp-alimentos', date: '2026-12-20', amount: 999, chargeDate: '2026-12-20' }), // futuro
  op('ingreso', { type: 'income', categoryId: 'inc-sueldo', date: '2026-12-01', amount: 500000 }),
];

describe('cambios por categoría vs mes anterior', () => {
  it('mismo período: compara los primeros días de ambos meses y ordena por impacto', () => {
    const r = categoryDeltas(ops, cats, '2026-12', '2026-12-06', 'sameDays');
    expect(r.mode).toBe('sameDays');
    expect(r.days).toBe(6);
    expect(r.rows.map((x) => [x.categoryId, x.delta])).toEqual([
      ['exp-servicios', -12000],
      ['exp-alimentos', 8500], // 18.500 vs 10.000 (el gasto del 20/11 y el del 20/12 quedan fuera)
      ['exp-vestimenta', 3200],
      ['exp-transporte', -3000],
    ]);
    expect(r).toMatchObject({ currentTotal: 23700, previousTotal: 27000 });
  });

  it('mes anterior completo', () => {
    const r = categoryDeltas(ops, cats, '2026-12', '2026-12-06', 'full');
    const alim = r.rows.find((x) => x.categoryId === 'exp-alimentos')!;
    expect(alim).toMatchObject({ current: 19499, previous: 40000, delta: -20501 });
  });

  it('un mes cerrado siempre compara meses completos', () => {
    expect(categoryDeltas(ops, cats, '2026-12', '2027-01-10', 'sameDays').mode).toBe('full');
  });
});

describe('fijos vs variables', () => {
  it('separa fijos (registrados y pendientes) de variables', () => {
    const s = fixedVariableSplit(ops, fixed, '2026-12');
    expect(s).toMatchObject({
      fixed: 0,
      pendingFixed: 12000, // la UTE de noviembre aún no se registró
      variable: 18500 + 2000 + 3200 + 999,
      previousFixed: 12000,
      previousVariable: 45000,
      hasFixed: true,
    });
    const withUte = [...ops, op('d5', { categoryId: 'exp-servicios', date: '2026-12-06', amount: 13000, recurring: true, description: 'UTE' })];
    expect(fixedVariableSplit(withUte, fixed, '2026-12')).toMatchObject({ fixed: 13000, pendingFixed: 0 });
    expect(fixedVariableSplit([op('x', { amount: 1 })], [], '2026-12').hasFixed).toBe(false);
    // la UTE de diciembre sin marcar cuenta como fija porque corresponde al gasto fijo UTE
    const unmarked = [...ops, op('d6', { categoryId: 'exp-servicios', date: '2026-12-06', amount: 13000, description: 'UTE diciembre' })];
    expect(fixedVariableSplit(unmarked, fixed, '2026-12')).toMatchObject({ fixed: 13000, pendingFixed: 0, variable: 18500 + 2000 + 3200 + 999 });
  });
});
