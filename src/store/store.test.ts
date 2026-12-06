import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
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
    db.close();
  });
});
