/**
 * Estado centralizado (Zustand). Cada acción persiste primero en IndexedDB
 * y luego actualiza el estado en memoria, de modo que la UI nunca muestra
 * datos que no se hayan guardado.
 */
import { create } from 'zustand';
import { getBackupMeta, loadAll, putBackupMeta, repo, requestPersistentStorage } from '../db/database';
import { afterBackup, afterChange, EMPTY_BACKUP_META, snooze, type BackupMeta } from '../domain/backup';
import { defaultCategories, newId } from '../domain/defaults';
import { mergeData, type MergeStats } from '../domain/importExport';
import { setMoneyFormat } from '../domain/money';
import { snapshotId } from '../domain/savings';
import { convertToPrimary } from '../domain/fx';
import { matchesFixed, sameRecurring } from '../domain/analytics';
import type {
  AppData,
  Budget,
  Category,
  Cents,
  FixedExpense,
  ISODate,
  MonthKey,
  Operation,
  OperationType,
  SavingsAccount,
  SavingsSnapshot,
  Settings,
} from '../domain/types';
import { DEFAULT_SETTINGS } from '../domain/types';

export interface OperationInput {
  id?: string;
  type: OperationType;
  description: string;
  amount: Cents;
  categoryId: string;
  date: ISODate;
  /** Fecha de pago opcional (se contabiliza en esa fecha). */
  chargeDate?: ISODate;
  /** Gasto fijo mensual. */
  recurring?: boolean;
  /** Día límite de pago (solo gastos fijos). */
  reminderDay?: number;
  /** Gasto a pagar: registrado pero todavía no pagado, con su vencimiento. */
  unpaid?: boolean;
  dueDate?: ISODate;
  notes?: string;
  /** Si se registró en otra moneda: moneda, importe original y cotización. */
  fx?: { currency: string; originalAmount: Cents; rate: number };
}

export interface CategoryInput {
  id?: string;
  name: string;
  color: string;
  type: OperationType;
}

export interface SavingsAccountInput {
  id?: string;
  bank: string;
  name?: string;
  currency: string;
  /** Saldo inicial (solo al crear): se registra en el mes indicado. */
  initial?: { month: MonthKey; amount: Cents };
}

export interface FixedExpenseInput {
  id?: string;
  description: string;
  categoryId: string;
  currency: string;
  reminderDay?: number;
  active?: boolean;
}

export interface QuickAddState {
  open: boolean;
  editing?: Operation;
  preset?: Partial<OperationInput>;
  /** Moneda inicial del formulario (p. ej. la del gasto fijo del mes pasado). */
  presetCurrency?: string;
  /** Texto de ayuda bajo el importe (p. ej. el importe del mes pasado). */
  hint?: string;
}

interface Toast {
  id: number;
  message: string;
  kind: 'success' | 'error' | 'info';
}

interface FinanceState extends AppData {
  status: 'loading' | 'ready' | 'error';
  error?: string;
  quickAdd: QuickAddState;
  toasts: Toast[];
  /** Estado del respaldo (interno, no se exporta). */
  backup: BackupMeta;

