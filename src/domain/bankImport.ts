/**
 * Importación de movimientos desde texto pegado (p. ej. copiado de un PDF del banco o la tarjeta)
 * o desde un CSV. Todo se procesa en el navegador.
 *
 * El resultado son filas "crudas" que el usuario revisa antes de importar.
 */
import type { Category, Cents, ISODate, Operation, OperationType } from './types';

export interface ParsedRow {
  /** Número de línea/fila de origen (1 = primera). */
  line: number;
  raw: string;
  date: ISODate;
  description: string;
  /** Importe en valor absoluto, en centésimos. */
  amount: Cents;
  /** Signo con el que figuraba (-1 si era negativo, con "-" final o entre paréntesis). */
  sign: 1 | -1;
  /** Moneda detectada en la línea (null si no se indicaba). */
  currency: string | null;
  /** Cantidad de importes encontrados en la línea (para avisar de columnas de saldo, etc.). */
  amountsInLine: number;
  /** Cuota ("4/6") si el movimiento es una compra en cuotas. */
  installment: string | null;
}

export interface ParseOutput {
  rows: ParsedRow[];
  /** Líneas no vacías que no parecían movimientos (sin fecha o sin importe). */
  ignored: number;
}

export interface TextParseOptions {
  /** Hoy, para inferir el año de fechas sin año. */
  today: ISODate;
  /**
   * Qué importe usar si la línea tiene varios:
   * - 'first': el primero (en cuentas bancarias el último suele ser el saldo).
   * - 'last': el último.
   * - 'card': resumen de tarjeta con columnas de pesos y dólares; si hay dos importes la compra es en
   *   dólares (original + dólares) y se usa el último; si hay uno, va en la moneda por defecto.
   */
  amountPick?: 'first' | 'last' | 'card';
}

/* ------------------------------------------------------------------ */
/* Fechas                                                             */
/* ------------------------------------------------------------------ */

const MONTHS: Record<string, number> = {
  ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, set: 9, sep: 9, oct: 10, nov: 11, dic: 12,
};

const pad = (n: number) => String(n).padStart(2, '0');

function validDate(y: number, m: number, d: number): ISODate | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getMonth() !== m - 1) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Para fechas sin año: el año actual, o el anterior si la fecha quedaría en el futuro. */
function inferYear(m: number, d: number, today: ISODate): number {
  const y = Number(today.slice(0, 4));
  return `${y}-${pad(m)}-${pad(d)}` > today ? y - 1 : y;
}

const fullYear = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));

const DATE_PATTERNS: { re: RegExp; build: (m: RegExpExecArray, today: ISODate) => ISODate | null }[] = [
  // 2026-12-05
  { re: /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/, build: (m) => validDate(Number(m[1]), Number(m[2]), Number(m[3])) },
  // 05/12/2026, 05-12-26, 05.12.2026
  { re: /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/, build: (m) => validDate(fullYear(m[3]), Number(m[2]), Number(m[1])) },
  // 05 dic 2026, 5-DIC-26, 05 diciembre
  {
    re: /\b(\d{1,2})[\s/.-]+(ene|feb|mar|abr|may|jun|jul|ago|set|sep|oct|nov|dic)[a-záéíóú]*\.?(?:[\s/.-]+(\d{4}|\d{2}))?\b/i,
    build: (m, today) => {
      const mo = MONTHS[m[2].toLowerCase()];
      const d = Number(m[1]);
      return validDate(m[3] ? fullYear(m[3]) : inferYear(mo, d, today), mo, d);
    },
  },
  // 17 08 26 (separada por espacios, como al copiar algunos PDF): solo al principio de la línea,
  // para no confundirla con importes o códigos.
  { re: /^\s*(\d{1,2}) +(\d{1,2}) +(\d{4}|\d{2})(?=\s|$)/, build: (m) => validDate(fullYear(m[3]), Number(m[2]), Number(m[1])) },
  // 05/12 (sin año): solo al principio de la línea, para no confundirla con cuotas ("10/10").
  { re: /^\s*(\d{1,2})\/(\d{1,2})\b(?![/.-]\d)/, build: (m, today) => {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    return mo >= 1 && mo <= 12 ? validDate(inferYear(mo, d, today), mo, d) : null;
  } },
];

