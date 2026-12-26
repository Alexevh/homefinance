import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { IconDownload, IconTag } from '../../components/Icons';
import { Modal } from '../../components/ui';
import { formatMonth, monthOf } from '../../domain/dates';
import { parseRate, quotePair, rateToInput } from '../../domain/fx';
import { useFinanceStore } from '../../store/useFinanceStore';
import { selectCurrentMonth, useDailyStore } from '../store';
import { BackupDialog } from './BackupDialog';
import { CategoriesDialog } from './CategoriesDialog';
import { attempt } from './attempt';
import '../daily.css';

const TABS = [
  { to: '/diario', label: 'Dashboard', end: true },
  { to: '/diario/registrar', label: 'Registrar' },
  { to: '/diario/movimientos', label: 'Movimientos' },
  { to: '/diario/historial', label: 'Historial' },
  { to: '/diario/expedicion', label: 'Expedición' },
];

/** Marco común de las secciones. */
export function DailyLayout() {
  const status = useDailyStore((s) => s.status);
  const error = useDailyStore((s) => s.error);
  const today = useDailyStore((s) => s.today);
  const month = useDailyStore(selectCurrentMonth);
  const [dialog, setDialog] = useState<'categories' | 'backup' | null>(null);

  return (
    <>
      <div className="page-header" style={{ marginBottom: 12 }}>
        <div>
          <h1>Gastos diarios</h1>
          <p className="subtitle">{formatMonth(monthOf(today))} · seguimiento de consumo, no afecta tus movimientos</p>
        </div>
        {month && (
          <div className="row">
            <button className="btn btn-sm" onClick={() => setDialog('categories')}><IconTag /> Categorías</button>
            <button className="btn btn-sm" onClick={() => setDialog('backup')}><IconDownload /> Respaldo</button>
          </div>
        )}
      </div>
      <nav className="daily-tabs" aria-label="Secciones de gastos diarios">
        {TABS.map((t) => <NavLink key={t.to} to={t.to} end={t.end}>{t.label}</NavLink>)}
      </nav>

      {status === 'error' && (
        <div className="alert error" style={{ marginBottom: 16 }}>
          <span><strong>No se pudieron leer los gastos diarios.</strong> Recargá la página para reintentar. Detalle: {error}</span>
        </div>
      )}
      {month && <CurrencyBanner />}
      {month ? <Outlet /> : status !== 'error' && <div className="empty">Cargando…</div>}

      {dialog === 'categories' && <CategoriesDialog onClose={() => setDialog(null)} />}
      {dialog === 'backup' && <BackupDialog onClose={() => setDialog(null)} />}
    </>
  );
}

/** Si cambió la moneda principal, los gastos ya cargados este mes necesitan un tipo de cambio para convertirse. */
function CurrencyBanner() {
  const from = useDailyStore((s) => selectCurrentMonth(s)!.currency);
  const settings = useFinanceStore((s) => s.settings);
  const convertCurrency = useDailyStore((s) => s.convertCurrency);
  const [open, setOpen] = useState(false);
  const [raw, setRaw] = useState(settings.lastRate ? rateToInput(settings.lastRate) : '');
  const to = settings.currency;
  if (from === to) return null;
  const rate = parseRate(raw);
  const [strong, weak] = quotePair(from, to);

  return (
    <>
      <div className="alert warning" style={{ marginBottom: 16, alignItems: 'center' }}>
        <span style={{ flex: 1 }}>
          Tu moneda principal ahora es {to}, pero los gastos de este mes están en {from}. Hasta convertirlos, los presupuestos
          no se actualizan.
        </span>
        <button className="btn btn-sm btn-primary" onClick={() => setOpen(true)}>Convertir</button>
      </div>
      {open && (
        <Modal
          title={`Convertir este mes a ${to}`}
          width={420}
          onClose={() => setOpen(false)}
          footer={
            <>
              <button className="btn" onClick={() => setOpen(false)}>Cancelar</button>
              <button
                className="btn btn-primary"
                disabled={!rate}
                onClick={async () => {
                  if (await attempt(() => convertCurrency(rate!), 'Gastos del mes convertidos')) setOpen(false);
                }}
              >
                Convertir
              </button>
            </>
          }
        >
          <div className="field">
            <label htmlFor="daily-conv-rate">Tipo de cambio: 1 {strong} = … {weak}</label>
            <input id="daily-conv-rate" className="input" inputMode="decimal" placeholder="40,00" value={raw} onChange={(e) => setRaw(e.target.value)} autoFocus />
            <span className="small muted">Los meses cerrados conservan la moneda que tenían.</span>
          </div>
        </Modal>
      )}
    </>
  );
}
