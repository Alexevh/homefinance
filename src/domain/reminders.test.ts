import { describe, expect, it } from 'vitest';
import { daysUntil, hasPaymentReminders, monthSummary, opDate, paymentReminders, unpaidInMonth } from './analytics';
import type { FixedExpense, Operation } from './types';

const op = (id: string, p: Partial<Operation>): Operation => ({
  id, type: 'expense', description: id, amount: 1000, categoryId: 'exp-servicios', date: '2026-11-05', createdAt: '', updatedAt: '', ...p,
});
const fx = (description: string, categoryId: string, reminderDay?: number, active = true): FixedExpense => ({
  id: description, description, categoryId, currency: 'USD', reminderDay, active, createdAt: '',
});

describe('recordatorios de pago', () => {
  const fixed = [
    fx('UTE', 'exp-servicios', 15),
    fx('Gastos comunes', 'exp-vivienda', 5),
    fx('Antel', 'exp-servicios', 9),
    fx('Alquiler', 'exp-vivienda', 31),
    fx('Netflix', 'exp-servicios'), // sin recordatorio
    fx('Gimnasio', 'exp-otros', 3, false), // pausado
  ];
  const ops = [
    op('u', { description: 'UTE', date: '2026-11-08', amount: 12000 }),
    op('g', { description: 'Gastos comunes', categoryId: 'exp-vivienda', date: '2026-11-03', amount: 15000 }),
    op('a', { description: 'ANTEL', date: '2026-12-02' }), // ya pagado este mes
  ];

  it('lista los fijos con recordatorio aún no pagados, con estado y orden por fecha límite', () => {
    const r = paymentReminders(ops, fixed, '2026-12', '2026-12-06');
    expect(r.map((x) => [x.description, x.dueDate, x.daysLeft, x.status, x.amount])).toEqual([
      ['Gastos comunes', '2026-12-05', -1, 'overdue', 15000],
      ['UTE', '2026-12-15', 9, 'upcoming', 12000],
      ['Alquiler', '2026-12-31', 25, 'upcoming', 0],
    ]);
    expect(paymentReminders(ops, fixed, '2026-12', '2026-12-13').find((x) => x.description === 'UTE')?.status).toBe('soon');
  });

  it('el día límite se ajusta al largo del mes', () => {
    expect(paymentReminders([], [fx('Alquiler', 'exp-vivienda', 31)], '2027-02', '2027-02-01')[0].dueDate).toBe('2027-02-28');
  });

  it('al registrar el pago desaparece', () => {
    const paid = [...ops, op('u2', { description: 'UTE diciembre', date: '2026-12-10', amount: 13000 })];
    expect(paymentReminders(paid, fixed, '2026-12', '2026-12-06').map((x) => x.description)).not.toContain('UTE');
  });

  it('utilidades', () => {
    expect(daysUntil('2026-12-30', '2027-01-02')).toBe(3);
    expect(hasPaymentReminders(fixed)).toBe(true);
    expect(hasPaymentReminders([fx('x', 'exp-otros')])).toBe(false);
    expect(hasPaymentReminders([fx('x', 'exp-otros', 5, false)])).toBe(false);
  });
});

describe('gastos a pagar con vencimiento', () => {
  const imm = op('imm', { description: 'Contribución inmobiliaria', categoryId: 'exp-impuestos', date: '2026-12-02', amount: 41000, unpaid: true, dueDate: '2026-12-28' });
  const vieja = op('vieja', { description: 'Patente', categoryId: 'exp-impuestos', date: '2026-10-20', amount: 30000, unpaid: true, dueDate: '2026-11-25' });
  const enero = op('enero', { description: 'Colegio matrícula', categoryId: 'exp-educacion', date: '2026-12-01', amount: 50000, unpaid: true, dueDate: '2027-01-15' });

  it('aparecen en pagos pendientes con su vencimiento (y los vencidos de meses anteriores)', () => {
    const r = paymentReminders([imm, vieja, enero], [], '2026-12', '2026-12-06');
    expect(r.map((x) => [x.kind, x.description, x.dueDate, x.status, x.amount])).toEqual([
      ['bill', 'Patente', '2026-11-25', 'overdue', 30000],
      ['bill', 'Contribución inmobiliaria', '2026-12-28', 'upcoming', 41000],
    ]);
    expect(paymentReminders([imm, vieja, enero], [], '2027-01', '2026-12-06').map((x) => x.description)).toEqual(['Colegio matrícula']);
    expect(hasPaymentReminders([], [imm])).toBe(true);
  });

  it('se contabilizan en el mes del vencimiento mientras no se pagan', () => {
    expect(opDate(imm)).toBe('2026-12-28');
    expect(opDate(enero)).toBe('2027-01-15');
    expect(unpaidInMonth([imm, enero], '2026-12')).toBe(41000);
    expect(monthSummary([imm, enero], [], '2026-12', '2026-12-06').expense).toBe(41000);
    // pagado: se contabiliza en la fecha de pago
    const pagado = { ...imm, unpaid: undefined, chargeDate: '2027-01-03' };
    expect(opDate(pagado)).toBe('2027-01-03');
  });

  it('un gasto a pagar que corresponde a un gasto fijo no se duplica', () => {
    const fijo = fx('UTE', 'exp-servicios', 15);
    const factura = op('ute-dic', { description: 'UTE diciembre', date: '2026-12-03', amount: 12500, unpaid: true, dueDate: '2026-12-15' });
    const r = paymentReminders([factura], [fijo], '2026-12', '2026-12-06');
    expect(r.map((x) => [x.kind, x.description])).toEqual([['bill', 'UTE diciembre']]);
  });
});
