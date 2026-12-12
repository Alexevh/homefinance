import { useMemo, useState } from 'react';
import { isValidISODate, todayISO } from '../domain/dates';
import { matchesFixed, sameRecurring } from '../domain/analytics';
import { convertToPrimary, formatRate, parseRate, quotePair, rateToInput } from '../domain/fx';
import { formatMoney, formatMoneyIn } from '../domain/money';
import type { Cents, OperationType } from '../domain/types';
import { useFinanceStore } from '../store/useFinanceStore';
import { ConfirmDialog, Modal, AmountInput, Segmented } from './ui';

interface Errors {
  amount?: string;
  rate?: string;
  description?: string;
  categoryId?: string;
  date?: string;
  chargeDate?: string;
  dueDate?: string;
}

/** Diálogo de alta/edición de operaciones. Se abre desde cualquier pantalla. */
export function OperationFormDialog() {
  const quickAdd = useFinanceStore((s) => s.quickAdd);
  if (!quickAdd.open) return null;
  // `key` reinicia el formulario cada vez que cambia la operación editada.
  return <OperationForm key={quickAdd.editing?.id ?? 'new'} />;
}

function OperationForm() {
  const { editing, preset, presetCurrency, hint } = useFinanceStore((s) => s.quickAdd);
  const categories = useFinanceStore((s) => s.categories);
  const operations = useFinanceStore((s) => s.operations);
  const saveOperation = useFinanceStore((s) => s.saveOperation);
  const deleteOperation = useFinanceStore((s) => s.deleteOperation);
  const close = useFinanceStore((s) => s.closeQuickAdd);
  const toast = useFinanceStore((s) => s.toast);
  const settings = useFinanceStore((s) => s.settings);
  const fixedExpenses = useFinanceStore((s) => s.fixedExpenses);
  // Gasto fijo al que corresponde la operación editada (si hay).
  const editingFixed = editing ? fixedExpenses.find((f) => matchesFixed(f, editing)) : undefined;
  const primary = settings.currency;

  // Monedas disponibles: principal + secundaria (si está habilitada) + la de la operación editada.
  const currencyOptions = [...new Set([primary, ...(settings.multiCurrency ? [settings.secondaryCurrency] : []), ...(editing?.currency ? [editing.currency] : [])])];
  const [currency, setCurrency] = useState(
    editing?.currency ?? (presetCurrency && currencyOptions.includes(presetCurrency) ? presetCurrency : primary),
  );
  // En moneda secundaria se precarga la última cotización; en la principal el tipo de cambio es opcional y arranca vacío.
  const initialRate = editing?.rate ?? ((editing?.currency ?? presetCurrency ?? primary) !== primary ? settings.lastRate : null);
  const [rate, setRate] = useState<number | null>(initialRate ?? null);
  const [rateRaw, setRateRaw] = useState(initialRate ? rateToInput(initialRate) : '');
  const isForeign = currency !== primary;
  const secondary = settings.secondaryCurrency;
  // Gasto en la moneda secundaria (p. ej. una factura en pesos) debitado de la cuenta en la principal: se registra el importe debitado y, opcional, la cotización que usó el banco.
  const showRate = isForeign || settings.multiCurrency || (editing?.currency === primary && editing.rate != null);
  const hasRate = isForeign || rateRaw.trim() !== '';
  const [strong, weak] = isForeign ? quotePair(currency, primary) : quotePair(primary, secondary);

  const [type, setType] = useState<OperationType>(editing?.type ?? preset?.type ?? 'expense');
  const [amount, setAmount] = useState<Cents | null>(editing?.originalAmount ?? editing?.amount ?? preset?.amount ?? null);
  const [amountRaw, setAmountRaw] = useState('');
  const [description, setDescription] = useState(editing?.description ?? preset?.description ?? '');
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? preset?.categoryId ?? '');
  const [date, setDate] = useState(editing?.date ?? preset?.date ?? todayISO());
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showNotes, setShowNotes] = useState(!!editing?.notes);
  const [chargeDate, setChargeDate] = useState(editing?.chargeDate ?? '');
  const [showCharge, setShowCharge] = useState(!!editing?.chargeDate);
  const [unpaid, setUnpaid] = useState(!!editing?.unpaid);
  const [dueDate, setDueDate] = useState(editing?.dueDate ?? '');
  const [recurring, setRecurring] = useState(editing ? !!editing.recurring || !!editingFixed : preset?.recurring ?? false);
  const [recurringTouched, setRecurringTouched] = useState(!!editing || preset?.recurring != null);
  const initialReminder = editingFixed?.reminderDay ?? editing?.reminderDay ?? preset?.reminderDay;
  const [remind, setRemind] = useState(!!initialReminder);
  const [reminderDay, setReminderDay] = useState(initialReminder ?? Number((preset?.date ?? editing?.date ?? todayISO()).slice(8, 10)));

  const options = useMemo(
    () =>
      categories
        .filter((c) => c.type === type && (!c.archived || c.id === editing?.categoryId))
        .sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [categories, type, editing?.categoryId],
  );

  /** Descripciones usadas antes (para autocompletar y sugerir categoría y si es un gasto fijo). */
  const suggestions = useMemo(() => {
    const map = new Map<string, { categoryId: string; recurring: boolean; reminderDay?: number }>();
    const sorted = [...operations].sort((a, b) => b.date.localeCompare(a.date));
    for (const o of sorted) {
      if (o.type !== type) continue;
      const key = o.description.trim();
      if (!map.has(key)) map.set(key, { categoryId: o.categoryId, recurring: !!o.recurring, reminderDay: o.reminderDay });
      if (map.size >= 200) break;
    }
    return map;
  }, [operations, type]);

  const effectiveCategory = options.some((c) => c.id === categoryId) ? categoryId : '';

  function changeType(t: OperationType) {
    setType(t);
    setCategoryId('');
  }

  function onDescription(v: string) {
    setDescription(v);
    const s = suggestions.get(v.trim());
    // Si la descripción corresponde a un gasto fijo, se sugiere su categoría, la casilla y el recordatorio.
    const fixed = type === 'expense' && v.trim() ? fixedExpenses.find((f) => f.active && sameRecurring(f, { categoryId: f.categoryId, description: v })) : undefined;
    const suggestedCat = fixed?.categoryId ?? s?.categoryId;
    if (suggestedCat && !effectiveCategory && categories.some((c) => c.id === suggestedCat && !c.archived)) setCategoryId(suggestedCat);
    if (!recurringTouched && (fixed || s)) {
      setRecurring(!!fixed || !!s?.recurring);
      const day = fixed?.reminderDay ?? s?.reminderDay;
      setRemind(!!day);
      if (day) setReminderDay(day);
    }
  }

  function validate(): Errors {
    const e: Errors = {};
    if (amount == null) e.amount = amountRaw.trim() ? 'Importe inválido. Ej.: 1.250,50' : 'Ingresá un importe.';
    else if (amount <= 0) e.amount = 'El importe debe ser mayor que cero.';
    if (!description.trim()) e.description = 'Ingresá una descripción.';
    else if (description.trim().length > 200) e.description = 'Máximo 200 caracteres.';
    if (hasRate && rate == null) e.rate = rateRaw.trim() ? 'Tipo de cambio inválido. Ej.: 40,25' : 'Ingresá el tipo de cambio.';
    if (!effectiveCategory) e.categoryId = 'Elegí una categoría.';
    if (!isValidISODate(date)) e.date = 'Fecha inválida.';
    if (showCharge && chargeDate && !isValidISODate(chargeDate)) e.chargeDate = 'Fecha inválida.';
    if (type === 'expense' && unpaid && !isValidISODate(dueDate)) e.dueDate = 'Indicá la fecha de vencimiento.';
    return e;
  }

  async function submit(addAnother: boolean) {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      const fx = hasRate ? { currency, originalAmount: amount!, rate: rate! } : undefined;
      const converted = fx ? convertToPrimary(fx.originalAmount, currency, primary, fx.rate) : amount!;
      await saveOperation({
        id: editing?.id,
        type,
        amount: converted,
        fx,
        description,
        categoryId: effectiveCategory,
        date,
        chargeDate: showCharge && chargeDate && !(type === 'expense' && unpaid) ? chargeDate : undefined,
        unpaid: type === 'expense' && unpaid,
        dueDate: type === 'expense' && unpaid ? dueDate : undefined,
        recurring: type === 'expense' && recurring,
        reminderDay: type === 'expense' && recurring && remind ? reminderDay : undefined,
        notes,
      });
      const shown = isForeign ? `${formatMoneyIn(amount!, currency)} (≈ ${formatMoney(converted)})` : formatMoney(amount!);
      toast(editing ? 'Operación actualizada' : `${type === 'expense' ? 'Gasto' : 'Ingreso'} de ${shown} registrado`);
      if (addAnother) {
        setAmount(null);
        setAmountRaw('');
        setDescription('');
        setNotes('');
        setRecurring(false);
        setRecurringTouched(false);
        setRemind(false);
        setErrors({});
        // Mantiene tipo, categoría y fecha para cargar varios seguidos.
        (document.getElementById('op-amount') as HTMLInputElement | null)?.focus();
      } else {
        close();
      }
    } catch {
      /* el store ya mostró el error */
    } finally {
      setSaving(false);
    }
  }

  const title = editing ? 'Editar operación' : type === 'expense' ? 'Nuevo gasto' : 'Nuevo ingreso';

  return (
    <>
      <Modal
        title={title}
        onClose={close}
        footer={
          <>
            {editing && (
              <button className="btn btn-danger" onClick={() => setConfirmDelete(true)} style={{ marginRight: 'auto' }}>
                Eliminar
              </button>
            )}
            {!editing && (
              <button className="btn" onClick={() => submit(true)} disabled={saving}>
                Guardar y agregar otro
              </button>
            )}
            <button className="btn btn-primary" onClick={() => submit(false)} disabled={saving}>
              Guardar
            </button>
          </>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit(false);
          }}
          className="form-grid"
          noValidate
        >
          <div className="full">
            <Segmented
              full
              value={type}
              onChange={changeType}
              options={[
                { value: 'expense', label: 'Gasto', className: 'expense' },
                { value: 'income', label: 'Ingreso', className: 'income' },
              ]}
            />
          </div>
          <div className="field full">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <label htmlFor="op-amount">Importe ({currency})</label>
              {currencyOptions.length > 1 && (
                <Segmented
                  value={currency}
                  onChange={(c) => {
                    setCurrency(c);
                    if (c !== primary && !rateRaw.trim() && settings.lastRate) {
                      setRate(settings.lastRate);
                      setRateRaw(rateToInput(settings.lastRate));
                    }
                    setErrors((e) => ({ ...e, rate: undefined }));
                  }}
                  options={currencyOptions.map((c) => ({ value: c, label: c }))}
                />
              )}
            </div>
            <AmountInput
              id="op-amount"
              className="input amount-input"
              value={amount}
              autoFocus
              invalid={!!errors.amount}
              onChange={(v, raw) => {
                setAmount(v);
                setAmountRaw(raw);
              }}
            />
            {errors.amount ? <span className="field-error">{errors.amount}</span> : hint && <span className="small muted">{hint}</span>}
          </div>
          {showRate && (
            <div className="field full">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <label htmlFor="op-rate">{isForeign ? 'Tipo de cambio' : `Tipo de cambio ${secondary} (opcional)`}</label>
                {!isForeign && !rateRaw.trim() && settings.lastRate && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setRate(settings.lastRate);
                      setRateRaw(rateToInput(settings.lastRate!));
                    }}
                  >
                    Usar último ({formatRate(settings.lastRate)})
                  </button>
                )}
              </div>
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <span className="small" style={{ whiteSpace: 'nowrap', color: 'var(--text-2)' }}>1 {strong} =</span>
                <input
                  id="op-rate"
                  className={`input${errors.rate ? ' invalid' : ''}`}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder={isForeign ? '40,00' : 'Sin cotización'}
                  value={rateRaw}
                  style={{ maxWidth: 140, textAlign: 'right' }}
                  onChange={(e) => {
                    setRateRaw(e.target.value);
                    setRate(parseRate(e.target.value));
                    if (errors.rate) setErrors((er) => ({ ...er, rate: undefined }));
                  }}
                />
                <span className="small" style={{ color: 'var(--text-2)' }}>{weak}</span>
                <span className="spacer" />
                {amount != null && rate != null && (
                  <span className="small" style={{ whiteSpace: 'nowrap' }}>
                    ≈ <strong>{isForeign ? formatMoney(convertToPrimary(amount, currency, primary, rate)) : formatMoneyIn(convertToPrimary(amount, primary, secondary, rate), secondary)}</strong>
                  </span>
                )}
              </div>
              {errors.rate ? (
                <span className="field-error">{errors.rate}</span>
              ) : (
                <span className="small muted">
                  {isForeign
                    ? `Usá la cotización a la que cambiaste.${settings.lastRate && !editing ? ` Último usado: ${formatRate(settings.lastRate)}.` : ''}`
                    : `Si el gasto era en ${secondary} (p. ej. una factura de Antel) y lo debitaron de tu cuenta en ${primary}, poné la cotización que usó el banco: así vas a ver cómo te afecta el tipo de cambio.`}
                </span>
              )}
            </div>
          )}
          <div className="field full">
            <label htmlFor="op-desc">Descripción</label>
            <input
              id="op-desc"
              className={`input${errors.description ? ' invalid' : ''}`}
              value={description}
              list="op-desc-list"
              maxLength={200}
              placeholder={type === 'expense' ? 'Ej.: Supermercado' : 'Ej.: Sueldo'}
              onChange={(e) => onDescription(e.target.value)}
            />
            <datalist id="op-desc-list">
              {[...suggestions.keys()].slice(0, 50).map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
            {errors.description && <span className="field-error">{errors.description}</span>}
          </div>
          <div className="field">
            <label htmlFor="op-cat">Categoría</label>
            <select
              id="op-cat"
              className={`select${errors.categoryId ? ' invalid' : ''}`}
              value={effectiveCategory}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">Elegir…</option>
              {options.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.archived ? ' (eliminada)' : ''}
                </option>
              ))}
            </select>
            {errors.categoryId && <span className="field-error">{errors.categoryId}</span>}
          </div>
          <div className="field">
            <label htmlFor="op-date">Fecha</label>
            <input
              id="op-date"
              type="date"
              lang="es-UY"
              className={`input${errors.date ? ' invalid' : ''}`}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
            {errors.date && <span className="field-error">{errors.date}</span>}
          </div>
          {showCharge && (
            <div className="field full">
              <label htmlFor="op-charge">Fecha de pago (se contabiliza en esta fecha)</label>
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <input
                  id="op-charge"
                  type="date"
                  lang="es-UY"
                  className={`input${errors.chargeDate ? ' invalid' : ''}`}
                  style={{ maxWidth: 200 }}
                  value={chargeDate}
                  onChange={(e) => setChargeDate(e.target.value)}
                />
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setChargeDate(''); setShowCharge(false); }}>
                  Quitar
                </button>
              </div>
              {errors.chargeDate ? (
                <span className="field-error">{errors.chargeDate}</span>
              ) : (
                <span className="small muted">Por ejemplo, una compra con tarjeta que pagás el mes siguiente: la fecha de arriba queda como fecha de compra.</span>
              )}
            </div>
          )}
          {type === 'expense' && (
            <label className="full row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={recurring}
                style={{ marginTop: 3 }}
                onChange={(e) => {
                  setRecurring(e.target.checked);
                  setRecurringTouched(true);
                }}
              />
              <span>
                <span style={{ fontWeight: 500 }}>Gasto fijo</span>
                <span className="small muted"> · se repite todos los meses (el importe puede variar). Se usa para proyectar el cierre del mes.</span>
              </span>
            </label>
          )}
          {type === 'expense' && recurring && (
            <div className="full row" style={{ gap: 10, paddingLeft: 24, flexWrap: 'wrap' }}>
              <label className="row" style={{ flexWrap: 'nowrap', cursor: 'pointer', gap: 8 }}>
                <input type="checkbox" checked={remind} onChange={(e) => setRemind(e.target.checked)} />
                <span style={{ fontWeight: 500 }}>Recordarme el pago</span>
              </label>
              {remind && (
                <label className="row" style={{ flexWrap: 'nowrap', gap: 6 }}>
                  <span className="small muted">día límite</span>
                  <select className="select" style={{ width: 'auto', minHeight: 32, padding: '4px 8px' }} value={reminderDay} onChange={(e) => setReminderDay(Number(e.target.value))} aria-label="Día límite de pago">
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                  <span className="small muted">de cada mes</span>
                </label>
              )}
            </div>
          )}
          {type === 'expense' && (
            <div className="full">
              <label className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start', cursor: 'pointer' }}>
                <input type="checkbox" checked={unpaid} style={{ marginTop: 3 }} onChange={(e) => setUnpaid(e.target.checked)} />
                <span>
                  <span style={{ fontWeight: 500 }}>Todavía no lo pagué</span>
                  <span className="small muted"> · aparece en “Pagos pendientes” hasta que lo marques como pagado</span>
                </span>
              </label>
              {unpaid && (
                <div className="row" style={{ paddingLeft: 24, marginTop: 6, flexWrap: 'nowrap', gap: 8 }}>
                  <label htmlFor="op-due" className="small muted" style={{ whiteSpace: 'nowrap' }}>Vence el</label>
                  <input
                    id="op-due"
                    type="date"
                    lang="es-UY"
                    className={`input${errors.dueDate ? ' invalid' : ''}`}
                    style={{ maxWidth: 200 }}
                    value={dueDate}
                    onChange={(e) => {
                      setDueDate(e.target.value);
                      if (errors.dueDate) setErrors((er) => ({ ...er, dueDate: undefined }));
                    }}
                  />
                  {errors.dueDate && <span className="field-error">{errors.dueDate}</span>}
                </div>
              )}
            </div>
          )}
          <div className="field full row" style={{ gap: 4 }}>
            {!showCharge && !unpaid && (
              <button type="button" className="btn btn-ghost btn-sm" style={{ paddingLeft: 0 }} onClick={() => setShowCharge(true)}>
                + Se paga en otra fecha
              </button>
            )}
          </div>
          <div className="field full">
            {showNotes ? (
              <>
                <label htmlFor="op-notes">Observaciones</label>
                <textarea id="op-notes" className="textarea" value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} />
              </>
            ) : (
              <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start', paddingLeft: 0 }} onClick={() => setShowNotes(true)}>
                + Agregar observaciones
              </button>
            )}
          </div>
          <button type="submit" hidden />
        </form>
      </Modal>
      {confirmDelete && editing && (
        <ConfirmDialog
          title="Eliminar operación"
          message={`¿Eliminar "${editing.description}" por ${editing.currency && editing.originalAmount != null ? formatMoneyIn(editing.originalAmount, editing.currency) : formatMoney(editing.amount)}? Esta acción no se puede deshacer.`}
          confirmLabel="Eliminar"
          danger
          onCancel={() => setConfirmDelete(false)}
          onConfirm={async () => {
            await deleteOperation(editing.id);
            toast('Operación eliminada');
            setConfirmDelete(false);
            close();
          }}
        />
      )}
    </>
  );
}
