/** Importes siempre en centésimos (enteros). */
export type Cents = number;
/** Fecha calendario 'YYYY-MM-DD' (sin hora, sin zona horaria). */
export type ISODate = string;
/** Mes 'YYYY-MM'. */
export type MonthKey = string;

export type OperationType = 'income' | 'expense';

export interface Category {
  id: string;
  name: string;
  color: string;
  type: OperationType;
  /** Categoría eliminada por el usuario pero conservada para el historial. */
  archived: boolean;
  createdAt: string;
}

export interface Operation {
  id: string;
  type: OperationType;
  description: string;
  amount: Cents;
  categoryId: string;
  /** Fecha en que ocurrió (p. ej. fecha de la compra con tarjeta). */
  date: ISODate;
  /**
   * Fecha de pago, opcional: si existe, la operación se contabiliza en esta fecha (p. ej. compras con
   * tarjeta que se pagan el mes siguiente). `date` se conserva como fecha de la compra.
   */
  chargeDate?: ISODate;
  /** Gasto fijo que se repite todos los meses (UTE, alquiler, gastos comunes…). Se usa en la proyección. */
  recurring?: boolean;
  /** Solo gastos fijos: día del mes límite para pagarlo; activa el recordatorio de pago. */
  reminderDay?: number;
  /** Gasto registrado pero todavía no pagado (p. ej. una factura que llega antes del vencimiento). */
  unpaid?: boolean;
  /** Fecha de vencimiento de un gasto a pagar: mientras no se pague, se contabiliza en esta fecha. */
  dueDate?: ISODate;
  notes?: string;
  /**
   * Solo si la operación se registró en una moneda distinta de la principal:
   * moneda original, importe original (centésimos) y cotización usada
   * ("1 moneda fuerte = rate moneda débil"). `amount` está siempre en la moneda principal.
   */
  currency?: string;
  originalAmount?: Cents;
  rate?: number;
  createdAt: string;
  updatedAt: string;
}

/** Presupuesto de una categoría para un mes concreto. */
export interface Budget {
  id: string; // `${month}:${categoryId}`
  month: MonthKey;
  categoryId: string;
  amount: Cents;
}

/** Saldo inicial (dinero ya disponible al comenzar el mes, que NO es un ingreso del mes). */
export interface MonthBalance {
  month: MonthKey;
  openingBalance: Cents;
}

export interface Settings {
  /** Moneda principal: la de los totales, gráficas y presupuestos. */
  currency: string;
  locale: string;
  /** Permite registrar operaciones también en la moneda secundaria. */
  multiCurrency: boolean;
  secondaryCurrency: string;
  /** Último tipo de cambio usado (se precarga en el formulario). */
  lastRate: number | null;
  /** Días con cambios sin respaldar antes de recordar exportar una copia (0 = no recordar). */
  backupReminderDays: number;
}

export const DEFAULT_SETTINGS: Settings = {
  currency: 'USD',
  locale: 'es-UY',
  multiCurrency: true,
  secondaryCurrency: 'UYU',
  lastRate: null,
  backupReminderDays: 14,
};

/** Completa ajustes guardados por versiones anteriores y corrige combinaciones inválidas. */
export function normalizeSettings(s: Partial<Settings> | undefined): Settings {
  const out: Settings = { ...DEFAULT_SETTINGS, ...(s ?? {}) };
  if (out.secondaryCurrency === out.currency) out.secondaryCurrency = out.currency === 'UYU' ? 'USD' : 'UYU';
  if (out.lastRate != null && !(out.lastRate > 0)) out.lastRate = null;
  if (!Number.isInteger(out.backupReminderDays) || out.backupReminderDays < 0) out.backupReminderDays = DEFAULT_SETTINGS.backupReminderDays;
  return out;
}

/** Cuenta de ahorro (banco, moneda). Sus saldos se registran mes a mes. */
export interface SavingsAccount {
  id: string;
  bank: string;
  /** Nombre opcional para distinguir cuentas del mismo banco (p. ej. "Caja de ahorro"). */
  name?: string;
  currency: string;
  /** Eliminada por el usuario: se oculta pero se conserva su historial. */
  archived: boolean;
  createdAt: string;
}

/** Saldo de una cuenta de ahorro en un mes (en la moneda de la cuenta). */
export interface SavingsSnapshot {
  id: string; // `${month}:${accountId}`
  accountId: string;
  month: MonthKey;
  amount: Cents;
}

/**
 * Gasto fijo mensual (UTE, alquiler, gastos comunes…). El importe varía cada mes: los pagos se registran
 * como operaciones normales y se reconocen por categoría y descripción.
 */
export interface FixedExpense {
  id: string;
  description: string;
  categoryId: string;
  /** Moneda en que se suele pagar. */
  currency: string;
  /** Día límite de pago (1-31); si existe, se muestra en "Pagos pendientes". */
  reminderDay?: number;
  /** Pausado: no se proyecta ni se recuerda. */
  active: boolean;
  createdAt: string;
}

export interface AppData {
  categories: Category[];
  operations: Operation[];
  budgets: Budget[];
  monthBalances: MonthBalance[];
  savingsAccounts: SavingsAccount[];
  savingsSnapshots: SavingsSnapshot[];
  fixedExpenses: FixedExpense[];
  settings: Settings;
}