  init(): Promise<void>;
  saveOperation(input: OperationInput): Promise<Operation>;
  deleteOperation(id: string): Promise<void>;
  /** Alta de varias operaciones de una vez (importación). */
  addOperations(inputs: OperationInput[]): Promise<number>;
  /** Asigna (o quita, con null) la fecha de pago a varias operaciones. */
  setChargeDate(ids: string[], chargeDate: ISODate | null): Promise<void>;
  /**
   * Marca un gasto a pagar como pagado en la fecha indicada (pasa a contabilizarse en esa fecha).
   * `paidAmount` (opcional) es el importe realmente pagado, en la moneda del gasto.
   */
  /** `rate`: cotización del día del pago (en moneda secundaria, o en la principal cuando se debitó de la cuenta en la principal una factura en la secundaria). */
  markPaid(id: string, paidDate: ISODate, paidAmount?: Cents, rate?: number): Promise<void>;
  saveCategory(input: CategoryInput): Promise<Category>;
  /** Archiva si tiene historial; elimina si nunca se usó. */
  deleteCategory(id: string): Promise<'archived' | 'deleted'>;
  restoreCategory(id: string): Promise<void>;
  setMonthBudgets(month: MonthKey, entries: { categoryId: string; amount: Cents }[]): Promise<void>;
  clearMonthBudgets(month: MonthKey): Promise<void>;
  setOpeningBalance(month: MonthKey, amount: Cents): Promise<void>;
  saveSavingsAccount(input: SavingsAccountInput): Promise<SavingsAccount>;
  /** Archiva la cuenta si tiene saldos registrados (conserva el historial); si no, la elimina. */
  deleteSavingsAccount(id: string): Promise<'archived' | 'deleted'>;
  /** Registra los saldos de un mes. `amount: null` borra el registro de ese mes. */
  setSavingsSnapshots(month: MonthKey, entries: { accountId: string; amount: Cents | null }[]): Promise<void>;
  saveFixedExpense(input: FixedExpenseInput): Promise<FixedExpense>;
  /** Elimina el gasto fijo; sus pagos quedan como gastos normales (se les quita la marca de fijo). */
  deleteFixedExpense(id: string): Promise<void>;
  updateSettings(s: Partial<Settings>): Promise<void>;
  importData(incoming: AppData, mode: 'replace' | 'merge'): Promise<MergeStats | null>;
  /** Reemplaza todos los datos por una versión transformada (p. ej. tras un cambio de moneda). */
  replaceData(next: AppData): Promise<void>;
  resetAll(): Promise<void>;
  /** Registra que se exportó una copia. */
  markBackedUp(): Promise<void>;
  /** Pospone el recordatorio de respaldo un día. */
  snoozeBackup(): Promise<void>;

  openQuickAdd(opts?: { editing?: Operation; preset?: Partial<OperationInput>; presetCurrency?: string; hint?: string }): void;
  closeQuickAdd(): void;
  toast(message: string, kind?: Toast['kind']): void;
  dismissToast(id: number): void;
}

let toastSeq = 0;

