/**
 * Capa de persistencia: IndexedDB a través de Dexie.
 * Es la única parte de la app que conoce el almacenamiento.
 */
import Dexie, { type Table } from 'dexie';
import type { AppData, Budget, Category, MonthBalance, Operation, Settings } from '../domain/types';
import { DEFAULT_SETTINGS, normalizeSettings } from '../domain/types';
import { defaultCategories } from '../domain/defaults';

interface SettingsRow extends Settings {
  key: 'settings';
}

class FinanceDB extends Dexie {
  categories!: Table<Category, string>;
  operations!: Table<Operation, string>;
  budgets!: Table<Budget, string>;
  monthBalances!: Table<MonthBalance, string>;
  settings!: Table<SettingsRow, string>;

  constructor() {
    super('homefinance');
    this.version(1).stores({
      categories: 'id, type',
      operations: 'id, date, type, categoryId',
      budgets: 'id, month, categoryId',
      monthBalances: 'month',
      settings: 'key',
    });
  }
}

export const db = new FinanceDB();

/** Carga todo. En el primer uso siembra las categorías iniciales. */
export async function loadAll(): Promise<AppData> {
  return db.transaction('rw', [db.categories, db.operations, db.budgets, db.monthBalances, db.settings], async () => {
    let settingsRow = await db.settings.get('settings');
    if (!settingsRow) {
      settingsRow = { key: 'settings', ...DEFAULT_SETTINGS };
      await db.settings.put(settingsRow);
      if ((await db.categories.count()) === 0) await db.categories.bulkPut(defaultCategories());
    }
    const [categories, operations, budgets, monthBalances] = await Promise.all([
      db.categories.toArray(),
      db.operations.toArray(),
      db.budgets.toArray(),
      db.monthBalances.toArray(),
    ]);
    const { key: _key, ...stored } = settingsRow;
    return { categories, operations, budgets, monthBalances, settings: normalizeSettings(stored) };
  });
}

export const repo = {
  putOperation: (o: Operation) => db.operations.put(o),
  deleteOperation: (id: string) => db.operations.delete(id),
  putCategory: (c: Category) => db.categories.put(c),
  deleteCategory: (id: string) => db.categories.delete(id),
  putBudgets: (bs: Budget[]) => db.budgets.bulkPut(bs),
  deleteBudgets: (ids: string[]) => db.budgets.bulkDelete(ids),
  putMonthBalance: (b: MonthBalance) => db.monthBalances.put(b),
  deleteMonthBalance: (month: string) => db.monthBalances.delete(month),
  putSettings: (s: Settings) => db.settings.put({ key: 'settings', ...s }),

  /** Reemplaza todo el contenido de forma atómica. */
  async replaceAll(data: AppData) {
    await db.transaction('rw', [db.categories, db.operations, db.budgets, db.monthBalances, db.settings], async () => {
      await Promise.all([db.categories.clear(), db.operations.clear(), db.budgets.clear(), db.monthBalances.clear()]);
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
