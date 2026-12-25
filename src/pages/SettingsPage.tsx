import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { IconAlert, IconDownload, IconUpload } from '../components/Icons';
import { ConfirmDialog, Modal } from '../components/ui';
import { formatDate } from '../domain/dates';
import { overlapRatio, parseImport } from '../domain/importExport';
import { BackupStatus, downloadBackup } from '../components/Backup';
import { ChangePrimaryDialog } from '../components/CurrencyDialogs';
import { CURRENCIES, formatRate, parseRate, quotePair, rateToInput } from '../domain/fx';
import type { AppData } from '../domain/types';
import { selectAppData, useFinanceStore } from '../store/useFinanceStore';

export function SettingsPage() {
  const operations = useFinanceStore((s) => s.operations);
  const categories = useFinanceStore((s) => s.categories);
  const budgets = useFinanceStore((s) => s.budgets);
  const resetAll = useFinanceStore((s) => s.resetAll);
  const toast = useFinanceStore((s) => s.toast);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ data: AppData; warnings: string[]; fileName: string } | null>(null);
  const [importErrors, setImportErrors] = useState<string[] | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  async function onFile(file: File) {
    setImportErrors(null);
    if (file.size > 50 * 1024 * 1024) {
      setImportErrors(['El archivo es demasiado grande (máximo 50 MB).']);
      return;
    }
    const text = await file.text();
    const res = parseImport(text);
    if (!res.ok) {
      setImportErrors(res.errors);
      return;
    }
    setPending({ data: res.data, warnings: res.warnings, fileName: file.name });
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Datos y ajustes</h1>
          <p className="subtitle">Tus datos se guardan únicamente en este navegador</p>
        </div>
      </div>

      <div className="stack" style={{ maxWidth: 760 }}>
        <div className="card">
          <div className="card-header"><h2>Copia de seguridad</h2></div>
          <p className="small" style={{ color: 'var(--text-2)', marginBottom: 14 }}>
            Exportá todos tus datos (operaciones, categorías, presupuestos, saldos y configuración) a un archivo JSON para
            guardarlos o trasladarlos a otro dispositivo. Como no hay servidor, es la única forma de respaldo: hacelo
            periódicamente. Los <Link to="/diario">gastos diarios</Link> tienen su propio respaldo, en esa pantalla.
          </p>
          <div className="row small muted" style={{ marginBottom: 14, gap: 16 }}>
            <span>{operations.length} operaciones</span>
            <span>{categories.length} categorías</span>
            <span>{budgets.filter((b) => b.amount > 0).length} presupuestos</span>
          </div>
          <div className="row">
            <button className="btn btn-primary" onClick={() => void downloadBackup()}><IconDownload /> Exportar JSON</button>
            <button className="btn" onClick={() => fileRef.current?.click()}><IconUpload /> Importar JSON</button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void onFile(f);
              }}
            />
          </div>
          <BackupStatus />
          <p className="small muted" style={{ marginTop: 14 }}>
            ¿Querés cargar movimientos del banco o la tarjeta? Usá <Link to="/importar">Importar movimientos</Link> (CSV o texto copiado del PDF).
          </p>
          {importErrors && (
            <div className="alert error" style={{ marginTop: 14 }}>
              <IconAlert width={18} height={18} style={{ flex: 'none' }} />
              <div>
                <strong>No se puede importar el archivo.</strong>
                <ul>{importErrors.map((e, i) => <li key={i}>{e}</li>)}</ul>
              </div>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h2>Categorías</h2>
            <Link to="/categorias" className="btn btn-sm">Administrar categorías</Link>
          </div>
          <p className="small muted">Creá, renombrá, cambiá colores o eliminá categorías de ingresos y gastos.</p>
        </div>

        <CurrencySettings />

        <div className="card">
          <div className="card-header"><h2>Borrar datos</h2></div>
          <p className="small" style={{ color: 'var(--text-2)', marginBottom: 14 }}>
            Elimina todas las operaciones, presupuestos y categorías personalizadas, y restaura las categorías iniciales. No borra
            los gastos diarios.
          </p>
          <button className="btn btn-danger" onClick={() => setConfirmReset(true)}>Borrar todos los datos</button>
        </div>
      </div>

      {pending && <ImportDialog pending={pending} onClose={() => setPending(null)} />}
      {confirmReset && (
        <ConfirmDialog
          title="Borrar todos los datos"
          message="Se eliminará toda la información guardada en este navegador, salvo los gastos diarios. Te recomendamos exportar una copia antes. Esta acción no se puede deshacer."
          confirmLabel="Borrar todo"
          danger
          onCancel={() => setConfirmReset(false)}
          onConfirm={async () => {
            await resetAll();
            setConfirmReset(false);
            toast('Datos borrados');
          }}
        />
      )}
    </>
  );
}

