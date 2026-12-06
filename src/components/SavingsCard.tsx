import { useMemo, useState } from 'react';
import { addMonths, formatMonth, formatMonthShort, monthOf, todayISO } from '../domain/dates';
import { CURRENCIES, formatRate, quotePair } from '../domain/fx';
import { formatMoneyIn } from '../domain/money';
import { accountStatus, savingsTotal, valueAt, type AccountStatus, type Trend } from '../domain/savings';
import type { Cents, MonthKey, SavingsAccount } from '../domain/types';
import { useFinanceStore } from '../store/useFinanceStore';
import { IconEdit, IconPlus, IconTrendDown, IconTrendFlat, IconTrendUp } from './Icons';
import { AmountInput, ConfirmDialog, Empty, Modal } from './ui';

const TREND_LABEL: Record<Trend, string> = { up: 'Aumentó', down: 'Disminuyó', flat: 'Sin cambios' };

/** Ícono de tendencia: verde si aumentó, rojo si disminuyó, gris si quedó igual. */
export function TrendIcon({ trend, title }: { trend: Trend; title?: string }) {
  const Icon = trend === 'up' ? IconTrendUp : trend === 'down' ? IconTrendDown : IconTrendFlat;
  const label = title ?? TREND_LABEL[trend];
  return (
    <span className={`trend trend-${trend}`} title={label} role="img" aria-label={label}>
      <Icon />
    </span>
  );
}

const signed = (c: Cents, currency: string) => `${c > 0 ? '+' : c < 0 ? '−' : ''}${formatMoneyIn(Math.abs(c), currency)}`;

export function SavingsCard({ month }: { month: MonthKey }) {
  const accounts = useFinanceStore((s) => s.savingsAccounts);
  const snapshots = useFinanceStore((s) => s.savingsSnapshots);
  const settings = useFinanceStore((s) => s.settings);
  const [editing, setEditing] = useState<SavingsAccount | 'new' | null>(null);
  const [updating, setUpdating] = useState(false);

  const active = useMemo(
    () => accounts.filter((a) => !a.archived).sort((a, b) => a.bank.localeCompare(b.bank, 'es') || a.currency.localeCompare(b.currency)),
    [accounts],
  );
  const statuses = useMemo(() => active.map((a) => accountStatus(a, snapshots, month)), [active, snapshots, month]);
  const primary = settings.currency;
  const total = savingsTotal(statuses, primary, settings.secondaryCurrency, settings.lastRate);
  const pending = statuses.filter((s) => !s.updatedThisMonth).length;
  const isCurrent = month === monthOf(todayISO());
  const prevName = formatMonth(addMonths(month, -1)).toLowerCase();
  const usesRate = statuses.some((s) => s.account.currency === settings.secondaryCurrency && s.current) && settings.lastRate;
  const [strong, weak] = quotePair(primary, settings.secondaryCurrency);

  return (
    <div className="card">
      <div className="card-header">
        <h2>Ahorros</h2>
        <div className="row">
          {active.length > 0 && (
            <button className="btn btn-sm" onClick={() => setUpdating(true)}>Actualizar saldos</button>
          )}
          <button className="btn btn-sm" onClick={() => setEditing('new')}><IconPlus /> Cuenta</button>
        </div>
      </div>

      {active.length === 0 ? (
        <Empty action={<button className="btn btn-primary" onClick={() => setEditing('new')}><IconPlus /> Agregar cuenta de ahorro</button>}>
          Registrá tus cuentas de ahorro y su saldo cada mes para ver si tus ahorros crecen.
        </Empty>
      ) : (
        <>
          {isCurrent && pending > 0 && (
            <div className="alert info" style={{ marginBottom: 10, alignItems: 'center' }}>
              <span style={{ flex: 1 }}>
                {pending === statuses.length ? 'Todavía no registraste' : `Falta registrar ${pending === 1 ? '1 cuenta' : `${pending} cuentas`} en`} los saldos de{' '}
                {formatMonth(month).toLowerCase()}.
              </span>
              <button className="btn btn-sm btn-primary" onClick={() => setUpdating(true)}>Registrar</button>
            </div>
          )}
          <ul className="savings-list">
            {statuses.map((s) => (
              <SavingsRow key={s.account.id} s={s} prevName={prevName} prevShort={formatMonthShort(addMonths(month, -1))} onEdit={() => setEditing(s.account)} />
            ))}
          </ul>
          <div className="savings-total">
            <div>
              <div className="kpi-label">Total{usesRate ? ' aproximado' : ''}</div>
              <div className="kpi-value" style={{ fontSize: '1.25rem' }}>{formatMoneyIn(total.total, primary)}</div>
              <div className="small muted">
                {total.previousTotal != null && `${signed(total.total - total.previousTotal, primary)} vs ${prevName}`}
                {usesRate && ` · ${settings.secondaryCurrency} a 1 ${strong} = ${formatRate(settings.lastRate!)} ${weak}`}
                {total.excluded.length > 0 && ` · sin incluir ${total.excluded.join(', ')}`}
              </div>
            </div>
            {total.trend && <TrendIcon trend={total.trend} title={`Total: ${TREND_LABEL[total.trend].toLowerCase()} respecto de ${prevName}`} />}
          </div>
        </>
      )}

      {editing && <AccountDialog account={editing === 'new' ? null : editing} month={month} onClose={() => setEditing(null)} />}
      {updating && <UpdateBalancesDialog month={month} accounts={active} onClose={() => setUpdating(false)} />}
    </div>
  );
}

