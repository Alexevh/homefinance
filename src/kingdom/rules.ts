/** Reglas del reino: puntos y obras. Funciones puras. */
import type { Cents } from '../domain/types';
import type { KingdomSnapshot, KingdomState, LandmarkId, Points, PointRule, PointsConfig, PointsSource, Work, WorkState } from './types';

export const DEFAULT_CONFIG: PointsConfig = {
  savings: { every: 100_00, points: 10 },
  underBudget: { every: 100_00, points: 5 },
};

/** Orden en que se construye el reino. Los puntos completan una obra y siguen con la próxima. */
export const WORKS: Work[] = [
  { id: 'fountain', place: 'fountain', name: 'Fuente de la plaza', cost: 50 },
  { id: 'granary', place: 'granary', name: 'Granero', cost: 100 },
  { id: 'village-2', place: 'village', level: 2, name: 'Nuevas familias', cost: 120 },
  { id: 'market', place: 'market', name: 'Mercado', cost: 150 },
  { id: 'castle-2', place: 'castle', level: 2, name: 'Castillo de piedra', cost: 250 },
  { id: 'dock', place: 'dock', name: 'Muelle', cost: 200 },
  { id: 'treasury-2', place: 'treasury', level: 2, name: 'Sala del oro', cost: 250 },
  { id: 'forge', place: 'forge', name: 'Herrería', cost: 250 },
  { id: 'beacon', place: 'beacon', name: 'Faro', cost: 300 },
  { id: 'village-3', place: 'village', level: 3, name: 'Calles empedradas', cost: 350 },
  { id: 'gatehouse', place: 'gatehouse', name: 'Puerta de la muralla', cost: 350 },
  { id: 'castle-3', place: 'castle', level: 3, name: 'Murallas y torres', cost: 500 },
  { id: 'library', place: 'library', name: 'Gran biblioteca', cost: 500 },
  { id: 'treasury-3', place: 'treasury', level: 3, name: 'Bóveda acorazada', cost: 500 },
  { id: 'village-4', place: 'village', level: 4, name: 'Barrio de los artesanos', cost: 600 },
  { id: 'treasury-4', place: 'treasury', level: 4, name: 'Cámaras reales', cost: 700 },
  { id: 'arcane', place: 'arcane', name: 'Torre arcana', cost: 800 },
  { id: 'castle-4', place: 'castle', level: 4, name: 'Gran torre real', cost: 1200 },
];

const award = (amount: Cents, rule: PointRule): PointsSource => ({ amount, points: rule.every > 0 ? Math.floor(amount / rule.every) * rule.points : 0 });

export function computePoints(s: KingdomSnapshot, config: PointsConfig): Points {
  // Cuenta el máximo ahorrado: retirar no quita puntos, y retirar para volver a depositar no los duplica.
  const saved = Math.max(0, ...s.savings.map((m) => m.total));
  // Categoría por categoría: sin presupuesto no suma, y pasarse en una no resta de las otras.
  const under = s.budgets.reduce(
    (sum, m) => sum + m.categories.reduce((t, c) => t + (c.budget > 0 ? Math.max(0, c.budget - c.spent) : 0), 0),
    0,
  );
  const savings = award(saved, config.savings);
  const underBudget = award(under, config.underBudget);
  return { savings, underBudget, total: savings.points + underBudget.points };
}

const RANKS = [
  { from: 0, name: 'Aldea naciente' },
  { from: 5, name: 'Villa en crecimiento' },
  { from: 12, name: 'Ciudad próspera' },
  { from: WORKS.length, name: 'Reino legendario' },
];

export function resolveKingdom(snapshot: KingdomSnapshot, config: PointsConfig): KingdomState {
  const points = computePoints(snapshot, config);
  let left = points.total;
  const works = WORKS.map((work): WorkState => {
    const used = Math.min(left, work.cost);
    left -= used;
    return { work, progress: used / work.cost, remaining: work.cost - used };
  });
  const levels: Record<LandmarkId, number> = { castle: 1, treasury: 1, village: 1 };
  const done = works.filter((w) => w.remaining === 0);
  for (const { work } of done) if (work.level) levels[work.place] = work.level;
  return {
    rank: RANKS.filter((r) => done.length >= r.from).pop()!.name,
    points,
    works,
    current: works.find((w) => w.remaining > 0) ?? null,
    levels,
  };
}
