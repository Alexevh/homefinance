import { describe, expect, it } from 'vitest';
import { monthSummary } from './analytics';
import { defaultCategories } from './defaults';
import { buildExport, EXPORT_VERSION, mergeData, overlapRatio, parseImport } from './importExport';
import type { AppData, Operation } from './types';
import { DEFAULT_SETTINGS } from './types';

const op = (id: string, p: Partial<Operation>): Operation => ({
  id, type: 'expense', description: id, amount: 1000, categoryId: 'exp-otros', date: '2026-10-28',
  createdAt: '2026-12-06T03:44:13.362Z', updatedAt: '2026-12-06T03:44:13.362Z', ...p,
});
const data = (ops: Operation[]): AppData => ({
  categories: defaultCategories(), operations: ops, budgets: [], monthBalances: [], savingsAccounts: [], savingsSnapshots: [], settings: DEFAULT_SETTINGS,
});

describe('importar una copia en otra instancia', () => {
  const sueldo = op('sueldo', { type: 'income', amount: 500000, date: '2026-12-01', categoryId: 'inc-otros' });
  // Archivo exportado: compras de octubre que se pagan en diciembre
  const exported = data([sueldo, op('tata', { amount: 12653, chargeDate: '2026-12-06' }), op('disco', { amount: 6305, chargeDate: '2026-12-06' })]);
  // Otra instancia: las mismas operaciones, pero sin fecha de pago (importadas con una versión anterior)
  const stale = data([sueldo, op('tata', { amount: 12653 }), op('disco', { amount: 6305 })]);

  it('combinar actualiza las operaciones existentes con la versión del archivo', () => {
    expect(monthSummary(stale.operations, [], '2026-12', '2026-12-10').available).toBe(500000);
    const { data: merged, stats } = mergeData(stale, exported);
    expect(stats).toMatchObject({ operationsAdded: 0, operationsUpdated: 2 });
    expect(merged.operations).toHaveLength(3);
    expect(monthSummary(merged.operations, [], '2026-12', '2026-12-10').available).toBe(500000 - 12653 - 6305);
  });

  it('si la versión local es más nueva, se conserva', () => {
    const newerLocal = data([op('tata', { amount: 999, updatedAt: '2026-12-07T00:00:00Z' })]);
    const { data: merged, stats } = mergeData(newerLocal, exported);
    expect(merged.operations.find((o) => o.id === 'tata')?.amount).toBe(999);
    expect(stats.operationsUpdated).toBe(0);
  });

  it('detecta que el archivo es una copia de los mismos datos', () => {
    expect(overlapRatio(stale, exported)).toBe(1);
    expect(overlapRatio(data([op('otra', {})]), exported)).toBe(0);
  });

  it('acepta archivos de la versión anterior y rechaza los de una versión más nueva', () => {
    const v1 = { ...buildExport(exported), version: 1 };
    expect(parseImport(JSON.stringify(v1)).ok).toBe(true);
    const future = { ...buildExport(exported), version: EXPORT_VERSION + 1 };
    const res = parseImport(JSON.stringify(future));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errors[0]).toMatch(/versión más nueva/);
  });

  it('la exportación conserva la fecha de pago', () => {
    const res = parseImport(JSON.stringify(buildExport(exported)));
    expect(res.ok && res.data.operations.filter((o) => o.chargeDate).length).toBe(2);
  });
});