export const useFinanceStore = create<FinanceState>((set, get) => {
  /** Ejecuta una escritura y muestra un error si falla. */
  async function guarded<T>(fn: () => Promise<T>): Promise<T> {
    try {
      const result = await fn();
      void noteChange();
      return result;
    } catch (e) {
      console.error(e);
      get().toast('No se pudo guardar el cambio en el navegador.', 'error');
      throw e;
    }
  }

  /** Registra el primer cambio posterior a la última copia (para el recordatorio de respaldo). */
  async function noteChange() {
    const current = get().backup;
    const next = afterChange(current, new Date());
    if (next === current) return;
    set({ backup: next });
    try {
      await putBackupMeta(next);
    } catch (e) {
      console.error(e);
    }
  }

  /**
   * Gastos marcados como fijos: si no existe el gasto fijo correspondiente, se crea.
   * Con `updateReminder`, el día límite del gasto fijo pasa a ser el indicado en la operación.
   */
  async function syncFixed(ops: Operation[], reminders: Map<string, number | undefined> | null) {
    const primary = get().settings.currency;
    let list = [...get().fixedExpenses];
    const changed: FixedExpense[] = [];
    for (const o of ops) {
      if (o.type !== 'expense' || !o.recurring) continue;
      const existing = list.find((f) => matchesFixed(f, o));
      if (!existing) {
        const created: FixedExpense = {
          id: newId(),
          description: o.description,
          categoryId: o.categoryId,
          currency: o.currency ?? primary,
          reminderDay: reminders?.get(o.id) ?? o.reminderDay,
          active: true,
          createdAt: new Date().toISOString(),
        };
        list = [...list, created];
        changed.push(created);
      } else if (reminders && reminders.has(o.id) && reminders.get(o.id) !== existing.reminderDay) {
        const updated = { ...existing, reminderDay: reminders.get(o.id) };
        list = list.map((f) => (f.id === existing.id ? updated : f));
        changed.push(updated);
      }
    }
    if (!changed.length) return;
    await guarded(async () => {
      for (const f of changed) await repo.putFixedExpense(f);
    });
    set({ fixedExpenses: list });
  }

  return {
    categories: [],
    operations: [],
    budgets: [],
    monthBalances: [],
    savingsAccounts: [],
    savingsSnapshots: [],
    fixedExpenses: [],
    settings: DEFAULT_SETTINGS,
    status: 'loading',
    quickAdd: { open: false },
    toasts: [],
    backup: EMPTY_BACKUP_META,

    async init() {
      try {
        const data = await loadAll();
        const backup = await getBackupMeta();
        setMoneyFormat(data.settings.locale, data.settings.currency);
        set({ ...data, backup, status: 'ready' });
        void requestPersistentStorage();
      } catch (e) {
        console.error(e);
        set({ status: 'error', error: e instanceof Error ? e.message : String(e) });
      }
    },

    async saveOperation(input) {
      const now = new Date().toISOString();
      const existing = input.id ? get().operations.find((o) => o.id === input.id) : undefined;
      const op: Operation = {
        id: existing?.id ?? newId(),
        type: input.type,
        description: input.description.trim(),
        amount: input.amount,
        categoryId: input.categoryId,
        date: input.date,
        ...(input.chargeDate && input.chargeDate !== input.date ? { chargeDate: input.chargeDate } : {}),
        ...(input.recurring && input.type === 'expense' ? { recurring: true } : {}),
        ...(input.recurring && input.type === 'expense' && input.reminderDay ? { reminderDay: input.reminderDay } : {}),
        ...(input.unpaid && input.type === 'expense' && input.dueDate ? { unpaid: true, dueDate: input.dueDate } : {}),
        notes: input.notes?.trim() || undefined,
        ...(input.fx ? { currency: input.fx.currency, originalAmount: input.fx.originalAmount, rate: input.fx.rate } : {}),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      // Recuerda la cotización para precargarla la próxima vez.
      const settings = get().settings;
      const nextSettings = input.fx && input.fx.rate !== settings.lastRate ? { ...settings, lastRate: input.fx.rate } : null;
      await guarded(async () => {
        await repo.putOperation(op);
        if (nextSettings) await repo.putSettings(nextSettings);
      });
      set((s) => ({
        operations: existing ? s.operations.map((o) => (o.id === op.id ? op : o)) : [...s.operations, op],
        ...(nextSettings ? { settings: nextSettings } : {}),
      }));
      // La casilla "Gasto fijo" crea el gasto fijo si no existe y actualiza su día límite.
      if (op.recurring) await syncFixed([op], new Map([[op.id, input.reminderDay]]));
      return op;
    },

    async addOperations(inputs) {
      if (inputs.length === 0) return 0;
      const now = new Date().toISOString();
      const ops: Operation[] = inputs.map((input) => ({
        id: newId(),
        type: input.type,
        description: input.description.trim(),
        amount: input.amount,
        categoryId: input.categoryId,
        date: input.date,
        ...(input.chargeDate && input.chargeDate !== input.date ? { chargeDate: input.chargeDate } : {}),
        ...(input.recurring && input.type === 'expense' ? { recurring: true } : {}),
        ...(input.recurring && input.type === 'expense' && input.reminderDay ? { reminderDay: input.reminderDay } : {}),
        ...(input.unpaid && input.type === 'expense' && input.dueDate ? { unpaid: true, dueDate: input.dueDate } : {}),
        notes: input.notes?.trim() || undefined,
        ...(input.fx ? { currency: input.fx.currency, originalAmount: input.fx.originalAmount, rate: input.fx.rate } : {}),
        createdAt: now,
        updatedAt: now,
      }));
      const fxRate = inputs.find((i) => i.fx)?.fx?.rate;
      const settings = get().settings;
      const nextSettings = fxRate && fxRate !== settings.lastRate ? { ...settings, lastRate: fxRate } : null;
      await guarded(async () => {
        await repo.putOperations(ops);
        if (nextSettings) await repo.putSettings(nextSettings);
      });
      set((s) => ({ operations: [...s.operations, ...ops], ...(nextSettings ? { settings: nextSettings } : {}) }));
      await syncFixed(ops, null);
      return ops.length;
    },

    async markPaid(id, paidDate, paidAmount, rate) {
      const o = get().operations.find((x) => x.id === id);
      if (!o) return;
      const { unpaid: _u, chargeDate: _c, ...rest } = o;
      const settings = get().settings;
      const primary = settings.currency;
      // Importe pagado (en la moneda del gasto) y cotización del día del pago (si se indicó).
      const amt = paidAmount ?? (o.currency && o.originalAmount != null ? o.originalAmount : o.amount);
      const r = rate ?? o.rate;
      const foreign = !!o.currency && o.currency !== primary && o.originalAmount != null && r != null;
      const amounts = foreign
        ? { originalAmount: amt, amount: convertToPrimary(amt, o.currency!, primary, r!), rate: r }
        : r != null
          ? { currency: primary, originalAmount: amt, amount: amt, rate: r }
          : { amount: amt };
      // Se conserva el vencimiento como dato; se contabiliza en la fecha de pago.
      const paid: Operation = { ...rest, ...amounts, ...(paidDate !== o.date ? { chargeDate: paidDate } : {}), updatedAt: new Date().toISOString() };
      const nextSettings = rate != null && rate !== settings.lastRate ? { ...settings, lastRate: rate } : null;
      await guarded(async () => {
        await repo.putOperation(paid);
        if (nextSettings) await repo.putSettings(nextSettings);
      });
      set((s) => ({ operations: s.operations.map((x) => (x.id === id ? paid : x)), ...(nextSettings ? { settings: nextSettings } : {}) }));
    },

    async setChargeDate(ids, chargeDate) {
      const set_ = new Set(ids);
      const now = new Date().toISOString();
      const updated = get()
        .operations.filter((o) => set_.has(o.id))
        .map((o) => {
          const { chargeDate: _old, ...rest } = o;
          return chargeDate && chargeDate !== o.date ? { ...rest, chargeDate, updatedAt: now } : { ...rest, updatedAt: now };
        });
      await guarded(() => repo.putOperations(updated));
      const byId = new Map(updated.map((o) => [o.id, o]));
      set((s) => ({ operations: s.operations.map((o) => byId.get(o.id) ?? o) }));
    },

    async deleteOperation(id) {
      await guarded(() => repo.deleteOperation(id));
      set((s) => ({ operations: s.operations.filter((o) => o.id !== id) }));
    },

    async saveCategory(input) {
      const existing = input.id ? get().categories.find((c) => c.id === input.id) : undefined;
      const cat: Category = {
        id: existing?.id ?? newId(),
        name: input.name.trim(),
        color: input.color,
        // El tipo no se cambia si ya tiene operaciones, para no mezclar historial.
        type: existing && get().operations.some((o) => o.categoryId === existing.id) ? existing.type : input.type,
        archived: existing?.archived ?? false,
        createdAt: existing?.createdAt ?? new Date().toISOString(),
      };
      await guarded(() => repo.putCategory(cat));
      set((s) => ({
        categories: existing ? s.categories.map((c) => (c.id === cat.id ? cat : c)) : [...s.categories, cat],
      }));
      return cat;
    },

    async deleteCategory(id) {
      const { operations, budgets, categories } = get();
      const cat = categories.find((c) => c.id === id);
      if (!cat) return 'deleted';
      const used = operations.some((o) => o.categoryId === id) || budgets.some((b) => b.categoryId === id && b.amount > 0);
      if (used) {
        const archived = { ...cat, archived: true };
        await guarded(() => repo.putCategory(archived));
        set((s) => ({ categories: s.categories.map((c) => (c.id === id ? archived : c)) }));
        return 'archived';
      }
      const budgetIds = budgets.filter((b) => b.categoryId === id).map((b) => b.id);
      await guarded(async () => {
        await repo.deleteCategory(id);
        if (budgetIds.length) await repo.deleteBudgets(budgetIds);
      });
      set((s) => ({
        categories: s.categories.filter((c) => c.id !== id),
        budgets: s.budgets.filter((b) => b.categoryId !== id),
      }));
      return 'deleted';
    },

    async restoreCategory(id) {
      const cat = get().categories.find((c) => c.id === id);
      if (!cat) return;
      const restored = { ...cat, archived: false };
      await guarded(() => repo.putCategory(restored));
      set((s) => ({ categories: s.categories.map((c) => (c.id === id ? restored : c)) }));
    },

    async setMonthBudgets(month, entries) {
      // Se guardan también los ceros: así un mes con presupuesto explícito no hereda del anterior.
      const rows: Budget[] = entries.map((e) => ({
        id: `${month}:${e.categoryId}`,
        month,
        categoryId: e.categoryId,
        amount: e.amount,
      }));
      const stale = get().budgets.filter((b) => b.month === month && !rows.some((r) => r.id === b.id)).map((b) => b.id);
      await guarded(async () => {
        if (stale.length) await repo.deleteBudgets(stale);
        await repo.putBudgets(rows);
      });
      set((s) => ({ budgets: [...s.budgets.filter((b) => b.month !== month), ...rows] }));
    },

    async clearMonthBudgets(month) {
      const ids = get().budgets.filter((b) => b.month === month).map((b) => b.id);
      await guarded(() => repo.deleteBudgets(ids));
      set((s) => ({ budgets: s.budgets.filter((b) => b.month !== month) }));
    },

    async setOpeningBalance(month, amount) {
      if (amount === 0) {
        await guarded(() => repo.deleteMonthBalance(month));
        set((s) => ({ monthBalances: s.monthBalances.filter((b) => b.month !== month) }));
        return;
      }
      const row = { month, openingBalance: amount };
      await guarded(() => repo.putMonthBalance(row));
      set((s) => ({ monthBalances: [...s.monthBalances.filter((b) => b.month !== month), row] }));
    },

    async saveSavingsAccount(input) {
      const existing = input.id ? get().savingsAccounts.find((a) => a.id === input.id) : undefined;
      const account: SavingsAccount = {
        id: existing?.id ?? newId(),
        bank: input.bank.trim(),
        name: input.name?.trim() || undefined,
        // La moneda no cambia si ya hay saldos registrados (mezclaría historiales).
        currency: existing && get().savingsSnapshots.some((s) => s.accountId === existing.id) ? existing.currency : input.currency,
        archived: existing?.archived ?? false,
        createdAt: existing?.createdAt ?? new Date().toISOString(),
      };
      const initial: SavingsSnapshot | null =
        !existing && input.initial
          ? { id: snapshotId(input.initial.month, account.id), accountId: account.id, month: input.initial.month, amount: input.initial.amount }
          : null;
      await guarded(async () => {
        await repo.putSavingsAccount(account);
        if (initial) await repo.putSavingsSnapshots([initial]);
      });
      set((s) => ({
        savingsAccounts: existing ? s.savingsAccounts.map((a) => (a.id === account.id ? account : a)) : [...s.savingsAccounts, account],
        savingsSnapshots: initial ? [...s.savingsSnapshots, initial] : s.savingsSnapshots,
      }));
      return account;
    },

    async deleteSavingsAccount(id) {
      const account = get().savingsAccounts.find((a) => a.id === id);
      if (!account) return 'deleted';
      if (get().savingsSnapshots.some((s) => s.accountId === id)) {
        const archived = { ...account, archived: true };
        await guarded(() => repo.putSavingsAccount(archived));
        set((s) => ({ savingsAccounts: s.savingsAccounts.map((a) => (a.id === id ? archived : a)) }));
        return 'archived';
      }
      await guarded(() => repo.deleteSavingsAccount(id));
      set((s) => ({ savingsAccounts: s.savingsAccounts.filter((a) => a.id !== id) }));
      return 'deleted';
    },

    async setSavingsSnapshots(month, entries) {
      const puts: SavingsSnapshot[] = entries
        .filter((e) => e.amount != null)
        .map((e) => ({ id: snapshotId(month, e.accountId), accountId: e.accountId, month, amount: e.amount! }));
      const dels = entries.filter((e) => e.amount == null).map((e) => snapshotId(month, e.accountId));
      await guarded(async () => {
        if (puts.length) await repo.putSavingsSnapshots(puts);
        if (dels.length) await repo.deleteSavingsSnapshots(dels);
      });
      const touched = new Set([...puts.map((p) => p.id), ...dels]);
      set((s) => ({ savingsSnapshots: [...s.savingsSnapshots.filter((x) => !touched.has(x.id)), ...puts] }));
    },

    async saveFixedExpense(input) {
      const existing = input.id ? get().fixedExpenses.find((f) => f.id === input.id) : undefined;
      const fixed: FixedExpense = {
        id: existing?.id ?? newId(),
        description: input.description.trim(),
        categoryId: input.categoryId,
        currency: input.currency,
        reminderDay: input.reminderDay || undefined,
        active: input.active ?? existing?.active ?? true,
        createdAt: existing?.createdAt ?? new Date().toISOString(),
      };
      await guarded(() => repo.putFixedExpense(fixed));
      set((s) => ({
        fixedExpenses: existing ? s.fixedExpenses.map((f) => (f.id === fixed.id ? fixed : f)) : [...s.fixedExpenses, fixed],
      }));
      return fixed;
    },

    async deleteFixedExpense(id) {
      const fixed = get().fixedExpenses.find((f) => f.id === id);
      if (!fixed) return;
      // Sus pagos quedan como gastos normales: se les quita la marca de fijo (y el día límite heredado).
      const now = new Date().toISOString();
      const others = get().fixedExpenses.filter((f) => f.id !== id);
      const touched = get()
        .operations.filter((o) => o.recurring && sameRecurring(fixed, o) && !others.some((f) => matchesFixed(f, o)))
        .map((o) => {
          const { recurring: _r, reminderDay: _d, ...rest } = o;
          return { ...rest, updatedAt: now };
        });
      await guarded(async () => {
        await repo.deleteFixedExpense(id);
        if (touched.length) await repo.putOperations(touched);
      });
      const byId = new Map(touched.map((o) => [o.id, o]));
      set((s) => ({ fixedExpenses: others, operations: s.operations.map((o) => byId.get(o.id) ?? o) }));
    },

    async updateSettings(partial) {
      const settings = { ...get().settings, ...partial };
      await guarded(() => repo.putSettings(settings));
      setMoneyFormat(settings.locale, settings.currency);
      set({ settings });
    },

    async importData(incoming, mode) {
      const s = get();
      const current: AppData = {
        categories: s.categories,
        operations: s.operations,
        budgets: s.budgets,
        monthBalances: s.monthBalances,
        savingsAccounts: s.savingsAccounts,
        savingsSnapshots: s.savingsSnapshots,
        fixedExpenses: s.fixedExpenses,
        settings: s.settings,
      };
      let next: AppData;
      let stats: MergeStats | null = null;
      if (mode === 'replace') {
        next = incoming;
      } else {
        const merged = mergeData(current, incoming);
        next = merged.data;
        stats = merged.stats;
      }
      await guarded(() => repo.replaceAll(next));
      setMoneyFormat(next.settings.locale, next.settings.currency);
      set({ ...next });
      return stats;
    },

    async replaceData(next) {
      await guarded(() => repo.replaceAll(next));
      setMoneyFormat(next.settings.locale, next.settings.currency);
      set({ ...next });
    },

    async resetAll() {
      const fresh: AppData = {
        categories: defaultCategories(),
        operations: [],
        budgets: [],
        monthBalances: [],
        savingsAccounts: [],
        savingsSnapshots: [],
        fixedExpenses: [],
        settings: DEFAULT_SETTINGS,
      };
      await guarded(() => repo.replaceAll(fresh));
      setMoneyFormat(fresh.settings.locale, fresh.settings.currency);
      set({ ...fresh });
    },

    async markBackedUp() {
      const next = afterBackup(new Date());
      set({ backup: next });
      await putBackupMeta(next);
    },

    async snoozeBackup() {
      const next = snooze(get().backup, new Date());
      set({ backup: next });
      await putBackupMeta(next);
    },

    openQuickAdd(opts) {
      set({ quickAdd: { open: true, editing: opts?.editing, preset: opts?.preset, presetCurrency: opts?.presetCurrency, hint: opts?.hint } });
    },
    closeQuickAdd() {
      set({ quickAdd: { open: false } });
    },
    toast(message, kind = 'success') {
      const id = ++toastSeq;
      set((s) => ({ toasts: [...s.toasts, { id, message, kind }] }));
      setTimeout(() => get().dismissToast(id), kind === 'error' ? 6000 : 3000);
    },
    dismissToast(id) {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    },
  };
});

/** Datos exportables actuales. */
export function selectAppData(s: FinanceState): AppData {
  return {
    categories: s.categories,
    operations: s.operations,
    budgets: s.budgets,
    monthBalances: s.monthBalances,
    savingsAccounts: s.savingsAccounts,
    savingsSnapshots: s.savingsSnapshots,
    fixedExpenses: s.fixedExpenses,
    settings: s.settings,
  };
}