/** Busca la primera fecha de la línea. Devuelve la fecha y el tramo de texto que ocupa. */
export function findDate(text: string, today: ISODate): { date: ISODate; start: number; end: number } | null {
  let best: { date: ISODate; start: number; end: number } | null = null;
  for (const { re, build } of DATE_PATTERNS) {
    const m = re.exec(text);
    if (!m) continue;
    const date = build(m, today);
    // Los patrones anclados incluyen espacios iniciales: el inicio real es el primer dígito.
    const start = m.index + (m[0].length - m[0].trimStart().length);
    if (date && (!best || start < best.start)) best = { date, start, end: m.index + m[0].length };
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* Importes                                                           */
/* ------------------------------------------------------------------ */

interface AmountMatch {
  cents: Cents;
  sign: 1 | -1;
  start: number;
  end: number;
}

// Formato uruguayo: 1.234,56 · 234,56 · -1.234,56 · 1.234,56- · (1.234,56)
const UY_AMOUNT = /(\(?)(-\s?)?(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})(?!\d)(-?)(\)?)/g;
// Formato con punto decimal: 1,234.56 · 1234.56
const US_AMOUNT = /(\(?)(-\s?)?(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})(?!\d)(-?)(\)?)/g;

function matchAmounts(text: string, re: RegExp, thousands: string): AmountMatch[] {
  const out: AmountMatch[] = [];
  re.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    // Evita tomar partes de números más largos (p. ej. "12345,678").
    const before = text[m.index - 1];
    if (before && /[\d.,]/.test(before)) continue;
    const int = Number(m[3].split(thousands).join(''));
    const cents = int * 100 + Number(m[4]);
    const negative = !!m[2] || m[5] === '-' || (m[1] === '(' && m[6] === ')');
    if (Number.isSafeInteger(cents) && cents > 0) out.push({ cents, sign: negative ? -1 : 1, start: m.index, end: m.index + m[0].length });
  }
  return out;
}

/** Detecta si un texto usa coma decimal (uruguayo) o punto decimal. */
export function detectNumberFormat(text: string): 'uy' | 'us' {
  const uy = (text.match(/\d,\d{2}(?!\d)/g) ?? []).length;
  const us = (text.match(/\d\.\d{2}(?!\d)/g) ?? []).length;
  return us > uy ? 'us' : 'uy';
}

export function findAmounts(text: string, format: 'uy' | 'us' = 'uy'): AmountMatch[] {
  return format === 'uy' ? matchAmounts(text, UY_AMOUNT, '.') : matchAmounts(text, US_AMOUNT, ',');
}

/** Parsea un importe suelto (celda de CSV), en cualquiera de los dos formatos. Devuelve centésimos con signo. */
export function parseSignedAmount(cell: string, format: 'uy' | 'us'): number | null {
  const s = cell.trim();
  if (!s) return null;
  const a = findAmounts(s, format)[0];
  if (a) return a.cents * a.sign;
  // Enteros sin decimales: "1.250" (uy) o "1250"
  const m = /^(\(?)(-)?\s*\$?\s*(\d{1,3}(?:[.,]\d{3})+|\d+)(-?)(\)?)$/.exec(s.replace(/\s/g, ''));
  if (!m) return null;
  const cents = Number(m[3].replace(/[.,]/g, '')) * 100;
  const neg = !!m[2] || m[4] === '-' || (m[1] === '(' && m[5] === ')');
  return neg ? -cents : cents;
}

