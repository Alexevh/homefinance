import 'fake-indexeddb/auto';
import { afterAll, describe, expect, it } from 'vitest';
import { db, loadAll } from '../db/database';
import { useFinanceStore } from './useFinanceStore';

describe('persistencia (IndexedDB)', () => {
  it('siembra categorías, guarda y recarga operaciones, archiva categorías usadas', async () => {
    const s = useFinanceStore.getState();
    await s.init();
    expect(useFinanceStore.getState().status).toBe('ready');
    expect(useFinanceStore.getState().categories.length).toBeGreaterThan(10);

    const op = await s.saveOperation({ type: 'expense', description: 'Súper', amount: 123456, categoryId: 'exp-alimentos', date: '2026-12-05' });
    await s.setOpeningBalance('2026-12', 50000);
    const fx = await s.saveOperation({ type: 'expense', description: 'Feria', amount: 6250, categoryId: 'exp-alimentos', date: '2026-12-05', fx: { currency: 'UYU', originalAmount: 250000, rate: 40 } });
    expect(useFinanceStore.getState().settings.lastRate).toBe(40);
    await s.setMonthBudgets('2026-12', [{ categoryId: 'exp-alimentos', amount: 2500000 }]);
    expect(await s.deleteCategory('exp-alimentos')).toBe('archived');
    expect(await s.deleteCategory('exp-vestimenta')).toBe('deleted');

    // Simula reabrir el navegador: se lee todo desde IndexedDB.
    const reloaded = await loadAll();
    expect(reloaded.operations).toHaveLength(2);
    expect(reloaded.operations).toEqual(expect.arrayContaining([op, fx]));
    expect(reloaded.settings).toMatchObject({ currency: 'USD', multiCurrency: true, lastRate: 40 });
    expect(reloaded.monthBalances).toEqual([{ month: '2026-12', openingBalance: 50000 }]);
    expect(reloaded.budgets[0].amount).toBe(2500000);
    expect(reloaded.categories.find((c) => c.id === 'exp-alimentos')?.archived).toBe(true);
    expect(reloaded.categories.find((c) => c.id === 'exp-vestimenta')).toBeUndefined();

    await s.resetAll();
    expect((await loadAll()).operations).toHaveLength(0);
  });

  it('incluye Impuestos en las categorías precargadas', async () => {
    const cats = (await loadAll()).categories;
    expect(cats.find((c) => c.id === 'exp-impuestos')).toMatchObject({ name: 'Impuestos', type: 'expense', archived: false });
  });

  it('agrega Impuestos una sola vez a instalaciones existentes', async () => {
    // Simula una instalación anterior: sin la categoría y sin marca de versión.
    await db.categories.delete('exp-impuestos');
    await db.meta.clear();
    expect((await loadAll()).categories.some((c) => c.id === 'exp-impuestos')).toBe(true);

    // Si el usuario la borra, no vuelve a aparecer.
    await db.categories.delete('exp-impuestos');
    expect((await loadAll()).categories.some((c) => c.id === 'exp-impuestos')).toBe(false);

    // No duplica si el usuario ya tenía una categoría con ese nombre.
    await db.meta.clear();
    await db.categories.put({ id: 'mia', name: 'impuestos', color: '#000000', type: 'expense', archived: false, createdAt: '' });
    const cats = (await loadAll()).categories;
    expect(cats.filter((c) => c.name.toLowerCase() === 'impuestos')).toHaveLength(1);
  });
});

afterAll(() => db.close());

describe('ahorros (persistencia)', () => {
  it('guarda cuentas y saldos mensuales, y archiva cuentas con historial', async () => {
    const s = useFinanceStore.getState();
    const acc = await s.saveSavingsAccount({ bank: 'BROU', currency: 'USD', initial: { month: '2026-11', amount: 100000 } });
    await s.setSavingsSnapshots('2026-12', [{ accountId: acc.id, amount: 150000 }]);
    let reloaded = await loadAll();
    expect(reloaded.savingsAccounts.map((a) => a.bank)).toEqual(['BROU']);
    expect(reloaded.savingsSnapshots.map((x) => [x.month, x.amount]).sort()).toEqual([['2026-11', 100000], ['2026-12', 150000]]);

    // borrar el registro de un mes
    await s.setSavingsSnapshots('2026-12', [{ accountId: acc.id, amount: null }]);
    reloaded = await loadAll();
    expect(reloaded.savingsSnapshots).toHaveLength(1);

    expect(await s.deleteSavingsAccount(acc.id)).toBe('archived');
    const empty = await s.saveSavingsAccount({ bank: 'Itaú', currency: 'UYU' });
    expect(await s.deleteSavingsAccount(empty.id)).toBe('deleted');
    reloaded = await loadAll();
    expect(reloaded.savingsAccounts).toHaveLength(1);
    expect(reloaded.savingsAccounts[0].archived).toBe(true);
  });
});

