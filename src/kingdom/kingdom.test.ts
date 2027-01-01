import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type AppData } from '../domain/types';
import { caveArt, portrait, sceneArt } from './catalog';
import { DEFAULT_CONFIG, DEFAULT_GOAL, goalFor, parseConfig } from './config';
import { buildSnapshot, kingdomYears } from './homeLink';
import { computePoints, PLANS, priceWorks, resolveKingdom } from './rules';
import type { KingdomSnapshot } from './types';

const snapshot = (savings: number[], budgets: [number, number][][] = []): KingdomSnapshot => ({
  currency: 'USD',
  excludedCurrencies: [],
  savings: [0, ...savings].map((total, i) => ({ month: `2026-0${i + 1}`, total: total * 100 })),
  budgets: budgets.map((cats, i) => ({ month: `2026-0${i + 1}`, categories: cats.map(([b, s]) => ({ name: 'c', budget: b * 100, spent: s * 100 })) })),
});
const points = (s: KingdomSnapshot) => computePoints(s, DEFAULT_CONFIG.underBudget);
const kingdom = (s: KingdomSnapshot, goal = DEFAULT_GOAL) => resolveKingdom(s, goal, DEFAULT_CONFIG.underBudget);

describe('puntos', () => {
  it('cada dólar ahorrado es un punto', () => {
    expect(points(snapshot([250])).savings).toEqual({ amount: 25000, points: 250 });
    expect(points(snapshot([])).total).toBe(0);
  });

  it('lo que ya estaba ahorrado al empezar el año no suma', () => {
    const from = (totals: number[]) => points({ ...snapshot([]), savings: totals.map((t, i) => ({ month: `2026-0${i + 1}`, total: t * 100 })) }).savings.points;
    expect(from([5000, 5300])).toBe(300);
    expect(from([5000, 4000, 4900])).toBe(0);
  });

  it('retirar ahorros no quita puntos ni permite sumarlos dos veces', () => {
    expect(points(snapshot([500, 100, 500])).savings.points).toBe(500);
    expect(points(snapshot([500, 0])).savings.points).toBe(500);
  });

  it('da puntos por gastar menos de lo presupuestado, solo si hay presupuesto', () => {
    expect(points(snapshot([], [[[600, 450]], [[600, 550]]])).underBudget).toEqual({ amount: 20000, points: 100 });
    expect(points(snapshot([], [[[0, 0], [0, 80]]])).underBudget.points).toBe(0);
  });

  it('pasarse en una categoría no resta de las otras', () => {
    expect(points(snapshot([], [[[300, 100], [200, 900]]])).underBudget.points).toBe(100);
  });

  it('usa la configuración guardada y descarta una inválida', () => {
    const config = { goals: { 2026: 500000, 2028: 900000 }, underBudget: { every: 5000, points: 3 } };
    expect(computePoints(snapshot([], [[[300, 100]]]), config.underBudget).total).toBe(12);
    expect(parseConfig(JSON.stringify(config))).toEqual(config);
    expect([2025, 2026, 2027, 2028].map((y) => goalFor(config, y))).toEqual([DEFAULT_GOAL, 500000, 500000, 900000]);
    // Lo guardado por la versión anterior, sin meta, vuelve a los valores iniciales.
    for (const bad of ['{', JSON.stringify({ savings: { every: 10000, points: 10 }, underBudget: { every: 10000, points: 5 } }), JSON.stringify({ ...config, goals: { 2026: 0 } })]) {
      expect(parseConfig(bad)).toEqual(DEFAULT_CONFIG);
    }
  });
});

