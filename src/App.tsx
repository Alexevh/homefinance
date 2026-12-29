import { useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { BudgetsPage } from './pages/BudgetsPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { DashboardPage } from './pages/DashboardPage';
import { HistoryPage } from './pages/HistoryPage';
import { ImportPage } from './pages/ImportPage';
import { FixedExpensesPage } from './pages/FixedExpensesPage';
import { OperationsPage } from './pages/OperationsPage';
import { SettingsPage } from './pages/SettingsPage';
import { DailyLayout } from './daily/components/DailyLayout';
import { DailyDashboard } from './daily/pages/DailyDashboard';
import { DailyHistory } from './daily/pages/DailyHistory';
import { DailyMovements } from './daily/pages/DailyMovements';
import { DailyRegister } from './daily/pages/DailyRegister';
import { startDailySync } from './daily/store';
import { startHubSync } from './hub/sync';
import { KingdomPage } from './kingdom/KingdomPage';
import { useFinanceStore } from './store/useFinanceStore';

export default function App() {
  const status = useFinanceStore((s) => s.status);
  const error = useFinanceStore((s) => s.error);
  const init = useFinanceStore((s) => s.init);

  useEffect(() => {
    void init();
  }, [init]);

  useEffect(() => {
    if (status === 'ready') return startDailySync();
  }, [status]);

  useEffect(() => {
    if (status === 'ready') return startHubSync();
  }, [status]);

  if (status === 'loading') return <div className="loading-screen">Cargando datos…</div>;
  if (status === 'error') {
    return (
      <div className="loading-screen">
        <div className="alert error" style={{ maxWidth: 480 }}>
          <div>
            <strong>No se pudo abrir el almacenamiento local.</strong>
            <p className="small">
              Verificá que el navegador permita guardar datos de sitios (IndexedDB) y que no estés en una ventana privada
              restringida. Detalle: {error}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<DashboardPage />} />
          <Route path="movimientos" element={<OperationsPage />} />
          <Route path="diario" element={<DailyLayout />}>
            <Route index element={<DailyDashboard />} />
            <Route path="registrar" element={<DailyRegister />} />
            <Route path="movimientos" element={<DailyMovements />} />
            <Route path="historial" element={<DailyHistory />} />
          </Route>
          <Route path="reino" element={<KingdomPage />} />
          <Route path="importar" element={<ImportPage />} />
          <Route path="historial" element={<HistoryPage />} />
          <Route path="presupuestos" element={<BudgetsPage />} />
          <Route path="fijos" element={<FixedExpensesPage />} />
          <Route path="categorias" element={<CategoriesPage />} />
          <Route path="ajustes" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
