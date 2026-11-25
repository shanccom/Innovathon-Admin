import React from 'react';
import { Icon } from '../../../components/common/Icon';

/** Placeholder shapes for the first load; mirrors the real layout to avoid a jump. */
export const DeliverablesSkeleton: React.FC = () => (
  <div className="deliverables-skeleton" aria-busy="true" aria-label="Cargando entregables…" role="status">
    <div className="stats-grid deliverables-kpis">
      {Array.from({ length: 4 }).map((_, i) => (
        <div className="stat-card" key={i}>
          <div className="skeleton-line shimmer" style={{ width: '60%', height: 12, borderRadius: 4 }} />
          <div className="skeleton-line shimmer" style={{ width: 56, height: 32, borderRadius: 6, marginTop: 18 }} />
          <div className="skeleton-line shimmer" style={{ width: '75%', height: 10, borderRadius: 4, marginTop: 12 }} />
        </div>
      ))}
    </div>
    <div className="deliverables-charts">
      <div className="deliverables-panel">
        <div className="skeleton-line shimmer deliverables-skeleton-block" />
      </div>
      <div className="deliverables-panel">
        <div className="skeleton-line shimmer deliverables-skeleton-block" />
      </div>
    </div>
    <div className="deliverables-table-section">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="skeleton-line shimmer deliverables-skeleton-row" />
      ))}
    </div>
    <span className="deliverables-sr-only">Cargando entregables…</span>
  </div>
);

interface DeliverablesErrorStateProps {
  message: string;
  canRetry: boolean;
  onRetry: () => void;
}

/** Full-page error when there is no data to show. */
export const DeliverablesErrorState: React.FC<DeliverablesErrorStateProps> = ({ message, canRetry, onRetry }) => (
  <div className="content-box">
    <div className="empty-state deliverables-error" role="alert">
      <div className="empty-icon-box deliverables-error-icon" aria-hidden="true">
        <Icon name={canRetry ? 'alertCircle' : 'lock'} />
      </div>
      <p className="empty-title">No se pudieron cargar los entregables</p>
      <p className="empty-desc">{message}</p>
      {canRetry && (
        <button type="button" className="btn btn-primary" onClick={onRetry}>
          <Icon name="refresh" size={16} aria-hidden="true" />
          <span>Reintentar</span>
        </button>
      )}
    </div>
  </div>
);

/** Inline banner when a refresh fails but the last good data is still shown. */
export const DeliverablesStaleBanner: React.FC<DeliverablesErrorStateProps> = ({ message, canRetry, onRetry }) => (
  <div className="alert-box alert-error deliverables-stale" role="alert">
    <Icon name="alertCircle" size={18} aria-hidden="true" />
    <p>
      {message} <span className="deliverables-stale-note">Se muestran los últimos datos cargados.</span>
    </p>
    {canRetry && (
      <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
        Reintentar
      </button>
    )}
  </div>
);
