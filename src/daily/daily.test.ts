import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadAll } from '../db/database';
import { useFinanceStore } from '../store/useFinanceStore';
import { filterExpenses, groupByDay, paceSeries, summarize } from './calc';
import { dailyDb } from './db';
import { buildDailyExport, parseDailyImport } from './importExport';
import { convertMonth } from './month';
import { selectCurrentMonth, useDailyStore, type ExpenseInput } from './store';
import type { DailyExpense, DailyMonth } from './types';

const cat = (id: string, homeCategoryId: string | null) => ({ id, name: id, color: '#257de0', homeCategoryId, archived: false });
const exp = (id: string, date: string, amount: number, categoryId: string, extra: Partial<DailyExpense> = {}): DailyExpense => ({
  id, date, amount, categoryId, createdAt: `${date}T10:00:00Z`, updatedAt: `${date}T10:00:00Z`, ...extra,
});
const month = (over: Partial<DailyMonth> = {}): DailyMonth => ({
  month: '2026-06',
  currency: 'UYU',
  categories: [cat('super', 'food'), cat('delivery', 'food'), cat('otros', 'misc'), cat('libre', null)],
  budgets: [{ homeCategoryId: 'food', name: 'Alimentos', amount: 30000 }, { homeCategoryId: 'misc', name: 'Varios', amount: 0 }],
  expenses: [exp('1', '2026-06-01', 6000, 'super'), exp('2', '2026-06-10', 3000, 'delivery'), exp('3', '2026-06-10', 1000, 'libre')],
  createdAt: '2026-06-01T00:00:00Z',
  ...over,
});

describe('cálculos', () => {
  it('resume el mes en curso y cuenta una sola vez un presupuesto compartido', () => {
    const s = summarize(month(), '2026-06-10');
    expect(s).toMatchObject({ spent: 10000, budget: 30000, available: 20000, elapsed: 10, remaining: 21, dailyAverage: 1000, projected: 30000, projectedDiff: 0, count: 3 });
    const food = s.groups.find((g) => g.key === 'food')!;
    expect(food).toMatchObject({ name: 'Alimentos', shared: true, spent: 9000, budget: 30000, available: 21000, ratio: 0.3 });
    expect(food.categories.map((c) => c.spent)).toEqual([6000, 3000]);
  });

  it('sin presupuesto no calcula disponible ni porcentaje', () => {
    const s = summarize(month({ budgets: [] }), '2026-06-10');
    expect(s).toMatchObject({ spent: 10000, budget: 0, available: null, ratio: null, projectedDiff: null });
    expect(s.groups).toHaveLength(4);
  });

  it('superado el presupuesto informa el exceso', () => {
    const s = summarize(month({ expenses: [exp('1', '2026-06-02', 35000, 'super')] }), '2026-06-10');
    expect(s.available).toBe(-5000);
  });

  it('el último día queda un día; un mes cerrado usa el mes completo', () => {
    expect(summarize(month(), '2026-06-30')).toMatchObject({ remaining: 1 });
    expect(summarize(month(), '2026-07-02')).toMatchObject({ closed: true, elapsed: 30, remaining: 0, projected: 10000 });
  });

  it('serie acumulada: real hasta hoy y presupuesto proporcional', () => {
    const p = paceSeries(month(), '2026-06-10', 30000);
    expect(p).toHaveLength(30);
    expect(p[0]).toEqual({ day: 1, actual: 6000, ideal: 1000 });
    expect(p[9].actual).toBe(10000);
    expect(p[10].actual).toBeNull();
    expect(p[29].ideal).toBe(30000);
    expect(paceSeries(month(), '2026-06-10', 0, new Set(['delivery']))[9]).toEqual({ day: 10, actual: 3000, ideal: null });
  });

  it('filtra y agrupa por día', () => {
    const es = [exp('1', '2026-06-01', 100, 'a', { description: 'Panadería' }), exp('2', '2026-06-03', 200, 'a'), exp('3', '2026-06-01', 50, 'b')];
    expect(filterExpenses(es, { search: 'panaderia' }).map((e) => e.id)).toEqual(['1']);
    expect(filterExpenses(es, { date: '2026-06-01', categoryId: 'b' }).map((e) => e.id)).toEqual(['3']);
    expect(groupByDay(es).map((g) => [g.date, g.total])).toEqual([['2026-06-03', 200], ['2026-06-01', 150]]);
    expect(groupByDay(es, 'asc')[0].date).toBe('2026-06-01');
  });

  it('convierte de moneda y recupera el importe original exacto', () => {
    const m = month({ currency: 'USD', expenses: [exp('1', '2026-06-01', 100, 'super'), exp('2', '2026-06-01', 251, 'super', { fx: { currency: 'UYU', originalAmount: 10033, rate: 40 } })] });
    const c = convertMonth(m, 'UYU', 40);
    expect(c.expenses.map((e) => e.amount)).toEqual([4000, 10033]);
    expect(c.expenses[1].fx).toBeUndefined();
    expect(convertMonth(c, 'USD', 41).expenses[0]).toMatchObject({ amount: 100 });
  });
});

