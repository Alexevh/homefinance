import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RateField } from '../components/CurrencyDialogs';
import { IconAlert, IconCheck, IconUpload } from '../components/Icons';
import { Empty, Segmented } from '../components/ui';
import {
  buildCategorySuggester,
  csvToRows,
  guessCsvMapping,
  installmentsUsePurchaseDates,
  isCardPayment,
  isLikelyDuplicate,
  latestDate,
  looksTabular,
  suggestAmountPick,
  negativesAreExpenses,
  parseCsv,
  parseStatementText,
  typeFor,
  type CsvMapping,
  type CsvTable,
  type ParsedRow,
} from '../domain/bankImport';
import { sameRecurring } from '../domain/analytics';
import { formatDate, formatMonth, monthOf, todayISO } from '../domain/dates';
import { convertToPrimary, rateToInput } from '../domain/fx';
import { formatMoney, formatMoneyIn } from '../domain/money';
import type { OperationType } from '../domain/types';
import { useFinanceStore, type OperationInput } from '../store/useFinanceStore';

type Source = 'text' | 'csv';
type AmountPick = 'first' | 'last' | 'card';

/** Cambios que el usuario hizo sobre una fila; lo no indicado se calcula. */
interface RowEdit {
  include?: boolean;
  description?: string;
  currency?: string;
  type?: OperationType;
  categoryId?: string;
  recurring?: boolean;
}

const EXAMPLE = `03/11/26  TIENDA INGLESA PUNTA CARRETAS   2.350,00
05/11/26  NETFLIX.COM  U$S 15,99
08/11/26  ANCAP EST 123   1.800,50`;

