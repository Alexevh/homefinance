import { describe, expect, it } from 'vitest';
import { accountStatus, savingsTotal, valueAt } from './savings';
import type { SavingsAccount, SavingsSnapshot } from './types';

const acc = (id: string, currency: string): SavingsAccount => ({ id, bank: id, currency, archived: false, createdAt: '' });
const snap = (accountId: string, month: string, amount: number): SavingsSnapshot => ({ id: `${month}:${accountId}`, accountId, month, amount });

const snaps = [
  snap('brou', '2026-10', 100000),
  snap('brou', '2026-11', 150000),
  snap('brou', '2026-12', 120000),
  snap('itau', '2026-10', 4000000),
  snap('itau', '2026-12', 4000000), // noviembre sin registrar: compara con octubre
  snap('nuevo', '2026-12', 5000),
];

describe('ahorros', () => {
  it('toma el último saldo registrado', () => {
    expect(valueAt(snaps, 'itau', '2026-11')).toEqual({ amount: 4000000, month: '2026-10' });
    expect(valueAt(snaps, 'brou', '2026-09')).toBeNull();
  });

  it('tendencia contra el mes anterior: baja, igual, sin dato previo', () => {
    expect(accountStatus(acc('brou', 'USD'), snaps, '2026-12')).toMatchObject({ trend: 'down', diff: -30000, updatedThisMonth: true });
    expect(accountStatus(acc('brou', 'USD'), snaps, '2026-11')).toMatchObject({ trend: 'up', diff: 50000 });
    expect(accountStatus(acc('itau', 'UYU'), snaps, '2026-12')).toMatchObject({ trend: 'flat', diff: 0 });
    expect(accountStatus(acc('nuevo', 'USD'), snaps, '2026-12')).toMatchObject({ trend: null, previous: null });
  });

  it('sin registrar en el mes no muestra tendencia (arrastra el último saldo)', () => {
    const s = accountStatus(acc('brou', 'USD'), snaps, '2027-01');
    expect(s).toMatchObject({ updatedThisMonth: false, trend: null, current: { amount: 120000, month: '2026-12' } });
  });

  it('total en moneda principal con la misma cotización para ambos meses', () => {
    const st = [acc('brou', 'USD'), acc('itau', 'UYU'), acc('nuevo', 'USD')].map((a) => accountStatus(a, snaps, '2026-12'));
    const t = savingsTotal(st, 'USD', 'UYU', 40);
    // 1.200 + 40.000/40 + 50 = 2.250 ; anterior: 1.500 + 1.000 = 2.500
    expect(t).toMatchObject({ total: 225000, previousTotal: 250000, trend: 'down', excluded: [] });
    expect(savingsTotal(st, 'USD', 'UYU', null).excluded).toEqual(['UYU']);
  });
});
