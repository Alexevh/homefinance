import type { Cents } from './types';

/**
 * Convierte texto ingresado por el usuario a centésimos.
 * Acepta formato uruguayo ("1.234,56"), y también "1234.56" o "1234".
 * Devuelve null si no es un importe válido.
 */
export function parseAmount(input: string): Cents | null {
  let s = input.trim().replace(/[$\s]|UYU|U\$S|USD/gi, '');
  if (!s) return null;
  if (s.startsWith('-')) return null;

  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma) {
    // coma decimal, puntos de miles
    if ((s.match(/,/g) ?? []).length > 1) return null;
    const [intPart, dec] = s.split(',');
    if (hasDot && !/^\d{1,3}(\.\d{3})*$/.test(intPart)) return null;
    s = intPart.replace(/\./g, '') + '.' + dec;
  } else if (hasDot) {
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
      s = s.replace(/\./g, ''); // "1.234.567" => miles
    } else if ((s.match(/\./g) ?? []).length > 1) {
      return null;
    }
  }
  if (!/^\d+(\.\d{0,2})?$/.test(s)) return null;
  const [i, d = ''] = s.split('.');
  const cents = Number(i) * 100 + Number((d + '00').slice(0, 2));
  if (!Number.isSafeInteger(cents)) return null;
  return cents;
}

const formatters = new Map<string, Intl.NumberFormat>();

function getFormatter(locale: string, currency: string, decimals: boolean) {
  const key = `${locale}|${currency}|${decimals}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: decimals ? 2 : 0,
      maximumFractionDigits: decimals ? 2 : 0,
    });
    formatters.set(key, f);
  }
  return f;
}

let currentLocale = 'es-UY';
let currentCurrency = 'USD';

export function setMoneyFormat(locale: string, currency: string) {
  currentLocale = locale;
  currentCurrency = currency;
}

/** Formatea centésimos como moneda. Muestra decimales solo si existen (salvo `forceDecimals`). */
export function formatMoney(cents: Cents, opts: { forceDecimals?: boolean; compact?: boolean } = {}): string {
  if (opts.compact && Math.abs(cents) >= 100_000_00) {
    return new Intl.NumberFormat(currentLocale, {
      style: 'currency',
      currency: currentCurrency,
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(cents / 100);
  }
  const decimals = opts.forceDecimals || cents % 100 !== 0;
  return getFormatter(currentLocale, currentCurrency, decimals).format(cents / 100);
}

/** Formatea centésimos en una moneda concreta (p. ej. el importe original de una operación). */
export function formatMoneyIn(cents: Cents, currency: string): string {
  const decimals = cents % 100 !== 0;
  return getFormatter(currentLocale, currency, decimals).format(cents / 100);
}

export function getPrimaryCurrency(): string {
  return currentCurrency;
}

/** Valor para precargar un input de importe ("1234,5"). */
export function centsToInput(cents: Cents): string {
  const i = Math.floor(cents / 100);
  const d = cents % 100;
  return d === 0 ? String(i) : `${i},${String(d).padStart(2, '0')}`;
}

export function formatPercent(ratio: number, digits = 0): string {
  if (!Number.isFinite(ratio)) return '—';
  return new Intl.NumberFormat(currentLocale, {
    style: 'percent',
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(ratio);
}

export function sumCents(values: Cents[]): Cents {
  let total = 0;
  for (const v of values) total += v;
  return total;
}
