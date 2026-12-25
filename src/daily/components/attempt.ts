import { useFinanceStore } from '../../store/useFinanceStore';
import { DailyError } from '../store';

/** Ejecuta una acción del módulo y muestra el resultado. Devuelve si se completó. */
export async function attempt(action: () => Promise<unknown>, success: string): Promise<boolean> {
  const { toast } = useFinanceStore.getState();
  try {
    await action();
    toast(success);
    return true;
  } catch (e) {
    if (!(e instanceof DailyError)) console.error(e);
    toast(e instanceof DailyError ? e.message : 'No se pudo guardar el cambio en el navegador.', 'error');
    return false;
  }
}