describe('módulo (IndexedDB)', () => {
  const fin = () => useFinanceStore.getState();
  const daily = () => useDailyStore.getState();
  const current = () => selectCurrentMonth(daily())!;
  const at = (iso: string) => vi.setSystemTime(new Date(`${iso}T12:00:00`));
  const add = (over: Partial<ExpenseInput> = {}) =>
    daily().saveExpense({ date: '2026-11-10', amount: 5000, currency: 'USD', categoryId: 'daily-supermercado', ...over });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    at('2026-11-10');
    await fin().init();
    await fin().resetAll();
    await fin().setMonthBudgets('2026-11', [{ categoryId: 'exp-alimentos', amount: 30000 }]);
    await dailyDb.categories.clear();
    await dailyDb.months.clear();
    await daily().sync();
  });
  afterEach(() => vi.useRealTimers());

  it('crea el mes con las categorías iniciales asociadas y sus presupuestos', () => {
    expect(daily().categories).toHaveLength(5);
    expect(current().budgets).toEqual(expect.arrayContaining([
      { homeCategoryId: 'exp-alimentos', name: 'Alimentos y bebidas', amount: 30000 },
      { homeCategoryId: 'exp-otros', name: 'Otros', amount: 0 },
    ]));
  });

  it('crea, edita y elimina gastos sin tocar los datos de Home Finance', async () => {
    const before = JSON.stringify(await loadAll());
    const e = await add({ description: ' Feria ', method: 'cash' });
    expect(e).toMatchObject({ description: 'Feria', method: 'cash', amount: 5000 });
    await add({ id: e.id, amount: 7000 });
    expect(current().expenses).toHaveLength(1);
    expect(current().expenses[0]).toMatchObject({ id: e.id, amount: 7000 });
    await add({ currency: 'UYU', amount: 40000, rate: 40 });
    expect(current().expenses[1]).toMatchObject({ amount: 1000, fx: { currency: 'UYU', originalAmount: 40000, rate: 40 } });
    await daily().deleteExpense(e.id);
    expect(current().expenses).toHaveLength(1);
    expect(JSON.stringify(await loadAll())).toBe(before);
  });

  it('rechaza fechas de otros meses, futuras e importes inválidos', async () => {
    await expect(add({ date: '2026-10-31' })).rejects.toThrow('mes en curso');
    await expect(add({ date: '2025-11-10' })).rejects.toThrow('mes en curso');
    await expect(add({ date: '2026-11-11' })).rejects.toThrow('futura');
    await expect(add({ amount: 0 })).rejects.toThrow('importe');
    await expect(add({ currency: 'UYU' })).rejects.toThrow('tipo de cambio');
    expect(current().expenses).toHaveLength(0);
  });

  it('al cambiar de mes cierra el anterior y conserva sus presupuestos', async () => {
    const e = await add();
    await fin().setMonthBudgets('2026-11', [{ categoryId: 'exp-alimentos', amount: 45000 }]);
    await daily().sync();
    expect(summarize(current(), daily().today).budget).toBe(45000);

    at('2026-12-01');
    await daily().sync();
    expect(daily().months.map((m) => m.month)).toEqual(['2026-11', '2026-12']);
    expect(current().expenses).toHaveLength(0);
    await expect(add({ id: e.id, date: '2026-12-01' })).rejects.toThrow('mes cerrado');
    await expect(daily().deleteExpense(e.id)).rejects.toThrow('mes cerrado');

    // Ni cambiar el presupuesto (incluso el de noviembre) ni las categorías altera el mes cerrado.
    const closed = JSON.stringify(daily().months[0]);
    await fin().setMonthBudgets('2026-11', [{ categoryId: 'exp-alimentos', amount: 1 }]);
    await fin().setMonthBudgets('2026-12', [{ categoryId: 'exp-alimentos', amount: 60000 }]);
    await daily().removeCategory('daily-supermercado');
    expect(JSON.stringify(daily().months[0])).toBe(closed);
    expect(summarize(current(), daily().today).budget).toBe(60000);
  });

  it('agrega sola una categoría al ponerle presupuesto en Home Finance, y no insiste si se quita', async () => {
    const budgets = [{ categoryId: 'exp-alimentos', amount: 30000 }, { categoryId: 'exp-hogar', amount: 8000 }];
    await fin().setMonthBudgets('2026-11', budgets);
    await daily().sync();
    await daily().sync();
    const added = current().categories.filter((c) => c.homeCategoryId === 'exp-hogar');
    expect(added).toMatchObject([{ name: 'Hogar y limpieza' }]);
    expect(summarize(current(), daily().today).budget).toBe(38000);

    await daily().removeCategory(added[0].id);
    await daily().sync();
    expect(current().categories.some((c) => c.homeCategoryId === 'exp-hogar')).toBe(false);
    expect(summarize(current(), daily().today).budget).toBe(30000);

    await daily().saveCategory({ name: 'Hogar y limpieza', color: '#0f4a96', homeCategoryId: 'exp-hogar' });
    expect(summarize(current(), daily().today).budget).toBe(38000);
  });

  it('una categoría quitada con gastos sigue en el mes y se puede recuperar', async () => {
    await add();
    await daily().removeCategory('daily-supermercado');
    await daily().removeCategory('daily-delivery');
    expect(current().categories.find((c) => c.id === 'daily-supermercado')?.archived).toBe(true);
    expect(current().categories.some((c) => c.id === 'daily-delivery')).toBe(false);
    await expect(add()).rejects.toThrow('categoría');
    await daily().saveCategory({ name: 'supermercado', color: '#257de0', homeCategoryId: null });
    expect(current().categories.find((c) => c.id === 'daily-supermercado')?.archived).toBe(false);
    await expect(daily().saveCategory({ name: 'Otros', color: '#257de0', homeCategoryId: null })).rejects.toThrow('Ya existe');
  });

  it('si cambia la moneda principal conserva la del mes hasta convertirlo', async () => {
    await add();
    await fin().updateSettings({ currency: 'UYU', secondaryCurrency: 'USD' });
    await daily().sync();
    expect(current()).toMatchObject({ currency: 'USD', budgets: expect.arrayContaining([expect.objectContaining({ amount: 30000 })]) });
    await daily().convertCurrency(40);
    expect(current()).toMatchObject({ currency: 'UYU', expenses: [{ amount: 200000, fx: { currency: 'USD', originalAmount: 5000 } }] });
  });

  it('exporta e importa todos los datos', async () => {
    await add({ description: 'Feria' });
    at('2026-12-05');
    await daily().sync();
    await add({ date: '2026-12-05' });
    const { categories, months } = daily();
    const file = JSON.stringify(buildDailyExport({ categories, months }));

    await daily().deleteExpense(current().expenses[0].id);
    await daily().removeCategory('daily-otros');
    const parsed = parseDailyImport(file, '2026-12');
    if (!parsed.ok) throw new Error(parsed.errors.join());
    await daily().replaceAll(parsed.data);
    expect(daily().months).toEqual(months);
    expect(daily().categories).toEqual(categories);
  });

  it('valida el archivo importado', async () => {
    await add();
    const { categories, months } = daily();
    const errorsOf = (edit: (f: any) => void) => {
      const f = JSON.parse(JSON.stringify(buildDailyExport({ categories, months })));
      edit(f);
      const r = parseDailyImport(JSON.stringify(f), '2026-11');
      return r.ok ? '' : r.errors.join(' ');
    };
    expect(errorsOf(() => {})).toBe('');
    expect(parseDailyImport('{', '2026-11').ok).toBe(false);
    expect(parseDailyImport('null', '2026-11').ok).toBe(false);
    expect(errorsOf((f) => (f.format = 'homefinance-export'))).toContain('no es una copia de Gastos diarios');
    expect(errorsOf((f) => (f.version = 99))).toContain('más nueva');
    expect(errorsOf((f) => (f.data.months[0].expenses[0].date = '2026-10-01'))).toContain('otro mes');
    expect(errorsOf((f) => (f.data.months[0].expenses[0].amount = -1))).toContain('amount');
    expect(errorsOf((f) => (f.data.months[0].expenses[0].categoryId = 'x'))).toContain('inexistente');
    expect(errorsOf((f) => f.data.months.push(f.data.months[0]))).toContain('repetidos');
    expect(errorsOf((f) => (f.data.months[0].month = '2027-01'))).toContain('futuro');
  });
});
