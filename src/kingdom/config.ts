/** Configuración del reino, guardada en este navegador aparte de los datos financieros. */
import type { Cents } from '../domain/types';
import type { KingdomConfig, PointRule } from './types';

const KEY = 'homefinance-kingdom-config';

export const DEFAULT_GOAL: Cents = 12_000_00;
export const DEFAULT_CONFIG: KingdomConfig = { goals: {}, underBudget: { every: 100_00, points: 50 } };

/** Meta de un año: la propia o, si no tiene, la del último año anterior que la haya definido. */
export function goalFor({ goals }: KingdomConfig, year: number): Cents {
  const from = Object.keys(goals).map(Number).filter((y) => y <= year);
  return from.length ? goals[Math.max(...from)] : DEFAULT_GOAL;
}

const positive = (n: unknown) => Number.isSafeInteger(n) && (n as number) > 0;
const validRule = (r: PointRule | undefined) => !!r && positive(r.every) && Number.isSafeInteger(r.points) && r.points >= 0;

export function parseConfig(text: string | null): KingdomConfig {
  try {
    const c = JSON.parse(text ?? 'null') as KingdomConfig | null;
    if (c?.goals && Object.values(c.goals).every(positive) && validRule(c.underBudget)) return { goals: c.goals, underBudget: c.underBudget };
  } catch {
    /* configuración dañada: se usa la inicial */
  }
  return DEFAULT_CONFIG;
}

export function loadConfig(): KingdomConfig {
  try {
    return parseConfig(localStorage.getItem(KEY));
  } catch {
    return DEFAULT_CONFIG;
  }
}

const listeners = new Set<() => void>();
/** Avisa cuando cambia la meta. Devuelve la función de cierre. */
export function onConfigChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function saveConfig(config: KingdomConfig) {
  try {
    localStorage.setItem(KEY, JSON.stringify(config));
  } catch {
    /* sin almacenamiento: vale hasta recargar */
  }
  listeners.forEach((listener) => listener());
}