describe('obras', () => {
  it('los precios suman exactamente la meta de ahorro', () => {
    for (const goal of [12000, 777, 5000, 33333]) expect(priceWorks(goal * 100).reduce((s, w) => s + w.cost, 0)).toBe(goal);
    expect(priceWorks(DEFAULT_GOAL)[0]).toMatchObject({ id: 'castle-1', cost: 50 });
  });

  it('cumplir la meta completa el reino, sea cual sea', () => {
    expect(kingdom(snapshot([12000]))).toMatchObject({ rank: 'Reino legendario', current: null });
    expect(kingdom(snapshot([3000]), 300000).current).toBeNull();
    expect(kingdom(snapshot([11999])).current).toMatchObject({ work: { id: 'castle-4' }, remaining: 1 });
  });

  it('empieza vacío y los puntos completan las obras en orden, con una sola en curso', () => {
    expect(kingdom(snapshot([]))).toMatchObject({ rank: 'Tierra por fundar', current: { work: { id: 'castle-1' }, progress: 0 } });
    const k = kingdom(snapshot([80])); // torreón (50) y parte de las primeras casas (75)
    expect(k.works[0].progress).toBe(1);
    expect(k.current).toMatchObject({ work: { id: 'village-1' }, progress: 0.4, remaining: 45 });
    expect(k.works.slice(2).every((w) => w.progress === 0)).toBe(true);
  });

  it('hay una ilustración para cada etapa y obra, y los niveles van en orden', () => {
    const { works } = kingdom(snapshot([]));
    for (let done = 0; done <= PLANS.length; done++) {
      for (const progress of [0, 0.9]) {
        const state = works.map((w, i) => ({ ...w, remaining: i < done ? 0 : 1, progress }));
        expect(sceneArt({ works: state, current: state[done] ?? null }), `etapa ${done}`).toBeTruthy();
      }
    }
    for (const { id } of PLANS) expect(portrait(id), id).toBeTruthy();
    for (const place of ['castle', 'treasury', 'village', 'dock']) {
      const levels = PLANS.filter((w) => w.place === place).map((w) => w.level);
      expect(levels).toEqual(levels.map((_, i) => i + 1));
    }
  });
});

describe('cueva del tesoro', () => {
  const art = (level: number, saved: number) => caveArt(level, saved * 100, DEFAULT_GOAL).match(/d\dg\d+/)?.[0];

  it('el oro sube cada 10 % de la meta y una vez más al superarla', () => {
    expect([0, 1199, 1200, 11999, 12000, 12001, 50000].map((s) => art(4, s))).toEqual(['d4g0', 'd4g0', 'd4g1', 'd4g9', 'd4g10', 'd4g11', 'd4g11']);
  });

  it('hay una ilustración para todo ahorro posible en cada nivel, sin recortar el oro', () => {
    for (let saved = 0; saved <= 13000; saved += 50) {
      const level = kingdom(snapshot([saved])).works.filter((w) => w.work.place === 'treasury' && w.remaining === 0).length;
      for (let l = Math.max(1, level); l <= 4; l++) expect(art(l, saved), `nivel ${l}, ${saved}`).toBe(`d${l}g${saved > 12000 ? 11 : Math.floor(saved / 1200)}`);
    }
  });
});

