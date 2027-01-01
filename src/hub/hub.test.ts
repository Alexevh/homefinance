import { describe, expect, it } from 'vitest';
import type { DailyMonth } from '../daily/types';
import { DEFAULT_SETTINGS, type AppData, type Operation } from '../domain/types';
import { hubSummary } from './summary';

const op = (p: Partial<Operation>): Operation => ({ id: 'a', type: 'expense', description: 'Farmacia', amount: 987654, categoryId: 'exp-salud', date: '2026-12-05', createdAt: '', updatedAt: '', ...p });
const account = (id: string, archived = false) => ({ id, bank: 'Banco Secreto', currency: 'USD', archived, createdAt: '' });

const home = (p: Partial<AppData>) => ({ operations: [], categories: [], budgets: [], savingsAccounts: [], savingsSnapshots: [], settings: DEFAULT_SETTINGS, ...p }) as unknown as AppData;

describe('resumen para Personal Hub', () => {
  it('publica actividad sin importes ni descripciones', () => {
    const data = home({
      operations: [op({}), op({ id: 'b', type: 'income', date: '2026-11-30' }), op({ id: 'c', unpaid: true, dueDate: '2027-01-10' })],
      savingsAccounts: [account('x'), account('y'), account('z', true)],
      savingsSnapshots: [{ id: '2026-12:x', accountId: 'x', month: '2026-12', amount: 555555 }, { id: '2026-12:z', accountId: 'z', month: '2026-12', amount: 1 }],
    });
    const daily = [{ month: '2026-12', expenses: [{ id: 'd', date: '2026-12-06', amount: 444444, description: 'Café' }] }] as unknown as DailyMonth[];
    const s = hubSummary(data, daily, '2026-12-29', () => 1_000_00);
    expect(s.recentEvents?.map((e) => [e.id, e.category])).toEqual([['op-a', 'gasto'], ['op-b', 'ingreso'], ['op-c', 'gasto'], ['diario-d', 'gasto'], ['ahorro-2026-12', 'ahorro']]);
    expect(s.stats).toEqual({ 'Movimientos del mes': 2, 'Gastos diarios del mes': 1, 'Pagos pendientes': 1 });
    expect(s.goals?.[0]).toMatchObject({ current: 1, target: 2, completed: false });
    expect(JSON.stringify(s)).not.toMatch(/987654|555555|444444|Farmacia|Café|Secreto|exp-salud/);
  });

  it('sin datos no inventa objetivos', () => {
    expect(hubSummary(home({}), [], '2026-12-29', () => 1_000_00)).toMatchObject({ goals: [], recentEvents: [] });
  });

  it('avisa el mes en que se llegó a la meta de ahorro de cada año, sin importes', () => {
    const saved = (month: string, amount: number) => ({ id: `${month}:x`, accountId: 'x', month, amount: amount * 100 });
    const data = home({ savingsAccounts: [{ ...account('x'), currency: DEFAULT_SETTINGS.currency }], savingsSnapshots: [saved('2026-12', 5000), saved('2027-02', 5600), saved('2027-04', 6000), saved('2027-05', 5100), saved('2028-02', 5900)] });
    const marks = (today: string, goal = 1_000_00) => hubSummary(data, [], today, () => goal).recentEvents?.filter((e) => e.category === 'hito');
    expect(marks('2027-03-10')).toEqual([]);
    // Abril llega a la meta, pero cuenta recién al cerrar.
    expect(marks('2027-04-30')).toEqual([]);
    const met = [{ id: 'meta-ahorro-2027', date: '2027-04-01', description: 'Meta de ahorro de 2027 cumplida', category: 'hito' }];
    expect(marks('2027-05-01')).toEqual(met);
    expect(marks('2027-06-10')).toEqual(met);
    expect(marks('2028-03-10')).toEqual(met);
    expect(marks('2027-06-10', 1_001_00)).toEqual([]);
  });
});
