import React, { useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Icon } from '../common/Icon';
import {
  DEFAULT_ATTENDANCE_SESSIONS,
  clearCustomFormUrl,
  getEffectiveFormUrl,
  hasCustomFormUrl,
  saveCustomFormUrl,
} from '../../../infrastructure/config/attendance-forms.config';
import {
  buildQrFilename,
  downloadDataUrl,
  printPosterDataUrl,
  renderQrPosterDataUrl,
} from '../../../infrastructure/utils/qr-poster-exporter';

interface AttendanceQrModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeSessionId: string;
  sessions: { id: string; name: string }[];
  onSelectSession: (id: string) => void;
}

export const AttendanceQrModal: React.FC<AttendanceQrModalProps> = ({
  isOpen,
  onClose,
  activeSessionId,
  sessions,
  onSelectSession,
}) => {
  const [copied, setCopied] = useState(false);
  const [isEditingUrl, setIsEditingUrl] = useState(false);
  const [customUrlInput, setCustomUrlInput] = useState('');
  const [urlVersion, setUrlVersion] = useState(0);
  const [downloading, setDownloading] = useState<'single' | 'all' | null>(null);

  const activeQrContainerRef = useRef<HTMLDivElement | null>(null);
  const batchQrContainerRef = useRef<HTMLDivElement | null>(null);

  // Busca los metadatos enriquecidos de la sesión (horario, descripción, formUrl)
  const sessionConfig = useMemo(() => {
    const direct = DEFAULT_ATTENDANCE_SESSIONS.find(
      (s) =>
        s.id === activeSessionId ||
        s.name.toLowerCase() === activeSessionId.toLowerCase()
    );
    if (direct) return direct;

    const numMatch = activeSessionId.match(/(\d+)/);
    if (numMatch) {
      const idx = parseInt(numMatch[1], 10) - 1;
      if (idx >= 0 && idx < DEFAULT_ATTENDANCE_SESSIONS.length) {
        return DEFAULT_ATTENDANCE_SESSIONS[idx];
      }
    }

    const sessionIndex = sessions.findIndex(
      (s) => s.id === activeSessionId || s.name === activeSessionId
    );
    if (sessionIndex >= 0 && sessionIndex < DEFAULT_ATTENDANCE_SESSIONS.length) {
      return DEFAULT_ATTENDANCE_SESSIONS[sessionIndex];
    }

    return DEFAULT_ATTENDANCE_SESSIONS[0];
  }, [activeSessionId, sessions]);

  const effectiveUrl = useMemo(() => {
    void urlVersion;
    return getEffectiveFormUrl(sessionConfig);
  }, [sessionConfig, urlVersion]);

  const isCustomUrl = useMemo(() => {
    void urlVersion;
    return hasCustomFormUrl(sessionConfig);
  }, [sessionConfig, urlVersion]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(effectiveUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const handleSaveCustomUrl = (e: React.FormEvent) => {
    e.preventDefault();
    if (customUrlInput.trim()) {
      saveCustomFormUrl(sessionConfig.id, customUrlInput.trim());
      setUrlVersion((v) => v + 1);
      setIsEditingUrl(false);
      setCustomUrlInput('');
    }
  };

  const handleRestoreOfficialUrl = () => {
    clearCustomFormUrl(sessionConfig.id);
    setUrlVersion((v) => v + 1);
    setIsEditingUrl(false);
  };

  const handleDownloadCurrentPng = async () => {
    const svg = activeQrContainerRef.current?.querySelector('svg');
    if (!svg) return;
    setDownloading('single');
    try {
      const dataUrl = await renderQrPosterDataUrl(svg, {
        sessionId: sessionConfig.id,
        sessionName: sessionConfig.name,
        schedule: sessionConfig.schedule,
        description: sessionConfig.description,
      });
      downloadDataUrl(dataUrl, buildQrFilename(sessionConfig.id));
    } catch (err) {
      console.error('Error al generar PNG del QR:', err);
    } finally {
      setDownloading(null);
    }
  };

  const handleDownloadAllPngs = async () => {
    const container = batchQrContainerRef.current;
    if (!container) return;
    setDownloading('all');
    try {
      for (const session of DEFAULT_ATTENDANCE_SESSIONS) {
        const svg = container.querySelector(
          `[data-session-qr="${session.id}"] svg`
        ) as SVGSVGElement | null;
        if (!svg) continue;
        const dataUrl = await renderQrPosterDataUrl(svg, {
          sessionId: session.id,
          sessionName: session.name,
          schedule: session.schedule,
          description: session.description,
        });
        downloadDataUrl(dataUrl, buildQrFilename(session.id));
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    } catch (err) {
      console.error('Error al descargar los 6 QRs:', err);
    } finally {
      setDownloading(null);
    }
  };

  const handlePrint = async () => {
    const svg = activeQrContainerRef.current?.querySelector('svg');
    if (!svg) {
      window.print();
      return;
    }
    try {
      const dataUrl = await renderQrPosterDataUrl(svg, {
        sessionId: sessionConfig.id,
        sessionName: sessionConfig.name,
        schedule: sessionConfig.schedule,
        description: sessionConfig.description,
      });
      printPosterDataUrl(dataUrl, sessionConfig.name);
    } catch {
      window.print();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        backgroundColor: 'rgba(15, 23, 42, 0.75)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
      onClick={onClose}
    >
      <div
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: '20px',
          maxWidth: '580px',
          width: '100%',
          overflow: 'hidden',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
          border: '1px solid #E2E8F0',
          display: 'flex',
          flexDirection: 'column',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera del Modal */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            borderBottom: '1px solid #E2E8F0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: '#F8FAFC',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                backgroundColor: '#EEF2FF',
                color: '#4F46E5',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="qrCode" size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0F172A' }}>
                Proyector y Descarga de QR
              </h3>
              <p style={{ margin: 0, fontSize: '0.78rem', color: '#64748B' }}>
                Innovathon Mollendo 2026 · Pantalla Oficial
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-secondary btn-sm"
            style={{
              padding: '0.35rem 0.65rem',
              borderRadius: '8px',
              fontSize: '0.85rem',
              color: '#64748B',
            }}
          >
            ✕
          </button>
        </div>

        {/* Selector de Sesiones en el Modal */}
        <div
          style={{
            padding: '0.75rem 1.5rem',
            backgroundColor: '#F1F5F9',
            borderBottom: '1px solid #E2E8F0',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            overflowX: 'auto',
          }}
        >
          {sessions.map((s) => {
            const isSelected = s.id === activeSessionId || s.name === activeSessionId;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  onSelectSession(s.id);
                  setIsEditingUrl(false);
                }}
                style={{
                  padding: '0.35rem 0.85rem',
                  borderRadius: '9999px',
                  fontSize: '0.78rem',
                  fontWeight: isSelected ? 700 : 500,
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                  border: isSelected ? '1.5px solid #4F46E5' : '1px solid #CBD5E1',
                  backgroundColor: isSelected ? '#4F46E5' : '#FFFFFF',
                  color: isSelected ? '#FFFFFF' : '#475569',
                  transition: 'all 0.15s ease',
                }}
              >
                {s.name}
              </button>
            );
          })}
        </div>

        {/* Cuerpo Principal del QR */}
        <div style={{ padding: '1.5rem', textAlign: 'center' }}>
          <div style={{ marginBottom: '0.85rem' }}>
            <span
              style={{
                display: 'inline-block',
                backgroundColor: '#EEF2FF',
                color: '#4338CA',
                fontSize: '0.75rem',
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                padding: '0.2rem 0.6rem',
                borderRadius: '6px',
                marginBottom: '0.35rem',
              }}
            >
              {sessionConfig.schedule}
            </span>
            <h2 style={{ margin: '0.2rem 0', fontSize: '1.35rem', fontWeight: 800, color: '#0F172A' }}>
              {sessionConfig.name}
            </h2>
            <p style={{ margin: '0 auto', maxWidth: '400px', fontSize: '0.82rem', color: '#64748B' }}>
              {sessionConfig.description}
            </p>
          </div>

          {/* Tarjeta Visual del Código QR */}
          <div
            ref={activeQrContainerRef}
            style={{
              display: 'inline-block',
              backgroundColor: '#FFFFFF',
              padding: '1.25rem',
              borderRadius: '16px',
              border: '2px solid #E2E8F0',
              boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.05)',
              marginBottom: '1rem',
            }}
          >
            <QRCodeSVG
              value={effectiveUrl}
              size={240}
              level="H"
              includeMargin={true}
              style={{ display: 'block', margin: '0 auto' }}
            />
          </div>

          {/* Indicación para los participantes */}
          <div
            style={{
              backgroundColor: '#F8FAFC',
              border: '1px solid #E2E8F0',
              borderRadius: '10px',
              padding: '0.65rem 1rem',
              fontSize: '0.82rem',
              color: '#334155',
              maxWidth: '440px',
              margin: '0 auto 1.1rem',
              lineHeight: 1.4,
            }}
          >
            <strong>Instrucciones:</strong> Escanea el código con tu celular e ingresa tu <strong>número de DNI (8 dígitos)</strong>. Tu asistencia se registrará automáticamente.
          </div>

          {isCustomUrl && (
            <div
              style={{
                maxWidth: '440px',
                margin: '0 auto 0.9rem',
                fontSize: '0.78rem',
                color: '#92400E',
                backgroundColor: '#FFFBEB',
                border: '1px solid #FDE68A',
                borderRadius: '8px',
                padding: '0.45rem 0.75rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.5rem',
              }}
            >
              <span>Usando URL personalizada local</span>
              <button
                type="button"
                onClick={handleRestoreOfficialUrl}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#B45309',
                  fontWeight: 700,
                  cursor: 'pointer',
                  textDecoration: 'underline',
                  fontSize: '0.78rem',
                }}
              >
                Restaurar oficial
              </button>
            </div>
          )}

          {/* Formulario para editar URL si se requiere */}
          {isEditingUrl ? (
            <form onSubmit={handleSaveCustomUrl} style={{ maxWidth: '440px', margin: '0 auto 1rem', display: 'flex', gap: '0.4rem' }}>
              <input
                type="url"
                required
                placeholder="https://docs.google.com/forms/..."
                defaultValue={effectiveUrl}
                onChange={(e) => setCustomUrlInput(e.target.value)}
                style={{
                  flex: 1,
                  padding: '0.45rem 0.75rem',
                  borderRadius: '8px',
                  border: '1px solid #CBD5E1',
                  fontSize: '0.8rem',
                }}
              />
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                style={{ padding: '0.45rem 0.85rem', fontSize: '0.8rem', borderRadius: '8px' }}
              >
                Guardar
              </button>
              <button
                type="button"
                onClick={() => setIsEditingUrl(false)}
                className="btn btn-secondary btn-sm"
                style={{ padding: '0.45rem 0.65rem', fontSize: '0.8rem', borderRadius: '8px' }}
              >
                Cancelar
              </button>
            </form>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', alignItems: 'center' }}>
              {/* Fila principal: Descarga e Impresión */}
              <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={handleDownloadCurrentPng}
                  disabled={downloading !== null}
                  className="btn btn-primary btn-sm"
                  style={{
                    borderRadius: '8px',
                    padding: '0.5rem 0.95rem',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    backgroundColor: '#4F46E5',
                    borderColor: '#4F46E5',
                    color: '#FFFFFF',
                  }}
                >
                  <Icon name="download" size={15} />
                  <span>{downloading === 'single' ? 'Generando PNG...' : 'Descargar PNG'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadAllPngs}
                  disabled={downloading !== null}
                  className="btn btn-secondary btn-sm"
                  style={{
                    borderRadius: '8px',
                    padding: '0.5rem 0.9rem',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                  }}
                  title="Descargar los 6 afiches QR en PNG listos para imprimir"
                >
                  <Icon name="download" size={15} />
                  <span>{downloading === 'all' ? 'Descargando 6 QRs...' : 'Descargar los 6 QRs'}</span>
                </button>

                <button
                  type="button"
                  onClick={handlePrint}
                  className="btn btn-secondary btn-sm"
                  style={{
                    borderRadius: '8px',
                    padding: '0.5rem 0.9rem',
                    fontSize: '0.82rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                  }}
                >
                  <Icon name="printer" size={15} />
                  <span>Imprimir afiche</span>
                </button>
              </div>

              {/* Fila secundaria: Enlace y ajustes */}
              <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="btn btn-secondary btn-sm"
                  style={{
                    borderRadius: '8px',
                    padding: '0.4rem 0.8rem',
                    fontSize: '0.78rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                  }}
                >
                  <Icon name={copied ? 'check' : 'copy'} size={14} />
                  <span>{copied ? '¡Enlace copiado!' : 'Copiar enlace'}</span>
                </button>

                <a
                  href={effectiveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-secondary btn-sm"
                  style={{
                    borderRadius: '8px',
                    padding: '0.4rem 0.8rem',
                    fontSize: '0.78rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    textDecoration: 'none',
                  }}
                >
                  <Icon name="externalLink" size={14} />
                  <span>Abrir formulario</span>
                </a>

                <button
                  type="button"
                  onClick={() => setIsEditingUrl(true)}
                  className="btn btn-secondary btn-sm"
                  style={{
                    borderRadius: '8px',
                    padding: '0.4rem 0.8rem',
                    fontSize: '0.78rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    color: '#475569',
                  }}
                  title="Personalizar el enlace de este formulario"
                >
                  <Icon name="settings" size={14} />
                  <span>Editar URL</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Contenedor oculto para renderizado en lote de los 6 QRs */}
        <div
          ref={batchQrContainerRef}
          aria-hidden="true"
          style={{ position: 'absolute', left: '-9999px', top: '-9999px', pointerEvents: 'none' }}
        >
          {DEFAULT_ATTENDANCE_SESSIONS.map((session) => (
            <div key={session.id} data-session-qr={session.id}>
              <QRCodeSVG
                value={getEffectiveFormUrl(session)}
                size={512}
                level="H"
                includeMargin={true}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
