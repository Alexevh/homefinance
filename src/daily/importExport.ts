import { z } from 'zod';
import { isValidISODate, isValidMonth, monthOf } from '../domain/dates';
import { CURRENCY_CODES } from '../domain/fx';
import type { MonthKey } from '../domain/types';
import type { DailyData } from './types';

export const DAILY_FORMAT = 'homefinance-daily';
/** Versión del esquema. Se incrementa al cambiar la estructura. */
export const DAILY_VERSION = 1;

const id = z.string().min(1);
const name = z.string().min(1).max(60);
const cents = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const positive = cents.refine((v) => v > 0, 'El importe debe ser mayor que cero');
const currency = z.string().refine((c) => CURRENCY_CODES.includes(c), 'Moneda no soportada');

const categorySchema = z.object({
  id,
  name,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color inválido'),
  homeCategoryId: id.nullable(),
  archived: z.boolean(),
});

const expenseSchema = z.object({
  id,
  date: z.string().refine(isValidISODate, 'Fecha inválida (se espera AAAA-MM-DD)'),
  amount: positive,
  categoryId: id,
  description: z.string().max(200).optional(),
  method: z.enum(['cash', 'debit', 'credit', 'other']).optional(),
  fx: z.object({ currency, originalAmount: positive, rate: z.number().positive().finite() }).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const fileSchema = z.object({
  format: z.literal(DAILY_FORMAT),
  version: z.number().int().min(1),
  exportedAt: z.string(),
  data: z.object({
    categories: z.array(categorySchema),
    months: z.array(
      z.object({
        month: z.string().refine(isValidMonth, 'Mes inválido (se espera AAAA-MM)'),
        currency,
        expenses: z.array(expenseSchema),
        categories: z.array(categorySchema),
        budgets: z.array(z.object({ homeCategoryId: id, name, amount: cents })),
        createdAt: z.string(),
      }),
    ),
  }),
});

export function buildDailyExport(data: DailyData) {
  return { format: DAILY_FORMAT, version: DAILY_VERSION, exportedAt: new Date().toISOString(), data };
}

export type DailyParseResult = { ok: true; data: DailyData } | { ok: false; errors: string[] };

const hasDuplicates = (xs: string[]) => new Set(xs).size !== xs.length;

/** Valida estructura, versión y coherencia (cada gasto en su mes y con una categoría existente). */
export function parseDailyImport(text: string, currentMonth: MonthKey): DailyParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['El archivo no es un JSON válido.'] };
  }
  const head = raw as { format?: unknown; version?: unknown } | null;
  if (head?.format !== DAILY_FORMAT) {
    return { ok: false, errors: ['El archivo no es una copia de Gastos diarios. Las copias de Home Finance se importan desde Datos y ajustes.'] };
  }
  if (typeof head.version === 'number' && head.version > DAILY_VERSION) {
    return { ok: false, errors: ['El archivo fue creado con una versión más nueva de la app. Recargá la página y volvé a importarlo.'] };
  }
  const res = fileSchema.safeParse(raw);
  if (!res.success) {
    const errors = res.error.issues.slice(0, 8).map((i) => `${i.path.join('.') || 'archivo'}: ${i.message}`);
    if (res.error.issues.length > 8) errors.push(`… y ${res.error.issues.length - 8} errores más.`);
    return { ok: false, errors };
  }

  const { data } = res.data;
  const errors: string[] = [];
  if (hasDuplicates(data.months.map((m) => m.month))) errors.push('Hay meses repetidos.');
  if (hasDuplicates(data.categories.map((c) => c.id))) errors.push('Hay categorías con id repetido.');
  if (hasDuplicates(data.months.flatMap((m) => m.expenses.map((e) => e.id)))) errors.push('Hay gastos con id repetido.');
  const active = new Set(data.categories.map((c) => c.id));
  for (const m of data.months) {
    if (m.month > currentMonth) errors.push(`${m.month}: es un mes futuro.`);
    if (hasDuplicates(m.categories.map((c) => c.id))) errors.push(`${m.month}: hay categorías con id repetido.`);
    if (hasDuplicates(m.budgets.map((b) => b.homeCategoryId))) errors.push(`${m.month}: hay presupuestos repetidos.`);
    const outside = m.expenses.filter((e) => monthOf(e.date) !== m.month).length;
    if (outside) errors.push(`${m.month}: ${outside} gastos con fecha de otro mes.`);
    const cats = new Set(m.categories.map((c) => c.id));
    const orphan = m.expenses.filter((e) => !cats.has(e.categoryId) || (m.month === currentMonth && !active.has(e.categoryId))).length;
    if (orphan) errors.push(`${m.month}: ${orphan} gastos con una categoría inexistente.`);
  }
  return errors.length ? { ok: false, errors: errors.slice(0, 10) } : { ok: true, data };
}