/* ------------------------------------------------------------------ */
/* Moneda                                                             */
/* ------------------------------------------------------------------ */

export function detectCurrency(text: string): string | null {
  if (/U\$S|US\$|U\$D|\bUSD\b|\bD[OÓ]LAR(ES)?\b|\bDLS\b/i.test(text)) return 'USD';
  if (/\$U\b|\$\s?UY|\bUYU\b|\bPESOS?\b|\bUY\$/i.test(text)) return 'UYU';
  if (/\bEUR\b|€/i.test(text)) return 'EUR';
  if (/\bR\$|\bBRL\b/i.test(text)) return 'BRL';
  if (/\bARS\b/i.test(text)) return 'ARS';
  return null;
}

function cleanDescription(s: string): string {
  return s
    .replace(/U\$S|US\$|U\$D|\$U|UYU|USD/gi, ' ')
    .replace(/[|;\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–:*·.]+|[\s\-–:*·.$]+$/g, '')
    .trim();
}

/* ------------------------------------------------------------------ */
/* Texto pegado                                                       */
/* ------------------------------------------------------------------ */

const INSTALLMENT_RE = /\s(\d{1,2}) ?\/ ?(\d{1,2})\s*$/;

/**
 * ¿El texto parece un resumen de tarjeta con columnas de pesos y dólares?
 * Señal: líneas con dos importes iguales (importe original y en dólares de una compra en dólares).
 */
export function suggestAmountPick(text: string, today: ISODate): 'first' | 'card' {
  const { rows } = parseStatementText(text, { today, amountPick: 'first' });
  const lines = text.split(/\r?\n/);
  const format = detectNumberFormat(text);
  let twoAmounts = 0;
  let equalPairs = 0;
  for (const r of rows) {
    if (r.amountsInLine !== 2) continue;
    twoAmounts++;
    const line = lines[r.line - 1];
    const d = findDate(line, today);
    const am = findAmounts(line.slice(d ? d.end : 0), format);
    if (am.length === 2 && am[0].cents === am[1].cents) equalPairs++;
  }
  return twoAmounts > 0 && equalPairs / twoAmounts >= 0.5 ? 'card' : 'first';
}

/**
 * ¿Las fechas de las cuotas son las de la compra original? (p. ej. cuota 4/6 de una compra de agosto
 * en el resumen de diciembre). En ese caso conviene registrarlas en la fecha del resumen.
 */
export function installmentsUsePurchaseDates(rows: ParsedRow[]): boolean {
  const latest = rows.reduce((m, r) => (r.date > m ? r.date : m), '');
  if (!latest) return false;
  const [y, m] = latest.split('-').map(Number);
  const limit = `${m <= 2 ? y - 1 : y}-${String(((m - 3 + 12) % 12) + 1).padStart(2, '0')}-01`;
  // alguna cuota posterior a la primera con fecha de hace 2 meses o más
  return rows.some((r) => r.installment && Number(r.installment.split('/')[0]) > 1 && r.date < limit);
}

export function latestDate(rows: ParsedRow[]): ISODate | null {
  return rows.reduce<ISODate | null>((m, r) => (!m || r.date > m ? r.date : m), null);
}

/**
 * Lee movimientos de texto pegado: cada línea con una fecha y al menos un importe con decimales
 * se considera un movimiento. La descripción es el texto entre la fecha y el importe.
 */
