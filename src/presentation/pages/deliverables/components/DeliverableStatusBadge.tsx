import React from 'react';
import { Icon } from '../../../components/common/Icon';
import {
  DELIVERABLE_STATUS_LABELS,
  type DeliverableStatus,
  type TeamOverallStatus,
} from '../../../../domain/models/deliverable.model';

const STATUS_ICONS: Record<DeliverableStatus, string> = {
  sent: 'checkCircle',
  partial: 'clock',
  not_sent: 'x',
};

interface DeliverableStatusBadgeProps {
  status: DeliverableStatus;
  uploaded: number;
  total: number;
}

/** Status pill for one deliverable. Partial multi-item deliverables also show "uploaded/total". */
export const DeliverableStatusBadge: React.FC<DeliverableStatusBadgeProps> = ({ status, uploaded, total }) => {
  const showCount = status === 'partial' && total > 1;
  return (
    <span className={`deliverables-badge deliverables-badge--${status}`}>
      <Icon name={STATUS_ICONS[status]} size={13} aria-hidden="true" />
      <span>{DELIVERABLE_STATUS_LABELS[status]}</span>
      {showCount && (
        <>
          <span className="deliverables-badge-count" aria-hidden="true">
            {uploaded}/{total}
          </span>
          <span className="deliverables-sr-only">, {uploaded} de {total} ítems</span>
        </>
      )}
    </span>
  );
};

const OVERALL_LABELS: Record<TeamOverallStatus, string> = { complete: 'Completo', incomplete: 'Incompleto' };

export const OverallStatusBadge: React.FC<{ overall: TeamOverallStatus }> = ({ overall }) => (
  <span className={`deliverables-overall deliverables-overall--${overall}`}>
    <span className="deliverables-overall-dot" aria-hidden="true" />
    {OVERALL_LABELS[overall]}
  </span>
);
