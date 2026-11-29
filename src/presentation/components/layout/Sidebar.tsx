import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import brandLogo from '../../../assets/images/brand-logo-transparent.png';
import logoPrincipal from '../../../assets/images/logo-principal.png';
import { Icon } from '../common/Icon';
import { useAuth } from '../../../application/context/AuthContext';
import { AppModuleId } from '../../../domain/models/module-access.model';
import { canSeeDashboard, DASHBOARD_PATH, visibleModules } from '../auth/module-routing';

const MODULE_ICONS: Record<AppModuleId, string> = {
  asistencias: 'attendance',
  certificados: 'certificates',
  comunicados: 'announcements',
  entregables: 'inbox',
};

export const Sidebar: React.FC = () => {
  const location = useLocation();

  const { user } = useAuth();

  const isCurrent = (path: string) =>
    location.pathname === path || location.pathname.startsWith(`${path}/`);

  return (
    <aside className="app-sidebar" id="appSidebar">
      {/* Decoración orbital estilo Innovathon Landing */}
      <div className="sidebar-glow-orb sidebar-glow-purple"></div>
      <div className="sidebar-glow-orb sidebar-glow-lime"></div>

      {/* Cabecera de marca con logo oficial de la navbar */}
      <div className="sidebar-brand-container">
        <Link to="/" className="sidebar-brand-link" title="Innovathon Manager 2026">
          <img
            src={brandLogo}
            alt="Innovathon Mollendo"
            className="brand-logo-img"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = logoPrincipal;
            }}
          />
        </Link>
      </div>

      {/* Menú de navegación estilo Landing oficial */}
      <nav className="sidebar-nav">
        <div className="nav-section-label">Plataforma</div>
        <div className="sidebar-links-stack">
          {canSeeDashboard(user) && (
            <Link
              to={DASHBOARD_PATH}
              className={`nav-item ${location.pathname === DASHBOARD_PATH || location.pathname === '' ? 'active' : ''}`}
            >
              <span className="nav-item-icon">
                <Icon name="home" />
              </span>
              <span className="nav-item-label">Inicio</span>
            </Link>
          )}
          {visibleModules(user).map((item) => (
            <Link
              key={item.id}
              to={item.path}
              className={`nav-item ${isCurrent(item.path) ? 'active' : ''}`}
            >
              <span className="nav-item-icon">
                <Icon name={MODULE_ICONS[item.id]} />
              </span>
              <span className="nav-item-label">{item.label}</span>
            </Link>
          ))}
        </div>
      </nav>


      {/* Pie minimalista con acento cyber */}
      <div className="sidebar-footer">
        <div className="sidebar-user-minimal" title="Sesión activa en modo demostración">
          <div className="user-status-dot"></div>
          <div className="user-info-minimal">
            <span className="user-name-minimal">Comité Organizador</span>
            <span className="user-meta-minimal">laptop</span>
          </div>
        </div>
      </div>
    </aside>
  );
};
