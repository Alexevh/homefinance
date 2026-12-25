import { useState } from 'react';
import { Empty } from '../../components/ui';
import { filterExpenses } from '../calc';
import { ExpenseForm } from '../components/ExpenseForm';
import { ExpenseList } from '../components/ExpenseList';
import { selectCurrentMonth, useDailyStore } from '../store';

export function DailyRegister() {
  const month = useDailyStore(selectCurrentMonth)!;
  const today = useDailyStore((s) => s.today);
  // Tras guardar, el formulario se reinicia y queda listo para el siguiente gasto.
  const [saved, setSaved] = useState(0);
  const todays = filterExpenses(month.expenses, { date: today });

  return (
    <div className="grid grid-3-2" style={{ alignItems: 'start' }}>
      <div className="card">
        <ExpenseForm key={`${month.month}-${month.currency}-${saved}`} onSaved={() => setSaved((n) => n + 1)} />
      </div>
      <div className="card">
        <div className="card-header" style={{ marginBottom: 0 }}><h2>Hoy</h2></div>
        {todays.length ? <ExpenseList month={month} expenses={todays} /> : <Empty>Sin gastos registrados hoy.</Empty>}
      </div>
    </div>
  );
}
