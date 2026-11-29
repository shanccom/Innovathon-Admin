import React from 'react';
import { Icon } from '../../../components/common/Icon';
import type { DeliverablesWarning, UnmatchedSubmission } from '../../../../domain/models/deliverable.model';
import { deliverableLabel, describeWarning, formatDateTime, pluralize } from '../deliverables-panel.utils';

interface DeliverablesAlertsProps {
  warnings: DeliverablesWarning[];
  unmatched: UnmatchedSubmission[];
}

/** Data-quality notices: unreadable sheet columns and submissions whose team is unknown. */
export const DeliverablesAlerts: React.FC<DeliverablesAlertsProps> = ({ warnings, unmatched }) => {
  if (warnings.length === 0 && unmatched.length === 0) return null;

  return (
    <div className="deliverables-alerts">
      {warnings.length > 0 && (
        <div className="alert-box alert-warning deliverables-alert" role="status">
          <Icon name="alertCircle" size={18} aria-hidden="true" />
          <div>
            <strong>Algunos datos no se pudieron leer; los estados pueden estar incompletos.</strong>
            <ul className="deliverables-alert-list">
              {warnings.map((w) => (
                <li key={`${w.deliverableId}-${w.kind}-${w.name}`}>{describeWarning(w)}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {unmatched.length > 0 && (
        <div className="alert-box alert-warning deliverables-alert" role="status">
          <Icon name="info" size={18} aria-hidden="true" />
          <details className="deliverables-unmatched">
            <summary>
              <strong>{pluralize(unmatched.length, 'envío con equipo no reconocido', 'envíos con equipo no reconocido')}</strong>
              <span className="deliverables-unmatched-hint">
                El nombre escrito en el formulario no coincide con la hoja Equipos. Ver detalle
              </span>
            </summary>
            <table className="deliverables-unmatched-table">
              <thead>
                <tr>
                  <th scope="col">Equipo escrito</th>
                  <th scope="col">Entregable</th>
                  <th scope="col">Enviado</th>
                </tr>
              </thead>
              <tbody>
                {unmatched.map((u, index) => (
                  <tr key={`${u.deliverableId}-${index}`}>
                    <td>{u.submission.team.trim() ? `«${u.submission.team}»` : '(vacío)'}</td>
                    <td>{deliverableLabel(u.deliverableId)}</td>
                    <td className="deliverables-num">{formatDateTime(u.submission.submittedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </div>
      )}
    </div>
  );
};
