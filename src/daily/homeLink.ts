/**
 * Único punto de contacto con los datos de Home Finance, y solo de lectura.
 * Se lee de IndexedDB (no de la memoria) para no usar datos viejos si hay otra pestaña abierta.
 */
import { db as homeDb } from '../db/database';
import { budgetsForMonth } from '../domain/analytics';
import { normalizeSettings, type Budget, type Category, type MonthKey } from '../domain/types';
import type { HomeRef } from './types';

export function buildHomeRef(categories: Category[], budgets: Budget[], currency: string, month: MonthKey): HomeRef {
  const { byCategory } = budgetsForMonth(budgets, month);
  return {
    currency,
    categories: categories
      .filter((c) => c.type === 'expense' && !c.archived)
      .map((c) => ({ homeCategoryId: c.id, name: c.name, color: c.color, amount: byCategory.get(c.id) ?? 0 })),
  };
}

export async function readHomeRef(month: MonthKey): Promise<HomeRef> {
  return homeDb.transaction('r', [homeDb.categories, homeDb.budgets, homeDb.settings], async () => {
    const [categories, budgets, settings] = await Promise.all([
      homeDb.categories.toArray(),
      homeDb.budgets.toArray(),
      homeDb.settings.get('settings'),
    ]);
    return buildHomeRef(categories, budgets, normalizeSettings(settings).currency, month);
  });
}
