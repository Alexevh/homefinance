/** Configuración de puntos, guardada en este navegador aparte de los datos financieros. */
import { DEFAULT_CONFIG } from './rules';
import type { PointRule, PointsConfig } from './types';

const KEY = 'homefinance-kingdom-config';

const validRule = (r: unknown): r is PointRule => {
  const { every, points } = (r ?? {}) as PointRule;
  return Number.isSafeInteger(every) && every > 0 && Number.isSafeInteger(points) && points >= 0;
};

export function parseConfig(text: string | null): PointsConfig {
  try {
    const c = JSON.parse(text ?? 'null') as PointsConfig | null;
    if (c && validRule(c.savings) && validRule(c.underBudget)) return c;
  } catch {
    /* configuración dañada: se usa la inicial */
  }
  return DEFAULT_CONFIG;
}

export function loadConfig(): PointsConfig {
  try {
    return parseConfig(localStorage.getItem(KEY));
  } catch {
    return DEFAULT_CONFIG;
  }
}

export function saveConfig(config: PointsConfig) {
  try {
    localStorage.setItem(KEY, JSON.stringify(config));
  } catch {
    /* sin almacenamiento: vale hasta recargar */
  }
}
