/**
 * Monedas y conversión.
 *
 * El tipo de cambio siempre se expresa como "1 [moneda más fuerte] = X [moneda más débil]"
 * (p. ej. 1 USD = 40,25 UYU), que es como se cotiza habitualmente y evita números como 0,0248.
 * Cada operación en moneda secundaria guarda su importe original y el tipo de cambio usado;
 * `amount` queda siempre en la moneda principal, de modo que todos los cálculos siguen igual.
 */
import type { Cents } from './types';

export interface CurrencyInfo {
  code: string;
  label: string;
  /** Mayor = moneda más fuerte. Solo se usa para orientar la cotización. */
  strength: number;
}

export const CURRENCIES: CurrencyInfo[] = [
  { code: 'USD', label: 'Dólar estadounidense', strength: 90 },
  { code: 'UYU', label: 'Peso uruguayo', strength: 20 },
  { code: 'EUR', label: 'Euro', strength: 100 },
  { code: 'BRL', label: 'Real brasileño', strength: 50 },
  { code: 'ARS', label: 'Peso argentino', strength: 5 },
];

export const CURRENCY_CODES = CURRENCIES.map((c) => c.code);

function strength(code: string): number {
  return CURRENCIES.find((c) => c.code === code)?.strength ?? 0;
}

/** Orden de cotización: devuelve [fuerte, débil]. */
export function quotePair(a: string, b: string): [string, string] {
  return strength(a) >= strength(b) ? [a, b] : [b, a];
}

/** Convierte un importe en `from` a la moneda `primary` usando la cotización "1 fuerte = rate débil". */
export function convertToPrimary(original: Cents, from: string, primary: string, rate: number): Cents {
  if (from === primary) return original;
  if (!(rate > 0)) throw new Error('Tipo de cambio inválido');
  const [strong] = quotePair(from, primary);
  return strong === from ? Math.round(original * rate) : Math.round(original / rate);
}

/** Símbolo corto para mostrar junto a los inputs. */
export function currencySymbol(code: string, locale = 'es-UY'): string {
  const part = new Intl.NumberFormat(locale, { style: 'currency', currency: code })
    .formatToParts(0)
    .find((p) => p.type === 'currency');
  return part?.value ?? code;
}

/** Parsea un tipo de cambio ("40,25" o "40.25"), hasta 4 decimales. */
export function parseRate(input: string): number | null {
  const s = input.trim().replace(/\s/g, '');
  if (!s) return null;
  let norm: string;
  if (s.includes(',')) {
    // coma decimal; los puntos solo pueden ser separadores de miles
    const [i, d, extra] = s.split(',');
    if (extra !== undefined || (i.includes('.') && !/^\d{1,3}(\.\d{3})+$/.test(i))) return null;
    norm = `${i.replace(/\./g, '')}.${d}`;
  } else {
    norm = s;
  }
  if (!/^\d+(\.\d{1,4})?$/.test(norm)) return null;
  const n = Number(norm);
  return n > 0 && Number.isFinite(n) ? Math.round(n * 10000) / 10000 : null;
}

export function formatRate(rate: number, locale = 'es-UY'): string {
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(rate);
}

/** Valor para precargar un input de tipo de cambio ("40,25"). */
export function rateToInput(rate: number): string {
  return String(rate).replace('.', ',');
}
