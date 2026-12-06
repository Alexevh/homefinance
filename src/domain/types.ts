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
  date: ISODate;
  notes?: string;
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
  currency: string;
  locale: string;
}

export const DEFAULT_SETTINGS: Settings = { currency: 'UYU', locale: 'es-UY' };

export interface AppData {
  categories: Category[];
  operations: Operation[];
  budgets: Budget[];
  monthBalances: MonthBalance[];
  settings: Settings;
}