describe('fecha de pago (persistencia)', () => {
  it('asigna y quita la fecha de pago a varios movimientos', async () => {
    const s = useFinanceStore.getState();
    const a = await s.saveOperation({ type: 'expense', description: 'Compra 1', amount: 100, categoryId: 'exp-otros', date: '2026-11-10' });
    const b = await s.saveOperation({ type: 'expense', description: 'Compra 2', amount: 200, categoryId: 'exp-otros', date: '2026-11-12', chargeDate: '2026-12-05' });
    expect(b.chargeDate).toBe('2026-12-05');
    await s.setChargeDate([a.id, b.id], '2026-12-06');
    let ops = (await loadAll()).operations.filter((o) => o.id === a.id || o.id === b.id);
    expect(ops.map((o) => o.chargeDate)).toEqual(['2026-12-06', '2026-12-06']);
    expect(ops.map((o) => o.date).sort()).toEqual(['2026-11-10', '2026-11-12']);
    await s.setChargeDate([a.id], null);
    ops = (await loadAll()).operations.filter((o) => o.id === a.id);
    expect(ops[0].chargeDate).toBeUndefined();
  });
});

describe('gastos fijos (persistencia)', () => {
  it('ABM, alta automática desde la casilla y baja sin perder los pagos', async () => {
    const s = useFinanceStore.getState();
    const before = useFinanceStore.getState().fixedExpenses.length;
    // la casilla "Gasto fijo" crea el gasto fijo con su recordatorio
    const pay = await s.saveOperation({ type: 'expense', description: 'OSE', amount: 2500, categoryId: 'exp-servicios', date: '2026-12-04', recurring: true, reminderDay: 20 });
    let list = useFinanceStore.getState().fixedExpenses;
    expect(list).toHaveLength(before + 1);
    const ose = list.find((f) => f.description === 'OSE')!;
    expect(ose).toMatchObject({ categoryId: 'exp-servicios', reminderDay: 20, active: true });
    // un segundo pago no lo duplica
    await s.saveOperation({ type: 'expense', description: 'OSE enero', amount: 2600, categoryId: 'exp-servicios', date: '2027-01-04', recurring: true, reminderDay: 20 });
    expect(useFinanceStore.getState().fixedExpenses).toHaveLength(before + 1);
    // edición y pausa
    await s.saveFixedExpense({ ...ose, reminderDay: 18, active: false });
    expect((await loadAll()).fixedExpenses.find((f) => f.id === ose.id)).toMatchObject({ reminderDay: 18, active: false });
    // baja: el gasto fijo se elimina y sus pagos quedan como gastos normales
    await s.deleteFixedExpense(ose.id);
    const reloaded = await loadAll();
    expect(reloaded.fixedExpenses.find((f) => f.id === ose.id)).toBeUndefined();
    const op = reloaded.operations.find((o) => o.id === pay.id)!;
    expect(op.amount).toBe(2500);
    expect(op.recurring).toBeUndefined();
    list = reloaded.fixedExpenses;
    expect(list).toHaveLength(before);
  });
});

