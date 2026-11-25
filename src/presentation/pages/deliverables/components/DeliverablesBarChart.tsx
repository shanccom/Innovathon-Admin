import React from 'react';
import {
  DELIVERABLE_STATUS_LABELS,
  DELIVERABLES,
  type DeliverableConfig,
  type TeamDeliverablesSummary,
} from '../../../../domain/models/deliverable.model';
import { BAR_STATUSES, DEFAULT_BAR_DIMENSIONS, barChartGeometry, statusesFor } from '../deliverables-panel.utils';

interface DeliverablesBarChartProps {
  summary: TeamDeliverablesSummary;
  deliverables?: DeliverableConfig[];
}

const TITLE_ID = 'deliverables-bar-title';

export const DeliverablesBarChart: React.FC<DeliverablesBarChartProps> = ({ summary, deliverables = DELIVERABLES }) => {
  const dims = DEFAULT_BAR_DIMENSIONS;
  const geometry = barChartGeometry(summary.byDeliverable, summary.totalTeams, deliverables, dims);

  const ariaSummary = deliverables
    .map((d) => {
      const c = summary.byDeliverable[d.id];
      const parts = statusesFor(d).map((s) => `${c[s]} ${DELIVERABLE_STATUS_LABELS[s].toLowerCase()}`);
      return `${d.label}: ${parts.join(', ')}`;
    })
    .join('. ');

  // "Parcial" only applies to multi-item deliverables; the legend says which.
  const partialScope = deliverables.filter((d) => d.items.length > 1).map((d) => d.label);
  const legendLabel = (status: (typeof BAR_STATUSES)[number]) =>
    status === 'partial' && partialScope.length > 0 && partialScope.length < deliverables.length
      ? `${DELIVERABLE_STATUS_LABELS[status]} (solo ${partialScope.join(', ')})`
      : DELIVERABLE_STATUS_LABELS[status];
  const legendStatuses = BAR_STATUSES.filter((s) => s !== 'partial' || partialScope.length > 0);

  return (
    <section className="deliverables-panel deliverables-panel--bars" aria-labelledby={TITLE_ID}>
      <header className="deliverables-panel-head">
        <h2 id={TITLE_ID} className="deliverables-panel-title">Resumen por entregable</h2>
        <ul className="deliverables-legend" aria-label="Leyenda">
          {legendStatuses.map((status) => (
            <li key={status}>
              <span className={`deliverables-swatch deliverables-swatch--${status}`} aria-hidden="true" />
              {legendLabel(status)}
            </li>
          ))}
        </ul>
      </header>

      <svg
        className="deliverables-bar-svg"
        viewBox={`0 0 ${dims.width} ${dims.height}`}
        role="img"
        aria-label={`Equipos por estado en cada entregable, de ${summary.totalTeams} equipos. ${ariaSummary}.`}
        preserveAspectRatio="xMidYMid meet"
      >
        <g aria-hidden="true">
          {geometry.ticks.map((tick) => (
            <g key={tick.value}>
              <line
                className={tick.value === 0 ? 'deliverables-axis' : 'deliverables-grid'}
                x1={geometry.plotLeft}
                x2={geometry.plotRight}
                y1={tick.y}
                y2={tick.y}
              />
              <text className="deliverables-tick" x={geometry.plotLeft - 10} y={tick.y} dy="0.32em" textAnchor="end">
                {tick.value}
              </text>
            </g>
          ))}

          {geometry.groups.map((group) => (
            <g key={group.deliverableId}>
              {group.bars.map((bar) => (
                <g key={bar.status}>
                  {bar.height > 0 && (
                    <rect
                      className={`deliverables-bar deliverables-bar--${bar.status}`}
                      x={bar.x}
                      y={bar.y}
                      width={bar.width}
                      height={bar.height}
                      rx={4}
                    />
                  )}
                  <text
                    className="deliverables-bar-value"
                    x={bar.x + bar.width / 2}
                    y={bar.y - 8}
                    textAnchor="middle"
                  >
                    {bar.value}
                  </text>
                </g>
              ))}
              <text className="deliverables-group-label" x={group.centerX} y={geometry.baseline + 26} textAnchor="middle">
                {group.label}
              </text>
            </g>
          ))}
        </g>
      </svg>

      <table className="deliverables-sr-only">
        <caption>Equipos por estado en cada entregable</caption>
        <thead>
          <tr>
            <th scope="col">Entregable</th>
            {BAR_STATUSES.map((status) => (
              <th scope="col" key={status}>{DELIVERABLE_STATUS_LABELS[status]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {deliverables.map((d) => (
            <tr key={d.id}>
              <th scope="row">{d.label}</th>
              {BAR_STATUSES.map((status) => (
                <td key={status}>
                  {statusesFor(d).includes(status) ? summary.byDeliverable[d.id][status] : 'No aplica'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
};
