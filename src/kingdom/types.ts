/**
 * Kingdom of Prosperity: el ahorro y el gasto por debajo del presupuesto dan puntos, y los puntos
 * levantan un reino.
 *
 * La gamificación no conoce Home Finance: recibe un `KingdomSnapshot`, que arma `homeLink.ts` leyendo los
 * saldos de ahorro y los presupuestos, y devuelve el estado del reino. Nada de esto se guarda.
 */
import type { Cents, MonthKey } from '../domain/types';

/** Construcciones que se levantan de cero. */
export type BuildingId = 'fields' | 'granary' | 'forge' | 'library' | 'arcane' | 'market' | 'fountain' | 'beacon' | 'gatehouse';
/** Lugares que se amplían por niveles. */
export type LandmarkId = 'castle' | 'treasury' | 'village' | 'dock';
export type PlaceId = BuildingId | LandmarkId;

export interface KingdomSnapshot {
  currency: string;
  /** Total ahorrado al cierre de cada mes ya cerrado del año. El primero es el punto de partida: lo que ya había. */
  savings: { month: MonthKey; total: Cents }[];
  /** Monedas de ahorro que no se pudieron convertir por falta de tipo de cambio. */
  excludedCurrencies: string[];
  /** Presupuesto y gasto por categoría de los meses ya cerrados. */
  budgets: { month: MonthKey; categories: { name: string; budget: Cents; spent: Cents }[] }[];
}

/** "Cada `every` de dinero son `points` puntos". */
export interface PointRule {
  every: Cents;
  points: number;
}

export interface KingdomConfig {
  /** Meta de ahorro por año, en la moneda principal. */
  goals: Record<number, Cents>;
  underBudget: PointRule;
}

export interface PointsSource {
  amount: Cents;
  points: number;
}

export interface Points {
  savings: PointsSource;
  underBudget: PointsSource;
  total: number;
}

/** Una obra: levantar un edificio o ampliar un lugar hasta un nivel. */
type WorkBase = { id: string; name: string } & ({ place: BuildingId; level?: undefined } | { place: LandmarkId; level: number });
export type Plan = WorkBase & { share: number };
export type Work = WorkBase & { cost: number };

export interface WorkState {
  work: Work;
  /** De 0 a 1. */
  progress: number;
  /** Puntos que faltan para terminarla, una vez que le toque el turno. */
  remaining: number;
}

export interface KingdomState {
  rank: string;
  points: Points;
  works: WorkState[];
  /** La obra en curso; null si el reino está completo. */
  current: WorkState | null;
}