describe('compatibilidad: datos de la versión anterior', () => {
  it('al abrir, arma una sola vez la lista de gastos fijos desde los movimientos marcados', async () => {
    // Simula la base de la versión anterior: movimientos marcados como fijos, sin lista de gastos fijos.
    await db.fixedExpenses.clear();
    const meta = await db.meta.get('meta');
    await db.meta.put({ ...meta!, fixedMigrated: false });
    const base = { type: 'expense' as const, amount: 100, createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z' };
    await db.operations.bulkPut([
      { ...base, id: 'old-ute-1', description: 'UTE noviembre', categoryId: 'exp-servicios', date: '2026-11-08', recurring: true, reminderDay: 15 },
      { ...base, id: 'old-ute-2', description: 'UTE octubre', categoryId: 'exp-servicios', date: '2026-10-08', recurring: true },
      { ...base, id: 'old-alq', description: 'Alquiler', categoryId: 'exp-vivienda', date: '2026-11-01', recurring: true },
    ]);
    const before = (await db.operations.toArray()).find((o) => o.id === 'old-ute-1');
    let data = await loadAll();
    const names = data.fixedExpenses.map((f) => f.description).sort();
    expect(names).toContain('Alquiler');
    expect(data.fixedExpenses.filter((f) => f.categoryId === 'exp-servicios' && /^UTE/.test(f.description))).toHaveLength(1);
    expect(data.fixedExpenses.find((f) => /^UTE/.test(f.description))?.reminderDay).toBe(15);
    // los movimientos no se modifican
    expect(data.operations.find((o) => o.id === 'old-ute-1')).toEqual(before);
    // no se vuelve a generar (p. ej. si el usuario elimina uno)
    await db.fixedExpenses.clear();
    data = await loadAll();
    expect(data.fixedExpenses).toHaveLength(0);
  });
});

describe('gastos a pagar (persistencia)', () => {
  it('registra un gasto a pagar y lo marca como pagado', async () => {
    const s = useFinanceStore.getState();
    const bill = await s.saveOperation({ type: 'expense', description: 'Contribución', amount: 41000, categoryId: 'exp-impuestos', date: '2026-12-02', unpaid: true, dueDate: '2026-12-28' });
    expect(bill).toMatchObject({ unpaid: true, dueDate: '2026-12-28' });
    await s.markPaid(bill.id, '2026-12-20');
    const saved = (await loadAll()).operations.find((o) => o.id === bill.id)!;
    expect(saved.unpaid).toBeUndefined();
    expect(saved).toMatchObject({ chargeDate: '2026-12-20', dueDate: '2026-12-28', date: '2026-12-02', amount: 41000 });
  });
});

describe('marcar pagado con otro importe', () => {
  it('actualiza el importe (y lo convierte si está en la moneda secundaria)', async () => {
    const s = useFinanceStore.getState();
    const usd = await s.saveOperation({ type: 'expense', description: 'Patente', amount: 30000, categoryId: 'exp-impuestos', date: '2026-12-01', unpaid: true, dueDate: '2026-12-20' });
    await s.markPaid(usd.id, '2026-12-10', 31500);
    let saved = (await loadAll()).operations.find((o) => o.id === usd.id)!;
    expect(saved).toMatchObject({ amount: 31500, chargeDate: '2026-12-10' });
    expect(saved.unpaid).toBeUndefined();
    const uyu = await s.saveOperation({
      type: 'expense', description: 'OSE', amount: 5000, categoryId: 'exp-servicios', date: '2026-12-01', unpaid: true, dueDate: '2026-12-20',
      fx: { currency: 'UYU', originalAmount: 200000, rate: 40 },
    });
    await s.markPaid(uyu.id, '2026-12-12', 220000);
    saved = (await loadAll()).operations.find((o) => o.id === uyu.id)!;
    expect(saved).toMatchObject({ originalAmount: 220000, amount: 5500, currency: 'UYU', rate: 40 });
  });
});

describe('tipo de cambio en la moneda principal', () => {
  it('guarda la cotización de un gasto en la principal pagado desde la secundaria', async () => {
    const s = useFinanceStore.getState();
    const op = await s.saveOperation({
      type: 'expense', description: 'Seguro', amount: 10000, categoryId: 'exp-servicios', date: '2026-12-05',
      fx: { currency: 'USD', originalAmount: 10000, rate: 40.5 },
    });
    const saved = (await loadAll()).operations.find((o) => o.id === op.id)!;
    expect(saved).toMatchObject({ amount: 10000, currency: 'USD', originalAmount: 10000, rate: 40.5 });
    expect(useFinanceStore.getState().settings.lastRate).toBe(40.5);
  });

  it('al marcar pagado usa la cotización del día del pago', async () => {
    const s = useFinanceStore.getState();
    const usd = await s.saveOperation({ type: 'expense', description: 'Colegio', amount: 50000, categoryId: 'exp-servicios', date: '2026-12-01', unpaid: true, dueDate: '2026-12-10' });
    await s.markPaid(usd.id, '2026-12-09', undefined, 41.2);
    let saved = (await loadAll()).operations.find((o) => o.id === usd.id)!;
    expect(saved).toMatchObject({ amount: 50000, currency: 'USD', originalAmount: 50000, rate: 41.2 });
    const uyu = await s.saveOperation({
      type: 'expense', description: 'UTE', amount: 5000, categoryId: 'exp-servicios', date: '2026-12-01', unpaid: true, dueDate: '2026-12-20',
      fx: { currency: 'UYU', originalAmount: 200000, rate: 40 },
    });
    await s.markPaid(uyu.id, '2026-12-12', undefined, 50);
    saved = (await loadAll()).operations.find((o) => o.id === uyu.id)!;
    expect(saved).toMatchObject({ originalAmount: 200000, amount: 4000, currency: 'UYU', rate: 50 });
  });
});
