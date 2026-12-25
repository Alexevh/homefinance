import { useRef, useState } from 'react';
import { downloadJson } from '../../components/Backup';
import { IconDownload, IconUpload } from '../../components/Icons';
import { ConfirmDialog, Modal } from '../../components/ui';
import { currentMonth, todayISO } from '../../domain/dates';
import { useFinanceStore } from '../../store/useFinanceStore';
import { buildDailyExport, parseDailyImport } from '../importExport';
import { useDailyStore } from '../store';
import type { DailyData } from '../types';
import { attempt } from './attempt';

const countExpenses = (d: DailyData) => d.months.reduce((s, m) => s + m.expenses.length, 0);

/** Exportación e importación completas del módulo, independientes del respaldo de Home Finance. */
export function BackupDialog({ onClose }: { onClose: () => void }) {
  const categories = useDailyStore((s) => s.categories);
  const months = useDailyStore((s) => s.months);
  const replaceAll = useDailyStore((s) => s.replaceAll);
  const homeCategories = useFinanceStore((s) => s.categories);
  const fileRef = useRef<HTMLInputElement>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [pending, setPending] = useState<DailyData | null>(null);
  const data = { categories, months };
  const missingLinks = pending?.categories.filter((c) => !c.archived && c.homeCategoryId && !homeCategories.some((h) => h.id === c.homeCategoryId)).length ?? 0;

  async function onFile(file: File) {
    const res = parseDailyImport(await file.text(), currentMonth());
    setErrors(res.ok ? [] : res.errors);
    if (res.ok) setPending(res.data);
  }

  return (
    <>
      <Modal title="Respaldo de gastos diarios" onClose={onClose}>
        <div className="stack">
          <p className="small" style={{ color: 'var(--text-2)' }}>
            Estos datos se guardan aparte y <strong>no</strong> están incluidos en la copia de seguridad de Home Finance. El archivo
            contiene todos los meses, con sus gastos, categorías y presupuestos de referencia.
          </p>
          <p className="small muted">{countExpenses(data)} gastos en {months.length} {months.length === 1 ? 'mes' : 'meses'}</p>
          <div className="row">
            <button
              className="btn btn-primary"
              onClick={() => {
                downloadJson(buildDailyExport(data), `gastos-diarios-${todayISO()}.json`);
                useFinanceStore.getState().toast('Copia de gastos diarios descargada');
              }}
            >
              <IconDownload /> Exportar JSON
            </button>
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
          {errors.length > 0 && (
            <div className="alert error">
              <div>
                <strong>No se puede importar el archivo.</strong>
                <ul>{errors.map((e) => <li key={e}>{e}</li>)}</ul>
              </div>
            </div>
          )}
        </div>
      </Modal>
      {pending && (
        <ConfirmDialog
          title="¿Reemplazar los gastos diarios?"
          message={
            <>
              Los {countExpenses(data)} gastos actuales ({months.length} {months.length === 1 ? 'mes' : 'meses'}) se reemplazarán por
              los {countExpenses(pending)} del archivo ({pending.months.length} {pending.months.length === 1 ? 'mes' : 'meses'}). Esta
              acción no se puede deshacer. Los datos de Home Finance no cambian.
              {missingLinks > 0 && ` Hay ${missingLinks} categorías asociadas a categorías que no existen en este Home Finance: quedarán sin presupuesto hasta que las asocies.`}
            </>
          }
          confirmLabel="Sí, reemplazar"
          danger
          onCancel={() => setPending(null)}
          onConfirm={async () => {
            const ok = await attempt(() => replaceAll(pending), 'Gastos diarios restaurados');
            setPending(null);
            if (ok) onClose();
          }}
        />
      )}
    </>
  );
}
