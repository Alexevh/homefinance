import { Link } from 'react-router-dom';
import { IconAlert, IconCheck, IconPlus } from '../../components/Icons';
import { budgetStatus } from '../../domain/analytics';
import { formatMoneyIn, formatPercent } from '../../domain/money';
import { summarize } from '../calc';
import { CategoryTable } from '../components/CategoryTable';
import { PaceCard } from '../components/PaceCard';
import { selectCurrentMonth, useDailyStore } from '../store';

export function DailyDashboard() {
  const month = useDailyStore(selectCurrentMonth)!;
  const today = useDailyStore((s) => s.today);
  const s = summarize(month, today);
  const money = (v: number) => formatMoneyIn(v, month.currency);
  const over = s.available != null && s.available < 0;
  const projectedOver = (s.projectedDiff ?? 0) > 0;

  return (
    <div className="stack">
      {s.available == null && (
        <div className="alert info">
          <span>
            Ninguna categoría del seguimiento tiene presupuesto este mes. <Link to="/presupuestos">Definilo en Presupuestos</Link> para
            ver cuánto te queda disponible.
          </span>
        </div>
      )}
      <div className="daily-kpis">
        <div className="card">
          <div className="kpi-label">{over ? 'Presupuesto superado' : 'Podés gastar por día'}</div>
          <div className={`kpi-value ${over ? 'negative' : ''}`}>{over ? money(-s.available!) : s.dailyAllowance != null ? money(s.dailyAllowance) : '—'}</div>
          <div className="kpi-sub">
            {over ? 'de exceso este mes' : s.dailyAllowance != null ? `hasta fin de mes, ${s.remaining === 1 ? 'último día' : `${s.remaining} días con hoy`}` : 'sin presupuesto'}
          </div>
        </div>
        <div className="card">
          <div className="kpi-label">Total gastado</div>
          <div className="kpi-value">{money(s.spent)}</div>
          {s.ratio != null ? (
            <>
              <div className={`meter ${budgetStatus(s.spent, s.budget)}`}><span style={{ width: `${Math.min(100, s.ratio * 100)}%` }} /></div>
              <div className="kpi-sub">{formatPercent(s.ratio)} del presupuesto</div>
            </>
          ) : (
            <div className="kpi-sub">{s.count} {s.count === 1 ? 'gasto' : 'gastos'}</div>
          )}
        </div>
        <div className="card">
          <div className="kpi-label">Disponible</div>
          <div className={`kpi-value ${over ? 'negative' : ''}`}>{s.available != null ? money(s.available) : '—'}</div>
          <div className="kpi-sub">{s.budget > 0 ? `de ${money(s.budget)} presupuestados` : 'sin presupuesto'}</div>
        </div>
        <div className="card">
          <div className="kpi-label">Promedio diario</div>
          <div className="kpi-value">{money(s.dailyAverage)}</div>
          <div className="kpi-sub">{s.elapsed} {s.elapsed === 1 ? 'día transcurrido' : 'días transcurridos'} · {s.remaining} por delante, con hoy</div>
        </div>
        <div className="card">
          <div className="kpi-label">Proyección al cierre <span className="badge estimate">Estimación</span></div>
          <div className={`kpi-value ${projectedOver ? 'negative' : ''}`}>{money(s.projected)}</div>
          {s.projectedDiff != null ? (
            <div style={{ marginTop: 4 }}>
              <span className={`badge ${projectedOver ? 'over' : 'ok'}`}>
                {projectedOver ? <><IconAlert /> {money(s.projectedDiff)} sobre el presupuesto</> : <><IconCheck /> {money(-s.projectedDiff)} por debajo</>}
              </span>
            </div>
          ) : (
            <div className="kpi-sub">al ritmo actual</div>
          )}
        </div>
      </div>

      {s.count === 0 && (
        <div className="card empty">
          Todavía no registraste gastos este mes.
          <div><Link className="btn btn-primary" to="/diario/registrar"><IconPlus /> Registrar gasto</Link></div>
        </div>
      )}
      <PaceCard month={month} summary={s} today={today} />
      <CategoryTable summary={s} currency={month.currency} />
    </div>
  );
}
