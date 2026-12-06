import { describe, expect, it } from 'vitest';
import { daysUntil, hasPaymentReminders, paymentReminders } from './analytics';
import type { Operation } from './types';

const op = (id: string, p: Partial<Operation>): Operation => ({
  id, type: 'expense', description: id, amount: 1000, categoryId: 'exp-servicios', date: '2026-11-05', createdAt: '', updatedAt: '', ...p,
});

describe('recordatorios de pago', () => {
  const ops = [
    op('UTE', { date: '2026-11-08', recurring: true, reminderDay: 15, amount: 12000 }),
    op('Gastos comunes', { categoryId: 'exp-vivienda', date: '2026-11-03', recurring: true, reminderDay: 5, amount: 15000 }),
    op('Antel', { date: '2026-11-09', recurring: true, reminderDay: 9 }),
    op('Alquiler', { categoryId: 'exp-vivienda', date: '2026-11-01', recurring: true, reminderDay: 31 }),
    op('Netflix', { date: '2026-11-20', recurring: true }), // fijo sin recordatorio
    op('Antel dic', { date: '2026-12-02', description: 'ANTEL' }), // ya pagado este mes
  ];

  it('lista los fijos con recordatorio aún no pagados, con estado y orden por fecha límite', () => {
    const r = paymentReminders(ops, '2026-12', '2026-12-06');
    expect(r.map((x) => [x.op.description, x.dueDate, x.daysLeft, x.status])).toEqual([
      ['Gastos comunes', '2026-12-05', -1, 'overdue'],
      ['UTE', '2026-12-15', 9, 'upcoming'],
      ['Alquiler', '2026-12-31', 25, 'upcoming'],
    ]);
    expect(paymentReminders(ops, '2026-12', '2026-12-13').find((x) => x.op.description === 'UTE')?.status).toBe('soon');
  });

  it('el día límite se ajusta al largo del mes', () => {
    const feb = [op('Alquiler', { date: '2027-01-02', recurring: true, reminderDay: 31 })];
    expect(paymentReminders(feb, '2027-02', '2027-02-01')[0].dueDate).toBe('2027-02-28');
  });

  it('al registrar el pago desaparece', () => {
    const paid = [...ops, op('UTE dic', { description: 'UTE diciembre', date: '2026-12-10', amount: 13000 })];
    expect(paymentReminders(paid, '2026-12', '2026-12-06').map((x) => x.op.description)).not.toContain('UTE');
  });

  it('utilidades', () => {
    expect(daysUntil('2026-12-30', '2027-01-02')).toBe(3);
    expect(hasPaymentReminders(ops)).toBe(true);
    expect(hasPaymentReminders([op('x', { recurring: true })])).toBe(false);
  });
});
