/**
 * Capa de persistencia: IndexedDB a través de Dexie.
 * Es la única parte de la app que conoce el almacenamiento.
 */
import Dexie, { type Table } from 'dexie';
import type { AppData, Budget, Category, FixedExpense, MonthBalance, Operation, SavingsAccount, SavingsSnapshot, Settings } from '../domain/types';
import { deriveFixedExpenses } from '../domain/analytics';
import { DEFAULT_SETTINGS, normalizeSettings } from '../domain/types';
import { ADDED_DEFAULTS, DEFAULTS_VERSION, defaultCategories } from '../domain/defaults';
import { EMPTY_BACKUP_META, type BackupMeta } from '../domain/backup';

interface SettingsRow extends Settings {
  key: 'settings';
}

/** Metadatos internos (no se exportan). */
interface MetaRow extends Partial<BackupMeta> {
  key: 'meta';
  /** Versión de las categorías precargadas ya aplicada. */
  defaultsVersion: number;
  /** Se generó la lista de gastos fijos a partir de los movimientos marcados como fijos. */
  fixedMigrated?: boolean;
}

class FinanceDB extends Dexie {
  categories!: Table<Category, string>;
  operations!: Table<Operation, string>;
  budgets!: Table<Budget, string>;
  monthBalances!: Table<MonthBalance, string>;
  settings!: Table<SettingsRow, string>;
  meta!: Table<MetaRow, string>;
  savingsAccounts!: Table<SavingsAccount, string>;
  savingsSnapshots!: Table<SavingsSnapshot, string>;
  fixedExpenses!: Table<FixedExpense, string>;

  constructor() {
    super('homefinance');
    this.version(1).stores({
      categories: 'id, type',
      operations: 'id, date, type, categoryId',
      budgets: 'id, month, categoryId',
      monthBalances: 'month',
      settings: 'key',
    });
    this.version(2).stores({ meta: 'key' });
    this.version(3).stores({ savingsAccounts: 'id', savingsSnapshots: 'id, accountId, month' });
    this.version(4).stores({ fixedExpenses: 'id' });
  }
}

export const db = new FinanceDB();

/** Carga todo. En el primer uso siembra las categorías iniciales. */
export async function loadAll(): Promise<AppData> {
  return db.transaction('rw', [db.categories, db.operations, db.budgets, db.monthBalances, db.settings, db.meta, db.savingsAccounts, db.savingsSnapshots, db.fixedExpenses], async () => {
    let settingsRow = await db.settings.get('settings');
    if (!settingsRow) {
      settingsRow = { key: 'settings', ...DEFAULT_SETTINGS };
      await db.settings.put(settingsRow);
      if ((await db.categories.count()) === 0) await db.categories.bulkPut(defaultCategories());
    }
    await applyNewDefaults();
    await migrateFixedExpenses(normalizeSettings(settingsRow).currency);
    const [categories, operations, budgets, monthBalances, savingsAccounts, savingsSnapshots, fixedExpenses] = await Promise.all([
      db.categories.toArray(),
      db.operations.toArray(),
      db.budgets.toArray(),
      db.monthBalances.toArray(),
      db.savingsAccounts.toArray(),
      db.savingsSnapshots.toArray(),
      db.fixedExpenses.toArray(),
    ]);
    const { key: _key, ...stored } = settingsRow;
    return { categories, operations, budgets, monthBalances, savingsAccounts, savingsSnapshots, fixedExpenses, settings: normalizeSettings(stored) };
  });
}

/**
 * Agrega a instalaciones existentes las categorías precargadas nuevas, una sola vez.
 * No duplica si ya existe una categoría del mismo tipo y nombre, y no la vuelve a crear si el usuario la borra.
 */
async function applyNewDefaults() {
  const meta = await db.meta.get('meta');
  const applied = meta?.defaultsVersion ?? 1;
  if (applied >= DEFAULTS_VERSION) return;
  const existing = await db.categories.toArray();
  const defaults = defaultCategories();
  const toAdd = ADDED_DEFAULTS.filter((a) => a.version > applied)
    .flatMap((a) => a.ids)
    .map((id) => defaults.find((c) => c.id === id)!)
    .filter((d) => !existing.some((c) => c.id === d.id || (c.type === d.type && c.name.trim().toLowerCase() === d.name.toLowerCase())));
  if (toAdd.length) await db.categories.bulkPut(toAdd);
  await db.meta.put({ ...(meta ?? {}), key: 'meta', defaultsVersion: DEFAULTS_VERSION });
}

