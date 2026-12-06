import { describe, expect, it } from 'vitest';
import {
  buildCategorySuggester,
  csvToRows,
  findDate,
  guessCsvMapping,
  isCardPayment,
  installmentsUsePurchaseDates,
  isLikelyDuplicate,
  latestDate,
  looksTabular,
  negativesAreExpenses,
  parseCsv,
  parseStatementText,
  suggestAmountPick,
  typeFor,
} from './bankImport';
import { defaultCategories } from './defaults';
import type { Operation } from './types';

const today = '2026-12-06';

describe('texto pegado de un PDF', () => {
  const card = `ESTADO DE CUENTA - TARJETA VISA
Fecha     Descripción                         Importe $      Importe U$S
03/11/26  TIENDA INGLESA PUNTA CARRETAS        2.350,00
05/11/26  NETFLIX.COM                                         15,99
08/11/26  ANCAP EST 123                        1.800,50
10/11/26  SU PAGO GRACIAS                     -12.000,00
12/11    AMAZON MKTPLACE U$S 45,20
Saldo anterior 10.000,00`;

  it('extrae fecha, descripción, importe, signo y moneda', () => {
    const { rows, ignored } = parseStatementText(card, { today });
    expect(rows).toHaveLength(5);
    expect(ignored).toBe(3);
    expect(rows[0]).toMatchObject({ date: '2026-11-03', description: 'TIENDA INGLESA PUNTA CARRETAS', amount: 235000, sign: 1, currency: null });
    expect(rows[2]).toMatchObject({ description: 'ANCAP EST 123', amount: 180050 });
    expect(rows[3]).toMatchObject({ description: 'SU PAGO GRACIAS', sign: -1 });
    expect(rows[4]).toMatchObject({ date: '2026-11-12', description: 'AMAZON MKTPLACE', amount: 4520, currency: 'USD' });
    expect(negativesAreExpenses(rows)).toBe(false);
    expect(typeFor(rows[0], false)).toBe('expense');
    expect(typeFor(rows[3], false)).toBe('income');
  });

  it('en estados de cuenta con saldo usa el primer importe (o el último si se elige)', () => {
    const t = '05/12/2026 COMPRA POS DISCO 1.250,50 45.300,20';
    expect(parseStatementText(t, { today }).rows[0]).toMatchObject({ amount: 125050, amountsInLine: 2 });
    expect(parseStatementText(t, { today, amountPick: 'last' }).rows[0].amount).toBe(4530020);
  });

  it('acepta formato con punto decimal y meses en letras', () => {
    expect(parseStatementText('2026-12-01 Coffee shop -1,234.56', { today }).rows[0]).toMatchObject({ amount: 123456, sign: -1 });
    expect(parseStatementText('05 DIC 2026 FARMASHOP 890,00', { today }).rows[0]).toMatchObject({ date: '2026-12-05', description: 'FARMASHOP' });
    expect(parseStatementText('5-nov SUPERMERCADO 100,00-', { today }).rows[0]).toMatchObject({ date: '2026-11-05', sign: -1 });
  });

  it('fechas sin año en el futuro son del año anterior', () => {
    expect(findDate('15/12 algo', '2027-01-10')?.date).toBe('2026-12-15');
    expect(findDate('15/12 algo', '2026-12-20')?.date).toBe('2026-12-15');
  });
});