export function ImportPage() {
  const operations = useFinanceStore((s) => s.operations);
  const categories = useFinanceStore((s) => s.categories);
  const fixedExpenses = useFinanceStore((s) => s.fixedExpenses);
  const settings = useFinanceStore((s) => s.settings);
  const addOperations = useFinanceStore((s) => s.addOperations);
  const toast = useFinanceStore((s) => s.toast);
  const navigate = useNavigate();
  const primary = settings.currency;
  const currencies = settings.multiCurrency ? [primary, settings.secondaryCurrency] : [primary];
  const today = todayISO();

  const [source, setSource] = useState<Source>('text');
  const [text, setText] = useState('');
  const [csv, setCsv] = useState<{ name: string; table: CsvTable; mapping: CsvMapping } | null>(null);
  const [textTable, setTextTable] = useState<{ src: string; table: CsvTable; mapping: CsvMapping } | null>(null);
  const [amountPick, setAmountPick] = useState<AmountPick>('first');
  /** Si el usuario eligió a mano cómo tomar los importes (si no, se detecta al leer). */
  const [pickTouched, setPickTouched] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  /** Cuotas: registrarlas en la fecha del resumen o en la de la compra original. */
  const [installmentMode, setInstallmentMode] = useState<'statement' | 'purchase'>('purchase');
  const [statementDate, setStatementDate] = useState(today);
  /** Contabilizar en la fecha de pago (p. ej. resumen de tarjeta que se paga este mes). */
  const [useCharge, setUseCharge] = useState(false);
  const [paymentDate, setPaymentDate] = useState(today);

  // Resultado de la lectura + opciones de revisión
  const [parsed, setParsed] = useState<{ rows: ParsedRow[]; ignored: number } | null>(null);
  const [edits, setEdits] = useState<Record<number, RowEdit>>({});
  const [defaultCurrency, setDefaultCurrency] = useState(primary);
  const [negIsExpense, setNegIsExpense] = useState(false);
  const [rateRaw, setRateRaw] = useState(settings.lastRate ? rateToInput(settings.lastRate) : '');
  const [rate, setRate] = useState<number | null>(settings.lastRate);
  const [rateError, setRateError] = useState('');
  const [busy, setBusy] = useState(false);

  function apply(out: { rows: ParsedRow[]; ignored: number }, debitCredit: boolean) {
    setParsed(out);
    setEdits({});
    // Con columnas débito/crédito el signo es seguro: débito (negativo) = gasto.
    setNegIsExpense(debitCredit ? true : negativesAreExpenses(out.rows));
    setInstallmentMode(installmentsUsePurchaseDates(out.rows) ? 'statement' : 'purchase');
    // Parece un resumen de tarjeta (cuotas, pagos de tarjeta o compras en dólares con dos importes):
    // por defecto se contabiliza en la fecha de pago.
    setUseCharge(out.rows.some((r) => r.installment || isCardPayment(r.description) || (r.amountsInLine >= 2 && r.currency === 'USD')));
    setPaymentDate(today);
    setStatementDate(latestDate(out.rows) ?? today);
  }

  function read() {
    if (source === 'text') {
      // Texto con columnas (copiado de la web o de algunos PDF): se trata como CSV con mapeo de columnas.
      if (looksTabular(text)) {
        const table = parseCsv(text, today);
        const mapping = textTable && textTable.src === text ? textTable.mapping : guessCsvMapping(table, today);
        setTextTable({ src: text, table, mapping });
        apply(csvToRows(table, mapping, today), mapping.amount < 0);
      } else {
        setTextTable(null);
        const pick = pickTouched ? amountPick : suggestAmountPick(text, today);
        if (pick !== amountPick) setAmountPick(pick);
        apply(parseStatementText(text, { today, amountPick: pick }), false);
      }
    } else if (csv) {
      apply(csvToRows(csv.table, csv.mapping, today), csv.mapping.amount < 0);
    }
  }

  function changeMapping(mapping: CsvMapping) {
    if (source === 'text' && textTable) {
      setTextTable({ ...textTable, mapping });
      apply(csvToRows(textTable.table, mapping, today), mapping.amount < 0);
    } else if (csv) {
      setCsv({ ...csv, mapping });
      if (parsed) apply(csvToRows(csv.table, mapping, today), mapping.amount < 0);
    }
  }

  const tableFromText = source === 'text' && textTable && textTable.src === text ? textTable : null;

  async function onFile(file: File) {
    const content = await file.text();
    const table = parseCsv(content, today);
    setCsv({ name: file.name, table, mapping: guessCsvMapping(table, today) });
    setParsed(null);
  }

  const suggest = useMemo(() => buildCategorySuggester(operations, categories), [operations, categories]);
  const categoryOptions = useMemo(
    () => (type: OperationType) => categories.filter((c) => c.type === type && !c.archived).sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [categories],
  );

  /** Filas finales: lo leído + ediciones + valores calculados. */
  const items = useMemo(() => {
    if (!parsed) return [];
    return parsed.rows.map((r, i) => {
      const e = edits[i] ?? {};
      const detected = r.currency && currencies.includes(r.currency) ? r.currency : null;
      const currency = e.currency ?? detected ?? defaultCurrency;
      const type = e.type ?? typeFor(r, negIsExpense);
      const description = e.description ?? r.description;
      const suggestion = suggest(description, type);
      const categoryId = e.categoryId && categories.some((c) => c.id === e.categoryId && c.type === type) ? e.categoryId : suggestion.categoryId;
      // Con fecha de pago, se conserva la fecha original de compra; si no, las cuotas pueden ir a la fecha del resumen.
      const date = !useCharge && r.installment && installmentMode === 'statement' ? statementDate : r.date;
      const chargeDate = useCharge && paymentDate !== date ? paymentDate : undefined;
      const duplicate = isLikelyDuplicate(operations, { date, amount: r.amount, currency, description }, primary);
      // El pago de la tarjeta no es un ingreso ni un gasto nuevo: se desmarca por defecto.
      const payment = isCardPayment(description);
      // Gasto fijo: se sugiere si ya hay uno igual marcado como fijo en el historial.
      // Gasto fijo: se sugiere si corresponde a uno de la lista de gastos fijos.
      const knownFixed = fixedExpenses.find((f) => f.active && sameRecurring(f, { description, categoryId }));
      const recurring = type === 'expense' && (e.recurring ?? !!knownFixed);
      const reminderDay = recurring ? knownFixed?.reminderDay : undefined;
      return {
        i, r, date, chargeDate, currency, type, description, categoryId, duplicate, payment,
        matched: !!e.categoryId || suggestion.matched,
        include: e.include ?? (!duplicate && !payment),
        recurring,
        reminderDay,
      };
    });
  }, [parsed, edits, defaultCurrency, negIsExpense, suggest, categories, operations, primary, currencies, installmentMode, statementDate, useCharge, paymentDate, fixedExpenses]);
  const hasInstallments = parsed?.rows.some((r) => r.installment) ?? false;

  const selected = items.filter((it) => it.include);
  const needsRate = selected.some((it) => it.currency !== primary);
  const multiAmount = parsed?.rows.some((r) => r.amountsInLine > 1);
  const edit = (i: number, patch: RowEdit) => setEdits((e) => ({ ...e, [i]: { ...e[i], ...patch } }));

  async function doImport() {
    if (needsRate && rate == null) {
      setRateError(rateRaw.trim() ? 'Tipo de cambio inválido. Ej.: 40,25' : 'Ingresá el tipo de cambio para los movimientos en otra moneda.');
      return;
    }
    const missingCat = selected.find((it) => !it.categoryId);
    if (missingCat) {
      toast('Hay movimientos sin categoría. Creá una categoría del tipo correspondiente.', 'error');
      return;
    }
    setBusy(true);
    try {
      const inputs: OperationInput[] = selected.map((it) => {
        const fx = it.currency !== primary ? { currency: it.currency, originalAmount: it.r.amount, rate: rate! } : undefined;
        return {
          type: it.type,
          description: it.description.trim() || 'Movimiento importado',
          amount: fx ? convertToPrimary(it.r.amount, it.currency, primary, rate!) : it.r.amount,
          fx,
          categoryId: it.categoryId,
          date: it.date,
          chargeDate: it.chargeDate,
          recurring: it.recurring,
          reminderDay: it.reminderDay,
          notes: 'Importado',
        };
      });
      const n = await addOperations(inputs);
      toast(`${n} movimientos importados`);
      const lastMonth = selected.map((it) => monthOf(it.chargeDate ?? it.date)).sort().pop();
      navigate(lastMonth ? `/movimientos?mes=${lastMonth}` : '/movimientos');
    } catch {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Importar movimientos</h1>
          <p className="subtitle">Desde el estado de cuenta del banco o la tarjeta. Todo se procesa en este navegador.</p>
        </div>
      </div>

      <div className="stack">
        <div className="card">
          <div className="card-header">
            <Segmented
              value={source}
              onChange={(s) => { setSource(s); setParsed(null); }}
              options={[{ value: 'text', label: 'Pegar texto' }, { value: 'csv', label: 'Archivo CSV' }]}
            />
          </div>

          {source === 'text' ? (
            <div className="field">
              <label htmlFor="imp-text">Texto del estado de cuenta</label>
              <span className="small muted">
                Abrí el PDF, seleccioná los movimientos (o toda la página), copiá y pegá acá. Se toman las líneas que tengan una
                fecha y un importe; el resto se ignora.
              </span>
              <textarea
                id="imp-text"
                className="textarea"
                style={{ minHeight: 180, fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 13, marginTop: 6 }}
                placeholder={EXAMPLE}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              {tableFromText && (
                <div className="stack" style={{ gap: 10, marginTop: 12 }}>
                  <div className="alert info">
                    <span>Se detectó una tabla con columnas. Revisá qué columna corresponde a cada dato:</span>
                  </div>
                  <CsvMappingEditor csv={tableFromText.table} mapping={tableFromText.mapping} onChange={changeMapping} />
                </div>
              )}
            </div>
          ) : (
            <div className="stack" style={{ gap: 12 }}>
              <div className="row">
                <button className="btn" onClick={() => fileRef.current?.click()}><IconUpload /> Elegir archivo CSV</button>
                {csv && <span className="small muted">{csv.name} · {csv.table.rows.length} filas</span>}
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,.txt,text/csv,text/plain"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void onFile(f);
                  }}
                />
              </div>
              {csv && <CsvMappingEditor csv={csv.table} mapping={csv.mapping} onChange={changeMapping} />}
            </div>
          )}

          <div className="row" style={{ marginTop: 14 }}>
            {source === 'text' && !tableFromText && (
              <div className="field" style={{ width: 'auto' }}>
                <label htmlFor="imp-pick">Si una línea tiene varios importes</label>
                <select id="imp-pick" className="select" value={amountPick} onChange={(e) => { setAmountPick(e.target.value as AmountPick); setPickTouched(true); setParsed(null); }}>
                  <option value="first">Usar el primero (el último suele ser el saldo)</option>
                  <option value="last">Usar el último</option>
                  <option value="card">Resumen de tarjeta: con dos importes es una compra en dólares (usa el último)</option>
                </select>
              </div>
            )}
            <span className="spacer" />
            <button className="btn btn-primary" style={{ alignSelf: 'flex-end' }} disabled={source === 'text' ? !text.trim() : !csv} onClick={read}>
              Leer movimientos
            </button>
          </div>
        </div>

        {parsed && (
          <div className="card">
            <div className="card-header">
              <h2>Revisar antes de importar</h2>
              <span className="hint">
                {parsed.rows.length} movimientos encontrados{parsed.ignored ? ` · ${parsed.ignored} líneas ignoradas` : ''}
              </span>
            </div>

            {parsed.rows.length === 0 ? (
              <Empty>
                No se encontraron movimientos. Verificá que las líneas tengan una fecha (05/12/2026, 05/12 o 05 dic) y un importe con
                decimales (1.250,50).
              </Empty>
            ) : (
              <>
                <div className="filters">
                  {currencies.length > 1 && (
                    <div className="field">
                      <label htmlFor="imp-cur">Moneda si no se indica</label>
                      <select id="imp-cur" className="select" value={defaultCurrency} onChange={(e) => setDefaultCurrency(e.target.value)}>
                        {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>
                  )}
                  <div className="field" style={{ width: 240 }}>
                    <label htmlFor="imp-sign">Los gastos aparecen</label>
                    <select id="imp-sign" className="select" value={negIsExpense ? 'neg' : 'pos'} onChange={(e) => setNegIsExpense(e.target.value === 'neg')}>
                      <option value="pos">En positivo (tarjeta de crédito)</option>
                      <option value="neg">En negativo (cuenta bancaria)</option>
                    </select>
                  </div>
                  <div className="field" style={{ width: 'auto' }}>
                    <label htmlFor="imp-charge">Contabilizar en</label>
                    <div className="row" style={{ flexWrap: 'nowrap' }}>
                      <select id="imp-charge" className="select" style={{ width: 'auto' }} value={useCharge ? 'payment' : 'purchase'} onChange={(e) => setUseCharge(e.target.value === 'payment')}>
                        <option value="payment">La fecha de pago</option>
                        <option value="purchase">La fecha de cada movimiento</option>
                      </select>
                      {useCharge && (
                        <input type="date" className="input" style={{ width: 'auto' }} value={paymentDate} aria-label="Fecha de pago" onChange={(e) => e.target.value && setPaymentDate(e.target.value)} />
                      )}
                    </div>
                  </div>
                  {hasInstallments && !useCharge && (
                    <div className="field" style={{ width: 'auto' }}>
                      <label htmlFor="imp-inst">Fecha de las cuotas</label>
                      <div className="row" style={{ flexWrap: 'nowrap' }}>
                        <select id="imp-inst" className="select" style={{ width: 'auto' }} value={installmentMode} onChange={(e) => setInstallmentMode(e.target.value as 'statement' | 'purchase')}>
                          <option value="statement">Fecha del resumen</option>
                          <option value="purchase">Fecha de la compra original</option>
                        </select>
                        {installmentMode === 'statement' && (
                          <input type="date" className="input" style={{ width: 'auto' }} value={statementDate} aria-label="Fecha del resumen" onChange={(e) => e.target.value && setStatementDate(e.target.value)} />
                        )}
                      </div>
                    </div>
                  )}
                  {needsRate && currencies.length > 1 && (
                    <div style={{ minWidth: 260 }}>
                      <RateField
                        id="imp-rate"
                        a={primary}
                        b={settings.secondaryCurrency}
                        raw={rateRaw}
                        error={rateError}
                        onChange={(r, p) => { setRateRaw(r); setRate(p); setRateError(''); }}
                      />
                    </div>
                  )}
                </div>

                {useCharge && (
                  <p className="small muted" style={{ marginTop: -6, marginBottom: 12 }}>
                    Cada movimiento conserva su fecha de compra (para consultarlo después), pero se cuenta en los gastos de{' '}
                    {formatMonth(monthOf(paymentDate)).toLowerCase()}, cuando pagás la tarjeta.
                  </p>
                )}
                {multiAmount && source === 'text' && (
                  <div className="alert warning" style={{ marginBottom: 12 }}>
                    <IconAlert width={18} height={18} style={{ flex: 'none' }} />
                    <span>Algunas líneas tienen más de un importe (por ejemplo, importe y saldo). Revisá que se haya tomado el correcto.</span>
                  </div>
                )}

                <div className="table-wrap">
                  <table className="table import-table">
                    <thead>
                      <tr>
                        <th>
                          <input
                            type="checkbox"
                            aria-label="Seleccionar todos"
                            checked={selected.length === items.length}
                            onChange={(e) => setEdits((ed) => Object.fromEntries(items.map((it) => [it.i, { ...ed[it.i], include: e.target.checked }])))}
                          />
                        </th>
                        <th>{useCharge ? 'Fecha de compra' : 'Fecha'}</th>
                        <th>Descripción</th>
                        <th className="num">Importe</th>
                        <th>Tipo</th>
                        <th>Categoría</th>
                        <th title="Gasto fijo: se repite todos los meses y se usa para la proyección">Fijo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((it) => (
                        <tr key={it.i} style={{ opacity: it.include ? 1 : 0.5 }} title={`Línea ${it.r.line}: ${it.r.raw}`}>
                          <td><input type="checkbox" checked={it.include} aria-label={`Importar ${it.description}`} onChange={(e) => edit(it.i, { include: e.target.checked })} /></td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            {formatDate(it.date)}
                            {it.duplicate && <div><span className="badge warning">Ya registrado</span></div>}
                            {it.payment && <div><span className="badge">Pago de tarjeta</span></div>}
                          </td>
                          <td style={{ minWidth: 200 }}>
                            <input className="input" value={it.description} onChange={(e) => edit(it.i, { description: e.target.value })} aria-label="Descripción" />
                          </td>
                          <td className="num">
                            <div className="row" style={{ flexWrap: 'nowrap', justifyContent: 'flex-end', gap: 6 }}>
                              <strong>{formatMoneyIn(it.r.amount, it.currency)}</strong>
                              {currencies.length > 1 && (
                                <select className="select" style={{ width: 'auto', minHeight: 32, padding: '4px 6px' }} value={it.currency} onChange={(e) => edit(it.i, { currency: e.target.value })} aria-label="Moneda">
                                  {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
                                </select>
                              )}
                            </div>
                            {it.currency !== primary && rate && <div className="small muted">≈ {formatMoney(convertToPrimary(it.r.amount, it.currency, primary, rate))}</div>}
                          </td>
                          <td>
                            <select className="select" style={{ width: 'auto' }} value={it.type} onChange={(e) => edit(it.i, { type: e.target.value as OperationType, categoryId: undefined })} aria-label="Tipo">
                              <option value="expense">Gasto</option>
                              <option value="income">Ingreso</option>
                            </select>
                          </td>
                          <td style={{ minWidth: 180 }}>
                            <select className="select" value={it.categoryId} onChange={(e) => edit(it.i, { categoryId: e.target.value })} aria-label="Categoría">
                              {categoryOptions(it.type).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                            </select>
                            {!it.matched && <div className="small muted">Sin coincidencias previas</div>}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            {it.type === 'expense' && (
                              <input type="checkbox" checked={it.recurring} aria-label={`Gasto fijo: ${it.description}`} onChange={(e) => edit(it.i, { recurring: e.target.checked })} />
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="row" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
                  <span className="small muted">
                    {selected.filter((s) => s.type === 'expense').length} gastos · {selected.filter((s) => s.type === 'income').length} ingresos
                    {items.some((it) => it.duplicate) && ` · ${items.filter((it) => it.duplicate).length} parecen ya registrados (desmarcados)`}
                    {items.some((it) => it.payment) && ` · ${items.filter((it) => it.payment).length} pagos de tarjeta (desmarcados)`}
                  </span>
                  <button className="btn btn-primary" disabled={busy || selected.length === 0} onClick={doImport}>
                    <IconCheck /> Importar {selected.length} movimientos
                  </button>
                </div>
                <p className="small muted" style={{ marginTop: 8 }}>
                  Las categorías se sugieren según tus movimientos anteriores con la misma descripción. Al importar quedan marcados
                  como “Importado” en observaciones.
                </p>
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
}

function CsvMappingEditor({ csv, mapping, onChange }: { csv: CsvTable; mapping: CsvMapping; onChange: (m: CsvMapping) => void }) {
  const useDebitCredit = mapping.amount < 0;
  const col = (key: keyof CsvMapping, label: string, optional = false) => (
    <div className="field">
      <label>{label}</label>
      <select className="select" value={mapping[key]} onChange={(e) => onChange({ ...mapping, [key]: Number(e.target.value) })}>
        {optional && <option value={-1}>(ninguna)</option>}
        {csv.headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
      </select>
    </div>
  );
  return (
    <>
      <div className="filters" style={{ marginBottom: 0 }}>
        {col('date', 'Fecha')}
        {col('description', 'Descripción')}
        <div className="field">
          <label>Importe</label>
          <select
            className="select"
            value={useDebitCredit ? 'dc' : 'single'}
            onChange={(e) =>
              onChange(e.target.value === 'dc' ? { ...mapping, amount: -1 } : { ...mapping, amount: mapping.amount >= 0 ? mapping.amount : 0 })
            }
          >
            <option value="single">Una columna con signo</option>
            <option value="dc">Columnas débito y crédito</option>
          </select>
        </div>
        {useDebitCredit ? (
          <>
            {col('debit', 'Débito (gastos)', true)}
            {col('credit', 'Crédito (ingresos)', true)}
          </>
        ) : (
          col('amount', 'Columna del importe')
        )}
        {col('currency', 'Moneda', true)}
        {col('installment', 'Cuota', true)}
      </div>
      <div className="table-wrap">
        <table className="table small">
          <thead><tr>{csv.headers.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
          <tbody>
            {csv.rows.slice(0, 3).map((r, i) => (
              <tr key={i}>{csv.headers.map((_, j) => <td key={j}>{r[j]}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