function ImportDialog({ pending, onClose }: { pending: { data: AppData; warnings: string[]; fileName: string }; onClose: () => void }) {
  const importData = useFinanceStore((s) => s.importData);
  const hasData = useFinanceStore((s) => s.operations.length > 0 || s.budgets.length > 0);
  const toast = useFinanceStore((s) => s.toast);
  const d = pending.data;
  // Si el archivo es una copia de los mismos datos (la mayoría de las operaciones ya existen), lo natural es reemplazar.
  const sameData = overlapRatio(selectAppData(useFinanceStore.getState()), d) >= 0.5;
  const [mode, setMode] = useState<'merge' | 'replace'>(!hasData || sameData ? 'replace' : 'merge');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const dates = d.operations.map((o) => o.date).sort();

  async function run() {
    setBusy(true);
    try {
      const stats = await importData(d, mode);
      if (stats) {
        toast(
          stats.operationsAdded === 0 && stats.categoriesAdded === 0 && stats.operationsUpdated === 0
            ? `Nada nuevo para importar (${stats.operationsSkipped} operaciones ya existían)`
            : `Importadas ${stats.operationsAdded} operaciones${stats.operationsUpdated ? `, ${stats.operationsUpdated} actualizadas` : ''} y ${stats.categoriesAdded} categorías${stats.operationsSkipped ? ` · ${stats.operationsSkipped} sin cambios u omitidas` : ''}`,
          'success',
        );
      } else {
        toast('Datos reemplazados correctamente');
      }
      onClose();
    } catch {
      setBusy(false);
    }
  }

  return (
    <>
      <Modal
        title="Importar datos"
        onClose={onClose}
        footer={
          <>
            <button className="btn" onClick={onClose}>Cancelar</button>
            <button
              className={mode === 'replace' && hasData ? 'btn btn-danger-solid' : 'btn btn-primary'}
              disabled={busy}
              onClick={() => (mode === 'replace' && hasData ? setConfirmReplace(true) : run())}
            >
              {mode === 'replace' ? 'Reemplazar datos' : 'Combinar datos'}
            </button>
          </>
        }
      >
        <div className="stack" style={{ gap: 14 }}>
          <div className="alert info">
            <div>
              <strong>Archivo válido:</strong> {pending.fileName}
              <ul>
                <li>{d.operations.length} operaciones{dates.length ? ` (del ${formatDate(dates[0])} al ${formatDate(dates[dates.length - 1])})` : ''}</li>
                <li>{d.categories.length} categorías</li>
                <li>{d.budgets.filter((b) => b.amount > 0).length} presupuestos · {d.monthBalances.length} saldos iniciales</li>
              </ul>
            </div>
          </div>
          {pending.warnings.length > 0 && (
            <div className="alert warning"><ul style={{ margin: 0 }}>{pending.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></div>
          )}
          <fieldset style={{ border: 'none', padding: 0, margin: 0 }} className="stack">
            <legend className="field-label" style={{ marginBottom: 8 }}>¿Cómo importar?</legend>
            <label className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', cursor: 'pointer' }}>
              <input type="radio" name="mode" checked={mode === 'merge'} onChange={() => setMode('merge')} style={{ marginTop: 4 }} />
              <span>
                <strong>Combinar</strong> con los datos actuales
                <div className="small muted">Agrega lo nuevo y actualiza las operaciones que ya existen con la versión más reciente. No duplica operaciones.</div>
              </span>
            </label>
            <label className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', cursor: 'pointer' }}>
              <input type="radio" name="mode" checked={mode === 'replace'} onChange={() => setMode('replace')} style={{ marginTop: 4 }} />
              <span>
                <strong>Reemplazar</strong> todos los datos
                <div className="small muted">Borra la información actual y la sustituye por la del archivo. Recomendado para pasar tus datos a otro dispositivo o restaurar una copia.</div>
              </span>
            </label>
          </fieldset>
        </div>
      </Modal>
      {confirmReplace && (
        <ConfirmDialog
          title="¿Reemplazar todos los datos?"
          message="La información actual de este navegador se eliminará y se reemplazará por la del archivo. Esta acción no se puede deshacer."
          confirmLabel="Sí, reemplazar"
          danger
          onCancel={() => setConfirmReplace(false)}
          onConfirm={() => {
            setConfirmReplace(false);
            void run();
          }}
        />
      )}
    </>
  );
}

function CurrencySettings() {
  const settings = useFinanceStore((s) => s.settings);
  const hasData = useFinanceStore((s) => s.operations.length > 0 || s.budgets.length > 0 || s.monthBalances.length > 0);
  const [changingTo, setChangingTo] = useState<string | null>(null);
  const updateSettings = useFinanceStore((s) => s.updateSettings);
  const toast = useFinanceStore((s) => s.toast);
  const [rateRaw, setRateRaw] = useState(settings.lastRate ? rateToInput(settings.lastRate) : '');
  const [rateError, setRateError] = useState('');
  const [strong, weak] = quotePair(settings.currency, settings.secondaryCurrency);
  const label = (code: string) => `${CURRENCIES.find((c) => c.code === code)?.label ?? code} (${code})`;

  async function saveRate() {
    if (!rateRaw.trim()) {
      if (settings.lastRate !== null) await updateSettings({ lastRate: null });
      setRateError('');
      return;
    }
    const r = parseRate(rateRaw);
    if (r == null) return setRateError('Tipo de cambio inválido. Ej.: 40,25');
    setRateError('');
    if (r !== settings.lastRate) {
      await updateSettings({ lastRate: r });
      toast('Tipo de cambio de referencia actualizado');
    }
  }

  return (
    <div className="card">
      {changingTo && <ChangePrimaryDialog next={changingTo} onClose={() => setChangingTo(null)} />}
      <div className="card-header"><h2>Monedas</h2></div>
      <div className="stack" style={{ gap: 16 }}>
        <div className="field" style={{ maxWidth: 360 }}>
          <label htmlFor="currency">Moneda principal</label>
          <select
            id="currency"
            className="select"
            value={settings.currency}
            onChange={async (e) => {
              const currency = e.target.value;
              // Con datos cargados hay que convertir los importes: se pide el tipo de cambio.
              if (hasData) return setChangingTo(currency);
              const secondaryCurrency = currency === settings.secondaryCurrency ? settings.currency : settings.secondaryCurrency;
              await updateSettings({ currency, secondaryCurrency });
              toast('Moneda principal actualizada');
            }}
          >
            {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{label(c.code)}</option>)}
          </select>
          <span className="small muted">
            Es la moneda de los totales, gráficas y presupuestos.
            {hasData && ' Al cambiarla se convierten todos los importes con el tipo de cambio que indiques.'}
          </span>
        </div>

        <label className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={settings.multiCurrency}
            style={{ marginTop: 4 }}
            onChange={async (e) => {
              await updateSettings({ multiCurrency: e.target.checked });
              toast(e.target.checked ? 'Segunda moneda habilitada' : 'Segunda moneda deshabilitada');
            }}
          />
          <span>
            <strong>Registrar operaciones también en otra moneda</strong>
            <div className="small muted">
              Al cargar una operación podés elegir la moneda. Las de la moneda secundaria se convierten a la principal con el
              tipo de cambio que indiques, y se guarda también el importe original.
            </div>
          </span>
        </label>

        {settings.multiCurrency && (
          <div className="form-grid" style={{ maxWidth: 560 }}>
            <div className="field">
              <label htmlFor="secondary">Moneda secundaria</label>
              <select
                id="secondary"
                className="select"
                value={settings.secondaryCurrency}
                onChange={async (e) => {
                  await updateSettings({ secondaryCurrency: e.target.value, lastRate: null });
                  setRateRaw('');
                  toast('Moneda secundaria actualizada');
                }}
              >
                {CURRENCIES.filter((c) => c.code !== settings.currency).map((c) => (
                  <option key={c.code} value={c.code}>{label(c.code)}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="ref-rate">Tipo de cambio de referencia</label>
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <span className="small" style={{ whiteSpace: 'nowrap', color: 'var(--text-2)' }}>1 {strong} =</span>
                <input
                  id="ref-rate"
                  className={`input${rateError ? ' invalid' : ''}`}
                  inputMode="decimal"
                  placeholder="40,00"
                  value={rateRaw}
                  style={{ textAlign: 'right' }}
                  onChange={(e) => setRateRaw(e.target.value)}
                  onBlur={() => void saveRate()}
                  onKeyDown={(e) => e.key === 'Enter' && void saveRate()}
                />
                <span className="small" style={{ color: 'var(--text-2)' }}>{weak}</span>
              </div>
              {rateError ? (
                <span className="field-error">{rateError}</span>
              ) : (
                <span className="small muted">
                  Se precarga al registrar operaciones y se actualiza con el último usado
                  {settings.lastRate ? ` (actual: ${formatRate(settings.lastRate)})` : ''}.
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
