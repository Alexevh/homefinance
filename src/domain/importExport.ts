import { z } from 'zod';
import { isValidISODate, isValidMonth } from './dates';
import type { AppData, Category, Operation } from './types';
import { DEFAULT_SETTINGS, normalizeSettings } from './types';
import { CURRENCY_CODES } from './fx';
import { deriveFixedExpenses, sameRecurring } from './analytics';

export const EXPORT_FORMAT = 'homefinance-export';
/**
 * Versión del formato. Se incrementa al agregar campos, para que una versión anterior de la app
 * rechace el archivo (con un aviso) en lugar de descartar en silencio los campos que no conoce.
 * 2: ahorros, fecha de pago, recordatorio de respaldo.
 * 3: lista de gastos fijos (en versiones anteriores se deriva de los movimientos marcados como fijos).
 */
export const EXPORT_VERSION = 3;

const cents = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const isoDate = z.string().refine(isValidISODate, 'Fecha inválida (se espera AAAA-MM-DD)');
const month = z.string().refine(isValidMonth, 'Mes inválido (se espera AAAA-MM)');
const opType = z.enum(['income', 'expense']);

const categorySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(60),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color inválido'),
  type: opType,
  archived: z.boolean().default(false),
  createdAt: z.string().default(() => new Date().toISOString()),
});

const operationSchema = z.object({
  id: z.string().min(1),
  type: opType,
  description: z.string().min(1).max(200),
  amount: cents.refine((v) => v > 0, 'El importe debe ser mayor que cero'),
  categoryId: z.string().min(1),
  date: isoDate,
  chargeDate: isoDate.optional(),
  recurring: z.boolean().optional(),
  reminderDay: z.number().int().min(1).max(31).optional(),
  unpaid: z.boolean().optional(),
  dueDate: isoDate.optional(),
  notes: z.string().max(1000).optional(),
  currency: z.string().regex(/^[A-Z]{3}$/).optional(),
  originalAmount: cents.optional(),
  rate: z.number().positive().finite().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
}).refine(
  (o) => (o.currency === undefined) === (o.originalAmount === undefined) && (o.currency === undefined) === (o.rate === undefined),
  'Una operación en otra moneda debe incluir moneda, importe original y tipo de cambio',
);

const budgetSchema = z.object({
  id: z.string().min(1),
  month,
  categoryId: z.string().min(1),
  amount: cents,
});

const monthBalanceSchema = z.object({ month, openingBalance: z.number().int() });

const savingsAccountSchema = z.object({
  id: z.string().min(1),
  bank: z.string().min(1).max(60),
  name: z.string().max(60).optional(),
  currency: z.string().refine((c) => CURRENCY_CODES.includes(c), 'Moneda no soportada'),
  archived: z.boolean().default(false),
  createdAt: z.string().default(() => new Date().toISOString()),
});

const savingsSnapshotSchema = z.object({
  id: z.string().min(1),
  accountId: z.string().min(1),
  month,
  amount: cents,
});

const fixedExpenseSchema = z.object({
  id: z.string().min(1),
  description: z.string().min(1).max(200),
  categoryId: z.string().min(1),
  currency: z.string().regex(/^[A-Z]{3}$/),
  reminderDay: z.number().int().min(1).max(31).optional(),
  active: z.boolean().default(true),
  createdAt: z.string().default(() => new Date().toISOString()),
});

const settingsSchema = z.object({
  currency: z.string().refine((c) => CURRENCY_CODES.includes(c), 'Moneda no soportada'),
  locale: z.string().min(2),
  multiCurrency: z.boolean().optional(),
  secondaryCurrency: z.string().refine((c) => CURRENCY_CODES.includes(c), 'Moneda no soportada').optional(),
  lastRate: z.number().positive().nullable().optional(),
  backupReminderDays: z.number().int().min(0).max(365).optional(),
});

