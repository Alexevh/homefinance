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
