/** Estado del módulo. Cada acción se guarda primero en IndexedDB y después actualiza la memoria. */
import { create } from 'zustand';
import { currentMonth, isValidISODate, monthOf, todayISO } from '../domain/dates';
import { convertToPrimary } from '../domain/fx';
import { newId } from '../domain/defaults';
import type { Cents, ISODate } from '../domain/types';
import { useFinanceStore } from '../store/useFinanceStore';
import { dailyDb, dailyTx, readDaily } from './db';
import { readHomeRef } from './homeLink';
import { convertMonth, missingCategories, refreshMonth, sameName, seedCategories } from './month';
import type { DailyCategory, DailyData, DailyExpense, DailyMonth, HomeRef, PaymentMethod } from './types';

export interface ExpenseInput {
  id?: string;
  date: ISODate;
  /** En `currency`. */
  amount: Cents;
  currency: string;
  /** Obligatorio si `currency` no es la moneda del mes. */
  rate?: number;
  categoryId: string;
  description?: string;
  method?: PaymentMethod;
}

export interface CategoryInput {
  id?: string;
  name: string;
  color: string;
  homeCategoryId: string | null;
}

/** Error de validación con un mensaje para mostrar al usuario. */
export class DailyError extends Error {}

interface DailyState extends DailyData {
  status: 'loading' | 'ready' | 'error';
  error?: string;
  today: ISODate;

  /** Relee los datos y aplica al mes en curso los presupuestos vigentes (crea el mes si hace falta). */
  sync(): Promise<void>;
  saveExpense(input: ExpenseInput): Promise<DailyExpense>;
  deleteExpense(id: string): Promise<void>;
  saveCategory(input: CategoryInput): Promise<void>;
  /**
   * Con gastos este mes se archiva (sigue visible hasta el cierre). También si está asociada a Home Finance,
   * para recordar que se quitó y no volver a agregarla por tener presupuesto. Si no, se elimina.
   */
  removeCategory(id: string): Promise<void>;
  /** Convierte el mes en curso a la moneda principal actual de Home Finance. */
  convertCurrency(rate: number): Promise<void>;
  /** Reemplaza todos los datos del módulo. */
  replaceAll(data: DailyData): Promise<void>;
}