function SavingsRow({ s, prevName, prevShort, onEdit }: { s: AccountStatus; prevName: string; prevShort: string; onEdit: () => void }) {
  const a = s.account;
  return (
    <li className="savings-row">
      <div className="savings-main">
        <div className="savings-bank">{a.bank}</div>
        <div className="small muted">{[a.name, a.currency].filter(Boolean).join(' · ')}</div>
      </div>
      <div className="savings-amount">
        {s.current ? (
          <>
            <div className={s.updatedThisMonth ? 'amount' : 'amount muted'}>{formatMoneyIn(s.current.amount, a.currency)}</div>
            <div className="small muted">
              {s.updatedThisMonth
                ? s.diff != null
                  ? s.diff === 0
                    ? `Sin cambios vs ${prevShort}`
                    : `${signed(s.diff, a.currency)} vs ${prevShort}`
                  : 'Primer registro'
                : `Último registro: ${formatMonthShort(s.current.month)}`}
            </div>
          </>
        ) : (
          <div className="small muted">Sin saldo registrado</div>
        )}
      </div>
      <div className="savings-trend">
        {s.trend ? <TrendIcon trend={s.trend} title={`${TREND_LABEL[s.trend]} respecto de ${prevName}`} /> : <span className="trend trend-none" aria-hidden />}
      </div>
      <button className="icon-btn" onClick={onEdit} aria-label={`Editar ${a.bank}`}><IconEdit /></button>
    </li>
  );
}

function AccountDialog({ account, month, onClose }: { account: SavingsAccount | null; month: MonthKey; onClose: () => void }) {
  const settings = useFinanceStore((s) => s.settings);
  const accounts = useFinanceStore((s) => s.savingsAccounts);
  const hasHistory = useFinanceStore((s) => !!account && s.savingsSnapshots.some((x) => x.accountId === account.id));
  const save = useFinanceStore((s) => s.saveSavingsAccount);
  const remove = useFinanceStore((s) => s.deleteSavingsAccount);
  const toast = useFinanceStore((s) => s.toast);
  const [bank, setBank] = useState(account?.bank ?? '');
  const [name, setName] = useState(account?.name ?? '');
  const [currency, setCurrency] = useState(account?.currency ?? settings.currency);
  const [amount, setAmount] = useState<Cents | null>(null);
  const [amountRaw, setAmountRaw] = useState('');
  const [error, setError] = useState<{ bank?: string; amount?: string }>({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const banks = [...new Set(accounts.map((a) => a.bank))];

  async function submit() {
    const e: typeof error = {};
    if (!bank.trim()) e.bank = 'Ingresá el banco.';
    if (!account && amountRaw.trim() && amount == null) e.amount = 'Importe inválido. Ej.: 1.250,50';
    setError(e);
    if (Object.keys(e).length) return;
    await save({
      id: account?.id,
      bank,
      name,
      currency,
      initial: !account && amount != null ? { month, amount } : undefined,
    });
    toast(account ? 'Cuenta actualizada' : 'Cuenta de ahorro agregada');
    onClose();
  }

  return (
    <>
      <Modal
        title={account ? 'Editar cuenta de ahorro' : 'Nueva cuenta de ahorro'}
        onClose={onClose}
        width={460}
        footer={
          <>
            {account && (
              <button className="btn btn-danger" style={{ marginRight: 'auto' }} onClick={() => setConfirmDelete(true)}>Eliminar</button>
            )}
            <button className="btn" onClick={onClose}>Cancelar</button>
            <button className="btn btn-primary" onClick={submit}>Guardar</button>
          </>
        }
      >
        <form className="form-grid" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <div className="field full">
            <label htmlFor="sav-bank">Banco</label>
            <input id="sav-bank" className={`input${error.bank ? ' invalid' : ''}`} list="sav-banks" value={bank} maxLength={60} autoFocus placeholder="Ej.: BROU" onChange={(e) => setBank(e.target.value)} />
            <datalist id="sav-banks">{banks.map((b) => <option key={b} value={b} />)}</datalist>
            {error.bank && <span className="field-error">{error.bank}</span>}
          </div>
          <div className="field">
            <label htmlFor="sav-name">Nombre (opcional)</label>
            <input id="sav-name" className="input" value={name} maxLength={60} placeholder="Ej.: Caja de ahorro" onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="sav-cur">Moneda</label>
            <select id="sav-cur" className="select" value={currency} disabled={hasHistory} onChange={(e) => setCurrency(e.target.value)}>
              {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.label}</option>)}
            </select>
            {hasHistory && <span className="small muted">No se puede cambiar: ya tiene saldos registrados.</span>}
          </div>
          {!account && (
            <div className="field full">
              <label htmlFor="sav-amount">Saldo en {formatMonth(month).toLowerCase()} ({currency})</label>
              <AmountInput id="sav-amount" className="input amount-input" value={amount} invalid={!!error.amount} placeholder="Opcional" onChange={(v, r) => { setAmount(v); setAmountRaw(r); }} />
              {error.amount && <span className="field-error">{error.amount}</span>}
            </div>
          )}
          <button type="submit" hidden />
        </form>
      </Modal>
      {confirmDelete && account && (
        <ConfirmDialog
          title="Eliminar cuenta de ahorro"
          message={
            hasHistory
              ? `Se ocultará "${account.bank}" del widget. Sus saldos históricos se conservan en tus datos (y en las copias de seguridad).`
              : `¿Eliminar "${account.bank}"? No tiene saldos registrados.`
          }
          confirmLabel="Eliminar"
          danger
          onCancel={() => setConfirmDelete(false)}
          onConfirm={async () => {
            await remove(account.id);
            toast('Cuenta eliminada');
            setConfirmDelete(false);
            onClose();
          }}
        />
      )}
    </>
  );
}

