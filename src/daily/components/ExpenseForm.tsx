import { useMemo, useState } from 'react';
import { IconCheck } from '../../components/Icons';
import { AmountInput, Segmented } from '../../components/ui';
import { formatDate, isValidISODate, monthOf, monthStart } from '../../domain/dates';
import { convertToPrimary, parseRate, quotePair, rateToInput } from '../../domain/fx';
import { formatMoneyIn } from '../../domain/money';
import type { Cents } from '../../domain/types';
import { useFinanceStore } from '../../store/useFinanceStore';
import { summarize } from '../calc';
import { selectCurrentMonth, useDailyStore } from '../store';
import { PAYMENT_METHODS, type DailyExpense, type PaymentMethod } from '../types';
import { attempt } from './attempt';

/** Alta y edición de un gasto del mes en curso. */
export function ExpenseForm({ editing, onSaved }: { editing?: DailyExpense; onSaved: () => void }) {
  const month = useDailyStore(selectCurrentMonth)!;
  const today = useDailyStore((s) => s.today);
  const saveExpense = useDailyStore((s) => s.saveExpense);
  const settings = useFinanceStore((s) => s.settings);

  // Moneda, cotización y medio de pago arrancan como en el último gasto registrado.
  const last = useMemo(
    () => month.expenses.reduce<DailyExpense | undefined>((a, b) => (!a || b.createdAt > a.createdAt ? b : a), undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const other = settings.currency !== month.currency ? settings.currency : settings.multiCurrency ? settings.secondaryCurrency : null;
  const currencies = [...new Set([month.currency, ...(other ? [other] : []), ...(editing?.fx ? [editing.fx.currency] : [])])];
  const source = editing ?? last;
  const [currency, setCurrency] = useState(source?.fx && currencies.includes(source.fx.currency) ? source.fx.currency : month.currency);
  const lastRate = editing?.fx?.rate ?? last?.fx?.rate ?? settings.lastRate;
  const [rateRaw, setRateRaw] = useState(lastRate ? rateToInput(lastRate) : '');

  const [amount, setAmount] = useState<Cents | null>(editing ? editing.fx?.originalAmount ?? editing.amount : null);
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? '');
  const [date, setDate] = useState(editing?.date ?? today);
  const [description, setDescription] = useState(editing?.description ?? '');
  const [method, setMethod] = useState<PaymentMethod | ''>(source?.method ?? '');
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);

  const foreign = currency !== month.currency;
  const rate = parseRate(rateRaw);
  const [strong, weak] = quotePair(currency, month.currency);
  const errors = {
    amount: !amount ? 'Ingresá un importe mayor que cero.' : '',
    rate: foreign && !rate ? 'Tipo de cambio inválido. Ej.: 40,25' : '',
    category: !categoryId ? 'Elegí una categoría.' : '',
    date: !isValidISODate(date) || monthOf(date) !== month.month || date > today ? `Debe ser entre el ${formatDate(monthStart(month.month))} y hoy.` : '',
  };
  const categories = month.categories.filter((c) => !c.archived || c.id === editing?.categoryId).sort((a, b) => a.name.localeCompare(b.name, 'es'));

  // Efecto de este gasto sobre el presupuesto de la categoría elegida.
  const group = summarize(month, today).groups.find((g) => g.categories.some((r) => r.category.id === categoryId));
  const converted = amount && (!foreign || rate) ? (foreign ? convertToPrimary(amount, currency, month.currency, rate!) : amount) : 0;
  const previous = editing && group?.categories.some((r) => r.category.id === editing.categoryId) ? editing.amount : 0;
  const left = group?.available != null ? group.available + previous - converted : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (saving || Object.values(errors).some(Boolean)) return;
    setSaving(true);
    const ok = await attempt(
      () => saveExpense({ id: editing?.id, date, amount: amount!, currency, rate: foreign ? rate! : undefined, categoryId, description, method: method || undefined }),
      editing ? 'Gasto actualizado' : `Gasto registrado: ${formatMoneyIn(amount!, currency)}`,
    );
    setSaving(false);
    if (ok) onSaved();
  }

  return (
    <form className="stack" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="daily-amount">Importe</label>
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <AmountInput id="daily-amount" className="input amount-input" value={amount} onChange={setAmount} autoFocus invalid={tried && !!errors.amount} />
          {currencies.length > 1 ? (
            <Segmented options={currencies.map((c) => ({ value: c, label: c }))} value={currency} onChange={setCurrency} />
          ) : (
            <span className="muted">{currency}</span>
          )}
        </div>
        {tried && errors.amount && <span className="field-error">{errors.amount}</span>}
        {foreign && (
          <div className="row small" style={{ color: 'var(--text-2)' }}>
            <label htmlFor="daily-rate">1 {strong} =</label>
            <input
              id="daily-rate"
              className={`input${errors.rate && (tried || rateRaw) ? ' invalid' : ''}`}
              style={{ width: 90, minHeight: 30, padding: '3px 8px', textAlign: 'right' }}
              inputMode="decimal"
              placeholder="40,00"
              value={rateRaw}
              onChange={(e) => setRateRaw(e.target.value)}
            />
            <span>{weak}</span>
            {converted > 0 && <span className="muted">≈ {formatMoneyIn(converted, month.currency)}</span>}
            {tried && errors.rate && <span className="field-error">{errors.rate}</span>}
          </div>
        )}
      </div>

      <div className="field">
        <span className="field-label" id="daily-cat-label">Categoría</span>
        <div className="daily-chips" role="radiogroup" aria-labelledby="daily-cat-label">
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={categoryId === c.id}
              className={categoryId === c.id ? 'active' : ''}
              onClick={() => setCategoryId(c.id)}
            >
              <span className="op-dot" style={{ background: c.color }} />
              {c.name}
            </button>
          ))}
          {categories.length === 0 && <span className="small muted">Creá una categoría con el botón “Categorías”.</span>}
        </div>
        {tried && errors.category && <span className="field-error">{errors.category}</span>}
        {left != null && (
          <span className={`small ${left < 0 ? 'negative' : 'muted'}`} aria-live="polite">
            {left < 0
              ? `${converted ? 'Con este gasto superarías' : 'Ya superaste'} el presupuesto de ${group!.name} por ${formatMoneyIn(-left, month.currency)}.`
              : `${converted ? 'Después de este gasto te quedarían' : 'Te quedan'} ${formatMoneyIn(left, month.currency)} de ${group!.name}.`}
          </span>
        )}
      </div>

      <div className="form-grid">
        <div className="field">
          <label htmlFor="daily-desc">Descripción (opcional)</label>
          <input id="daily-desc" className="input" maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="daily-date">Fecha</label>
          <input
            id="daily-date"
            type="date"
            className={`input${errors.date ? ' invalid' : ''}`}
            min={monthStart(month.month)}
            max={today}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          {errors.date && <span className="field-error">{errors.date}</span>}
        </div>
      </div>

      <div className="field">
        <span className="field-label">Medio de pago (opcional)</span>
        <div className="daily-chips">
          {PAYMENT_METHODS.map((p) => (
            <button key={p.value} type="button" aria-pressed={method === p.value} className={method === p.value ? 'active' : ''} onClick={() => setMethod(method === p.value ? '' : p.value)}>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <button type="submit" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} disabled={saving}>
        <IconCheck /> {editing ? 'Guardar cambios' : 'Registrar gasto'}
      </button>
    </form>
  );
}