export const useDailyStore = create<DailyState>((set) => {
  let queue: Promise<unknown> = Promise.resolve();

  /**
   * Ejecuta las operaciones de a una. Todas parten del mes en curso ya actualizado, así que un cambio
   * de mes con la app abierta se resuelve antes de guardar nada.
   */
  function run<T>(change: (month: DailyMonth, home: HomeRef) => Promise<T>): Promise<T> {
    const task = async () => {
      const today = todayISO();
      const key = monthOf(today);
      const home = await readHomeRef(key);
      const refresh = async () => {
        const stored = await dailyDb.months.get(key);
        const categories = await dailyDb.categories.toArray();
        const missing = missingCategories(categories, home);
        if (missing.length) await dailyDb.categories.bulkPut(missing);
        const next = refreshMonth(stored, key, [...categories, ...missing], home);
        if (JSON.stringify(next) !== JSON.stringify(stored)) await dailyDb.months.put(next);
        return next;
      };
      const { result, data } = await dailyTx(async () => {
        if ((await dailyDb.categories.count()) === 0 && (await dailyDb.months.count()) === 0) {
          await dailyDb.categories.bulkPut(seedCategories(home));
        }
        const result = await change(await refresh(), home);
        await refresh();
        return { result, data: await readDaily() };
      });
      set({ ...data, today, status: 'ready', error: undefined });
      return result;
    };
    const p = queue.then(task);
    queue = p.catch(() => undefined);
    return p;
  }

  return {
    categories: [],
    months: [],
    status: 'loading',
    today: todayISO(),

    async sync() {
      try {
        await run(async () => undefined);
      } catch (e) {
        console.error(e);
        set({ status: 'error', error: e instanceof Error ? e.message : String(e) });
      }
    },

    saveExpense: (input) =>
      run(async (month) => {
        const existing = input.id ? month.expenses.find((e) => e.id === input.id) : undefined;
        if (input.id && !existing) throw new DailyError('El gasto ya no existe o pertenece a un mes cerrado.');
        if (!isValidISODate(input.date) || monthOf(input.date) !== month.month) throw new DailyError('La fecha debe ser del mes en curso.');
        if (input.date > todayISO()) throw new DailyError('La fecha no puede ser futura.');
        const category = month.categories.find((c) => c.id === input.categoryId);
        if (!category || (category.archived && existing?.categoryId !== category.id)) throw new DailyError('Elegí una categoría.');
        const foreign = input.currency !== month.currency;
        if (foreign && !(input.rate && input.rate > 0)) throw new DailyError('Ingresá el tipo de cambio.');
        const amount = foreign ? convertToPrimary(input.amount, input.currency, month.currency, input.rate!) : input.amount;
        if (!Number.isSafeInteger(amount) || amount <= 0) throw new DailyError('Ingresá un importe mayor que cero.');

        const now = new Date().toISOString();
        const expense: DailyExpense = {
          id: existing?.id ?? newId(),
          date: input.date,
          amount,
          categoryId: input.categoryId,
          ...(input.description?.trim() ? { description: input.description.trim() } : {}),
          ...(input.method ? { method: input.method } : {}),
          ...(foreign ? { fx: { currency: input.currency, originalAmount: input.amount, rate: input.rate! } } : {}),
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        };
        await dailyDb.months.put({
          ...month,
          expenses: existing ? month.expenses.map((e) => (e.id === expense.id ? expense : e)) : [...month.expenses, expense],
        });
        return expense;
      }),

    deleteExpense: (id) =>
      run(async (month) => {
        if (!month.expenses.some((e) => e.id === id)) throw new DailyError('El gasto ya no existe o pertenece a un mes cerrado.');
        await dailyDb.months.put({ ...month, expenses: month.expenses.filter((e) => e.id !== id) });
      }),

    saveCategory: (input) =>
      run(async () => {
        const name = input.name.trim();
        if (!name) throw new DailyError('Ingresá un nombre.');
        const all = await dailyDb.categories.toArray();
        const same = all.find((c) => c.id !== input.id && sameName(c.name, name));
        if (same && (!same.archived || input.id)) throw new DailyError('Ya existe una categoría con ese nombre.');
        // Volver a crear una categoría quitada este mes la recupera, con sus gastos.
        const category: DailyCategory = { id: input.id ?? same?.id ?? newId(), name, color: input.color, homeCategoryId: input.homeCategoryId, archived: false };
        await dailyDb.categories.put(category);
      }),

    removeCategory: (id) =>
      run(async (month) => {
        const category = await dailyDb.categories.get(id);
        if (!category) return;
        if (category.homeCategoryId || month.expenses.some((e) => e.categoryId === id)) await dailyDb.categories.put({ ...category, archived: true });
        else await dailyDb.categories.delete(id);
      }),

    convertCurrency: (rate) =>
      run(async (month, home) => {
        await dailyDb.months.put(convertMonth(month, home.currency, rate));
      }),

    replaceAll: (data) =>
      run(async () => {
        await dailyDb.categories.clear();
        await dailyDb.months.clear();
        await dailyDb.categories.bulkPut(data.categories);
        await dailyDb.months.bulkPut(data.months);
      }),
  };
});

/**
 * Mantiene el módulo al día mientras la app está abierta: cambios de presupuestos, categorías o moneda en
 * Home Finance, cambio de día o de mes, y cambios desde otra pestaña. Se inicia con la app (no con la
 * pantalla) para que el mes guarde siempre los últimos presupuestos que tuvo. Devuelve la función de cierre.
 */
export function startDailySync(): () => void {
  const sync = () => void useDailyStore.getState().sync();
  sync();
  const unsubscribe = useFinanceStore.subscribe((s, prev) => {
    if (s.budgets !== prev.budgets || s.categories !== prev.categories || s.settings !== prev.settings) sync();
  });
  const timer = setInterval(() => {
    if (todayISO() !== useDailyStore.getState().today) sync();
  }, 30_000);
  const onVisible = () => document.visibilityState === 'visible' && sync();
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    unsubscribe();
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

/** Mes en curso (undefined solo hasta la primera sincronización). */
export const selectCurrentMonth = (s: DailyState) => s.months.find((m) => m.month === currentMonth());
