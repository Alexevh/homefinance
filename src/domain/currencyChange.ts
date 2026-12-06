/**
 * Cambio de moneda principal y reparación de datos.
 *
 * `amount` de cada operación (y los presupuestos y saldos iniciales) está siempre en la moneda principal.
 * Por eso, cambiar la moneda principal exige convertir esos importes. Los campos `currency`,
 * `originalAmount` y `rate` conservan la moneda en que se registró cada operación, su importe original
 * y la cotización frente a la moneda principal de ese momento.
 */
import { convertToPrimary, quotePair } from './fx';
import type { AppData, Cents, Operation } from './types';

/** Cotización efectiva (1 fuerte = X débil) entre un importe original y su conversión. */
function effectiveRate(original: Cents, from: string, converted: Cents, to: string): number | undefined {
  if (original <= 0 || converted <= 0) return undefined;
  const [strong] = quotePair(from, to);
  const r = strong === from ? converted / original : original / converted;
  return Math.round(r * 10000) / 10000;
}

/**
 * Cambia la moneda principal de `old` a `next`, convirtiendo todos los importes.
 * `rate` es la cotización entre ambas monedas ("1 fuerte = X débil").
 */
export function changePrimaryCurrency(data: AppData, next: string, rate: number): AppData {
  const old = data.settings.currency;
  if (next === old) return data;
  const conv = (cents: Cents) => convertToPrimary(cents, old, next, rate);

  const operations = data.operations.map((o): Operation => {
    // Registrada en la nueva moneda: recupera su importe original exacto.
    if (o.currency === next && o.originalAmount != null) return { ...o, amount: o.originalAmount };
    // Registrada en la moneda principal anterior (sin datos de cambio): pasa a ser una operación en `old`.
    if (!o.currency) return { ...o, currency: old, originalAmount: o.amount, rate, amount: conv(o.amount) };
    // Registrada en `old` en algún cambio anterior: usa su propia cotización histórica.
    if (o.currency === old && o.originalAmount != null && o.rate) {
      return { ...o, amount: convertToPrimary(o.originalAmount, old, next, o.rate) };
    }
    // Otra moneda: se convierte el importe y se recalcula la cotización frente a la nueva principal.
    const amount = conv(o.amount);
    const r = o.originalAmount != null ? effectiveRate(o.originalAmount, o.currency, amount, next) : undefined;
    return r ? { ...o, amount, rate: r } : { ...o, amount };
  });

  const secondary = data.settings.secondaryCurrency === next ? old : data.settings.secondaryCurrency;
  return {
    ...data,
    operations,
    budgets: data.budgets.map((b) => ({ ...b, amount: conv(b.amount) })),
    monthBalances: data.monthBalances.map((b) => ({ ...b, openingBalance: conv(b.openingBalance) })),
    settings: {
      ...data.settings,
      currency: next,
      secondaryCurrency: secondary,
      lastRate: secondary === old ? rate : data.settings.lastRate,
    },
  };
}

export interface MislabeledReport {
  /** Moneda en la que realmente están los importes mal etiquetados (la principal anterior). */
  realCurrency: string;
  /** Operaciones registradas en la moneda principal actual cuyo importe guardado no es el original. */
  mislabeled: Operation[];
  /** Operaciones sin datos de cambio: pueden estar en la moneda anterior o en la actual. */
  candidates: Operation[];
  /**
   * Candidatas preseleccionadas como "en la moneda anterior". No se sabe cuándo se cambió la moneda,
   * así que se preseleccionan todas y el usuario desmarca las que ya cargó en la moneda actual.
   */
  likelyOld: Set<string>;
  /** Cotización sugerida (promedio de las usadas en las operaciones mal etiquetadas). */
  suggestedRate: number | null;
}

/**
 * Detecta datos que quedaron en la moneda anterior por un cambio de moneda principal hecho
 * con una versión que solo cambiaba el símbolo. Devuelve null si los datos son coherentes.
 */
export function detectMislabeled(data: AppData): MislabeledReport | null {
  const primary = data.settings.currency;
  const mislabeled = data.operations.filter((o) => o.currency === primary && o.originalAmount != null && o.amount !== o.originalAmount);
  if (mislabeled.length === 0) return null;
  const candidates = data.operations.filter((o) => !o.currency);
  const rates = mislabeled.map((o) => o.rate).filter((r): r is number => !!r && r > 0);
  return {
    realCurrency: data.settings.secondaryCurrency,
    mislabeled,
    candidates,
    likelyOld: new Set(candidates.map((o) => o.id)),
    suggestedRate: rates.length ? Math.round((rates.reduce((a, b) => a + b, 0) / rates.length) * 10000) / 10000 : null,
  };
}

/**
 * Corrige los datos mal etiquetados: las operaciones registradas en la moneda principal recuperan
 * su importe original, y las indicadas en `oldIds` se convierten desde la moneda anterior con `rate`.
 * Opcionalmente convierte también presupuestos y saldos iniciales.
 */
export function repairMislabeled(
  data: AppData,
  report: MislabeledReport,
  oldIds: Set<string>,
  rate: number,
  convertBudgetsAndBalances: boolean,
): AppData {
  const primary = data.settings.currency;
  const old = report.realCurrency;
  const conv = (cents: Cents) => convertToPrimary(cents, old, primary, rate);
  const mis = new Set(report.mislabeled.map((o) => o.id));
  const operations = data.operations.map((o): Operation => {
    if (mis.has(o.id)) return { ...o, amount: o.originalAmount! };
    if (oldIds.has(o.id) && !o.currency) return { ...o, currency: old, originalAmount: o.amount, rate, amount: conv(o.amount) };
    return o;
  });
  return {
    ...data,
    operations,
    budgets: convertBudgetsAndBalances ? data.budgets.map((b) => ({ ...b, amount: conv(b.amount) })) : data.budgets,
    monthBalances: convertBudgetsAndBalances
      ? data.monthBalances.map((b) => ({ ...b, openingBalance: conv(b.openingBalance) }))
      : data.monthBalances,
    settings: { ...data.settings, lastRate: rate },
  };
}
