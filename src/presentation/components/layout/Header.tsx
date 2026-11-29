import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../../application/context/AuthContext';
import { DEMO_USER } from '../../../infrastructure/state/demo-state';

interface BreadcrumbItem {
  label: string;
  path: string;
}

const ROUTE_BREADCRUMBS: Record<string, BreadcrumbItem[]> = {
  '/': [{ label: 'Inicio', path: '/' }],
  '/asistencias': [
    { label: 'Inicio', path: '/' },
    { label: 'Asistencias', path: '/asistencias' },
  ],
  '/certificados': [
    { label: 'Inicio', path: '/' },
    { label: 'Certificados', path: '/certificados' },
  ],
  '/comunicados': [
    { label: 'Inicio', path: '/' },
    { label: 'Comunicados', path: '/comunicados' },
  ],
  '/entregables': [
    { label: 'Inicio', path: '/' },
    { label: 'Entregables', path: '/entregables' },
  ],
};

export const Header: React.FC = () => {
  const location = useLocation();
  const { user, logout } = useAuth();

  const breadcrumbs = ROUTE_BREADCRUMBS[location.pathname] || [
    { label: 'Inicio', path: '/' },
  ];

  const displayName = user?.name || DEMO_USER.name;
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <header className="app-header">
      <div className="header-left">
        <div className="header-breadcrumbs">
          {breadcrumbs.map((b, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            if (isLast) {
              return (
                <span key={b.path} className="breadcrumb-current">
                  {b.label}
                </span>
              );
            }
            return (
              <React.Fragment key={b.path}>
                <Link to={b.path}>{b.label}</Link>
                <span className="breadcrumb-separator">/</span>
              </React.Fragment>
            );
          })}
        </div>
      </div>

      <div className="header-right">
        <div className="event-live-pill" title="Evento activo: Innovathon Mollendo 2026">
          <span className="event-live-indicator" />
          <span>{DEMO_USER.event}</span>
        </div>

        {user ? (
          <div className="header-user-profile" title={user.email}>
            {user.picture ? (
              <img
                src={user.picture}
                alt={user.name}
                className="header-user-avatar"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            ) : (
              <div className="header-user-avatar-initials">
                {initial}
              </div>
            )}
            <span className="header-user-name">{user.name}</span>
            <button
              type="button"
              onClick={logout}
              className="header-logout-btn"
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              <span>Salir</span>
            </button>
          </div>
        ) : (
          <div className="demo-account-chip" title="Sesión de demostración">
            <span className="account-dot" />
            <span>{displayName}</span>
          </div>
        )}
      </div>
    </header>
  );
};
