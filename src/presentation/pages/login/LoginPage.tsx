import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { GoogleLogin, CredentialResponse, googleLogout } from '@react-oauth/google';
import { useAuth } from '../../../application/context/AuthContext';
import { AUTH_CONFIG } from '../../../infrastructure/config/auth.config';
import brandLogo from '../../../assets/images/brand-logo-transparent.png';
import logoLight from '../../../assets/images/logo-light.png';

interface UnauthorizedAttempt {
  email: string;
  name: string;
  picture?: string;
}

export const LoginPage: React.FC = () => {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [unauthorizedAttempt, setUnauthorizedAttempt] = useState<UnauthorizedAttempt | null>(null);
  const googleWrapperRef = useRef<HTMLDivElement>(null);
  const [googleButtonWidth, setGoogleButtonWidth] = useState(240);

  useEffect(() => {
    const wrapper = googleWrapperRef.current;
    if (!wrapper) return;

    const updateWidth = () => setGoogleButtonWidth(Math.min(380, Math.floor(wrapper.clientWidth)));
    updateWidth();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateWidth);
      return () => window.removeEventListener('resize', updateWidth);
    }
    const observer = new ResizeObserver(updateWidth);
    observer.observe(wrapper);
    return () => observer.disconnect();
  }, [unauthorizedAttempt]);

  // If already authenticated and authorized, redirect immediately
  useEffect(() => {
    if (user?.isAuthorized) {
      const from = (location.state as { from?: { pathname?: string } })?.from?.pathname || '/';
      navigate(from, { replace: true });
    }
  }, [user, navigate, location]);

  const handleSuccess = (credentialResponse: CredentialResponse) => {
    if (!credentialResponse.credential) {
      setErrorMessage('No se recibió la credencial de autenticación de Google.');
      return;
    }

    try {
      setErrorMessage(null);
      const authUser = login(credentialResponse.credential);
      if (authUser.isAuthorized) {
        setUnauthorizedAttempt(null);
        const from = (location.state as { from?: { pathname?: string } })?.from?.pathname || '/';
        navigate(from, { replace: true });
      } else {
        setUnauthorizedAttempt({
          email: authUser.email,
          name: authUser.name,
          picture: authUser.picture,
        });
      }
    } catch (err) {
      console.error('Error during Google authentication:', err);
      setErrorMessage('Ocurrió un error al procesar la sesión. Verifica tu cuenta e intenta nuevamente.');
    }
  };

  const handleError = () => {
    setErrorMessage('No se pudo completar el inicio de sesión con Google. Intenta nuevamente.');
  };

  const handleRetry = () => {
    setUnauthorizedAttempt(null);
    setErrorMessage(null);
    try {
      googleLogout();
    } catch {
      // Safe fallback if Google GSI library is not ready
    }
  };

  return (
    <div className="auth-page-container login-container">
      <main className="login-stage">
        <div className="login-brand">
          <div className="auth-logo">
            <img
              src={brandLogo}
              alt="Innovathon Mollendo Logo"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = logoLight;
              }}
            />
          </div>
        </div>

      <div className="auth-card login-form-panel">
        {unauthorizedAttempt ? (
          <div className="auth-rejected-box">
            <div className="auth-badge auth-badge-danger">
              <span className="auth-badge-dot auth-badge-danger-dot" />
              <span>Acceso Restringido (403)</span>
            </div>

            <h1 className="auth-title">Cuenta No Autorizada</h1>
            <p className="auth-description">
              Tu identidad ha sido verificada, pero este usuario no cuenta con privilegios de acceso.
            </p>

            <div className="auth-user-preview">
              {unauthorizedAttempt.picture ? (
                <img
                  src={unauthorizedAttempt.picture}
                  alt={unauthorizedAttempt.name}
                  className="auth-user-avatar"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
              ) : (
                <div className="auth-user-avatar-placeholder">
                  {(unauthorizedAttempt.name || unauthorizedAttempt.email).charAt(0).toUpperCase()}
                </div>
              )}
              <div className="auth-user-info">
                <span className="auth-user-name">{unauthorizedAttempt.name}</span>
                <span className="auth-user-email">{unauthorizedAttempt.email}</span>
              </div>
            </div>

            <div className="auth-alert-error" role="alert" style={{ marginTop: 0, marginBottom: '1.5rem' }}>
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
                Tu cuenta de Google fue verificada exitosamente, pero el correo{' '}
                <strong>{unauthorizedAttempt.email}</strong> no tiene permisos de administrador en este sistema.
              </span>
            </div>

            <button
              type="button"
              onClick={handleRetry}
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
                <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                <path d="M3 3v5h5" />
                <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                <path d="M16 21h5v-5" />
              </svg>
              <span>Intentar con otra cuenta de Google</span>
            </button>

            <div className="auth-footer-note">
              Si consideras que esto es un error, solicita al administrador del evento que incluya tu correo en la lista autorizada.
            </div>
          </div>
        ) : (
          <>
            <div className="auth-badge">
              <span className="auth-badge-dot" />
              <span>Panel Administrativo</span>
            </div>

            <h1 className="auth-title">Iniciar Sesión</h1>
            <p className="auth-description">
              Acceso exclusivo para el comité organizador y administradores autorizados de Innovathon Mollendo 2026.
            </p>

            <div className="auth-google-wrapper" ref={googleWrapperRef}>
              {AUTH_CONFIG.clientId ? <GoogleLogin
                onSuccess={handleSuccess}
                onError={handleError}
                useOneTap={false}
                theme="filled_black"
                shape="rectangular"
                size="large"
                text="continue_with"
                logo_alignment="left"
                width={String(googleButtonWidth)}
              /> : <div className="auth-alert-error" role="alert">
                El inicio de sesión con Google no está configurado. Contacta al administrador del sistema.
              </div>}
            </div>

            {errorMessage && (
              <div className="auth-alert-error" role="alert">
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
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="auth-footer-note">
              Tu cuenta institucional o autorizada debe encontrarse en la lista de administradores activos del evento.
            </div>
          </>
        )}
      </div>
      </main>
    </div>
  );
};