export const exportSchema = z.object({
  format: z.literal(EXPORT_FORMAT),
  version: z.number().int().min(1).max(EXPORT_VERSION),
  exportedAt: z.string(),
  data: z.object({
    categories: z.array(categorySchema),
    operations: z.array(operationSchema),
    budgets: z.array(budgetSchema).default([]),
    monthBalances: z.array(monthBalanceSchema).default([]),
    savingsAccounts: z.array(savingsAccountSchema).default([]),
    savingsSnapshots: z.array(savingsSnapshotSchema).default([]),
    fixedExpenses: z.array(fixedExpenseSchema).optional(),
    settings: settingsSchema.default(DEFAULT_SETTINGS),
  }),
});

export type ExportFile = z.infer<typeof exportSchema>;

export function buildExport(data: AppData): ExportFile {
  return { format: EXPORT_FORMAT, version: EXPORT_VERSION, exportedAt: new Date().toISOString(), data };
}

export type ParseResult = { ok: true; data: AppData; warnings: string[] } | { ok: false; errors: string[] };

/** Valida la estructura e integridad referencial de un archivo exportado. */
export function parseImport(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['El archivo no es un JSON válido.'] };
  }
  const fileVersion = (raw as { version?: unknown } | null)?.version;
  if (typeof fileVersion === 'number' && fileVersion > EXPORT_VERSION) {
    return {
      ok: false,
      errors: [
        'El archivo fue creado con una versión más nueva de la app. Recargá la página (para que se actualice) y volvé a importarlo.',
      ],
    };
  }
  const res = exportSchema.safeParse(raw);
  if (!res.success) {
    const errors = res.error.issues.slice(0, 8).map((i) => `${i.path.join('.') || 'archivo'}: ${i.message}`);
    if (res.error.issues.length > 8) errors.push(`… y ${res.error.issues.length - 8} errores más.`);
    return { ok: false, errors };
  }
  const settings = normalizeSettings(res.data.data.settings);
  // Copias anteriores a la versión 3: la lista de gastos fijos se arma con los movimientos marcados como fijos.
  const fixedExpenses = res.data.data.fixedExpenses ?? deriveFixedExpenses(res.data.data.operations as Operation[], settings.currency);
  const data = { ...res.data.data, fixedExpenses, settings } as AppData;
  const errors: string[] = [];
  const warnings: string[] = [];

  const dupIds = (ids: string[]) => ids.filter((id, i) => ids.indexOf(id) !== i);
  const dc = dupIds(data.categories.map((c) => c.id));
  if (dc.length) errors.push(`Categorías con id repetido: ${[...new Set(dc)].join(', ')}`);
  const dop = dupIds(data.operations.map((o) => o.id));
  if (dop.length) errors.push(`Hay ${new Set(dop).size} operaciones con id repetido.`);

  const catIds = new Set(data.categories.map((c) => c.id));
  const orphan = data.operations.filter((o) => !catIds.has(o.categoryId));
  if (orphan.length) errors.push(`${orphan.length} operaciones hacen referencia a categorías inexistentes.`);
  const catById = new Map(data.categories.map((c) => [c.id, c]));
  const mismatched = data.operations.filter((o) => catById.get(o.categoryId) && catById.get(o.categoryId)!.type !== o.type);
  if (mismatched.length) warnings.push(`${mismatched.length} operaciones tienen una categoría de otro tipo.`);
  const orphanBudgets = data.budgets.filter((b) => !catIds.has(b.categoryId));
  const accountIds = new Set(data.savingsAccounts.map((a) => a.id));
  const orphanSnaps = data.savingsSnapshots.filter((s) => !accountIds.has(s.accountId));
  if (orphanSnaps.length) {
    warnings.push(`Se descartarán ${orphanSnaps.length} saldos de ahorro de cuentas inexistentes.`);
    data.savingsSnapshots = data.savingsSnapshots.filter((s) => accountIds.has(s.accountId));
  }
  if (orphanBudgets.length) {
    warnings.push(`Se descartarán ${orphanBudgets.length} presupuestos de categorías inexistentes.`);
    data.budgets = data.budgets.filter((b) => catIds.has(b.categoryId));
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, data, warnings };
}

