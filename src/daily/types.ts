/**
 * Gastos diarios: registro de consumo del mes, independiente de la contabilidad de Home Finance.
 * Nada de este módulo genera ni modifica operaciones, presupuestos o categorías de la app principal.
 */
import type { Cents, ISODate, MonthKey } from '../domain/types';

export type PaymentMethod = 'cash' | 'debit' | 'credit' | 'other';

export const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Efectivo' },
  { value: 'debit', label: 'Débito' },
  { value: 'credit', label: 'Crédito' },
  { value: 'other', label: 'Otro' },
];

export const paymentLabel = (m: PaymentMethod) => PAYMENT_METHODS.find((p) => p.value === m)!.label;

/** Importe registrado en una moneda distinta de la del mes. */
export interface ForeignAmount {
  currency: string;
  originalAmount: Cents;
  /** "1 moneda fuerte = rate moneda débil", igual que en Home Finance. */
  rate: number;
}

export interface DailyExpense {
  id: string;
  date: ISODate;
  /** Siempre en la moneda del mes (`DailyMonth.currency`). */
  amount: Cents;
  categoryId: string;
  description?: string;
  method?: PaymentMethod;
  fx?: ForeignAmount;
  createdAt: string;
  updatedAt: string;
}

/** Categoría del seguimiento, asociada (o no) a una categoría de gasto de Home Finance. */
export interface DailyCategory {
  id: string;
  name: string;
  color: string;
  homeCategoryId: string | null;
  /** Quitada por el usuario, pero con gastos en el mes en curso. */
  archived: boolean;
}

/** Referencia al presupuesto de una categoría de Home Finance, tal como regía en el mes. */
export interface BudgetRef {
  homeCategoryId: string;
  /** Nombre de la categoría en Home Finance. */
  name: string;
  /** 0 si no tiene presupuesto. */
  amount: Cents;
}

/**
 * Un mes calendario. El del mes en curso se actualiza con los presupuestos y categorías vigentes;
 * al cambiar de mes deja de actualizarse, así que conserva los últimos valores que tuvo.
 */
export interface DailyMonth {
  month: MonthKey;
  currency: string;
  expenses: DailyExpense[];
  categories: DailyCategory[];
  budgets: BudgetRef[];
  createdAt: string;
}

export interface DailyData {
  categories: DailyCategory[];
  months: DailyMonth[];
}

/** Lo que el módulo necesita leer de Home Finance para un mes. */
export interface HomeRef {
  currency: string;
  /** Categorías de gasto vigentes con su presupuesto del mes (0 si no tienen). */
  categories: (BudgetRef & { color: string })[];
}
