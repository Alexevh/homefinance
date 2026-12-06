import { describe, expect, it } from 'vitest';
import {
  budgetStatus,
  budgetsForMonth,
  categoryAverages,
  closingBalance,
  deriveFixedExpenses,
  dailyComparison,
  monthSummary,
  projectMonth,
  totalsByCategory,
} from './analytics';
import { addMonths, daysInMonth, formatDate, isValidISODate, monthRange } from './dates';
import { defaultCategories } from './defaults';
import { buildExport, mergeData, parseImport } from './importExport';
import { convertToPrimary, parseRate, quotePair } from './fx';
import { formatMoney, formatMoneyIn, parseAmount, setMoneyFormat } from './money';
import type { AppData, Budget, FixedExpense, Operation } from './types';
import { DEFAULT_SETTINGS, normalizeSettings } from './types';

let seq = 0;
function op(p: Partial<Operation> & Pick<Operation, 'amount' | 'date'>): Operation {
  seq++;
  return {
    id: `op${seq}`,
    type: 'expense',
    description: `Op ${seq}`,
    categoryId: 'exp-alimentos',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...p,
  };
}

describe('money', () => {
  it('parsea formato uruguayo y alternativo a centésimos', () => {
    expect(parseAmount('1.234,56')).toBe(123456);
    expect(parseAmount('1234,5')).toBe(123450);
    expect(parseAmount('1234.56')).toBe(123456);
    expect(parseAmount('100.000')).toBe(10000000);
    expect(parseAmount('$ 2.500')).toBe(250000);
    expect(parseAmount('0,1')).toBe(10);
    expect(parseAmount('12')).toBe(1200);
  });
  it('rechaza importes inválidos', () => {
    for (const s of ['', 'abc', '-5', '1,2,3', '1.2.3', '12,345', '1.23.456,00']) expect(parseAmount(s)).toBeNull();
  });
  it('evita errores de coma flotante', () => {
    expect((parseAmount('0,1')! + parseAmount('0,2')!)).toBe(30);
  });
  it('formatea en es-UY', () => {
    setMoneyFormat('es-UY', 'UYU');
    expect(formatMoney(123456).replace(/\s/g, ' ')).toBe('$ 1.234,56');
    expect(formatMoney(10000000).replace(/\s/g, ' ')).toBe('$ 100.000');
  });
});

describe('monedas', () => {
  it('cotiza siempre 1 moneda fuerte = X moneda débil', () => {
    expect(quotePair('UYU', 'USD')).toEqual(['USD', 'UYU']);
    expect(quotePair('USD', 'UYU')).toEqual(['USD', 'UYU']);
    expect(quotePair('UYU', 'ARS')).toEqual(['UYU', 'ARS']);
  });
  it('convierte a la moneda principal en centésimos enteros', () => {
    // $U 2.500 a 40 => US$ 62,50
    expect(convertToPrimary(250000, 'UYU', 'USD', 40)).toBe(6250);
    // redondeo: $U 1.000 a 40,25 => 24,8447... => US$ 24,84
    expect(convertToPrimary(100000, 'UYU', 'USD', 40.25)).toBe(2484);
    // principal en pesos: US$ 100 a 40,25 => $U 4.025
    expect(convertToPrimary(10000, 'USD', 'UYU', 40.25)).toBe(402500);
    expect(convertToPrimary(12345, 'USD', 'USD', 99)).toBe(12345);
    expect(() => convertToPrimary(100, 'UYU', 'USD', 0)).toThrow();
  });
  it('parsea tipos de cambio', () => {
    expect(parseRate('40,25')).toBe(40.25);
    expect(parseRate('40.25')).toBe(40.25);
    expect(parseRate('1.040,5')).toBe(1040.5);
    expect(parseRate('39,12345')).toBeNull();
    for (const s of ['', '0', 'abc', '-1', '1,2,3']) expect(parseRate(s)).toBeNull();
  });
  it('formatea importes en otra moneda', () => {
    expect(formatMoneyIn(6250, 'USD').replace(/\s/g, ' ')).toBe('US$ 62,50');
  });
  it('normaliza ajustes de versiones anteriores', () => {
    const s = normalizeSettings({ currency: 'UYU', locale: 'es-UY' });
    expect(s).toMatchObject({ currency: 'UYU', secondaryCurrency: 'USD', multiCurrency: true, lastRate: null });
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS).toMatchObject({ currency: 'USD', secondaryCurrency: 'UYU', multiCurrency: true });
  });
});

