import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../../application/context/AuthContext';
import logoPrincipal from '../../../assets/images/logo-principal.png';
import logoLight from '../../../assets/images/logo-light.png';

export const UnauthorizedPage: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleSwitchAccount = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="auth-page-container unauthorized-container">
      <div className="auth-glow-orb auth-glow-purple" />
      <div className="auth-glow-orb auth-glow-lime" />

      <div className="auth-card">
        <div className="auth-logo">
          <img
            src={logoPrincipal}
            alt="Innovathon Mollendo Logo"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = logoLight;
            }}
          />
        </div>

        <div className="auth-badge auth-badge-danger">
          <span className="auth-badge-danger-dot" />
          <span>Acceso Restringido (403)</span>
        </div>

        <h1 className="auth-title">Cuenta No Autorizada</h1>
        <p className="auth-description">
          Tu cuenta de Google ha sido identificada, pero no dispone de permisos para ingresar al panel de gestión.
        </p>

        {user && (
          <div className="auth-user-preview">
            {user.picture ? (
              <img
                src={user.picture}
                alt={user.name}
                className="auth-user-avatar"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            ) : (
              <div className="auth-user-avatar-placeholder">
                {(user.name || user.email).charAt(0).toUpperCase()}
              </div>
            )}
            <div className="auth-user-info">
              <span className="auth-user-name">{user.name}</span>
              <span className="auth-user-email">{user.email}</span>
            </div>
          </div>
        )}

        <div className="auth-alert-error" style={{ marginBottom: '1.5rem', marginTop: 0 }}>
          <svg
            className="auth-alert-icon"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <span>
            Tu cuenta {user?.email ? <strong>({user.email})</strong> : ''} no se encuentra en la lista de administradores autorizados.
          </span>
        </div>

        <button
          type="button"
          onClick={handleSwitchAccount}
          className="auth-btn-secondary"
        >
          <svg
            width="16"
            height="16"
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
          <span>Cerrar sesión e intentar con otra cuenta</span>
        </button>

        <div className="auth-footer-note">
          Si consideras que esto es un error, solicita al administrador del evento que incluya tu correo en el archivo de configuración.
        </div>
      </div>
    </div>
  );
};
