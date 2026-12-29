import { downloadBackup } from '../components/Backup';
import { useDailyStore } from '../daily/store';
import { EXPORT_VERSION } from '../domain/importExport';
import { todayISO } from '../domain/dates';
import { goalFor, loadConfig, onConfigChange } from '../kingdom/config';
import { useFinanceStore } from '../store/useFinanceStore';
import { offerHubBackup, publishHubBackup, scheduleHubSync } from './hub-client';
import { HUB_APP_ID, hubSummary } from './summary';

/** Mantiene al día el resumen en Personal Hub mientras la app está abierta. Devuelve la función de cierre. */
export function startHubSync(): () => void {
  const sync = () =>
    scheduleHubSync(() => {
      const home = useFinanceStore.getState();
      const daily = useDailyStore.getState();
      // Con una de las dos partes sin cargar, el hub creería que esos registros se borraron.
      if (home.status !== 'ready' || daily.status !== 'ready') return null;
      const config = loadConfig();
      return hubSummary(home, daily.months, todayISO(), (year) => goalFor(config, year));
    });
  const backup = (at: string | null) => {
    if (at) void publishHubBackup(HUB_APP_ID, { id: at, date: at, format: 'finanzas-hogar-json', formatVersion: String(EXPORT_VERSION) });
  };
  backup(useFinanceStore.getState().backup.lastBackupAt);
  sync();
  const stops = [
    useFinanceStore.subscribe((s, prev) => {
      if (s.operations !== prev.operations || s.savingsAccounts !== prev.savingsAccounts || s.savingsSnapshots !== prev.savingsSnapshots || s.settings !== prev.settings) sync();
      if (s.backup.lastBackupAt !== prev.backup.lastBackupAt) backup(s.backup.lastBackupAt);
    }),
    useDailyStore.subscribe((s, prev) => {
      if (s.months !== prev.months || s.status !== prev.status) sync();
    }),
    onConfigChange(sync),
    offerHubBackup(HUB_APP_ID, () => void downloadBackup()),
  ];
  return () => stops.forEach((stop) => stop());
}