export function parseStatementText(text: string, opts: TextParseOptions): ParseOutput {
  const format = detectNumberFormat(text);
  const rows: ParsedRow[] = [];
  let ignored = 0;
  const lines = text.split(/\r?\n/);
  lines.forEach((rawLine, i) => {
    const line = rawLine.replace(/ /g, ' ');
    if (!line.trim()) return;
    const d = findDate(line, opts.today);
    if (!d) {
      ignored++;
      return;
    }
    // Importes después de la fecha (los anteriores suelen ser números de cupón o tarjeta).
    const rest = line.slice(d.end);
    const amounts = findAmounts(rest, format);
    if (amounts.length === 0) {
      ignored++;
      return;
    }
    const pick = opts.amountPick ?? 'first';
    const a = pick === 'first' ? amounts[0] : amounts[amounts.length - 1];
    let description = rest.slice(0, amounts[0].start);
    // Cuota al final de la descripción: "10/10", "4/ 6"
    let installment: string | null = null;
    const inst = INSTALLMENT_RE.exec(description);
    if (inst && Number(inst[1]) >= 1 && Number(inst[1]) <= Number(inst[2])) {
      installment = `${Number(inst[1])}/${Number(inst[2])}`;
      description = description.slice(0, inst.index);
    }
    // Últimos 4 dígitos de la tarjeta al principio ("5014 MACROTEC")
    description = cleanDescription(description.replace(/^\s*(\*{2,}\s*)?\d{4}\s+/, ''));
    if (!description) description = cleanDescription(line.slice(0, d.start)) || cleanDescription(rest.slice(amounts[amounts.length - 1].end));
    description = description || 'Movimiento importado';
    rows.push({
      line: i + 1,
      raw: line.trim(),
      date: d.date,
      description: installment ? `${description} (cuota ${installment})` : description,
      amount: a.cents,
      sign: a.sign,
      // Resumen de tarjeta: dos importes = compra en dólares (original + dólares).
      currency: detectCurrency(line) ?? (pick === 'card' && amounts.length >= 2 ? 'USD' : null),
      amountsInLine: amounts.length,
      installment,
    });
  });
  return { rows, ignored };
}

/* ------------------------------------------------------------------ */
/* CSV                                                                */
/* ------------------------------------------------------------------ */

