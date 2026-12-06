import { NavLink, Outlet } from 'react-router-dom';
import { useFinanceStore } from '../store/useFinanceStore';
import { IconDashboard, IconHistory, IconList, IconPlus, IconRepeat, IconSettings, IconTag, IconTarget } from './Icons';
import { BackupBanner } from './Backup';
import { MislabeledBanner } from './CurrencyDialogs';
import { OperationFormDialog } from './OperationForm';

const NAV = [
  { to: '/', label: 'Inicio', icon: IconDashboard, end: true },
  { to: '/movimientos', label: 'Movimientos', icon: IconList },
  { to: '/historial', label: 'Historial', icon: IconHistory },
  { to: '/presupuestos', label: 'Presupuestos', icon: IconTarget, short: 'Presup.' },
  { to: '/fijos', label: 'Gastos fijos', icon: IconRepeat, short: 'Fijos' },
  { to: '/categorias', label: 'Categorías', icon: IconTag },
  { to: '/ajustes', label: 'Datos y ajustes', icon: IconSettings, short: 'Ajustes' },
];

export function Layout() {
  const openQuickAdd = useFinanceStore((s) => s.openQuickAdd);
  const toasts = useFinanceStore((s) => s.toasts);
  const dismiss = useFinanceStore((s) => s.dismissToast);
  // Al cambiar la moneda se vuelve a renderizar todo el contenido con el nuevo formato.
  const currency = useFinanceStore((s) => s.settings.currency);

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <img src="./icon.svg" alt="" />
          Finanzas del Hogar
        </div>
        <nav aria-label="Principal">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className="nav-link">
              <Icon />
              {label}
            </NavLink>
          ))}
        </nav>
        <button className="btn btn-primary" onClick={() => openQuickAdd()}>
          <IconPlus /> Registrar operación
        </button>
        <div className="sidebar-footer">Datos guardados solo en este navegador.</div>
      </aside>

      <main className="main" key={currency}>
        <MislabeledBanner />
        <BackupBanner />
        <Outlet />
      </main>

      <nav className="bottom-nav" aria-label="Principal móvil">
        {NAV.filter((n) => n.to !== '/categorias').map(({ to, label, icon: Icon, end, short }) => (
          <NavLink key={to} to={to} end={end} className="nav-link">
            <Icon />
            {short ?? label}
          </NavLink>
        ))}
      </nav>
      <button className="fab" onClick={() => openQuickAdd()} aria-label="Registrar operación">
        <IconPlus />
      </button>

      <OperationFormDialog />

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`} onClick={() => dismiss(t.id)}>
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}
