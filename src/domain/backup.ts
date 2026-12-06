/**
 * Recordatorio de respaldo.
 *
 * Como los datos viven solo en el navegador, la app registra desde cuándo hay cambios sin respaldar
 * (`pendingSince`) y avisa cuando superan el intervalo configurado.
 */

export interface BackupMeta {
  /** Última exportación (ISO). */
  lastBackupAt: string | null;
  /** Primer cambio de datos posterior a la última exportación (ISO); null si no hay cambios pendientes. */
  pendingSince: string | null;
  /** Hasta cuándo se pospuso el aviso (ISO). */
  snoozedUntil: string | null;
}

export const EMPTY_BACKUP_META: BackupMeta = { lastBackupAt: null, pendingSince: null, snoozedUntil: null };

export const BACKUP_INTERVAL_OPTIONS = [
  { days: 7, label: 'Cada 7 días' },
  { days: 14, label: 'Cada 14 días' },
  { days: 30, label: 'Cada 30 días' },
  { days: 0, label: 'No recordar' },
];

const DAY_MS = 24 * 60 * 60 * 1000;

/** Días completos transcurridos entre dos instantes. */
export function daysBetween(fromISO: string, now: Date): number {
  return Math.floor((now.getTime() - new Date(fromISO).getTime()) / DAY_MS);
}

/**
 * ¿Hay que mostrar el recordatorio?
 * Solo si hay datos, hay cambios sin respaldar desde hace al menos `intervalDays` y no está pospuesto.
 */
export function isBackupDue(meta: BackupMeta, intervalDays: number, now: Date, hasData: boolean): boolean {
  if (intervalDays <= 0 || !hasData || !meta.pendingSince) return false;
  if (meta.snoozedUntil && new Date(meta.snoozedUntil) > now) return false;
  return daysBetween(meta.pendingSince, now) >= intervalDays;
}

/** Estado tras un cambio de datos: conserva el primer cambio pendiente. */
export function afterChange(meta: BackupMeta, now: Date): BackupMeta {
  return meta.pendingSince ? meta : { ...meta, pendingSince: now.toISOString() };
}

/** Estado tras exportar una copia. */
export function afterBackup(now: Date): BackupMeta {
  return { lastBackupAt: now.toISOString(), pendingSince: null, snoozedUntil: null };
}

/** Pospone el aviso hasta mañana a la misma hora. */
export function snooze(meta: BackupMeta, now: Date): BackupMeta {
  return { ...meta, snoozedUntil: new Date(now.getTime() + DAY_MS).toISOString() };
}
