import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type AppData } from '../domain/types';
import { portrait, sceneArt } from './catalog';
import { parseConfig } from './config';
import { buildSnapshot } from './homeLink';
import { computePoints, DEFAULT_CONFIG, resolveKingdom, WORKS } from './rules';
import type { KingdomSnapshot } from './types';

const snapshot = (savings: number[], budgets: [number, number][][] = []): KingdomSnapshot => ({
  currency: 'USD',
  excludedCurrencies: [],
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

  it('con todos los puntos el reino queda completo', () => {
    const k = resolveKingdom(snapshot([71700]), DEFAULT_CONFIG);
    expect(k).toMatchObject({ rank: 'Reino legendario', current: null, levels: { castle: 4, treasury: 4, village: 4 } });
  });

  it('hay una ilustración para cada etapa, obra y lugar', () => {
    const works = resolveKingdom(snapshot([]), DEFAULT_CONFIG).works;
    for (let done = 0; done <= WORKS.length; done++) {
      for (const progress of [0, 0.9]) {
        const state = works.map((w, i) => ({ ...w, remaining: i < done ? 0 : 1, progress }));
        expect(sceneArt({ works: state, current: state[done] ?? null }), `etapa ${done}`).toBeTruthy();
      }
    }
    for (const id of [...WORKS.map((w) => w.id), 'castle-1', 'treasury-1', 'village-1']) expect(portrait(id), id).toBeTruthy();
    for (const place of ['castle', 'treasury', 'village']) expect(WORKS.filter((w) => w.place === place).map((w) => w.level)).toEqual([2, 3, 4]);
  });
});

describe('conexión con Home Finance', () => {
  const base = { createdAt: '', updatedAt: '' };
  const account = (id: string, currency = 'USD', archived = false) => ({ id, bank: id, currency, archived, createdAt: '' });
  const saved = (accountId: string, month: string, amount: number) => ({ id: `${month}:${accountId}`, accountId, month, amount: amount * 100 });
  const expense = (categoryId: string, date: string, amount: number, extra = {}) => ({ id: date + categoryId, type: 'expense' as const, description: 'x', categoryId, date, amount: amount * 100, ...base, ...extra });
  const category = (id: string, archived = false) => ({ id, name: id, color: '', type: 'expense' as const, archived, createdAt: '' });
  const budget = (month: string, categoryId: string, amount: number) => ({ id: `${month}:${categoryId}`, month, categoryId, amount: amount * 100 });
  const build = (d: Partial<AppData>) =>
    buildSnapshot({ operations: [], categories: [category('comida'), category('luz')], budgets: [], savingsAccounts: [], savingsSnapshots: [], settings: DEFAULT_SETTINGS, ...d }, '2026-04');

  it('sin datos no hay puntos', () => {
    expect(build({})).toEqual({ currency: 'USD', savings: [], excludedCurrencies: [], budgets: [] });
  });

  it('suma las cuentas arrastrando el último saldo e ignora meses futuros', () => {
    const s = build({ savingsAccounts: [account('a'), account('b')], savingsSnapshots: [saved('a', '2026-02', 100), saved('b', '2026-03', 50), saved('a', '2026-06', 999)] });
    expect(s.savings).toEqual([{ month: '2026-02', total: 10000 }, { month: '2026-03', total: 15000 }, { month: '2026-04', total: 15000 }]);
  });

  it('una cuenta eliminada cuenta solo hasta su último saldo', () => {
    const s = build({ savingsAccounts: [account('a', 'USD', true), account('b')], savingsSnapshots: [saved('a', '2026-02', 100), saved('b', '2026-03', 100)] });
    expect(s.savings.map((m) => m.total)).toEqual([10000, 10000, 10000]);
  });

  it('convierte cada mes con la cotización de entonces y avisa si no hay ninguna', () => {
    const d = { savingsAccounts: [account('p', 'UYU')], savingsSnapshots: [saved('p', '2026-02', 4000)] };
    const fx = (date: string, rate: number) => expense('comida', date, 1, { currency: 'UYU', originalAmount: rate * 100, rate });
    expect(build({ ...d, operations: [fx('2026-02-10', 40), fx('2026-04-01', 50)] }).savings.map((m) => m.total)).toEqual([10000, 10000, 8000]);
    expect(build(d)).toMatchObject({ savings: [{ total: 0 }, { total: 0 }, { total: 0 }], excludedCurrencies: ['UYU'] });
  });

  it('toma presupuestos y gastos de meses cerrados con movimientos', () => {
    const s = build({
      budgets: [budget('2026-01', 'comida', 300), budget('2026-01', 'luz', 0)],
      // Febrero no tiene gastos; abril está en curso. La compra de marzo se paga con la tarjeta en abril.
      operations: [expense('comida', '2026-01-05', 120), expense('luz', '2026-01-06', 40), expense('luz', '2026-03-06', 40), expense('comida', '2026-03-30', 90, { chargeDate: '2026-04-10' })],
    });
    expect(s.budgets).toEqual([
      { month: '2026-01', categories: [{ name: 'comida', budget: 30000, spent: 12000 }] },
      { month: '2026-03', categories: [{ name: 'comida', budget: 30000, spent: 0 }] },
    ]);
  });

  it('una categoría eliminada y sin gastos no suma', () => {
    const s = build({ categories: [category('comida', true), category('luz')], budgets: [budget('2026-01', 'comida', 300)], operations: [expense('luz', '2026-01-06', 40)] });
    expect(s.budgets[0].categories).toEqual([]);
  });
});