describe('dates', () => {
  it('maneja meses y años bisiestos', () => {
    expect(daysInMonth('2024-02')).toBe(29);
    expect(daysInMonth('2026-02')).toBe(28);
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(monthRange('2026-11', '2027-02')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
    expect(isValidISODate('2026-02-30')).toBe(false);
    expect(formatDate('2026-12-05')).toBe('05/12/2026');
  });
});

describe('resumen del mes', () => {
  const ops = [
    op({ type: 'income', amount: 10000000, date: '2026-12-01', categoryId: 'inc-sueldo' }),
    op({ amount: 2000000, date: '2026-12-02' }),
    op({ amount: 1500000, date: '2026-12-04' }),
    op({ amount: 999900, date: '2026-12-20' }), // fecha futura dentro del mes
    op({ amount: 1000000, date: '2026-11-03' }),
    op({ amount: 5000000, date: '2026-11-25' }),
  ];

  it('calcula disponible = ingresos − gastos sin contar dos veces', () => {
    const s = monthSummary(ops, [], '2026-12', '2026-12-05');
    expect(s.income).toBe(10000000);
    expect(s.expense).toBe(4499900);
    expect(s.available).toBe(10000000 - 4499900);
    expect(s.consumedRatio).toBeCloseTo(0.44999);
  });

  it('suma el saldo inicial a los fondos pero no a los ingresos', () => {
    const s = monthSummary(ops, [{ month: '2026-12', openingBalance: 500000 }], '2026-12', '2026-12-05');
    expect(s.income).toBe(10000000);
    expect(s.funds).toBe(10500000);
    expect(s.available).toBe(10500000 - 4499900);
  });

  it('compara con el mes anterior en los mismos días transcurridos', () => {
    const s = monthSummary(ops, [], '2026-12', '2026-12-05');
    expect(s.comparedDays).toBe(5);
    expect(s.previousExpenseComparable).toBe(1000000); // solo el gasto del 3/11
    expect(s.expenseDiff).toBe(3500000 - 1000000); // gastos hasta el día 5
  });

  it('compara meses cerrados completos', () => {
    const s = monthSummary(ops, [], '2026-12', '2027-01-10');
    expect(s.isPartial).toBe(false);
    expect(s.previousExpenseComparable).toBe(6000000);
  });

  it('acota la comparación al largo del mes anterior', () => {
    const s = monthSummary([], [], '2026-03', '2026-03-31');
    expect(s.comparedDays).toBe(28);
  });

  it('serie diaria acumulada corta en el día de hoy', () => {
    const rows = dailyComparison(ops, '2026-12', '2026-12-05');
    expect(rows).toHaveLength(31);
    expect(rows[1].current).toBe(2000000);
    expect(rows[4].current).toBe(3500000);
    expect(rows[5].current).toBeNull();
    expect(rows[29].previous).toBe(6000000);
    expect(rows[30].previous).toBeNull(); // noviembre tiene 30 días
  });

  it('sin gastos fijos definidos no proyecta', () => {
    const p = projectMonth(ops, '2026-12', '2026-12-05', 10000000, []);
    expect(p.status).toBe('nodata');
    expect(p.projected).toBeNull();
    expect(projectMonth(ops, '2026-11', '2026-12-05', 0, [])).toMatchObject({ status: 'closed', projected: 6000000 });
    expect(projectMonth(ops, '2027-01', '2026-12-05', 0, [])).toMatchObject({ status: 'future', projected: null });
  });

  it('proyecta gastado + gastos fijos aún no pagados este mes (con su último pago)', () => {
    const fx = (id: string, description: string, categoryId: string): FixedExpense => ({ id, description, categoryId, currency: 'USD', active: true, createdAt: '' });
    const fixedList = [
      fx('ute', 'UTE', 'exp-servicios'),
      fx('gc', 'Gastos comunes', 'exp-vivienda'),
      fx('antel', 'Antel', 'exp-servicios'),
      fx('nuevo', 'Colegio', 'exp-educacion'), // sin pagos: se lista pero estima 0
      { ...fx('pausa', 'Gimnasio', 'exp-otros'), active: false },
    ];
    const hist = [
      op({ amount: 12000, date: '2026-11-08', description: 'UTE noviembre', categoryId: 'exp-servicios' }),
      op({ amount: 15000, date: '2026-11-10', description: 'Gastos comunes', categoryId: 'exp-vivienda' }),
      op({ amount: 3000, date: '2026-11-12', description: 'Antel', categoryId: 'exp-servicios' }),
      op({ amount: 50000, date: '2026-11-20', description: 'Supermercado', categoryId: 'exp-alimentos' }),
      op({ amount: 3500, date: '2026-12-02', description: 'ANTEL', categoryId: 'exp-servicios' }),
      op({ amount: 20000, date: '2026-12-03', description: 'Compras', categoryId: 'exp-alimentos' }),
    ];
    const p = projectMonth(hist, '2026-12', '2026-12-05', 100000, fixedList);
    expect(p.status).toBe('live');
    expect(p.pending.map((x) => [x.fixed.description, x.estimate])).toEqual([['UTE', 12000], ['Gastos comunes', 15000], ['Colegio', 0]]);
    expect(p.pendingTotal).toBe(27000);
    expect(p.projected).toBe(3500 + 20000 + 27000);
    const withUte = [...hist, op({ amount: 13000, date: '2026-12-05', description: 'UTE diciembre', categoryId: 'exp-servicios' })];
    expect(projectMonth(withUte, '2026-12', '2026-12-05', 0, fixedList).pending.map((x) => x.fixed.description)).toEqual(['Gastos comunes', 'Colegio']);
    // por categoría
    const servicios = hist.filter((o) => o.categoryId === 'exp-servicios');
    expect(projectMonth(servicios, '2026-12', '2026-12-05', 0, fixedList.filter((f) => f.categoryId === 'exp-servicios'), { available: true }).projected).toBe(3500 + 12000);
  });

  it('arma la lista de gastos fijos desde movimientos marcados (compatibilidad)', () => {
    const marked = [
      op({ amount: 100, date: '2026-10-08', description: 'UTE octubre', categoryId: 'exp-servicios', recurring: true }),
      op({ amount: 120, date: '2026-11-08', description: 'UTE noviembre', categoryId: 'exp-servicios', recurring: true, reminderDay: 15 }),
      op({ amount: 900, date: '2026-11-01', description: 'Alquiler', categoryId: 'exp-vivienda', recurring: true, currency: 'UYU', originalAmount: 3510000, rate: 39 }),
      op({ amount: 50, date: '2026-11-03', description: 'Super', categoryId: 'exp-alimentos' }),
    ];
    const list = deriveFixedExpenses(marked, 'USD');
    expect(list.map((f) => [f.description, f.categoryId, f.currency, f.reminderDay])).toEqual([
      ['UTE noviembre', 'exp-servicios', 'USD', 15],
      ['Alquiler', 'exp-vivienda', 'UYU', undefined],
    ]);
  });

  it('saldo de cierre', () => {
    expect(closingBalance(ops, [{ month: '2026-11', openingBalance: 7000000 }], '2026-11')).toBe(1000000);
  });

  it('totales por categoría con porcentaje y categorías eliminadas', () => {
    const cats = defaultCategories().map((c) => (c.id === 'exp-transporte' ? { ...c, archived: true } : c));
    const t = totalsByCategory(
      [op({ amount: 300, date: '2026-12-01' }), op({ amount: 100, date: '2026-12-01', categoryId: 'exp-transporte' })],
      cats,
      'expense',
    );
    expect(t[0]).toMatchObject({ categoryId: 'exp-alimentos', amount: 300, ratio: 0.75 });
    expect(t[1]).toMatchObject({ name: 'Transporte', archived: true });
  });
});

describe('presupuestos', () => {
  const budgets: Budget[] = [
    { id: '2026-10:a', month: '2026-10', categoryId: 'a', amount: 100 },
    { id: '2026-12:a', month: '2026-12', categoryId: 'a', amount: 0 },
  ];
  it('hereda del último mes definido', () => {
    expect(budgetsForMonth(budgets, '2026-11').byCategory.get('a')).toBe(100);
    expect(budgetsForMonth(budgets, '2026-11').sourceMonth).toBe('2026-10');
    expect(budgetsForMonth(budgets, '2026-12').byCategory.has('a')).toBe(false);
    expect(budgetsForMonth(budgets, '2026-09').sourceMonth).toBeNull();
  });
  it('estado del presupuesto', () => {
    expect(budgetStatus(50, 100)).toBe('ok');
    expect(budgetStatus(80, 100)).toBe('warning');
    expect(budgetStatus(100, 100)).toBe('reached');
    expect(budgetStatus(101, 100)).toBe('over');
  });
  it('promedios de meses anteriores desde el primer registro', () => {
    const ops = [op({ amount: 3000, date: '2026-10-05' }), op({ amount: 1000, date: '2026-11-05' }), op({ amount: 99999, date: '2026-12-01' })];
    const avg = categoryAverages(ops, '2026-12', 3);
    expect(avg.months).toBe(2);
    expect(avg.byCategory.get('exp-alimentos')).toBe(2000);
  });
});

describe('importación / exportación', () => {
  const base: AppData = {
    categories: defaultCategories(),
    operations: [op({ amount: 1000, date: '2026-12-01' })],
    budgets: [{ id: '2026-12:exp-alimentos', month: '2026-12', categoryId: 'exp-alimentos', amount: 2500000 }],
    monthBalances: [{ month: '2026-12', openingBalance: 100 }],
    savingsAccounts: [{ id: 'acc1', bank: 'BROU', currency: 'USD', archived: false, createdAt: '2026-01-01T00:00:00Z' }],
    savingsSnapshots: [{ id: '2026-12:acc1', accountId: 'acc1', month: '2026-12', amount: 500000 }],
    fixedExpenses: [{ id: 'f1', description: 'UTE', categoryId: 'exp-servicios', currency: 'USD', reminderDay: 15, active: true, createdAt: '2026-01-01T00:00:00Z' }],
    settings: DEFAULT_SETTINGS,
  };

  it('ida y vuelta sin pérdida', () => {
    const res = parseImport(JSON.stringify(buildExport(base)));
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data).toEqual(base);
  });

  it('conserva operaciones en otra moneda y acepta exportaciones antiguas', () => {
    const fxOp = { ...op({ amount: 6250, date: '2026-12-03' }), currency: 'UYU', originalAmount: 250000, rate: 40 };
    const res = parseImport(JSON.stringify(buildExport({ ...base, operations: [fxOp] })));
    expect(res.ok && res.data.operations[0]).toEqual(fxOp);
    const old = buildExport(base) as { data: { settings: object } };
    old.data.settings = { currency: 'UYU', locale: 'es-UY' };
    const r2 = parseImport(JSON.stringify(old));
    expect(r2.ok && r2.data.settings).toMatchObject({ currency: 'UYU', secondaryCurrency: 'USD', multiCurrency: true });
    const incomplete = { ...fxOp, rate: undefined };
    expect(parseImport(JSON.stringify(buildExport({ ...base, operations: [incomplete] }))).ok).toBe(false);
  });

  it('rechaza archivos inválidos', () => {
    expect(parseImport('no json').ok).toBe(false);
    expect(parseImport('{"foo":1}').ok).toBe(false);
    const bad = buildExport({ ...base, operations: [{ ...base.operations[0], amount: 10.5 }] });
    expect(parseImport(JSON.stringify(bad)).ok).toBe(false);
    const orphan = buildExport({ ...base, operations: [{ ...base.operations[0], categoryId: 'nope' }] });
    expect(parseImport(JSON.stringify(orphan)).ok).toBe(false);
  });

  it('combinar no duplica (por id ni por contenido)', () => {
    const again = mergeData(base, base);
    expect(again.stats.operationsAdded).toBe(0);
    expect(again.data.operations).toHaveLength(1);
    const sameContent = { ...base, operations: [{ ...base.operations[0], id: 'other' }, op({ amount: 5, date: '2026-12-02' })] };
    const m = mergeData(base, sameContent);
    expect(m.stats.operationsAdded).toBe(1);
    expect(m.stats.operationsSkipped).toBe(1);
  });
});
