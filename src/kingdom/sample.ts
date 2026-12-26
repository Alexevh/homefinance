/** Datos de ejemplo para validar el diseño. No salen de Home Finance ni se guardan. */
import { addMonths } from '../domain/dates';
import type { KingdomSnapshot } from './types';

const SCENARIOS = {
  nascent: { saved: 1900, months: 2 },
  growing: { saved: 9600, months: 6 },
  prosperous: { saved: 36000, months: 14 },
  legendary: { saved: 75000, months: 30 },
};

export type ScenarioId = keyof typeof SCENARIOS;
export const SCENARIO_OPTIONS: { value: ScenarioId; label: string }[] = [
  { value: 'nascent', label: 'Comienzo' },
  { value: 'growing', label: 'En crecimiento' },
  { value: 'prosperous', label: 'Próspero' },
  { value: 'legendary', label: 'Legendario' },
];

export function sampleSnapshot(id: ScenarioId): KingdomSnapshot {
  const { saved, months } = SCENARIOS[id];
  const keys = Array.from({ length: months }, (_, i) => addMonths('2026-12', i - months));
  return {
    currency: 'USD',
    savings: keys.map((month, i) => ({ month, total: Math.round((saved * (i + 1)) / months) * 100 })),
    budgets: keys.map((month, i) => ({
      month,
      categories: [
        { name: 'Alimentos y bebidas', budget: 600_00, spent: (470 + ((i * 37) % 90)) * 100 },
        { name: 'Transporte', budget: 200_00, spent: (150 + ((i * 53) % 80)) * 100 },
        { name: 'Entretenimiento', budget: 0, spent: 120_00 },
      ],
    })),
  };
}
