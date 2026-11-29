import React from 'react';
import type { TeamDeliverablesSummary } from '../../../../domain/models/deliverable.model';
import { donutCircumference, donutSegments, pluralize } from '../deliverables-panel.utils';

const SIZE = 180;
const STROKE = 22;
const RADIUS = (SIZE - STROKE) / 2;
const TITLE_ID = 'deliverables-donut-title';

export const DeliverablesDonutChart: React.FC<{ summary: TeamDeliverablesSummary }> = ({ summary }) => {
  const segments = donutSegments(summary, RADIUS);
  const circumference = donutCircumference(RADIUS);
  // Hide the "mixed" bucket from the legend when empty; it is only a remainder.
  const legend = segments.filter((s) => s.key !== 'mixed' || s.value > 0);
  const ariaLabel =
    `${summary.completePercent}% de equipos completos. ` +
    legend.map((s) => `${s.label}: ${pluralize(s.value, 'equipo', 'equipos')}`).join(', ') +
    '.';

  return (
    <section className="deliverables-panel deliverables-panel--donut" aria-labelledby={TITLE_ID}>
      <header className="deliverables-panel-head">
        <h2 id={TITLE_ID} className="deliverables-panel-title">Estado general</h2>
      </header>

      <div className="deliverables-donut-body">
        <figure className="deliverables-donut" role="img" aria-label={ariaLabel}>
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
            <circle className="deliverables-donut-track" cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} strokeWidth={STROKE} />
            <g transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}>
              {segments
                .filter((s) => s.length > 0)
                .map((s) => (
                  <circle
                    key={s.key}
                    className={`deliverables-donut-seg deliverables-donut-seg--${s.key}`}
                    cx={SIZE / 2}
                    cy={SIZE / 2}
                    r={RADIUS}
                    strokeWidth={STROKE}
                    strokeDasharray={`${s.length} ${circumference - s.length}`}
                    strokeDashoffset={-s.offset}
                  />
                ))}
            </g>
          </svg>
          <figcaption className="deliverables-donut-center" aria-hidden="true">
            <span className="deliverables-donut-value deliverables-num">{summary.completePercent}%</span>
            <span className="deliverables-donut-caption">completos</span>
          </figcaption>
        </figure>

        <ul className="deliverables-donut-legend">
          {legend.map((s) => (
            <li key={s.key}>
              <span className={`deliverables-swatch deliverables-swatch--${s.key}`} aria-hidden="true" />
              <span className="deliverables-donut-legend-label">{s.label}</span>
              <span className="deliverables-donut-legend-value deliverables-num">{s.value}</span>
            </li>
          ))}
        </ul>
      </div>
      {segments.some((s) => s.key === 'mixed' && s.value > 0) && (
        <p className="deliverables-panel-note">
          «Otros incompletos»: equipos con algunos entregables enviados y otros sin enviar.
        </p>
      )}
    </section>
  );
};