describe('CSV', () => {
  it('detecta separador, encabezado y columnas débito/crédito', () => {
    const csv = 'Fecha;Concepto;Débito;Crédito;Saldo\n05/12/2026;COMPRA DISCO;1.250,50;;45.000,00\n06/12/2026;SUELDO;;95.000,00;140.000,00';
    const t = parseCsv(csv, today);
    expect(t.delimiter).toBe(';');
    expect(t.hasHeader).toBe(true);
    const map = guessCsvMapping(t, today);
    expect(map).toMatchObject({ date: 0, description: 1, amount: -1, debit: 2, credit: 3 });
    const { rows } = csvToRows(t, map, today);
    expect(rows.map((r) => [r.description, r.amount, r.sign])).toEqual([['COMPRA DISCO', 125050, -1], ['SUELDO', 9500000, 1]]);
  });

  it('comillas, coma como separador e importes con signo', () => {
    const csv = 'Date,Description,Amount,Currency\n2026-12-05,"Coffee, shop",-4.50,USD\n2026-12-06,Refund,10.00,USD';
    const t = parseCsv(csv, today);
    const map = guessCsvMapping(t, today);
    expect(map).toMatchObject({ date: 0, description: 1, amount: 2, currency: 3 });
    const { rows } = csvToRows(t, map, today);
    expect(rows[0]).toMatchObject({ description: 'Coffee, shop', amount: 450, sign: -1, currency: 'USD' });
  });

  it('sin encabezado adivina columnas por contenido', () => {
    const t = parseCsv('03/12/2026;PANADERIA LA ESPIGA;350,00\n04/12/2026;FARMACIA;1.200,00', today);
    expect(t.hasHeader).toBe(false);
    expect(guessCsvMapping(t, today)).toMatchObject({ date: 0, description: 1, amount: 2 });
  });
});

describe('tabla pegada desde la web de la tarjeta', () => {
  const pasted = [
    'Tarjeta\tNombre\tTipo\tFecha\tMoneda\tImporte\tNo. de cuota',
    '**** 1234\tMERPAGO*COMERCIO\tPlan Pagos\t04/12/26\tPesos\t632,68\t10/10',
    '**** 1234\tRECIBO DE PAGO\t\t05/12/26\tPesos\t-16.199,44\t',
    '**** 1234\tRECIBO DE PAGO\t\t05/12/26\tDólares\t-93,18\t',
    '**** 1234\tPatreon* Membership\tComun\t05/12/26\tDólares\t1,04\t',
    '**** 1234\tCosto de tarjeta\t\t03/01/27\tPesos\t1.733,30\t2/3',
  ].join('\n');

  it('se detecta como tabla y se mapean las columnas', () => {
    expect(looksTabular(pasted)).toBe(true);
    expect(looksTabular('05/12/2026 COMPRA 100,00\n06/12/2026 OTRA 50,00')).toBe(false);
    const table = parseCsv(pasted, today);
    expect(table.delimiter).toBe('\t');
    const map = guessCsvMapping(table, today);
    expect(map).toMatchObject({ description: 1, date: 3, currency: 4, amount: 5, installment: 6 });
    const { rows } = csvToRows(table, map, today);
    expect(rows.map((r) => [r.description, r.date, r.currency, r.amount, r.sign])).toEqual([
      ['MERPAGO*COMERCIO (cuota 10/10)', '2026-12-04', 'UYU', 63268, 1],
      ['RECIBO DE PAGO', '2026-12-05', 'UYU', 1619944, -1],
      ['RECIBO DE PAGO', '2026-12-05', 'USD', 9318, -1],
      ['Patreon* Membership', '2026-12-05', 'USD', 104, 1],
      ['Costo de tarjeta (cuota 2/3)', '2027-01-03', 'UYU', 173330, 1],
    ]);
    expect(negativesAreExpenses(rows)).toBe(false);
  });

  it('reconoce los pagos de la tarjeta', () => {
    expect(isCardPayment('RECIBO DE PAGO')).toBe(true);
    expect(isCardPayment('SU PAGO GRACIAS')).toBe(true);
    expect(isCardPayment('MERPAGO*COMERCIO')).toBe(false);
  });
});