/**
 * Una sola vez: crea la lista de gastos fijos a partir de los movimientos marcados como fijos
 * en versiones anteriores (los movimientos no se modifican).
 */
async function migrateFixedExpenses(primary: string) {
  const meta = await db.meta.get('meta');
  if (meta?.fixedMigrated) return;
  if ((await db.fixedExpenses.count()) === 0) {
    const derived = deriveFixedExpenses(await db.operations.toArray(), primary);
    if (derived.length) await db.fixedExpenses.bulkPut(derived);
  }
  await db.meta.put({ defaultsVersion: DEFAULTS_VERSION, ...(meta ?? {}), key: 'meta', fixedMigrated: true });
}

export async function getBackupMeta(): Promise<BackupMeta> {
  const m = await db.meta.get('meta');
  return {
    lastBackupAt: m?.lastBackupAt ?? EMPTY_BACKUP_META.lastBackupAt,
    pendingSince: m?.pendingSince ?? EMPTY_BACKUP_META.pendingSince,
    snoozedUntil: m?.snoozedUntil ?? EMPTY_BACKUP_META.snoozedUntil,
  };
}

export async function putBackupMeta(b: BackupMeta): Promise<void> {
  await db.transaction('rw', db.meta, async () => {
    const m = await db.meta.get('meta');
    await db.meta.put({ defaultsVersion: DEFAULTS_VERSION, ...(m ?? {}), ...b, key: 'meta' });
  });
}

export const repo = {
  putOperation: (o: Operation) => db.operations.put(o),
  putOperations: (ops: Operation[]) => db.operations.bulkPut(ops),
  deleteOperation: (id: string) => db.operations.delete(id),
  putCategory: (c: Category) => db.categories.put(c),
  deleteCategory: (id: string) => db.categories.delete(id),
  putBudgets: (bs: Budget[]) => db.budgets.bulkPut(bs),
  deleteBudgets: (ids: string[]) => db.budgets.bulkDelete(ids),
  putMonthBalance: (b: MonthBalance) => db.monthBalances.put(b),
  putSavingsAccount: (a: SavingsAccount) => db.savingsAccounts.put(a),
  deleteSavingsAccount: (id: string) => db.savingsAccounts.delete(id),
  putSavingsSnapshots: (s: SavingsSnapshot[]) => db.savingsSnapshots.bulkPut(s),
  deleteSavingsSnapshots: (ids: string[]) => db.savingsSnapshots.bulkDelete(ids),
  putFixedExpense: (f: FixedExpense) => db.fixedExpenses.put(f),
  deleteFixedExpense: (id: string) => db.fixedExpenses.delete(id),
  deleteMonthBalance: (month: string) => db.monthBalances.delete(month),
  putSettings: (s: Settings) => db.settings.put({ key: 'settings', ...s }),

  /** Reemplaza todo el contenido de forma atómica. */
  async replaceAll(data: AppData) {
    await db.transaction('rw', [db.categories, db.operations, db.budgets, db.monthBalances, db.settings, db.savingsAccounts, db.savingsSnapshots, db.fixedExpenses], async () => {
      await Promise.all([
        db.categories.clear(),
        db.operations.clear(),
        db.budgets.clear(),
        db.monthBalances.clear(),
        db.savingsAccounts.clear(),
        db.savingsSnapshots.clear(),
        db.fixedExpenses.clear(),
      ]);
      await db.savingsAccounts.bulkPut(data.savingsAccounts);
      await db.savingsSnapshots.bulkPut(data.savingsSnapshots);
      await db.fixedExpenses.bulkPut(data.fixedExpenses);
      await db.categories.bulkPut(data.categories);
      await db.operations.bulkPut(data.operations);
      await db.budgets.bulkPut(data.budgets);
      await db.monthBalances.bulkPut(data.monthBalances);
      await db.settings.put({ key: 'settings', ...data.settings });
    });
  },
};

/** Pide al navegador que no borre los datos ante falta de espacio. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) {
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    }
  } catch {
    /* no soportado */
  }
  return false;
}
