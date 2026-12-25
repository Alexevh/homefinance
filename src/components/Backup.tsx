import { isBackupDue, daysBetween, BACKUP_INTERVAL_OPTIONS } from '../domain/backup';
import { todayISO, formatDate, toISODate } from '../domain/dates';
import { buildExport } from '../domain/importExport';
import { selectAppData, useFinanceStore } from '../store/useFinanceStore';
import { IconDownload } from './Icons';

export function downloadJson(payload: unknown, fileName: string) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Descarga una copia JSON de todos los datos y registra la fecha del respaldo. */
export async function downloadBackup() {
  const state = useFinanceStore.getState();
  downloadJson(buildExport(selectAppData(state)), `finanzas-hogar-${todayISO()}.json`);
  await state.markBackedUp();
  state.toast('Copia de seguridad descargada');
}

function ago(iso: string): string {
  const d = daysBetween(iso, new Date());
  if (d <= 0) return 'hoy';
  if (d === 1) return 'ayer';
  return `hace ${d} días`;
}

/** Aviso que aparece cuando hay cambios sin respaldar desde hace más del intervalo configurado. */
export function BackupBanner() {
  const backup = useFinanceStore((s) => s.backup);
  const interval = useFinanceStore((s) => s.settings.backupReminderDays);
  const hasData = useFinanceStore((s) => s.operations.length > 0);
  const snoozeBackup = useFinanceStore((s) => s.snoozeBackup);
  if (!isBackupDue(backup, interval, new Date(), hasData)) return null;
  return (
    <div className="alert info" style={{ marginBottom: 16, alignItems: 'center', flexWrap: 'wrap' }}>
      <span style={{ flex: 1, minWidth: 220 }}>
        <strong>Hacé una copia de seguridad.</strong> Tenés cambios sin respaldar desde {formatDate(toISODate(new Date(backup.pendingSince!)))}
        {backup.lastBackupAt ? ` (última copia ${ago(backup.lastBackupAt)})` : ' y nunca exportaste una copia'}. Tus datos solo
        están en este navegador.
      </span>
      <button className="btn btn-sm btn-ghost" onClick={() => void snoozeBackup()}>Recordarme mañana</button>
      <button className="btn btn-sm btn-primary" onClick={() => void downloadBackup()}>
        <IconDownload /> Exportar copia
      </button>
    </div>
  );
}

/** Estado del respaldo y frecuencia del recordatorio (para Ajustes). */
export function BackupStatus() {
  const backup = useFinanceStore((s) => s.backup);
  const interval = useFinanceStore((s) => s.settings.backupReminderDays);
  const updateSettings = useFinanceStore((s) => s.updateSettings);
  return (
    <div className="row" style={{ gap: 16, marginTop: 16, alignItems: 'flex-end' }}>
      <div className="field" style={{ flex: 1, minWidth: 200 }}>
        <span className="field-label">Última copia</span>
        <span>
          {backup.lastBackupAt ? `${formatDate(toISODate(new Date(backup.lastBackupAt)))} (${ago(backup.lastBackupAt)})` : 'Nunca'}
          {backup.pendingSince ? <span className="small muted"> · hay cambios sin respaldar</span> : backup.lastBackupAt ? <span className="small muted"> · al día</span> : null}
        </span>
      </div>
      <div className="field" style={{ width: 200 }}>
        <label htmlFor="backup-interval">Recordarme</label>
        <select
          id="backup-interval"
          className="select"
          value={interval}
          onChange={(e) => void updateSettings({ backupReminderDays: Number(e.target.value) })}
        >
          {BACKUP_INTERVAL_OPTIONS.map((o) => <option key={o.days} value={o.days}>{o.label}</option>)}
        </select>
      </div>
    </div>
  );
}
