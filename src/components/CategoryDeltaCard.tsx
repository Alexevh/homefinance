import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { categoryDeltas, elapsedDays } from '../domain/analytics';
import { addMonths, daysInMonth, formatMonth } from '../domain/dates';
import { formatMoney, formatPercent } from '../domain/money';
import type { MonthKey } from '../domain/types';
import { useFinanceStore } from '../store/useFinanceStore';
import { Empty, Segmented } from './ui';

const VISIBLE = 8;

const signed = (c: number) => `${c > 0 ? '+' : c < 0 ? '−' : ''}${formatMoney(Math.abs(c))}`;

/**
 * Qué cambió respecto del mes anterior: diferencia de gasto por categoría (barras divergentes),
 * ordenada por impacto. Rojo = se gastó más, verde = se gastó menos.
 */
export function CategoryDeltaCard({ month, today }: { month: MonthKey; today: string }) {
  const operations = useFinanceStore((s) => s.operations);
  const categories = useFinanceStore((s) => s.categories);
  const navigate = useNavigate();
  const [mode, setMode] = useState<'sameDays' | 'full'>('sameDays');
  const [showAll, setShowAll] = useState(false);
  const d = useMemo(() => categoryDeltas(operations, categories, month, today, mode), [operations, categories, month, today, mode]);
  const prev = addMonths(month, -1);
  const prevName = formatMonth(prev).toLowerCase();
  const elapsed = elapsedDays(month, today);
  const partial = elapsed > 0 && elapsed < daysInMonth(month);
  const max = Math.max(1, ...d.rows.map((r) => Math.abs(r.delta)));
  const rows = showAll ? d.rows : d.rows.slice(0, VISIBLE);
  const totalDelta = d.currentTotal - d.previousTotal;

  return (
    <div className="card">
      <div className="card-header">
        <h2>Cambios vs. {prevName}</h2>
        {partial && (
          <Segmented
            value={mode}
            onChange={setMode}
            options={[
              { value: 'sameDays', label: 'Mismo período' },
              { value: 'full', label: 'Mes completo' },
            ]}
          />
        )}
      </div>
      <p className="small muted" style={{ marginTop: -6, marginBottom: 12 }}>
        {d.mode === 'sameDays'
          ? `Gasto por categoría en ${d.days === 1 ? 'el primer día' : `los primeros ${d.days} días`} de cada mes.`
          : `Gasto por categoría de ${formatMonth(month).toLowerCase()}${partial ? ' (hasta hoy)' : ''} vs. todo ${prevName}.`}{' '}
        Rojo: gastaste más · verde: gastaste menos.
      </p>

      {d.previousTotal === 0 ? (
        d.mode === 'sameDays' ? (
          <Empty
            action={
              <button className="btn btn-sm" onClick={() => setMode('full')}>Comparar con todo {prevName}</button>
            }
          >
            No hay gastos en {d.days === 1 ? 'el primer día' : `los primeros ${d.days} días`} de {prevName}.
          </Empty>
        ) : (
          <Empty>No hay gastos en {prevName} para comparar.</Empty>
        )
      ) : d.rows.length === 0 ? (
        <Empty>Gastaste lo mismo en todas las categorías.</Empty>
      ) : (
        <>
          <ul className="delta-list" aria-label={`Diferencias por categoría respecto de ${prevName}`}>
            {rows.map((r) => {
              const width = `${(Math.abs(r.delta) / max) * 50}%`;
              const more = r.delta > 0;
              return (
                <li
                  key={r.categoryId}
                  className="delta-row"
                  role="button"
                  tabIndex={0}
                  title={`${formatMonth(month)}: ${formatMoney(r.current)} · ${formatMonth(prev)}: ${formatMoney(r.previous)}`}
                  onClick={() => navigate(`/movimientos?mes=${month}&tipo=expense&categoria=${encodeURIComponent(r.categoryId)}`)}
                  onKeyDown={(e) => e.key === 'Enter' && navigate(`/movimientos?mes=${month}&tipo=expense&categoria=${encodeURIComponent(r.categoryId)}`)}
                >
                  <span className="delta-name">
                    <span className="op-dot" style={{ background: r.color }} aria-hidden />
                    {r.name}
                  </span>
                  <span className="delta-track" aria-hidden>
                    <span className="delta-axis" />
                    <span className={`delta-bar ${more ? 'more' : 'less'}`} style={more ? { left: '50%', width } : { right: '50%', width }} />
                  </span>
                  <span className={`delta-amount ${more ? 'negative' : 'positive'}`}>
                    {signed(r.delta)}
                    <span className="small muted">
                      {formatMoney(r.current)} vs {formatMoney(r.previous)}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
          {d.rows.length > VISIBLE && (
            <button className="btn btn-ghost btn-sm" style={{ marginTop: 6 }} onClick={() => setShowAll((v) => !v)}>
              {showAll ? 'Ver menos' : `Ver todas (${d.rows.length})`}
            </button>
          )}
          <div className="delta-total">
            <span>Total de gastos</span>
            <span className={totalDelta > 0 ? 'negative' : totalDelta < 0 ? 'positive' : ''}>
              <strong>{signed(totalDelta)}</strong>
              {d.previousTotal > 0 && ` (${totalDelta > 0 ? '+' : ''}${formatPercent(totalDelta / d.previousTotal)})`}
              <span className="small muted"> · {formatMoney(d.currentTotal)} vs {formatMoney(d.previousTotal)}</span>
            </span>
          </div>
        </>
      )}
    </div>
  );
}
