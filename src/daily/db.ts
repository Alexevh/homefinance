/** Almacenamiento propio del módulo: una base IndexedDB separada de la de Home Finance. */
import Dexie, { type Table } from 'dexie';
import type { DailyCategory, DailyData, DailyMonth } from './types';

class DailyDB extends Dexie {
  categories!: Table<DailyCategory, string>;
  months!: Table<DailyMonth, string>;

  constructor() {
    super('homefinance-daily');
    this.version(1).stores({ categories: 'id', months: 'month' });
  }
}

export const dailyDb = new DailyDB();

export async function readDaily(): Promise<DailyData> {
  const [categories, months] = await Promise.all([dailyDb.categories.toArray(), dailyDb.months.orderBy('month').toArray()]);
  return { categories, months };
}

/** Lee, transforma y guarda en una transacción, para no pisar cambios hechos desde otra pestaña. */
export function dailyTx<T>(fn: () => Promise<T>): Promise<T> {
  return dailyDb.transaction('rw', dailyDb.categories, dailyDb.months, fn);
}
