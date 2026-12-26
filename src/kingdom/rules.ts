/** Reglas del reino: puntos y obras. Funciones puras. */
import type { Cents } from '../domain/types';
import type { KingdomSnapshot, KingdomState, Plan, Points, PointRule, Work, WorkState } from './types';

/** Cada unidad de la moneda principal ahorrada (100 centésimos) es un punto. */
const CENTS_PER_POINT = 100;

/**
 * Orden en que se construye el reino. Los puntos completan una obra y siguen con la próxima.
 * `share` es cuánto pesa cada una en el total: su precio en puntos sale de la meta de ahorro.
 */
export const PLANS: Plan[] = [
  { id: 'castle-1', place: 'castle', level: 1, name: 'Torreón', share: 10 },
  { id: 'village-1', place: 'village', level: 1, name: 'Primeras casas', share: 15 },
  { id: 'fountain', place: 'fountain', name: 'Plaza y fuente', share: 20 },
  { id: 'fields', place: 'fields', name: 'Sembrados', share: 20 },
  { id: 'granary', place: 'granary', name: 'Granero', share: 30 },
  { id: 'village-2', place: 'village', level: 2, name: 'Nuevas familias', share: 40 },
  { id: 'market', place: 'market', name: 'Mercado', share: 45 },
  { id: 'castle-2', place: 'castle', level: 2, name: 'Castillo de piedra', share: 80 },
  { id: 'treasury-1', place: 'treasury', level: 1, name: 'Cueva del tesoro', share: 50 },
  { id: 'dock-1', place: 'dock', level: 1, name: 'Muelle', share: 60 },
  { id: 'forge', place: 'forge', name: 'Herrería', share: 65 },
  { id: 'village-3', place: 'village', level: 3, name: 'Calles empedradas', share: 80 },
  { id: 'dock-2', place: 'dock', level: 2, name: 'Primer barco', share: 80 },
  { id: 'treasury-2', place: 'treasury', level: 2, name: 'Sala del oro', share: 90 },
  { id: 'gatehouse', place: 'gatehouse', name: 'Puerta de la muralla', share: 100 },
  { id: 'beacon', place: 'beacon', name: 'Faro', share: 100 },
  { id: 'castle-3', place: 'castle', level: 3, name: 'Murallas y torres', share: 160 },
  { id: 'library', place: 'library', name: 'Gran biblioteca', share: 130 },
  { id: 'treasury-3', place: 'treasury', level: 3, name: 'Bóveda acorazada', share: 140 },
  { id: 'village-4', place: 'village', level: 4, name: 'Barrio de los artesanos', share: 150 },
  { id: 'dock-3', place: 'dock', level: 3, name: 'Flota del reino', share: 160 },
  { id: 'arcane', place: 'arcane', name: 'Torre arcana', share: 180 },
  { id: 'treasury-4', place: 'treasury', level: 4, name: 'Cámaras reales', share: 225 },
  { id: 'castle-4', place: 'castle', level: 4, name: 'Gran torre real', share: 370 },
];

/** Obras con su precio: juntas cuestan exactamente los puntos que da cumplir la meta de ahorro. */
export function priceWorks(goal: Cents): Work[] {
  const total = PLANS.reduce((s, p) => s + p.share, 0);
  const points = Math.floor(goal / CENTS_PER_POINT);
  let shares = 0;
  let spent = 0;
  return PLANS.map(({ share, ...plan }) => {
    shares += share;
    // Se redondea el acumulado para que la suma no se desvíe.
    const upTo = Math.round((points * shares) / total);
    const cost = upTo - spent;
    spent = upTo;
    return { ...plan, cost };
  });
}

export function computePoints(s: KingdomSnapshot, rule: PointRule): Points {
  // Cuenta lo máximo que se superó el punto de partida: retirar no quita puntos, y volver a depositar no los duplica.
  const saved = s.savings.length ? Math.max(...s.savings.map((m) => m.total)) - s.savings[0].total : 0;
  // Categoría por categoría: sin presupuesto no suma, y pasarse en una no resta de las otras.
  const under = s.budgets.reduce(
    (sum, m) => sum + m.categories.reduce((t, c) => t + (c.budget > 0 ? Math.max(0, c.budget - c.spent) : 0), 0),
    0,
  );
  const savings = { amount: saved, points: Math.floor(saved / CENTS_PER_POINT) };
  const underBudget = { amount: under, points: rule.every > 0 ? Math.floor(under / rule.every) * rule.points : 0 };
  return { savings, underBudget, total: savings.points + underBudget.points };
}

const RANKS = [
  { from: 0, name: 'Tierra por fundar' },
  { from: 1, name: 'Aldea naciente' },
  { from: 8, name: 'Villa en crecimiento' },
  { from: 17, name: 'Ciudad próspera' },
  { from: PLANS.length, name: 'Reino legendario' },
];

export function resolveKingdom(snapshot: KingdomSnapshot, goal: Cents, rule: PointRule): KingdomState {
  const points = computePoints(snapshot, rule);
  let left = points.total;
  const works = priceWorks(goal).map((work): WorkState => {
    const used = Math.min(left, work.cost);
    left -= used;
    return { work, progress: work.cost ? used / work.cost : 1, remaining: work.cost - used };
  });
  const done = works.filter((w) => w.remaining === 0).length;
  return {
    rank: RANKS.filter((r) => done >= r.from).pop()!.name,
    points,
    works,
    current: works.find((w) => w.remaining > 0) ?? null,
  };
}
