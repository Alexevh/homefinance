import { describe, expect, it } from 'vitest';
import { ART, PLACES } from './catalog';
import { parseConfig } from './config';
import { computePoints, DEFAULT_CONFIG, resolveKingdom, WORKS } from './rules';
import { sampleSnapshot, SCENARIO_OPTIONS } from './sample';
import type { KingdomSnapshot } from './types';

const snapshot = (savings: number[], budgets: [number, number][][] = []): KingdomSnapshot => ({
  currency: 'USD',
  savings: savings.map((total, i) => ({ month: `2026-0${i + 1}`, total: total * 100 })),
  budgets: budgets.map((cats, i) => ({ month: `2026-0${i + 1}`, categories: cats.map(([b, s]) => ({ name: 'c', budget: b * 100, spent: s * 100 })) })),
});
const points = (s: KingdomSnapshot) => computePoints(s, DEFAULT_CONFIG);

describe('puntos', () => {
  it('da puntos por cada 100 ahorrados completos', () => {
    expect(points(snapshot([250])).savings).toEqual({ amount: 25000, points: 20 });
    expect(points(snapshot([])).total).toBe(0);
  });

  it('retirar ahorros no quita puntos ni permite sumarlos dos veces', () => {
    expect(points(snapshot([500, 100, 500])).savings.points).toBe(50);
    expect(points(snapshot([500, 0])).savings.points).toBe(50);
  });

  it('da puntos por gastar menos de lo presupuestado, solo si hay presupuesto', () => {
    expect(points(snapshot([], [[[600, 450]], [[600, 550]]])).underBudget).toEqual({ amount: 20000, points: 10 });
    expect(points(snapshot([], [[[0, 0], [0, 80]]])).underBudget.points).toBe(0);
  });

  it('pasarse en una categoría no resta de las otras', () => {
    expect(points(snapshot([], [[[300, 100], [200, 900]]])).underBudget.points).toBe(10);
  });

  it('usa la configuración y descarta una inválida', () => {
    const config = { savings: { every: 5000, points: 3 }, underBudget: { every: 10000, points: 0 } };
    expect(computePoints(snapshot([200], [[[300, 100]]]), config).total).toBe(12);
    expect(parseConfig(JSON.stringify(config))).toEqual(config);
    expect(parseConfig('{')).toEqual(DEFAULT_CONFIG);
    expect(parseConfig(JSON.stringify({ ...config, savings: { every: 0, points: 1 } }))).toEqual(DEFAULT_CONFIG);
  });
});

describe('obras', () => {
  it('los puntos completan las obras en orden, con una sola en curso', () => {
    const k = resolveKingdom(snapshot([1000]), DEFAULT_CONFIG); // 100 puntos: fuente (50) y medio granero
    expect(k.works[0].progress).toBe(1);
    expect(k.current).toMatchObject({ work: { id: 'granary' }, progress: 0.5, remaining: 50 });
    expect(k.works.slice(2).every((w) => w.progress === 0)).toBe(true);
  });

  it('los ejemplos recorren todos los rangos y el último completa el reino', () => {
    const states = SCENARIO_OPTIONS.map((s) => resolveKingdom(sampleSnapshot(s.value), DEFAULT_CONFIG));
    expect(states.map((s) => s.rank)).toEqual(['Aldea naciente', 'Villa en crecimiento', 'Ciudad próspera', 'Reino legendario']);
    expect(states[3]).toMatchObject({ current: null, levels: { castle: 4, treasury: 4, village: 4 } });
  });

  it('los niveles van en orden y cada lugar tiene su ilustración', () => {
    for (const place of ['castle', 'treasury', 'village']) {
      expect(WORKS.filter((w) => w.place === place).map((w) => w.level)).toEqual([2, 3, 4]);
    }
    for (const p of Object.values(PLACES)) for (const a of p.art) expect(ART[a], a).toBeDefined();
  });
});