describe('conexión con Home Finance', () => {
  const base = { createdAt: '', updatedAt: '' };
  const account = (id: string, currency = 'USD', archived = false) => ({ id, bank: id, currency, archived, createdAt: '' });
  const saved = (accountId: string, month: string, amount: number) => ({ id: `${month}:${accountId}`, accountId, month, amount: amount * 100 });
  const expense = (categoryId: string, date: string, amount: number, extra = {}) => ({ id: date + categoryId, type: 'expense' as const, description: 'x', categoryId, date, amount: amount * 100, ...base, ...extra });
  const category = (id: string, archived = false) => ({ id, name: id, color: '', type: 'expense' as const, archived, createdAt: '' });
  const budget = (month: string, categoryId: string, amount: number) => ({ id: `${month}:${categoryId}`, month, categoryId, amount: amount * 100 });
  const data = (d: Partial<AppData>) => ({ operations: [], categories: [category('comida'), category('luz')], budgets: [], savingsAccounts: [], savingsSnapshots: [], settings: DEFAULT_SETTINGS, ...d });
  const build = (d: Partial<AppData>, year = 2026, today = '2026-04') => buildSnapshot(data(d), year, today);

  it('sin datos no hay puntos', () => {
    expect(build({})).toEqual({ currency: 'USD', savings: [], excludedCurrencies: [], budgets: [] });
  });

  it('suma las cuentas arrastrando el último saldo e ignora el mes en curso y los futuros', () => {
    const s = build({ savingsAccounts: [account('a'), account('b')], savingsSnapshots: [saved('a', '2026-02', 100), saved('b', '2026-03', 50), saved('a', '2026-05', 777), saved('a', '2026-06', 999)] }, 2026, '2026-05');
    expect(s.savings).toEqual([{ month: '2026-02', total: 10000 }, { month: '2026-03', total: 15000 }, { month: '2026-04', total: 15000 }]);
  });

  it('lo ahorrado en el mes da puntos recién cuando el mes cierra, con el saldo final', () => {
    const at = (today: string, january: number) =>
      points(build({ savingsAccounts: [account('a')], savingsSnapshots: [saved('a', '2026-12', 1000), saved('a', '2027-01', january)] }, 2027, today)).savings.points;
    expect(at('2027-01', 1500)).toBe(0);
    expect(at('2027-02', 1500)).toBe(500);
    // La plata se movió antes de fin de mes.
    expect(at('2027-02', 1100)).toBe(100);
  });

  it('una cuenta eliminada cuenta solo hasta su último saldo', () => {
    const s = build({ savingsAccounts: [account('a', 'USD', true), account('b')], savingsSnapshots: [saved('a', '2026-02', 100), saved('b', '2026-03', 100)] }, 2026, '2026-05');
    expect(s.savings.map((m) => m.total)).toEqual([10000, 10000, 10000]);
  });

  it('convierte todo el año con la misma cotización y avisa si no hay ninguna', () => {
    const d = { savingsAccounts: [account('p', 'UYU')], savingsSnapshots: [saved('p', '2026-02', 4000)] };
    const fx = (date: string, rate: number) => expense('comida', date, 1, { currency: 'UYU', originalAmount: rate * 100, rate });
    expect(build({ ...d, operations: [fx('2026-02-10', 40), fx('2026-04-01', 50)] }, 2026, '2026-05').savings.map((m) => m.total)).toEqual([10000, 10000, 10000]);
    expect(build({ ...d, operations: [fx('2025-11-10', 50), fx('2026-02-10', 40)] }).savings[0].total).toBe(8000);
    expect(build(d, 2026, '2026-05')).toMatchObject({ savings: [{ total: 0 }, { total: 0 }, { total: 0 }], excludedCurrencies: ['UYU'] });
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

  it('cada año empieza de cero desde el saldo de diciembre', () => {
    const d = {
      savingsAccounts: [account('a')],
      savingsSnapshots: [saved('a', '2026-10', 1000), saved('a', '2026-12', 4000), saved('a', '2027-02', 4500)],
      budgets: [budget('2026-11', 'comida', 300)],
      operations: [expense('comida', '2026-12-05', 100), expense('comida', '2027-01-05', 200)],
    };
    const total = (year: number, today: string) => points(build(d, year, today));
    expect(total(2026, '2026-12')).toMatchObject({ savings: { points: 0 }, underBudget: { points: 0 } });
    expect(total(2027, '2027-01').total).toBe(0);
    // Diciembre se cierra en enero y suma en el reino de su año.
    expect(total(2026, '2027-01')).toMatchObject({ savings: { points: 3000 }, underBudget: { points: 100 } });
    expect(total(2027, '2027-02')).toMatchObject({ savings: { points: 0 }, underBudget: { points: 50 } });
    expect(total(2027, '2027-03')).toMatchObject({ savings: { points: 500 }, underBudget: { points: 50 } });
    expect(kingdomYears(data(d), '2027-02')).toEqual([2027, 2026]);
    expect(kingdomYears(data({}), '2027-02')).toEqual([2027]);
  });

  it('una categoría eliminada y sin gastos no suma', () => {
    const s = build({ categories: [category('comida', true), category('luz')], budgets: [budget('2026-01', 'comida', 300)], operations: [expense('luz', '2026-01-06', 40)] });
    expect(s.budgets[0].categories).toEqual([]);
  });
});
