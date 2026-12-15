import React from 'react';
import { Icon } from '../../../components/common/Icon';
import { DELIVERABLES, type DeliverableConfig, type TeamDeliverablesRow } from '../../../../domain/models/deliverable.model';
import { pluralize, type OverallFilter, type PageSlice } from '../deliverables-panel.utils';
import { DeliverableStatusBadge, OverallStatusBadge } from './DeliverableStatusBadge';
import { DeliverablesPagination } from './DeliverablesPagination';

interface DeliverablesTableProps {
  /** Number of teams in the report before filtering. */
  totalTeams: number;
  slice: PageSlice<TeamDeliverablesRow>;
  search: string;
  overallFilter: OverallFilter;
  onSearchChange: (value: string) => void;
  onOverallFilterChange: (value: OverallFilter) => void;
  onClearFilters: () => void;
  onPageChange: (page: number) => void;
  onViewTeam: (teamKey: string) => void;
  deliverables?: DeliverableConfig[];
}

const TITLE_ID = 'deliverables-table-title';

export const DeliverablesTable: React.FC<DeliverablesTableProps> = ({
  totalTeams,
  slice,
  search,
  overallFilter,
  onSearchChange,
  onOverallFilterChange,
  onClearFilters,
  onPageChange,
  onViewTeam,
  deliverables = DELIVERABLES,
}) => {
  const hasFilters = search.trim() !== '' || overallFilter !== 'all';
  const columnCount = deliverables.length + 4;

  return (
    <section className="deliverables-table-section" aria-labelledby={TITLE_ID}>
      <div className="deliverables-table-toolbar">
        <h2 id={TITLE_ID} className="deliverables-panel-title">Equipos y estado de entregables</h2>
        <div className="deliverables-table-controls">
            <label className="filter-input deliverables-search">
            <Icon name="search" size={16} aria-hidden="true" />
            <span className="deliverables-sr-only">Buscar equipo o integrante</span>
            <input
              type="search"
              placeholder="Buscar equipo o integrante…"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              disabled={totalTeams === 0}
            />
          </label>
          <label className="deliverables-filter-field">
            <span className="filter-chip-label">Estado</span>
            <select
              className={`filter-select${overallFilter !== 'all' ? ' active' : ''}`}
              value={overallFilter}
              onChange={(e) => onOverallFilterChange(e.target.value as OverallFilter)}
              disabled={totalTeams === 0}
            >
              <option value="all">Todos</option>
              <option value="complete">Completo</option>
              <option value="incomplete">Incompleto</option>
            </select>
          </label>
        </div>
      </div>

      <div className="table-container deliverables-table-container">
        <table className="table-mock deliverables-table">
          <thead>
            <tr>
              <th scope="col" className="deliverables-col-index">#</th>
              <th scope="col">Equipo</th>
              {deliverables.map((d) => (
                <th scope="col" key={d.id}>
                  {d.label}
                </th>
              ))}
              <th scope="col">Estado general</th>
              <th scope="col" className="deliverables-col-actions">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {slice.items.map((row, index) => (
              <tr key={row.teamKey}>
                <td className="deliverables-col-index deliverables-num">{slice.from + index}</td>
                <th scope="row" className="deliverables-team-cell">
                  <div className="deliverables-team-name">{row.code}</div>
                  {(row.name || row.members.length > 0) && (
                    <div className="deliverables-team-meta">
                      {row.name && <span className="deliverables-team-code">{row.name}</span>}
                      {row.name && row.members.length > 0 && <span aria-hidden="true">·</span>}
                      {row.members.length > 0 && (
                        <span>{pluralize(row.members.length, 'integrante', 'integrantes')}</span>
                      )}
                    </div>
                  )}
                </th>
                {deliverables.map((d) => {
                  const result = row.deliverables[d.id];
                  return (
                    <td key={d.id}>
                      <DeliverableStatusBadge status={result.status} uploaded={result.uploaded} total={result.total} />
                    </td>
                  );
                })}
                <td>
                  <OverallStatusBadge overall={row.overall} />
                </td>
                <td className="deliverables-col-actions">
                  <button
                    type="button"
                    className="btn-link-action deliverables-view-btn"
                    onClick={() => onViewTeam(row.teamKey)}
                    aria-label={`Ver entregables de ${row.name ? `${row.code} — ${row.name}` : row.code}`}
                    aria-haspopup="dialog"
                  >
                    <Icon name="fileText" size={14} aria-hidden="true" />
                    <span>Ver</span>
                  </button>
                </td>
              </tr>
            ))}

            {slice.items.length === 0 && (
              <tr>
                <td colSpan={columnCount} className="deliverables-table-empty">
                  {totalTeams === 0 ? (
                    <div className="empty-state deliverables-empty">
                      <div className="empty-icon-box" aria-hidden="true">
                        <Icon name="users" />
                      </div>
                      <p className="empty-title">Aún no hay equipos registrados en la hoja Equipos</p>
                      <p className="empty-desc">
                        Cuando se registren equipos aparecerán aquí con el estado de cada entregable.
                      </p>
                    </div>
                  ) : (
                    <div className="empty-state deliverables-empty">
                      <div className="empty-icon-box" aria-hidden="true">
                        <Icon name="search" />
                      </div>
                      <p className="empty-title">Ningún equipo coincide con la búsqueda</p>
                      <p className="empty-desc">Revisa el nombre o cambia el filtro de estado.</p>
                      {hasFilters && (
                        <button type="button" className="btn btn-secondary btn-sm" onClick={onClearFilters}>
                          Limpiar filtros
                        </button>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {slice.totalItems > 0 && (
        <div className="deliverables-table-footer">
          <p className="deliverables-range deliverables-num" aria-live="polite">
            Mostrando {slice.from}–{slice.to} de {slice.totalItems} {slice.totalItems === 1 ? 'equipo' : 'equipos'}
            {slice.totalItems !== totalTeams && ` (filtrados de ${totalTeams})`}
          </p>
          <DeliverablesPagination page={slice.page} totalPages={slice.totalPages} onPageChange={onPageChange} />
        </div>
      )}
    </section>
  );
};
