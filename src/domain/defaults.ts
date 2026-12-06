import type { Category, OperationType } from './types';

/** Paleta de colores sugerida para categorías (orden fijo). */
export const CATEGORY_COLORS = [
  '#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17',
  '#6a4ce2', '#ec4647', '#0f4a96', '#8a6d3b', '#5f6b7a', '#b04fc4',
];

const DEFAULT_EXPENSE: [string, string, string][] = [
  ['exp-alimentos', 'Alimentos y bebidas', '#257de0'],
  ['exp-vivienda', 'Vivienda', '#f47230'],
  ['exp-servicios', 'Servicios y utilidades', '#00b894'],
  ['exp-transporte', 'Transporte', '#f2a600'],
  ['exp-salud', 'Salud', '#ee7fac'],
  ['exp-educacion', 'Educación', '#008a17'],
  ['exp-entretenimiento', 'Entretenimiento', '#6a4ce2'],
  ['exp-vestimenta', 'Vestimenta', '#ec4647'],
  ['exp-hogar', 'Hogar y limpieza', '#0f4a96'],
  ['exp-hijos', 'Hijos y familia', '#8a6d3b'],
  ['exp-impuestos', 'Impuestos', '#b04fc4'],
  ['exp-otros', 'Otros', '#5f6b7a'],
];

const DEFAULT_INCOME: [string, string, string][] = [
  ['inc-sueldo', 'Sueldo', '#008a17'],
  ['inc-extra', 'Ingresos extra', '#00b894'],
  ['inc-otros', 'Otros ingresos', '#5f6b7a'],
];

export function defaultCategories(): Category[] {
  const now = new Date().toISOString();
  const mk = (type: OperationType) => ([id, name, color]: [string, string, string]): Category => ({
    id, name, color, type, archived: false, createdAt: now,
  });
  return [...DEFAULT_EXPENSE.map(mk('expense')), ...DEFAULT_INCOME.map(mk('income'))];
}

/**
 * Categorías precargadas agregadas en versiones posteriores, por versión de semilla.
 * Se incorporan una única vez a instalaciones existentes (si el usuario no tiene ya una igual).
 */
export const DEFAULTS_VERSION = 2;
export const ADDED_DEFAULTS: { version: number; ids: string[] }[] = [{ version: 2, ids: ['exp-impuestos'] }];

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
