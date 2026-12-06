import { useMemo, useState } from 'react';
import { changePrimaryCurrency, detectMislabeled, repairMislabeled, type MislabeledReport } from '../domain/currencyChange';
import { formatDate } from '../domain/dates';
import { convertToPrimary, formatRate, parseRate, quotePair, rateToInput } from '../domain/fx';
import { formatMoneyIn } from '../domain/money';
import { selectAppData, useFinanceStore } from '../store/useFinanceStore';
import { Modal } from './ui';

/** Input de cotización "1 fuerte = [x] débil". */
export function RateField({
  a,
  b,
  raw,
  onChange,
  error,
  id = 'rate-field',
}: {
  a: string;
  b: string;
  raw: string;
  onChange: (raw: string, parsed: number | null) => void;
  error?: string;
  id?: string;
}) {
  const [strong, weak] = quotePair(a, b);
  return (
    <div className="field">
      <label htmlFor={id}>Tipo de cambio</label>
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <span className="small" style={{ whiteSpace: 'nowrap', color: 'var(--text-2)' }}>1 {strong} =</span>
        <input
          id={id}
          className={`input${error ? ' invalid' : ''}`}
          inputMode="decimal"
          autoComplete="off"
          placeholder="40,00"
          value={raw}
          style={{ maxWidth: 140, textAlign: 'right' }}
          onChange={(e) => onChange(e.target.value, parseRate(e.target.value))}
        />
        <span className="small" style={{ color: 'var(--text-2)' }}>{weak}</span>
      </div>
      {error && <span className="field-error">{error}</span>}
    </div>
  );
}

/** Confirmación del cambio de moneda principal, con conversión de todos los importes. */
export function ChangePrimaryDialog({ next, onClose }: { next: string; onClose: () => void }) {
  const settings = useFinanceStore((s) => s.settings);
  const counts = {
    ops: useFinanceStore((s) => s.operations.length),
    budgets: useFinanceStore((s) => s.budgets.length),
    balances: useFinanceStore((s) => s.monthBalances.length),
  };
  const replaceData = useFinanceStore((s) => s.replaceData);
  const toast = useFinanceStore((s) => s.toast);
  const old = settings.currency;
  const initial = settings.secondaryCurrency === next ? settings.lastRate : null;
  const [raw, setRaw] = useState(initial ? rateToInput(initial) : '');
  const [rate, setRate] = useState<number | null>(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function confirm() {
    if (rate == null) return setError(raw.trim() ? 'Tipo de cambio inválido. Ej.: 40,25' : 'Ingresá el tipo de cambio.');
    setBusy(true);
    try {
      await replaceData(changePrimaryCurrency(selectAppData(useFinanceStore.getState()), next, rate));
      toast(`Moneda principal cambiada a ${next}; importes convertidos`);
      onClose();
    } catch {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`Cambiar moneda principal a ${next}`}
      onClose={onClose}
      width={480}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={busy} onClick={confirm}>Convertir y cambiar</button>
        </>
      }
    >
      <div className="stack" style={{ gap: 14 }}>
        <p className="small" style={{ color: 'var(--text-2)' }}>
          Los totales, gráficas y presupuestos pasarán a mostrarse en {next}. Para que los números sigan siendo correctos se
          convertirán tus {counts.ops} operaciones, {counts.budgets} presupuestos y {counts.balances} saldos iniciales:
        </p>
        <ul className="small" style={{ margin: 0, paddingLeft: 18, color: 'var(--text-2)' }}>
          <li>Las operaciones que registraste en {next} recuperan su importe original exacto.</li>
          <li>Las registradas en {old} se convierten con el tipo de cambio de abajo, y conservan su importe original en {old}.</li>
        </ul>
        <RateField a={old} b={next} raw={raw} error={error} onChange={(r, p) => { setRaw(r); setRate(p); setError(''); }} />
        <p className="small muted">Podés volver a cambiar la moneda más adelante sin perder los importes originales.</p>
      </div>
    </Modal>
  );
}

/** Aviso + diálogo para corregir importes que quedaron en la moneda anterior. */
export function useMislabeledReport(): MislabeledReport | null {
  const operations = useFinanceStore((s) => s.operations);
  const settings = useFinanceStore((s) => s.settings);
  return useMemo(() => detectMislabeled(selectAppData(useFinanceStore.getState())), [operations, settings]);
}

