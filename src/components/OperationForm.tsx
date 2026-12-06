import { useMemo, useState } from 'react';
import { isValidISODate, todayISO } from '../domain/dates';
import { formatMoney } from '../domain/money';
import type { Cents, OperationType } from '../domain/types';
import { useFinanceStore } from '../store/useFinanceStore';
import { ConfirmDialog, Modal, AmountInput, Segmented } from './ui';

interface Errors {
  amount?: string;
  description?: string;
  categoryId?: string;
  date?: string;
}

/** Diálogo de alta/edición de operaciones. Se abre desde cualquier pantalla. */
export function OperationFormDialog() {
  const quickAdd = useFinanceStore((s) => s.quickAdd);
  if (!quickAdd.open) return null;
  // `key` reinicia el formulario cada vez que cambia la operación editada.
  return <OperationForm key={quickAdd.editing?.id ?? 'new'} />;
}

function OperationForm() {
  const { editing, preset } = useFinanceStore((s) => s.quickAdd);
  const categories = useFinanceStore((s) => s.categories);
  const operations = useFinanceStore((s) => s.operations);
  const saveOperation = useFinanceStore((s) => s.saveOperation);
  const deleteOperation = useFinanceStore((s) => s.deleteOperation);
  const close = useFinanceStore((s) => s.closeQuickAdd);
  const toast = useFinanceStore((s) => s.toast);

  const [type, setType] = useState<OperationType>(editing?.type ?? preset?.type ?? 'expense');
  const [amount, setAmount] = useState<Cents | null>(editing?.amount ?? preset?.amount ?? null);
  const [amountRaw, setAmountRaw] = useState('');
  const [description, setDescription] = useState(editing?.description ?? preset?.description ?? '');
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? preset?.categoryId ?? '');
  const [date, setDate] = useState(editing?.date ?? preset?.date ?? todayISO());
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showNotes, setShowNotes] = useState(!!editing?.notes);

  const options = useMemo(
    () =>
      categories
        .filter((c) => c.type === type && (!c.archived || c.id === editing?.categoryId))
        .sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [categories, type, editing?.categoryId],
  );

  /** Descripciones usadas antes (para autocompletar y sugerir categoría). */
  const suggestions = useMemo(() => {
    const map = new Map<string, string>();
    const sorted = [...operations].sort((a, b) => b.date.localeCompare(a.date));
    for (const o of sorted) {
      if (o.type !== type) continue;
      const key = o.description.trim();
      if (!map.has(key)) map.set(key, o.categoryId);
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
    const cat = suggestions.get(v.trim());
    if (cat && !effectiveCategory && categories.some((c) => c.id === cat && !c.archived)) setCategoryId(cat);
  }

  function validate(): Errors {
    const e: Errors = {};
    if (amount == null) e.amount = amountRaw.trim() ? 'Importe inválido. Ej.: 1.250,50' : 'Ingresá un importe.';
    else if (amount <= 0) e.amount = 'El importe debe ser mayor que cero.';
    if (!description.trim()) e.description = 'Ingresá una descripción.';
    else if (description.trim().length > 200) e.description = 'Máximo 200 caracteres.';
    if (!effectiveCategory) e.categoryId = 'Elegí una categoría.';
    if (!isValidISODate(date)) e.date = 'Fecha inválida.';
    return e;
  }

  async function submit(addAnother: boolean) {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      await saveOperation({
        id: editing?.id,
        type,
        amount: amount!,
        description,
        categoryId: effectiveCategory,
        date,
        notes,
      });
      toast(editing ? 'Operación actualizada' : `${type === 'expense' ? 'Gasto' : 'Ingreso'} de ${formatMoney(amount!)} registrado`);
      if (addAnother) {
        setAmount(null);
        setAmountRaw('');
        setDescription('');
        setNotes('');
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
            <label htmlFor="op-amount">Importe ($)</label>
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
            {errors.amount && <span className="field-error">{errors.amount}</span>}
          </div>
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
          message={`¿Eliminar "${editing.description}" por ${formatMoney(editing.amount)}? Esta acción no se puede deshacer.`}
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
