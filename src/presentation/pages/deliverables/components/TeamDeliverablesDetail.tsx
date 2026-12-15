import React, { useEffect, useRef } from 'react';
import { Icon } from '../../../components/common/Icon';
import { DELIVERABLES, type DeliverableConfig, type TeamDeliverablesRow } from '../../../../domain/models/deliverable.model';
import { formatDateTime } from '../deliverables-panel.utils';
import { DeliverableStatusBadge, OverallStatusBadge } from './DeliverableStatusBadge';

interface TeamDeliverablesDetailProps {
  row: TeamDeliverablesRow;
  onClose: () => void;
  deliverables?: DeliverableConfig[];
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
const TITLE_ID = 'deliverables-detail-title';

/**
 * Modal dialog with every item of every deliverable for one team. Focus moves
 * into the dialog on open, Tab is trapped inside, Escape or the backdrop closes,
 * and focus returns to the element that opened it.
 */
export const TeamDeliverablesDetail: React.FC<TeamDeliverablesDetailProps> = ({
  row,
  onClose,
  deliverables = DELIVERABLES,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !dialogRef.current.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, []);

  return (
    <div
      className="modal-backdrop deliverables-detail-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="modal-card deliverables-detail"
        role="dialog"
        aria-modal="true"
        aria-labelledby={TITLE_ID}
      >
        <div className="modal-header">
          <div className="modal-header-icon" aria-hidden="true">
            <Icon name="folder" />
          </div>
          <div className="deliverables-detail-heading">
            <h2 id={TITLE_ID} className="modal-title">{row.code}</h2>
            <div className="modal-subtitle deliverables-detail-sub">
              {row.name && <span className="deliverables-detail-code">{row.name}</span>}
              <span>Estado general:</span>
              <OverallStatusBadge overall={row.overall} />
            </div>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Cerrar detalle"
          >
            <Icon name="x" aria-hidden="true" />
          </button>
        </div>

        <div className="modal-body deliverables-detail-body">
          <section className="deliverables-detail-group" aria-labelledby="deliverables-detail-members">
            <div className="deliverables-detail-group-head">
              <h3 id="deliverables-detail-members">Integrantes</h3>
              <span className="deliverables-detail-members-count">{row.members.length}</span>
            </div>
            {row.members.length > 0 ? (
              <ul className="deliverables-detail-members">
                {row.members.map((member, index) => (
                  <li key={`${member.name}-${index}`} className="deliverables-detail-member">
                    <span className="deliverables-detail-member-name">{member.name}</span>
                    {member.role && <span className="deliverables-detail-member-role">{member.role}</span>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="deliverables-detail-members-empty">
                Sin integrantes registrados en la hoja Integrantes.
              </p>
            )}
          </section>

          {deliverables.map((deliverable) => {
            const result = row.deliverables[deliverable.id];
            const headingId = `deliverables-detail-${deliverable.id}`;
            return (
              <section key={deliverable.id} className="deliverables-detail-group" aria-labelledby={headingId}>
                <div className="deliverables-detail-group-head">
                  <h3 id={headingId}>{deliverable.label}</h3>
                  <DeliverableStatusBadge status={result.status} uploaded={result.uploaded} total={result.total} />
                </div>
                <ul className="deliverables-detail-items">
                  {deliverable.items.map((item) => {
                    const merged = result.items.find((i) => i.itemId === item.id);
                    const files = merged?.files ?? [];
                    const uploaded = files.length > 0;
                    return (
                      <li key={item.id} className={`deliverables-detail-item${uploaded ? ' is-uploaded' : ''}`}>
                        <span className="deliverables-detail-item-icon" aria-hidden="true">
                          <Icon name={uploaded ? 'check' : 'clock'} size={14} />
                        </span>
                        <div className="deliverables-detail-item-main">
                          <span className="deliverables-detail-item-label">{item.label}</span>
                          <span className="deliverables-detail-item-meta">
                            {uploaded ? (
                              <>
                                Subido · <span className="deliverables-num">{formatDateTime(merged?.submittedAt)}</span>
                              </>
                            ) : (
                              'Pendiente'
                            )}
                          </span>
                        </div>
                        {uploaded && (
                          <div className="deliverables-detail-links">
                            {files.map((url, index) => (
                              <a
                                key={`${url}-${index}`}
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn-secondary-link deliverables-drive-link"
                              >
                                <span>{files.length > 1 ? `Abrir en Drive (${index + 1})` : 'Abrir en Drive'}</span>
                                <Icon name="externalLink" size={12} aria-hidden="true" />
                                <span className="deliverables-sr-only"> (se abre en una pestaña nueva)</span>
                              </a>
                            ))}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
};
