/** Ciclo de vida del objeto mensual: creación, actualización de referencias y cambio de moneda. */
import { newId } from '../domain/defaults';
import { convertToPrimary } from '../domain/fx';
import type { MonthKey } from '../domain/types';
import type { DailyCategory, DailyExpense, DailyMonth, HomeRef } from './types';

const SEED: { id: string; name: string; color: string; fallback: string }[] = [
  { id: 'daily-supermercado', name: 'Supermercado', color: '#257de0', fallback: 'exp-alimentos' },
  { id: 'daily-delivery', name: 'Delivery', color: '#f47230', fallback: 'exp-alimentos' },
  { id: 'daily-restaurantes', name: 'Restaurantes', color: '#00b894', fallback: 'exp-alimentos' },
  { id: 'daily-comida-fuera', name: 'Comida fuera de casa', color: '#f2a600', fallback: 'exp-alimentos' },
  { id: 'daily-otros', name: 'Otros', color: '#5f6b7a', fallback: 'exp-otros' },
];

export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Categorías iniciales: se asocian a la de igual nombre en Home Finance o, si no hay, a la general que corresponde. */
export function seedCategories(home: HomeRef): DailyCategory[] {
  return SEED.map(({ id, name, color, fallback }) => {
    const link = home.categories.find((c) => sameName(c.name, name)) ?? home.categories.find((c) => c.homeCategoryId === fallback);
    return { id, name, color, homeCategoryId: link?.homeCategoryId ?? null, archived: false };
  });
}

/**
 * Categorías a agregar para que todo presupuesto de Home Finance se vea en el seguimiento.
 * Las que el usuario quitó siguen guardadas como archivadas, así que no se vuelven a agregar.
 */
export function missingCategories(categories: DailyCategory[], home: HomeRef): DailyCategory[] {
  const linked = new Set(categories.map((c) => c.homeCategoryId));
  return home.categories
    .filter((h) => h.amount > 0 && !linked.has(h.homeCategoryId))
    .map((h) => ({
      id: newId(),
      name: categories.some((c) => sameName(c.name, h.name)) ? `${h.name.slice(0, 40)} (Home Finance)` : h.name,
      color: h.color,
      homeCategoryId: h.homeCategoryId,
      archived: false,
    }));
}

/** Presupuestos y categorías vigentes aplicados al mes en curso (lo crea si no existe). */
export function refreshMonth(existing: DailyMonth | undefined, month: MonthKey, categories: DailyCategory[], home: HomeRef): DailyMonth {
  const m: DailyMonth = existing ?? {
    month,
    currency: home.currency,
    expenses: [],
    categories: [],
    budgets: [],
    createdAt: new Date().toISOString(),
  };
  const used = new Set(m.expenses.map((e) => e.categoryId));
  const cats = categories.filter((c) => !c.archived || used.has(c.id));
  // Cambió la moneda principal: hasta convertir los gastos se conservan los presupuestos en la moneda del mes.
  if (m.currency !== home.currency && m.expenses.length > 0) return { ...m, categories: cats };
  const linked = new Set(cats.map((c) => c.homeCategoryId));
  return {
    ...m,
    currency: home.currency,
    categories: cats,
    budgets: home.categories
      .filter((c) => linked.has(c.homeCategoryId))
      .map(({ homeCategoryId, name, amount }) => ({ homeCategoryId, name, amount })),
  };
}

/** Convierte los gastos del mes a otra moneda; los registrados en ella recuperan su importe exacto. */
export function convertMonth(m: DailyMonth, next: string, rate: number): DailyMonth {
  if (m.currency === next) return m;
  const old = m.currency;
  const expenses = m.expenses.map((e): DailyExpense => {
    if (e.fx?.currency === next) {
      const { fx, ...rest } = e;
      return { ...rest, amount: fx.originalAmount };
    }
    // Se conserva el importe en la moneda anterior como original (al menos un centésimo: 0 no es válido).
    return { ...e, amount: Math.max(1, convertToPrimary(e.amount, old, next, rate)), fx: { currency: old, originalAmount: e.amount, rate } };
  });
  return { ...m, currency: next, expenses, budgets: [] };
}
