import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { IconAlert, IconDownload, IconUpload } from '../components/Icons';
import { ConfirmDialog, Modal } from '../components/ui';
import { formatDate, todayISO } from '../domain/dates';
import { buildExport, parseImport } from '../domain/importExport';
import type { AppData } from '../domain/types';
import { selectAppData, useFinanceStore } from '../store/useFinanceStore';

const CURRENCIES = [
  { code: 'UYU', label: 'Peso uruguayo (UYU)' },
  { code: 'USD', label: 'Dólar estadounidense (USD)' },
  { code: 'ARS', label: 'Peso argentino (ARS)' },
  { code: 'BRL', label: 'Real brasileño (BRL)' },
  { code: 'EUR', label: 'Euro (EUR)' },
];

export function SettingsPage() {
  const operations = useFinanceStore((s) => s.operations);
  const categories = useFinanceStore((s) => s.categories);
  const budgets = useFinanceStore((s) => s.budgets);
  const settings = useFinanceStore((s) => s.settings);
  const updateSettings = useFinanceStore((s) => s.updateSettings);
  const resetAll = useFinanceStore((s) => s.resetAll);
  const toast = useFinanceStore((s) => s.toast);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ data: AppData; warnings: string[]; fileName: string } | null>(null);
  const [importErrors, setImportErrors] = useState<string[] | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  function exportData() {
    const payload = buildExport(selectAppData(useFinanceStore.getState()));
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `finanzas-hogar-${todayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Exportación descargada');
  }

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
            periódicamente.
          </p>
          <div className="row small muted" style={{ marginBottom: 14, gap: 16 }}>
            <span>{operations.length} operaciones</span>
            <span>{categories.length} categorías</span>
            <span>{budgets.filter((b) => b.amount > 0).length} presupuestos</span>
          </div>
          <div className="row">
            <button className="btn btn-primary" onClick={exportData}><IconDownload /> Exportar JSON</button>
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

        <div className="card">
          <div className="card-header"><h2>Preferencias</h2></div>
          <div className="field" style={{ maxWidth: 320 }}>
            <label htmlFor="currency">Moneda</label>
            <select
              id="currency"
              className="select"
              value={settings.currency}
              onChange={async (e) => {
                await updateSettings({ currency: e.target.value });
                toast('Moneda actualizada');
              }}
            >
              {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
            </select>
            <span className="small muted">Solo cambia cómo se muestran los importes; no convierte valores.</span>
          </div>
        </div>

        <div className="card">
          <div className="card-header"><h2>Borrar datos</h2></div>
          <p className="small" style={{ color: 'var(--text-2)', marginBottom: 14 }}>
            Elimina todas las operaciones, presupuestos y categorías personalizadas, y restaura las categorías iniciales.
          </p>
          <button className="btn btn-danger" onClick={() => setConfirmReset(true)}>Borrar todos los datos</button>
        </div>
      </div>

      {pending && <ImportDialog pending={pending} onClose={() => setPending(null)} />}
      {confirmReset && (
        <ConfirmDialog
          title="Borrar todos los datos"
          message="Se eliminará toda la información guardada en este navegador. Te recomendamos exportar una copia antes. Esta acción no se puede deshacer."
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
  const [mode, setMode] = useState<'merge' | 'replace'>(hasData ? 'merge' : 'replace');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const d = pending.data;
  const dates = d.operations.map((o) => o.date).sort();

  async function run() {
    setBusy(true);
    try {
      const stats = await importData(d, mode);
      if (stats) {
        toast(
          stats.operationsAdded === 0 && stats.categoriesAdded === 0
            ? `Nada nuevo para importar (${stats.operationsSkipped} operaciones ya existían)`
            : `Importadas ${stats.operationsAdded} operaciones y ${stats.categoriesAdded} categorías${stats.operationsSkipped ? ` · ${stats.operationsSkipped} duplicadas omitidas` : ''}`,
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
                <div className="small muted">Agrega solo lo nuevo. Las operaciones que ya existen (mismo id o mismo contenido) se omiten para evitar duplicados.</div>
              </span>
            </label>
            <label className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', cursor: 'pointer' }}>
              <input type="radio" name="mode" checked={mode === 'replace'} onChange={() => setMode('replace')} style={{ marginTop: 4 }} />
              <span>
                <strong>Reemplazar</strong> todos los datos
                <div className="small muted">Borra la información actual y la sustituye por la del archivo.</div>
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
