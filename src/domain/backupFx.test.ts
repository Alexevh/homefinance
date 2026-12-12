import { describe, expect, it } from 'vitest';
import { afterBackup, afterChange, EMPTY_BACKUP_META, isBackupDue, snooze } from './backup';
import { monthlyFxCost, rateHistory, rateStats } from './fxHistory';
import type { Operation } from './types';

describe('recordatorio de respaldo', () => {
  const t0 = new Date('2026-12-01T10:00:00Z');
  const days = (n: number) => new Date(t0.getTime() + n * 86400000);

  it('avisa cuando hay cambios sin respaldar desde hace el intervalo', () => {
    const m = afterChange(EMPTY_BACKUP_META, t0);
    expect(isBackupDue(m, 14, days(13), true)).toBe(false);
    expect(isBackupDue(m, 14, days(14), true)).toBe(true);
    // un cambio posterior no reinicia la cuenta
    expect(afterChange(m, days(10)).pendingSince).toBe(m.pendingSince);
  });

  it('no avisa sin cambios, sin datos o desactivado', () => {
    expect(isBackupDue(EMPTY_BACKUP_META, 14, days(100), true)).toBe(false);
    const m = afterChange(EMPTY_BACKUP_META, t0);
    expect(isBackupDue(m, 14, days(30), false)).toBe(false);
    expect(isBackupDue(m, 0, days(30), true)).toBe(false);
  });

  it('exportar limpia lo pendiente y posponer silencia un día', () => {
    const m = afterChange(EMPTY_BACKUP_META, t0);
    const b = afterBackup(days(20));
    expect(b).toMatchObject({ pendingSince: null, lastBackupAt: days(20).toISOString() });
    expect(isBackupDue(b, 14, days(60), true)).toBe(false);
    const s = snooze(m, days(15));
    expect(isBackupDue(s, 14, days(15.5), true)).toBe(false);
    expect(isBackupDue(s, 14, days(16.1), true)).toBe(true);
  });
});

describe('historial de tipo de cambio', () => {
  const op = (p: Partial<Operation>): Operation => ({
    id: Math.random().toString(), type: 'expense', description: 'x', amount: 0, categoryId: 'c', date: '2026-11-01',
    createdAt: '', updatedAt: '', ...p,
  });
  const ops = [
    op({ date: '2026-11-03', currency: 'UYU', originalAmount: 400000, amount: 10000, rate: 40 }),
    op({ date: '2026-11-03', currency: 'UYU', originalAmount: 210000, amount: 5000, rate: 42 }),
    op({ date: '2026-12-02', currency: 'UYU', originalAmount: 390000, amount: 10000, rate: 39 }),
    op({ date: '2026-12-04', type: 'income', currency: 'UYU', originalAmount: 100000, amount: 2500, rate: 40 }),
    op({ date: '2026-12-05', amount: 999 }), // en USD, sin cotización
  ];

  it('promedia por día y ordena cronológicamente', () => {
    const h = rateHistory(ops, 'USD', 'UYU');
    expect(h.map((p) => [p.date, p.rate])).toEqual([['2026-11-03', 41], ['2026-12-02', 39], ['2026-12-04', 40]]);
    expect(rateHistory(ops, 'USD', 'UYU', '2026-12-01').length).toBe(2);
  });

  it('estadísticas del período', () => {
    const s = rateStats(rateHistory(ops, 'USD', 'UYU'))!;
    expect(s).toMatchObject({ last: 40, min: 39, max: 41, lastDate: '2026-12-04' });
    expect(s.change).toBeCloseTo((40 - 41) / 41);
    expect(rateStats([])).toBeNull();
  });

  it('costo mensual en dólares de los gastos en pesos, con cotización ponderada', () => {
    const m = monthlyFxCost(ops, 'USD', 'UYU');
    expect(m[0]).toMatchObject({ month: '2026-12', original: 390000, converted: 10000, avgRate: 39, count: 1 });
    // noviembre: $U 6.100 por US$ 150 => 40,6667
    expect(m[1]).toMatchObject({ month: '2026-11', original: 610000, converted: 15000, avgRate: 40.6667 });
  });

  it('incluye gastos en dólares con tipo de cambio y separa el efecto del TC', () => {
    const bills = [
      // Antel: $U 2.500 debitados de la cuenta en dólares
      op({ date: '2026-10-10', amount: 6250, currency: 'USD', originalAmount: 6250, rate: 40 }),
      op({ date: '2026-11-10', amount: 5000, currency: 'USD', originalAmount: 5000, rate: 50 }),
    ];
    const m = monthlyFxCost(bills, 'USD', 'UYU');
    expect(m[0]).toMatchObject({ month: '2026-11', original: 250000, converted: 5000, avgRate: 50, prevMonth: '2026-10' });
    // Mismo gasto en pesos: todo el ahorro (US$ 12,50) es por el tipo de cambio.
    expect(m[0].spendEffect).toBe(0);
    expect(m[0].fxEffect).toBe(-1250);
    expect(m[1].prevMonth).toBeUndefined();
  });
});