function UpdateBalancesDialog({ month, accounts, onClose }: { month: MonthKey; accounts: SavingsAccount[]; onClose: () => void }) {
  const snapshots = useFinanceStore((s) => s.savingsSnapshots);
  const setSnapshots = useFinanceStore((s) => s.setSavingsSnapshots);
  const toast = useFinanceStore((s) => s.toast);
  // Se precarga el saldo del mes si ya existe; si no, el último registrado (para confirmarlo o corregirlo).
  const initial = useMemo(
    () => Object.fromEntries(accounts.map((a) => [a.id, valueAt(snapshots, a.id, month)])),
    [accounts, snapshots, month],
  );
  const [values, setValues] = useState<Record<string, Cents | null>>(() =>
    Object.fromEntries(accounts.map((a) => [a.id, initial[a.id]?.amount ?? null])),
  );
  const [invalid, setInvalid] = useState<Record<string, boolean>>({});

  async function save() {
    if (Object.values(invalid).some(Boolean)) return;
    await setSnapshots(
      month,
      accounts
        .map((a) => ({ accountId: a.id, amount: values[a.id] }))
        // Un campo vacío solo borra si ya había un registro de este mes.
        .filter((e) => e.amount != null || initial[e.accountId]?.month === month),
    );
    toast(`Saldos de ${formatMonth(month).toLowerCase()} guardados`);
    onClose();
  }

  return (
    <Modal
      title={`Saldos de ${formatMonth(month).toLowerCase()}`}
      onClose={onClose}
      width={500}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" onClick={save}>Guardar</button>
        </>
      }
    >
      <p className="small muted" style={{ marginBottom: 12 }}>
        Ingresá cuánto hay en cada cuenta. Los campos vienen con el último saldo registrado: si no cambió, dejalo igual.
      </p>
      <div className="stack" style={{ gap: 10 }}>
        {accounts.map((a) => {
          const prev = initial[a.id];
          return (
            <div key={a.id} className="row" style={{ flexWrap: 'nowrap', alignItems: 'center' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 500 }}>{a.bank}{a.name ? ` · ${a.name}` : ''}</div>
                <div className="small muted">
                  {a.currency}
                  {prev && prev.month !== month && ` · último: ${formatMoneyIn(prev.amount, a.currency)} (${formatMonthShort(prev.month)})`}
                </div>
              </div>
              <div style={{ width: 170 }}>
                <AmountInput
                  value={values[a.id]}
                  ariaLabel={`Saldo de ${a.bank} ${a.currency}`}
                  invalid={invalid[a.id]}
                  onChange={(v, raw) => {
                    setValues((x) => ({ ...x, [a.id]: v }));
                    setInvalid((x) => ({ ...x, [a.id]: v == null && raw.trim() !== '' }));
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
