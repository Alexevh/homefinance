import { describe, expect, it } from 'vitest';
import { changePrimaryCurrency, detectMislabeled, repairMislabeled } from './currencyChange';
import { defaultCategories } from './defaults';
import type { AppData, Operation } from './types';
import { DEFAULT_SETTINGS } from './types';

const base = (ops: Operation[], settings: Partial<AppData['settings']> = {}): AppData => ({
  categories: defaultCategories(),
  operations: ops,
  budgets: [{ id: '2026-12:exp-alimentos', month: '2026-12', categoryId: 'exp-alimentos', amount: 400000 }],
  monthBalances: [{ month: '2026-12', openingBalance: -80000 }],
  savingsAccounts: [],
  savingsSnapshots: [],
  fixedExpenses: [],
  settings: { ...DEFAULT_SETTINGS, ...settings },
});
const op = (id: string, p: Partial<Operation>): Operation => ({
  id, type: 'expense', description: id, amount: 0, categoryId: 'exp-alimentos', date: '2026-12-01',
  createdAt: `2026-12-01T00:00:0${id.length}Z`, updatedAt: '', ...p,
});

describe('cambio de moneda principal', () => {
  // Principal UYU: un gasto en pesos y otro registrado en dólares (US$ 100 a 40 => $U 4.000).
  const uyu = base(
    [
      op('pesos', { amount: 250000 }),
      op('dolares', { amount: 400000, currency: 'USD', originalAmount: 10000, rate: 40 }),
    ],
    { currency: 'UYU', secondaryCurrency: 'USD', lastRate: 40 },
  );

  it('convierte todo a USD y recupera los importes originales en dólares', () => {
    const usd = changePrimaryCurrency(uyu, 'USD', 40);
    expect(usd.settings).toMatchObject({ currency: 'USD', secondaryCurrency: 'UYU', lastRate: 40 });
    const [pesos, dolares] = usd.operations;
    expect(pesos).toMatchObject({ amount: 6250, currency: 'UYU', originalAmount: 250000, rate: 40 });
    expect(dolares.amount).toBe(10000);
    expect(usd.budgets[0].amount).toBe(10000);
    expect(usd.monthBalances[0].openingBalance).toBe(-2000);
  });

  it('ida y vuelta sin pérdida', () => {
    const back = changePrimaryCurrency(changePrimaryCurrency(uyu, 'USD', 40), 'UYU', 40);
    expect(back.operations.map((o) => o.amount)).toEqual([250000, 400000]);
    expect(back.budgets[0].amount).toBe(400000);
  });

  it('usa la cotización histórica de cada operación al volver', () => {
    const usd = changePrimaryCurrency(uyu, 'USD', 40);
    // Al volver a pesos con otra cotización, el gasto en pesos recupera su original exacto.
    const back = changePrimaryCurrency(usd, 'UYU', 42);
    expect(back.operations[0].amount).toBe(250000);
  });
});

describe('reparación de importes mal etiquetados', () => {
  // Estado roto: se cambió la principal a USD sin convertir. Todo sigue en pesos.
  const broken = base(
    [
      op('pesos', { amount: 250000 }),
      op('dolares', { amount: 400000, currency: 'USD', originalAmount: 10000, rate: 40 }),
      op('nuevo-en-usd', { amount: 5000, createdAt: '2026-12-09T00:00:00Z' }),
    ],
    { currency: 'USD', secondaryCurrency: 'UYU', lastRate: 40 },
  );

  it('detecta el problema y sugiere qué operaciones están en pesos', () => {
    const r = detectMislabeled(broken)!;
    expect(r.realCurrency).toBe('UYU');
    expect(r.mislabeled.map((o) => o.id)).toEqual(['dolares']);
    expect([...r.likelyOld].sort()).toEqual(['nuevo-en-usd', 'pesos']);
    expect(r.suggestedRate).toBe(40);
  });

  it('repara y deja los datos coherentes', () => {
    const r = detectMislabeled(broken)!;
    // el usuario desmarca la que ya había cargado en dólares
    const fixed = repairMislabeled(broken, r, new Set(['pesos']), 40, true);
    expect(fixed.operations.map((o) => o.amount)).toEqual([6250, 10000, 5000]);
    expect(fixed.budgets[0].amount).toBe(10000);
    expect(detectMislabeled(fixed)).toBeNull();
  });

  it('no detecta nada en datos coherentes', () => {
    expect(detectMislabeled(changePrimaryCurrency(base([op('a', { amount: 100 })], { currency: 'UYU', secondaryCurrency: 'USD' }), 'USD', 40))).toBeNull();
  });
});
