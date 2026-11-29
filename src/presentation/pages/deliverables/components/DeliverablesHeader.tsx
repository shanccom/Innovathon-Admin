import React from 'react';
import { Icon } from '../../../components/common/Icon';
import { formatDateTime } from '../deliverables-panel.utils';

interface DeliverablesHeaderProps {
  generatedAt: string | null;
  loading: boolean;
  onRefresh: () => void;
}

export const DeliverablesHeader: React.FC<DeliverablesHeaderProps> = ({ generatedAt, loading, onRefresh }) => (
  <div className="page-header-row deliverables-header">
    <div>
      <h1 className="page-title">Panel de Entregables</h1>
      <p className="page-subtitle">Estado de entregables por equipo</p>
    </div>
    <div className="deliverables-header-actions">
      <span className="deliverables-updated" aria-live="polite">
        <Icon name="clock" size={14} aria-hidden="true" />
        <span>
          Última actualización:{' '}
          <time dateTime={generatedAt ?? undefined}>{formatDateTime(generatedAt)}</time>
        </span>
      </span>
      <button type="button" className="btn btn-secondary" onClick={onRefresh} disabled={loading} aria-busy={loading}>
        <Icon name="refresh" size={16} className={loading ? 'spin' : ''} aria-hidden="true" />
        <span>{loading ? 'Actualizando…' : 'Actualizar'}</span>
      </button>
    </div>
  </div>
);
