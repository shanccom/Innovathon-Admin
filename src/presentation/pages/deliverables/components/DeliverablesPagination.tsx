import React from 'react';
import { Icon } from '../../../components/common/Icon';
import { pageTokens } from '../deliverables-panel.utils';

interface DeliverablesPaginationProps {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}

export const DeliverablesPagination: React.FC<DeliverablesPaginationProps> = ({ page, totalPages, onPageChange }) => {
  if (totalPages <= 1) return null;
  const tokens = pageTokens(page, totalPages);

  return (
    <nav className="deliverables-pagination" aria-label="Paginación de equipos">
      <button
        type="button"
        className="deliverables-page-btn"
        onClick={() => onPageChange(page - 1)}
        disabled={page <= 1}
        aria-label="Página anterior"
      >
        <Icon name="arrowLeft" size={14} aria-hidden="true" />
      </button>
      {tokens.map((token, index) =>
        token === 'gap' ? (
          <span key={`gap-${index}`} className="deliverables-page-gap" aria-hidden="true">…</span>
        ) : (
          <button
            key={token}
            type="button"
            className={`deliverables-page-btn${token === page ? ' is-current' : ''}`}
            onClick={() => onPageChange(token)}
            aria-current={token === page ? 'page' : undefined}
            aria-label={`Página ${token}`}
          >
            {token}
          </button>
        ),
      )}
      <button
        type="button"
        className="deliverables-page-btn"
        onClick={() => onPageChange(page + 1)}
        disabled={page >= totalPages}
        aria-label="Página siguiente"
      >
        <Icon name="arrowRight" size={14} aria-hidden="true" />
      </button>
    </nav>
  );
};
