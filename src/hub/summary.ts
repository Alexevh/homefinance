import { monthOf } from '../domain/dates';
import type { Cents, ISODate } from '../domain/types';
import { kingdomYears, savingsGoalMetIn, type HomeData } from '../kingdom/homeLink';
import type { DailyMonth } from '../daily/types';
import type { HubEvent, HubSummaryInput } from './hub-client';

export const HUB_APP_ID = 'homefinance';

/** Resumen para Personal Hub: solo qué se registró y cuándo. Nunca importes, descripciones, categorías ni bancos. */
export function hubSummary(home: HomeData, daily: DailyMonth[], today: ISODate, goalOf: (year: number) => Cents): HubSummaryInput {
  const { operations, savingsAccounts, savingsSnapshots } = home;
  const month = monthOf(today);
  const expenses = daily.flatMap((m) => m.expenses);
  const active = savingsAccounts.filter((a) => !a.archived);
  const updated = active.filter((a) => savingsSnapshots.some((s) => s.accountId === a.id && s.month === month)).length;
  const recentEvents: HubEvent[] = [
    ...operations.map((o) => ({
      id: `op-${o.id}`,
      date: o.date,
      description: o.type === 'income' ? 'Ingreso registrado' : 'Gasto registrado',
      category: o.type === 'income' ? 'ingreso' : 'gasto',
    })),
    ...expenses.map((e) => ({ id: `diario-${e.id}`, date: e.date, description: 'Gasto diario registrado', category: 'gasto' })),
    // Los saldos no guardan el día en que se cargaron, solo el mes.
    ...[...new Set(savingsSnapshots.map((s) => s.month))].map((m) => ({ id: `ahorro-${m}`, date: `${m}-01`, description: 'Saldos de ahorro actualizados', category: 'ahorro' })),
    ...kingdomYears(home, month).flatMap((year) => {
      const met = savingsGoalMetIn(home, year, goalOf(year), month);
      return met ? [{ id: `meta-ahorro-${year}`, date: `${met}-01`, description: `Meta de ahorro de ${year} cumplida`, category: 'hito' }] : [];
    }),
  ];
  return {
    appId: HUB_APP_ID,
    appName: 'Finanzas del Hogar',
    appDescription: 'Ingresos, gastos y ahorro de la casa.',
    appUrl: 'https://alexevh.github.io/homefinance/',
    icon: 'coins',
    stats: {
      'Movimientos del mes': operations.filter((o) => monthOf(o.date) === month).length,
      'Gastos diarios del mes': expenses.filter((e) => monthOf(e.date) === month).length,
      'Pagos pendientes': operations.filter((o) => o.unpaid).length,
    },
    goals: active.length
      ? [{ id: `ahorro-${month}`, name: 'Saldos de ahorro del mes', current: updated, target: active.length, unit: 'cuentas', completed: updated === active.length }]
      : [],
    recentEvents,
  };
}
