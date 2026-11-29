import React from 'react';
import { type DeliverableCoverage, percentOf } from '../deliverables-panel.utils';

const TITLE_ID = 'deliv-coverage-title';

/**
 * One bar per item of the multi-item deliverable (the 8 lienzos): how many
 * teams uploaded each one. Shows where teams get stuck at a glance.
 */
export const DeliverablesCoverageChart: React.FC<{ coverage: DeliverableCoverage | null }> = ({ coverage }) => {
  if (!coverage || coverage.items.length === 0) return null;
  const { items, totalTeams } = coverage;

  const weakest = items.reduce((min, item) => (item.teams < min.teams ? item : min), items[0]);
  const allEqual = items.every((item) => item.teams === weakest.teams);

  return (
    <section className="deliverables-panel deliv-coverage" aria-labelledby={TITLE_ID}>
      <div className="deliverables-panel-head">
        <h2 id={TITLE_ID} className="deliverables-panel-title">
          Avance por lienzo
        </h2>
        <span className="deliv-panel-meta deliverables-num">Equipos que subieron cada uno · de {totalTeams}</span>
      </div>

      <ol className="deliv-coverage-list">
        {items.map((item, index) => {
          const percent = percentOf(item.teams, totalTeams);
          const isWeakest = !allEqual && item.itemId === weakest.itemId;
          return (
            <li key={item.itemId} className={`deliv-coverage-row${isWeakest ? ' is-weakest' : ''}`}>
              <span className="deliv-coverage-label">
                <span className="deliv-coverage-index deliverables-num" aria-hidden="true">
                  {index + 1}
                </span>
                {item.label}
              </span>
              <span className="deliv-coverage-track" aria-hidden="true">
                <span className="deliv-coverage-fill" style={{ width: `${percent}%` }} />
              </span>
              <span className="deliv-coverage-value deliverables-num">
                {item.teams}
                <span className="deliv-coverage-of">/{totalTeams}</span>
                <span className="deliverables-sr-only"> equipos, {percent}%</span>
              </span>
            </li>
          );
        })}
      </ol>

      {!allEqual && (
        <p className="deliverables-panel-note">
          El lienzo con menos envíos es <strong>{weakest.label}</strong> ({weakest.teams} de {totalTeams} equipos).
        </p>
      )}
    </section>
  );
};