describe('sugerencias y duplicados', () => {
  const op = (p: Partial<Operation>): Operation => ({
    id: Math.random().toString(), type: 'expense', description: 'x', amount: 100, categoryId: 'exp-otros', date: '2026-11-01',
    createdAt: '', updatedAt: '', ...p,
  });
  const history = [
    op({ description: 'Tienda Inglesa', categoryId: 'exp-alimentos' }),
    op({ description: 'ANCAP', categoryId: 'exp-transporte' }),
    op({ description: 'Sueldo', type: 'income', categoryId: 'inc-sueldo' }),
  ];

  it('sugiere categoría según descripciones anteriores', () => {
    const suggest = buildCategorySuggester(history, defaultCategories());
    expect(suggest('TIENDA INGLESA PUNTA CARRETAS', 'expense')).toEqual({ categoryId: 'exp-alimentos', matched: true });
    expect(suggest('ANCAP EST 123', 'expense').categoryId).toBe('exp-transporte');
    expect(suggest('ALGO NUEVO', 'expense')).toEqual({ categoryId: 'exp-otros', matched: false });
    expect(suggest('ALGO', 'income').categoryId).toBe('inc-otros');
  });

  it('detecta duplicados por fecha, importe, moneda y descripción', () => {
    const existing = [
      op({ date: '2026-12-05', amount: 125050, description: 'Compra Disco' }),
      op({ date: '2026-12-05', amount: 3000, currency: 'UYU', originalAmount: 120000, rate: 40, description: 'Farmacia' }),
    ];
    expect(isLikelyDuplicate(existing, { date: '2026-12-05', amount: 125050, currency: 'USD', description: 'COMPRA DISCO POS' }, 'USD')).toBe(true);
    expect(isLikelyDuplicate(existing, { date: '2026-12-05', amount: 120000, currency: 'UYU', description: 'FARMACIA' }, 'USD')).toBe(true);
    expect(isLikelyDuplicate(existing, { date: '2026-12-06', amount: 125050, currency: 'USD', description: 'COMPRA DISCO' }, 'USD')).toBe(false);
    expect(isLikelyDuplicate(existing, { date: '2026-12-05', amount: 125050, currency: 'USD', description: 'OTRA COSA' }, 'USD')).toBe(false);
  });
});

describe('texto copiado del PDF de la tarjeta (fechas con espacios, cuotas, pesos y dólares)', () => {
  const pdf = `11 26 PAGOS -27.334,61 -158,51
 17 08 26 1234 TIENDA TECNO 4/ 6 16,00
 05 11 26 1234 PATREON* MEMBERSHIP 1,00 1,00
 19 11 26 1234 GOOGLE *YOUTUBEPREMI 10,99 10,99
 26 02 26 1234 MERPAGO*COMERCIO 10/10 902,88
 07 03 26 1234 MERPAGO*OTRO 9/10 2706,33
 16 11 26 1234 ASOCIACION ESPA-OLA 190,00
 03 12 26 1234 CARGO ANUAL (IVA INC) 1/ 3 1733,30`;
  const t = '2026-12-06';

  it('detecta el formato de tarjeta y lee todas las líneas', () => {
    expect(suggestAmountPick(pdf, t)).toBe('card');
    const { rows, ignored } = parseStatementText(pdf, { today: t, amountPick: 'card' });
    expect(ignored).toBe(1); // la línea de PAGOS no tiene fecha completa
    expect(rows.map((r) => [r.date, r.description, r.amount, r.currency])).toEqual([
      ['2026-08-17', 'TIENDA TECNO (cuota 4/6)', 1600, null],
      ['2026-11-05', 'PATREON* MEMBERSHIP', 100, 'USD'],
      ['2026-11-19', 'GOOGLE *YOUTUBEPREMI', 1099, 'USD'],
      ['2026-02-26', 'MERPAGO*COMERCIO (cuota 10/10)', 90288, null],
      ['2026-03-07', 'MERPAGO*OTRO (cuota 9/10)', 270633, null],
      ['2026-11-16', 'ASOCIACION ESPA-OLA', 19000, null],
      ['2026-12-03', 'CARGO ANUAL (IVA INC) (cuota 1/3)', 173330, null],
    ]);
    expect(rows[0].installment).toBe('4/6');
  });

  it('las cuotas tienen la fecha de la compra original: se sugiere usar la del resumen', () => {
    const { rows } = parseStatementText(pdf, { today: t, amountPick: 'card' });
    expect(installmentsUsePurchaseDates(rows)).toBe(true);
    expect(latestDate(rows)).toBe('2026-12-03');
  });

  it('las cuotas no se confunden con fechas', () => {
    expect(findDate(' 26 02 26 1234 MERPAGO*COMERCIO 10/10 902,88', t)?.date).toBe('2026-02-26');
    expect(findDate('MERPAGO*COMERCIO 10/10 902,88', t)).toBeNull();
  });
});
