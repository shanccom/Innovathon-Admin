import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useDeliverablesReport } from '../../../application/hooks/useDeliverablesReport';
import {
  DeliverablesAlerts,
  DeliverablesBarChart,
  DeliverablesCoverageChart,
  DeliverablesDonutChart,
  DeliverablesErrorState,
  DeliverablesHeader,
  DeliverablesKpiCards,
  DeliverablesSkeleton,
  DeliverablesStaleBanner,
  DeliverablesTable,
  TeamDeliverablesDetail,
} from './components';
import {
  DELIVERABLES_PAGE_SIZE,
  type OverallFilter,
  buildItemCoverage,
  filterTeams,
  paginate,
} from './deliverables-panel.utils';

/** Container: owns data loading and view state; every child is presentational. */
export const DeliverablesPage: React.FC = () => {
  const { data, loading, error, errorCode, refresh } = useDeliverablesReport();

  const [search, setSearch] = useState('');
  const [overallFilter, setOverallFilter] = useState<OverallFilter>('all');
  const [page, setPage] = useState(1);
  const [selectedTeamKey, setSelectedTeamKey] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'Entregables - Innovathon Manager';
  }, []);

  const teams = useMemo(() => data?.report.teams ?? [], [data]);
  const coverage = useMemo(() => buildItemCoverage(teams), [teams]);
  const filtered = useMemo(() => filterTeams(teams, { search, overall: overallFilter }), [teams, search, overallFilter]);
  const slice = useMemo(() => paginate(filtered, page, DELIVERABLES_PAGE_SIZE), [filtered, page]);
  const selectedRow = useMemo(
    () => (selectedTeamKey ? teams.find((t) => t.teamKey === selectedTeamKey) ?? null : null),
    [teams, selectedTeamKey],
  );

  const handleSearchChange = useCallback((value: string) => {
    setSearch(value);
    setPage(1);
  }, []);
  const handleOverallChange = useCallback((value: OverallFilter) => {
    setOverallFilter(value);
    setPage(1);
  }, []);
  const handleClearFilters = useCallback(() => {
    setSearch('');
    setOverallFilter('all');
    setPage(1);
  }, []);
  const handleCloseDetail = useCallback(() => setSelectedTeamKey(null), []);

  const canRetry = errorCode === 'NETWORK' || errorCode === 'SERVER';

  return (
    <div className="deliverables-page">
      <DeliverablesHeader generatedAt={data?.generatedAt ?? null} loading={loading} onRefresh={refresh} />

      {!data && loading && <DeliverablesSkeleton />}

      {!data && !loading && error && (
        <DeliverablesErrorState message={error} canRetry={canRetry} onRetry={refresh} />
      )}

      {data && (
        <>
          {error && <DeliverablesStaleBanner message={error} canRetry={canRetry} onRetry={refresh} />}

          <DeliverablesAlerts warnings={data.warnings} unmatched={data.report.unmatched} />

          <DeliverablesKpiCards summary={data.summary} />

          <div className="deliverables-charts">
            <DeliverablesBarChart summary={data.summary} />
            <DeliverablesDonutChart summary={data.summary} />
          </div>

          <DeliverablesCoverageChart coverage={coverage} />

          <DeliverablesTable
            totalTeams={teams.length}
            slice={slice}
            search={search}
            overallFilter={overallFilter}
            onSearchChange={handleSearchChange}
            onOverallFilterChange={handleOverallChange}
            onClearFilters={handleClearFilters}
            onPageChange={setPage}
            onViewTeam={setSelectedTeamKey}
          />
        </>
      )}

      {selectedRow && <TeamDeliverablesDetail row={selectedRow} onClose={handleCloseDetail} />}
    </div>
  );
};