export interface CsvTable {
  delimiter: string;
  headers: string[];
  rows: string[][];
  hasHeader: boolean;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

/** Lee un CSV detectando el separador (; , tab) y si la primera fila es encabezado. */
export function parseCsv(text: string, today: ISODate): CsvTable {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  const sample = lines.slice(0, 10);
  const candidates = [';', ',', '\t', '|'];
  const score = (d: string) => {
    const counts = sample.map((l) => splitCsvLine(l, d).length);
    const min = Math.min(...counts);
    return min > 1 && counts.every((c) => c === counts[0]) ? counts[0] * 10 : min;
  };
  const delimiter = candidates.reduce((best, d) => (score(d) > score(best) ? d : best), ';');
  const all = lines.map((l) => splitCsvLine(l, delimiter));
  const first = all[0] ?? [];
  const hasHeader = first.length > 0 && !first.some((c) => findDate(c, today)) && first.some((c) => /[a-zá-ú]{3,}/i.test(c));
  const width = Math.max(0, ...all.map((r) => r.length));
  const headers = hasHeader ? first.map((h, i) => h || `Columna ${i + 1}`) : Array.from({ length: width }, (_, i) => `Columna ${i + 1}`);
  return { delimiter, headers, rows: hasHeader ? all.slice(1) : all, hasHeader };
}

export interface CsvMapping {
  date: number;
  description: number;
  /** Columna de cuotas (p. ej. "5/6"), opcional: se agrega a la descripción. */
  installment: number;
  /** Columna de importe con signo, o -1 si se usan débito/crédito. */
  amount: number;
  debit: number;
  credit: number;
  currency: number;
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Adivina qué columna es cada dato, por el nombre del encabezado y por el contenido. */
export function guessCsvMapping(table: CsvTable, today: ISODate): CsvMapping {
  const h = table.headers.map(norm);
  const find = (re: RegExp) => h.findIndex((x) => re.test(x));
  let date = find(/fecha|date|dia/);
  let description = find(/descrip|concepto|detalle|movimiento|comercio|referencia|establecimiento|glosa|nombre/);
  const installment = find(/cuota/);
  let amount = find(/importe|monto|amount|valor|total/);
  const debit = find(/debito|debe|cargo|egreso|retiro/);
  const credit = find(/credito|haber|abono|ingreso|deposito/);
  const currency = find(/moneda|currency|divisa/);
  const sample = table.rows.slice(0, 20);
  const format = detectNumberFormat(sample.map((r) => r.join(' ')).join('\n'));
  if (date < 0) date = table.headers.findIndex((_, i) => sample.filter((r) => r[i] && findDate(r[i], today)).length > sample.length / 2);
  if (amount < 0 && !(debit >= 0 && credit >= 0)) {
    amount = table.headers.findIndex((_, i) => i !== date && sample.filter((r) => r[i] && parseSignedAmount(r[i], format) != null).length > sample.length / 2);
  }
  if (description < 0) {
    // la columna con más texto
    let bestLen = -1;
    table.headers.forEach((_, i) => {
      if (i === date || i === amount) return;
      const len = sample.reduce((s, r) => s + ((r[i] ?? '').replace(/[\d.,\-/\s$]/g, '').length), 0);
      if (len > bestLen) {
        bestLen = len;
        description = i;
      }
    });
  }
  return { date, description, installment, amount: debit >= 0 && credit >= 0 && amount < 0 ? -1 : amount, debit, credit, currency };
}

export function csvToRows(table: CsvTable, map: CsvMapping, today: ISODate): ParseOutput {
  const format = detectNumberFormat(table.rows.slice(0, 50).map((r) => r.join(' ')).join('\n'));
  const rows: ParsedRow[] = [];
  let ignored = 0;
  table.rows.forEach((r, i) => {
    const d = map.date >= 0 ? findDate(r[map.date] ?? '', today) : null;
    let signed: number | null = null;
    if (map.amount >= 0) signed = parseSignedAmount(r[map.amount] ?? '', format);
    else if (map.debit >= 0 || map.credit >= 0) {
      const deb = map.debit >= 0 ? parseSignedAmount(r[map.debit] ?? '', format) : null;
      const cre = map.credit >= 0 ? parseSignedAmount(r[map.credit] ?? '', format) : null;
      if (deb != null || cre != null) signed = (cre ? Math.abs(cre) : 0) - (deb ? Math.abs(deb) : 0);
    }
    if (!d || signed == null || signed === 0) {
      ignored++;
      return;
    }
    const raw = r.join(table.delimiter === '\t' ? ' · ' : ` ${table.delimiter} `);
    const curCell = map.currency >= 0 ? r[map.currency] ?? '' : '';
    const inst = map.installment >= 0 ? (r[map.installment] ?? '').trim() : '';
    const baseDesc = cleanDescription(map.description >= 0 ? r[map.description] ?? '' : '') || 'Movimiento importado';
    rows.push({
      line: i + (table.hasHeader ? 2 : 1),
      raw,
      date: d.date,
      description: inst ? `${baseDesc} (cuota ${inst})` : baseDesc,
      amount: Math.abs(signed),
      sign: signed < 0 ? -1 : 1,
      currency: detectCurrency(curCell) ?? (/^[A-Z]{3}$/.test(curCell.trim()) ? curCell.trim() : null) ?? detectCurrency(raw),
      amountsInLine: 1,
      installment: inst ? inst.replace(/\s/g, '') : null,
    });
  });
  return { rows, ignored };
}

/**
 * ¿El texto pegado es una tabla (columnas separadas por tabulaciones o ";")?
 * Pasa al copiar estados de cuenta desde la web o algunos PDF.
 */
export function looksTabular(text: string): boolean {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return false;
  for (const d of ['\t', ';']) {
    const counts = lines.map((l) => l.split(d).length);
    const withCols = counts.filter((c) => c >= 3).length;
    if (withCols / lines.length >= 0.6) return true;
  }
  return false;
}

/** Pago de la tarjeta (no es un ingreso: se desmarca por defecto al importar). */
export function isCardPayment(description: string): boolean {
  return /recibo de pago|su pago|pago recibido|pago (de )?(la )?tarjeta|pago gracias|pago minimo|pago total/i.test(
    description.normalize('NFD').replace(/[\u0300-\u036f]/g, ''),
  );
}

/* ------------------------------------------------------------------ */
/* Sugerencias                                                        */
/* ------------------------------------------------------------------ */

/** ¿Los gastos vienen con signo negativo? Se asume que la mayoría de los movimientos son gastos. */
export function negativesAreExpenses(rows: ParsedRow[]): boolean {
  const neg = rows.filter((r) => r.sign < 0).length;
  return neg > rows.length / 2;
}

export function typeFor(row: ParsedRow, negativeIsExpense: boolean): OperationType {
  const isNegative = row.sign < 0;
  return isNegative === negativeIsExpense ? 'expense' : 'income';
}

/** Normaliza descripciones para compararlas: minúsculas, sin acentos, números ni signos. */
export function descriptionKey(s: string): string {
  return norm(s).replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Sugiere categoría a partir del historial: misma descripción, mismas dos primeras palabras
 * o misma primera palabra (si es significativa). Si no hay coincidencias, "Otros" del tipo.
 */
export function buildCategorySuggester(ops: Operation[], categories: Category[]) {
  const active = new Set(categories.filter((c) => !c.archived).map((c) => c.id));
  const exact = new Map<string, string>();
  const two = new Map<string, string>();
  const one = new Map<string, string>();
  const sorted = [...ops].sort((a, b) => a.date.localeCompare(b.date)); // los más recientes pisan
  for (const o of sorted) {
    if (!active.has(o.categoryId)) continue;
    const k = descriptionKey(o.description);
    if (!k) continue;
    const words = k.split(' ');
    exact.set(`${o.type}|${k}`, o.categoryId);
    if (words.length >= 2) two.set(`${o.type}|${words.slice(0, 2).join(' ')}`, o.categoryId);
    if (words[0].length >= 4) one.set(`${o.type}|${words[0]}`, o.categoryId);
  }
  const fallback = (type: OperationType) => {
    const ofType = categories.filter((c) => c.type === type && !c.archived);
    return (
      ofType.find((c) => c.id === (type === 'expense' ? 'exp-otros' : 'inc-otros'))?.id ??
      ofType.find((c) => norm(c.name).startsWith('otros'))?.id ??
      ofType[0]?.id ??
      ''
    );
  };
  return (description: string, type: OperationType): { categoryId: string; matched: boolean } => {
    const k = descriptionKey(description);
    const words = k.split(' ');
    const hit =
      exact.get(`${type}|${k}`) ??
      (words.length >= 2 ? two.get(`${type}|${words.slice(0, 2).join(' ')}`) : undefined) ??
      (words[0]?.length >= 4 ? one.get(`${type}|${words[0]}`) : undefined);
    return hit ? { categoryId: hit, matched: true } : { categoryId: fallback(type), matched: false };
  };
}

/**
 * ¿Ya existe una operación igual? Misma fecha, mismo importe en la misma moneda
 * y descripción con la misma primera palabra (o descripción vacía de referencia).
 */
export function isLikelyDuplicate(
  existing: Operation[],
  row: { date: ISODate; amount: Cents; currency: string; description: string },
  primary: string,
): boolean {
  const first = descriptionKey(row.description).split(' ')[0] ?? '';
  return existing.some((o) => {
    if (o.date !== row.date) return false;
    const oCurrency = o.currency ?? primary;
    const oAmount = o.currency && o.originalAmount != null ? o.originalAmount : o.amount;
    if (oCurrency !== row.currency || oAmount !== row.amount) return false;
    const of = descriptionKey(o.description).split(' ')[0] ?? '';
    return !first || !of || of === first;
  });
}
