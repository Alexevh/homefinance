import { useState } from 'react';
import { budgetStatus } from '../../domain/analytics';
import { formatMoneyIn, formatPercent } from '../../domain/money';
import type { GroupRow, MonthSummary, Spending } from '../calc';
import type { DailyCategory } from '../types';

/** Resumen e indicadores por categoría. Las que comparten presupuesto se muestran bajo una fila común. */
export function CategoryTable({ summary, currency }: { summary: MonthSummary; currency: string }) {
  const [asc, setAsc] = useState(false);
  const money = (v: number) => formatMoneyIn(v, currency);
  const sorted = <T,>(rows: T[]) => (asc ? [...rows].reverse() : rows);
  const live = !summary.closed;

  const spendingCells = (s: Spending) => (
    <>
      <td className="num"><strong>{money(s.spent)}</strong></td>
      <td className="num">{formatPercent(s.share)}</td>
    </>
  );
  const paceCells = (s: Spending, over = false) => (
    <>
      <td className="num">{money(s.dailyAverage)}</td>
      {live && <td className={`num ${over ? 'negative' : ''}`}>{money(s.projected)}</td>}
    </>
  );
  const nameCell = (c: DailyCategory, sub = false) => (
    <td className={sub ? 'daily-sub' : ''}>
      <span className="row" style={{ flexWrap: 'nowrap' }}>
        <span className="op-dot" style={{ background: c.color }} />
        {c.name}{c.archived ? ' (quitada)' : ''}
      </span>
    </td>
  );
  const groupRow = (g: GroupRow) => (
    <tr key={g.key}>
      {g.shared ? <td><strong>{g.name}</strong> <span className="small muted">presupuesto compartido</span></td> : nameCell(g.categories[0].category)}
      {spendingCells(g)}
      <td className="num">{g.budget > 0 ? money(g.budget) : <span className="muted">Sin presupuesto</span>}</td>
      <td className={`num ${g.available != null && g.available < 0 ? 'negative' : ''}`}>
        {g.available == null ? '—' : g.available < 0 ? `Excedido ${money(-g.available)}` : money(g.available)}
      </td>
      <td className="num">
        {g.ratio == null ? '—' : (
          <>
            {formatPercent(g.ratio)}
            <div className={`meter ${budgetStatus(g.spent, g.budget)}`} style={{ marginTop: 4 }}><span style={{ width: `${Math.min(100, g.ratio * 100)}%` }} /></div>
          </>
        )}
      </td>
      {paceCells(g, (g.projectedDiff ?? 0) > 0)}
    </tr>
  );

  return (
    <div className="card">
      <div className="card-header"><h2>Resumen por categoría</h2></div>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Categoría</th>
              <th className="num" aria-sort={asc ? 'ascending' : 'descending'}>
                <button className="daily-sort" onClick={() => setAsc(!asc)} title="Cambiar el orden">Gastado {asc ? '↑' : '↓'}</button>
              </th>
              <th className="num">% del total</th>
              <th className="num">Presupuesto</th>
              <th className="num">Disponible</th>
              <th className="num">Consumido</th>
              <th className="num">Promedio diario</th>
              {live && <th className="num">Proyección</th>}
            </tr>
          </thead>
          <tbody>
            {sorted(summary.groups).flatMap((g) => [
              groupRow(g),
              ...(g.shared
                ? sorted(g.categories).map((r) => (
                    <tr key={r.category.id}>
                      {nameCell(r.category, true)}
                      {spendingCells(r)}
                      <td colSpan={3} />
                      {paceCells(r)}
                    </tr>
                  ))
                : []),
            ])}
          </tbody>
        </table>
      </div>
    </div>
  );
}