export function RepairDialog({ report, onClose }: { report: MislabeledReport; onClose: () => void }) {
  const settings = useFinanceStore((s) => s.settings);
  const hasBudgetsOrBalances = useFinanceStore((s) => s.budgets.length > 0 || s.monthBalances.length > 0);
  const replaceData = useFinanceStore((s) => s.replaceData);
  const toast = useFinanceStore((s) => s.toast);
  const primary = settings.currency;
  const old = report.realCurrency;
  const initial = report.suggestedRate ?? settings.lastRate;
  const [raw, setRaw] = useState(initial ? rateToInput(initial) : '');
  const [rate, setRate] = useState<number | null>(initial);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Set<string>>(() => new Set(report.likelyOld));
  const [convertOthers, setConvertOthers] = useState(true);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    if (rate == null) return setError(raw.trim() ? 'Tipo de cambio inválido. Ej.: 40,25' : 'Ingresá el tipo de cambio.');
    setBusy(true);
    try {
      await replaceData(repairMislabeled(selectAppData(useFinanceStore.getState()), report, selected, rate, convertOthers));
      toast('Importes corregidos');
      onClose();
    } catch {
      setBusy(false);
    }
  }

  const sortedCandidates = [...report.candidates].sort((x, y) => y.date.localeCompare(x.date));

  return (
    <Modal
      title="Corregir importes"
      onClose={onClose}
      width={560}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={busy} onClick={confirm}>Corregir</button>
        </>
      }
    >
      <div className="stack" style={{ gap: 14 }}>
        <p className="small" style={{ color: 'var(--text-2)' }}>
          Al cambiar la moneda principal a {primary}, una versión anterior de la app no convirtió los importes: siguen en {old}
          pero se muestran como {primary}.
        </p>
        <div className="alert info">
          <span>
            <strong>{report.mislabeled.length}</strong> operaciones que registraste en {primary} recuperarán su importe original
            automáticamente.
          </span>
        </div>
        {sortedCandidates.length > 0 && (
          <div className="field">
            <span className="field-label">¿Qué operaciones están en {old}? (se convertirán a {primary})</span>
            <span className="small muted">Están todas marcadas: desmarcá las que hayas cargado ya en {primary}.</span>
            <div style={{ maxHeight: 220, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8, marginTop: 6 }}>
              {sortedCandidates.map((o) => (
                <label key={o.id} className="row" style={{ padding: '6px 10px', flexWrap: 'nowrap', cursor: 'pointer', borderBottom: '1px solid var(--border)' }}>
                  <input
                    type="checkbox"
                    checked={selected.has(o.id)}
                    onChange={(e) =>
                      setSelected((s) => {
                        const n = new Set(s);
                        if (e.target.checked) n.add(o.id);
                        else n.delete(o.id);
                        return n;
                      })
                    }
                  />
                  <span className="small muted" style={{ width: 78 }}>{formatDate(o.date)}</span>
                  <span className="small" style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.description}</span>
                  <span className="small" style={{ whiteSpace: 'nowrap' }}>
                    {selected.has(o.id) && rate
                      ? `${formatMoneyIn(o.amount, old)} → ${formatMoneyIn(convertToPrimary(o.amount, old, primary, rate), primary)}`
                      : formatMoneyIn(o.amount, primary)}
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}
        <RateField a={old} b={primary} raw={raw} error={error} id="repair-rate" onChange={(r, p) => { setRaw(r); setRate(p); setError(''); }} />
        {report.suggestedRate && <span className="small muted" style={{ marginTop: -8 }}>Sugerido: promedio de las cotizaciones que usaste ({formatRate(report.suggestedRate)}).</span>}
        {hasBudgetsOrBalances && (
          <label className="row" style={{ flexWrap: 'nowrap', cursor: 'pointer', alignItems: 'flex-start' }}>
            <input type="checkbox" checked={convertOthers} onChange={(e) => setConvertOthers(e.target.checked)} style={{ marginTop: 3 }} />
            <span className="small">Convertir también presupuestos y saldos iniciales (desmarcalo si ya los cargaste en {primary}).</span>
          </label>
        )}
      </div>
    </Modal>
  );
}

/** Banner que aparece mientras haya importes por corregir. */
export function MislabeledBanner() {
  const report = useMislabeledReport();
  const [open, setOpen] = useState(false);
  if (!report) return null;
  return (
    <>
      <div className="alert warning" style={{ marginBottom: 16, alignItems: 'center' }}>
        <span style={{ flex: 1 }}>
          Hay importes en {report.realCurrency} que se están mostrando como {useFinanceStore.getState().settings.currency}, por un cambio
          de moneda principal que no los convirtió.
        </span>
        <button className="btn btn-sm btn-primary" onClick={() => setOpen(true)}>Corregir</button>
      </div>
      {open && <RepairDialog report={report} onClose={() => setOpen(false)} />}
    </>
  );
}