/** Clave de contenido para detectar operaciones duplicadas con distinto id. */
function contentKey(o: Operation): string {
  return [o.type, o.date, o.amount, o.categoryId, o.description.trim().toLowerCase()].join('|');
}

export interface MergeStats {
  categoriesAdded: number;
  operationsAdded: number;
  /** Operaciones que ya existían y se actualizaron con la versión del archivo (más reciente). */
  operationsUpdated: number;
  operationsSkipped: number;
  budgetsAdded: number;
  balancesAdded: number;
}

/** Proporción de las operaciones actuales que también están (mismo id) en el archivo: indica si es una copia de los mismos datos. */
export function overlapRatio(current: AppData, incoming: AppData): number {
  if (current.operations.length === 0) return 0;
  const ids = new Set(incoming.operations.map((o) => o.id));
  return current.operations.filter((o) => ids.has(o.id)).length / current.operations.length;
}

/**
 * Fusiona datos importados con los existentes sin duplicar.
 * Si una operación ya existe (mismo id), se queda la modificada más recientemente (ante empate, la del archivo),
 * para no perder cambios como la fecha de pago. Si existe otra igual con distinto id, se omite.
 */
export function mergeData(current: AppData, incoming: AppData): { data: AppData; stats: MergeStats } {
  const catIds = new Set(current.categories.map((c) => c.id));
  const newCats: Category[] = incoming.categories.filter((c) => !catIds.has(c.id));

  const byId = new Map(current.operations.map((o) => [o.id, o]));
  const keys = new Set(current.operations.map(contentKey));
  const replaced = new Map<string, Operation>();
  const newOps: Operation[] = [];
  let skipped = 0;
  for (const o of incoming.operations) {
    const existing = byId.get(o.id);
    if (existing) {
      if (o.updatedAt >= existing.updatedAt && JSON.stringify(o) !== JSON.stringify(existing)) replaced.set(o.id, o);
      else skipped++;
      continue;
    }
    const k = contentKey(o);
    if (keys.has(k)) {
      skipped++;
      continue;
    }
    keys.add(k);
    newOps.push(o);
  }
  const mergedOps = current.operations.map((o) => replaced.get(o.id) ?? o);
  // Las categorías de las operaciones actualizadas deben existir.
  const neededCats = new Set([...replaced.values()].map((o) => o.categoryId));
  for (const id of neededCats) {
    if (!catIds.has(id) && !newCats.some((c) => c.id === id)) {
      const c = incoming.categories.find((x) => x.id === id);
      if (c) newCats.push(c);
    }
  }

  const budgetIds = new Set(current.budgets.map((b) => b.id));
  const newBudgets = incoming.budgets.filter((b) => !budgetIds.has(b.id));
  const balMonths = new Set(current.monthBalances.map((b) => b.month));
  const newBalances = incoming.monthBalances.filter((b) => !balMonths.has(b.month));

  return {
    data: {
      categories: [...current.categories, ...newCats],
      operations: [...mergedOps, ...newOps],
      budgets: [...current.budgets, ...newBudgets],
      monthBalances: [...current.monthBalances, ...newBalances],
      savingsAccounts: [...current.savingsAccounts, ...incoming.savingsAccounts.filter((a) => !current.savingsAccounts.some((c) => c.id === a.id))],
      savingsSnapshots: [...current.savingsSnapshots, ...incoming.savingsSnapshots.filter((s) => !current.savingsSnapshots.some((c) => c.id === s.id))],
      // Gastos fijos: se agregan los que no existen (mismo id o misma categoría y descripción).
      fixedExpenses: [
        ...current.fixedExpenses,
        ...incoming.fixedExpenses.filter((f) => !current.fixedExpenses.some((c) => c.id === f.id || sameRecurring(c, f))),
      ],
      settings: current.settings,
    },
    stats: {
      categoriesAdded: newCats.length,
      operationsAdded: newOps.length,
      operationsUpdated: replaced.size,
      operationsSkipped: skipped,
      budgetsAdded: newBudgets.length,
      balancesAdded: newBalances.length,
    },
  };
}
