import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { DeliverableSubmission, DeliverablesWarning } from '../domain/models/deliverable.model';
import { buildTeamDeliverablesReport, summarizeReport } from '../domain/services/deliverables-report.service';
import {
  DeliverablesAlerts,
  DeliverablesBarChart,
  DeliverablesCoverageChart,
  DeliverablesDonutChart,
  DeliverablesErrorState,
  DeliverablesKpiCards,
  DeliverablesTable,
  TeamDeliverablesDetail,
} from '../presentation/pages/deliverables/components';
import {
  DEFAULT_BAR_DIMENSIONS,
  barChartGeometry,
  buildItemCoverage,
  describeWarning,
  donutCircumference,
  donutSegments,
  filterTeams,
  formatDateTime,
  niceStep,
  overallBreakdown,
  pageTokens,
  paginate,
  percentOf,
} from '../presentation/pages/deliverables/deliverables-panel.utils';

const LIENZO_IDS = [
  '5-whys', 'hmw', 'stakeholder-map', 'jtbd', 'empathy-map', 'crazy-8', 'how-now-wow', 'value-proposition-canvas',
];

function files(ids: string[], url = 'https://drive.google.com/open?id='): Record<string, string[]> {
  return Object.fromEntries(ids.map((id) => [id, [`${url}${id}`]]));
}

const TEAMS = ['Equipo Ñandú', 'Los Andes', 'Mollendo Tech', 'Sin Nada'];
const SUBMISSIONS: Record<'lienzos' | 'ficha-tecnica' | 'pitch', DeliverableSubmission[]> = {
  lienzos: [
    { team: 'equipo nandu', submittedAt: '2026-11-20T15:00:00.000Z', files: files(LIENZO_IDS) },
    { team: 'Los Andes', submittedAt: '2026-11-21T15:00:00.000Z', files: files(LIENZO_IDS.slice(0, 5)) },
    { team: 'Mollendo Tech', submittedAt: '2026-11-21T16:00:00.000Z', files: files(LIENZO_IDS) },
    { team: 'Equipo Fantasma', submittedAt: '2026-11-22T10:00:00.000Z', files: files(['hmw']) },
  ],
  'ficha-tecnica': [
    { team: 'Equipo Ñandú', submittedAt: '2026-11-20T16:00:00.000Z', files: { 'ficha-tecnica': ['https://drive.google.com/ficha-1', 'https://drive.google.com/ficha-2'] } },
    { team: 'Los Andes', submittedAt: '2026-11-21T17:00:00.000Z', files: { 'ficha-tecnica': ['https://drive.google.com/ficha-la'] } },
  ],
  pitch: [{ team: 'Equipo Ñandú', submittedAt: '2026-11-20T17:00:00.000Z', files: { pitch: ['https://drive.google.com/pitch'] } }],
};

const report = buildTeamDeliverablesReport(TEAMS, SUBMISSIONS);
const summary = summarizeReport(report);
const coverage = buildItemCoverage(report.teams);
const rowsByName = Object.fromEntries(report.teams.map((r) => [r.team, r]));

describe('deliverables panel helpers', () => {
  it('filters by team name ignoring accents, case and extra spaces, keeping order', () => {
    expect(filterTeams(report.teams, { search: '  NANDU ', overall: 'all' }).map((r) => r.team)).toEqual(['Equipo Ñandú']);
    expect(filterTeams(report.teams, { search: 'ñandú', overall: 'all' })).toHaveLength(1);
    expect(filterTeams(report.teams, { search: '', overall: 'all' })).toHaveLength(4);
    expect(filterTeams(report.teams, { search: 'zzz', overall: 'all' })).toEqual([]);
  });

  it('combines search with the overall status filter', () => {
    expect(filterTeams(report.teams, { search: '', overall: 'complete' }).map((r) => r.team)).toEqual(['Equipo Ñandú']);
    expect(filterTeams(report.teams, { search: 'equipo', overall: 'incomplete' })).toEqual([]);
    expect(filterTeams(report.teams, { search: '', overall: 'incomplete' })).toHaveLength(3);
  });

  it('paginates with clamped bounds and 1-based ranges', () => {
    const items = Array.from({ length: 23 }, (_, i) => i);
    expect(paginate(items, 1, 10)).toMatchObject({ page: 1, totalPages: 3, from: 1, to: 10, totalItems: 23 });
    expect(paginate(items, 3, 10)).toMatchObject({ page: 3, from: 21, to: 23, items: [20, 21, 22] });
    expect(paginate(items, 99, 10).page).toBe(3);
    expect(paginate(items, 0, 10).page).toBe(1);
    expect(paginate(items, Number.NaN, 10).page).toBe(1);
    expect(paginate([], 4, 10)).toMatchObject({ page: 1, totalPages: 1, from: 0, to: 0, items: [] });
  });

  it('lists every page for short ranges and inserts gaps for long ones', () => {
    expect(pageTokens(1, 3)).toEqual([1, 2, 3]);
    expect(pageTokens(1, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(pageTokens(6, 12)).toEqual([1, 'gap', 5, 6, 7, 'gap', 12]);
    expect(pageTokens(1, 12)).toEqual([1, 2, 'gap', 12]);
    expect(pageTokens(12, 12)).toEqual([1, 'gap', 11, 12]);
    expect(pageTokens(1, 0)).toEqual([]);
  });

  it('formats dates for Peru and falls back to a dash on bad input', () => {
    const formatted = formatDateTime('2026-11-24T15:30:00.000Z');
    expect(formatted).toContain('2026');
    expect(formatted).toMatch(/10:30/); // UTC-5
    expect(formatDateTime(null)).toBe('—');
    expect(formatDateTime('')).toBe('—');
    expect(formatDateTime('not a date')).toBe('—');
  });

  it('describes backend warnings with the deliverable label', () => {
    const missingHeader: DeliverablesWarning = { deliverableId: 'lienzos', kind: 'missingHeader', name: '3. Skateholder Map' };
    const missingSheet: DeliverablesWarning = { deliverableId: 'pitch', kind: 'missingSheet', name: 'Form_Responses' };
    expect(describeWarning(missingHeader)).toBe('Columna no encontrada: 3. Skateholder Map (Lienzos)');
    expect(describeWarning(missingSheet)).toBe('Hoja no encontrada: Form_Responses (Pitch Final)');
  });

  it('splits teams into disjoint donut groups', () => {
    // Ñandú complete; Los Andes partial lienzos; Mollendo Tech lienzos sent, rest not sent; Sin Nada nothing.
    expect(overallBreakdown(summary)).toEqual({ complete: 1, partial: 1, mixed: 1, nothing: 1 });
    const segments = donutSegments(summary, 50);
    const circumference = donutCircumference(50);
    expect(segments.map((s) => s.key)).toEqual(['complete', 'partial', 'mixed', 'nothing']);
    expect(segments.reduce((acc, s) => acc + s.length, 0)).toBeCloseTo(circumference);
    expect(segments[1].offset).toBeCloseTo(circumference / 4);
  });

  it('draws an empty donut without teams', () => {
    const empty = summarizeReport(buildTeamDeliverablesReport([], {}));
    expect(donutSegments(empty, 50).every((s) => s.length === 0)).toBe(true);
    expect(percentOf(0, 0)).toBe(0);
  });

  it('picks nice axis steps', () => {
    expect(niceStep(0)).toBe(1);
    expect(niceStep(4)).toBe(1);
    expect(niceStep(18)).toBe(5);
    expect(niceStep(37)).toBe(10);
  });

  it('lays out one bar group per deliverable on a shared scale', () => {
    const geometry = barChartGeometry(summary.byDeliverable, summary.totalTeams);
    expect(geometry.groups).toHaveLength(3);
    // Single-file forms are either sent or not: no "partial" bar.
    expect(geometry.groups.map((g) => g.bars.map((b) => b.status))).toEqual([
      ['sent', 'partial', 'not_sent'],
      ['sent', 'not_sent'],
      ['sent', 'not_sent'],
    ]);
    const lienzos = geometry.groups[0];
    expect(lienzos.label).toBe('Lienzos');
    expect(lienzos.bars.map((b) => [b.status, b.value])).toEqual([
      ['sent', 2],
      ['partial', 1],
      ['not_sent', 1],
    ]);
    expect(lienzos.bars[0].height).toBeCloseTo(lienzos.bars[1].height * 2);
    expect(geometry.baseline).toBe(DEFAULT_BAR_DIMENSIONS.height - DEFAULT_BAR_DIMENSIONS.padding.bottom);
    expect(geometry.ticks[0]).toMatchObject({ value: 0, y: geometry.baseline });
  });

  it('keeps a valid scale with zero teams', () => {
    const empty = summarizeReport(buildTeamDeliverablesReport([], {}));
    const geometry = barChartGeometry(empty.byDeliverable, 0);
    expect(geometry.max).toBe(1);
    expect(geometry.groups.every((g) => g.bars.every((b) => b.height === 0))).toBe(true);
  });

  it('counts how many teams uploaded each lienzo', () => {
    expect(coverage).toMatchObject({ deliverableId: 'lienzos', totalTeams: 4 });
    expect(coverage?.items.map((c) => c.teams)).toEqual([3, 3, 3, 3, 3, 2, 2, 2]);
    expect(buildItemCoverage([])?.items.every((c) => c.teams === 0)).toBe(true);
  });
});

function render(element: React.ReactElement): string {
  return renderToStaticMarkup(element);
}

const tableHandlers = {
  onSearchChange: vi.fn(),
  onOverallFilterChange: vi.fn(),
  onClearFilters: vi.fn(),
  onPageChange: vi.fn(),
  onViewTeam: vi.fn(),
};

describe('deliverables panel components (SSR)', () => {
  it('renders KPI cards with their share of all teams', () => {
    const html = render(React.createElement(DeliverablesKpiCards, { summary }));
    for (const label of ['Equipos registrados', 'Equipos completos', 'Lienzos a medias', 'Sin entregables']) {
      expect(html).toContain(label);
    }
    expect(html).toContain('subieron algunos de los 8 lienzos');
    expect(html).toContain('25% del total');
  });

  it('renders the bar chart with an accessible table and the donut with its legend', () => {
    const bars = render(React.createElement(DeliverablesBarChart, { summary }));
    expect(bars).toContain('Lienzos: 2 enviado, 1 parcial, 1 no enviado');
    expect(bars).toContain('Ficha Técnica: 2 enviado, 2 no enviado.');
    expect(bars).toContain('Parcial (solo Lienzos)');
    expect(bars.match(/No aplica/g)).toHaveLength(2);
    expect(bars).toContain('<caption');
    const donut = render(React.createElement(DeliverablesDonutChart, { summary }));
    expect(donut).toContain('25%');
    expect(donut).toContain('Otros incompletos');
    expect(donut).toContain('Lienzos a medias');
    expect(donut).toContain('aria-label="25% de equipos completos.');
  });

  it('renders the table with status badges, the partial count and actions', () => {
    const slice = paginate(report.teams, 1);
    const html = render(
      React.createElement(DeliverablesTable, { totalTeams: 4, slice, search: '', overallFilter: 'all', ...tableHandlers }),
    );
    expect(html).toContain('Equipos y estado de entregables');
    expect(html).toContain('>Lienzos</th>');
    expect(html).toContain('>Ficha Técnica</th>');
    expect(html).toContain('deliverables-badge--sent');
    expect(html).toContain('deliverables-badge--partial');
    expect(html).toContain('deliverables-badge--not_sent');
    expect(html).toContain('5/8');
    expect(html).toContain('5 de 8 ítems');
    expect(html).toContain('Completo');
    expect(html).toContain('Incompleto');
    expect(html).toContain('aria-label="Ver entregables de Los Andes"');
    expect(html).toContain('Mostrando 1–4 de 4 equipos');
    expect(html).not.toContain('Paginación de equipos'); // single page
  });

  it('shows pagination controls when there is more than one page', () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ ...report.teams[0], team: `Equipo ${i + 1}`, teamKey: `equipo ${i + 1}` }));
    const slice = paginate(many, 2);
    const html = render(
      React.createElement(DeliverablesTable, { totalTeams: 25, slice, search: '', overallFilter: 'all', ...tableHandlers }),
    );
    expect(html).toContain('Mostrando 11–20 de 25 equipos');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('Página anterior');
  });

  it('shows the empty state when no teams are registered', () => {
    const html = render(
      React.createElement(DeliverablesTable, { totalTeams: 0, slice: paginate([], 1), search: '', overallFilter: 'all', ...tableHandlers }),
    );
    expect(html).toContain('Aún no hay equipos registrados en la hoja Equipos');
    expect(html).not.toContain('Mostrando');
  });

  it('shows the no-results state with a clear action when filters hide every team', () => {
    const html = render(
      React.createElement(DeliverablesTable, { totalTeams: 4, slice: paginate([], 1), search: 'zzz', overallFilter: 'all', ...tableHandlers }),
    );
    expect(html).toContain('Ningún equipo coincide con la búsqueda');
    expect(html).toContain('Limpiar filtros');
  });

  it('renders data-quality alerts for warnings and unmatched submissions', () => {
    const warnings: DeliverablesWarning[] = [{ deliverableId: 'lienzos', kind: 'missingHeader', name: '5. Empathy Map' }];
    const html = render(React.createElement(DeliverablesAlerts, { warnings, unmatched: report.unmatched }));
    expect(html).toContain('Columna no encontrada: 5. Empathy Map (Lienzos)');
    expect(html).toContain('1 envío con equipo no reconocido');
    expect(html).toContain('«Equipo Fantasma»');
    expect(html).toContain('<details');
  });

  it('renders nothing when there are no alerts', () => {
    expect(render(React.createElement(DeliverablesAlerts, { warnings: [], unmatched: [] }))).toBe('');
  });

  it('charts coverage per lienzo and flags the weakest one', () => {
    const html = render(React.createElement(DeliverablesCoverageChart, { coverage }));
    expect(html).toContain('Avance por lienzo');
    expect(html.match(/class="deliv-coverage-row/g)).toHaveLength(8);
    expect(html).toContain('3<span class="deliv-coverage-of">/4</span><span class="deliverables-sr-only"> equipos, 75%</span>');
    expect(html).toContain('El lienzo con menos envíos es <strong>Crazy 8</strong> (2 de 4 equipos)');
  });



  it('renders the team detail dialog with ordered items and safe Drive links', () => {
    const html = render(React.createElement(TeamDeliverablesDetail, { row: rowsByName['Los Andes'], onClose: vi.fn() }));
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-labelledby="deliverables-detail-title"');
    expect(html.match(/deliverables-detail-item[ "]/g)).toHaveLength(8 + 1 + 1);
    expect(html.indexOf('5 Whys')).toBeLessThan(html.indexOf('Value Proposition Canvas'));
    expect(html).toContain('Pendiente');
    expect(html).toContain('Abrir en Drive');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).not.toMatch(/target="_blank"(?![^>]*noopener)/);
  });

  it('numbers multiple files of one item', () => {
    const html = render(React.createElement(TeamDeliverablesDetail, { row: rowsByName['Equipo Ñandú'], onClose: vi.fn() }));
    expect(html).toContain('Abrir en Drive (1)');
    expect(html).toContain('Abrir en Drive (2)');
  });

  it('offers retry only for retry-able errors', () => {
    const retry = render(React.createElement(DeliverablesErrorState, { message: 'Sin conexión', canRetry: true, onRetry: vi.fn() }));
    expect(retry).toContain('Reintentar');
    const forbidden = render(
      React.createElement(DeliverablesErrorState, { message: 'No tienes permiso para ver los entregables.', canRetry: false, onRetry: vi.fn() }),
    );
    expect(forbidden).toContain('No tienes permiso');
    expect(forbidden).not.toContain('Reintentar');
  });

  it('filters by team code, custom name, or member name and renders members in table and detail', () => {
    const structuredReport = buildTeamDeliverablesReport(
      [
        {
          code: 'Grupo 1',
          name: 'X',
          members: [
            { name: 'Ana Pérez', role: 'Líder' },
            { name: 'Luis Gómez', role: 'Integrante' },
          ],
        },
        { code: 'Grupo 2', name: '', members: [] },
      ],
      {},
    );

    expect(filterTeams(structuredReport.teams, { search: 'grupo 1', overall: 'all' }).map((r) => r.code)).toEqual(['Grupo 1']);
    expect(filterTeams(structuredReport.teams, { search: 'ana perez', overall: 'all' }).map((r) => r.code)).toEqual(['Grupo 1']);

    const tableHtml = render(
      React.createElement(DeliverablesTable, {
        totalTeams: 2,
        slice: paginate(structuredReport.teams, 1),
        search: '',
        overallFilter: 'all',
        ...tableHandlers,
      }),
    );
    expect(tableHtml).toContain('Grupo 1');
    expect(tableHtml).toContain('2 integrantes');
    expect(tableHtml.indexOf('Grupo 1')).toBeLessThan(tableHtml.indexOf('>X<'));

    const detailHtml = render(
      React.createElement(TeamDeliverablesDetail, { row: structuredReport.teams[0], onClose: vi.fn() }),
    );
    expect(detailHtml).toContain('Integrantes');
    expect(detailHtml).toContain('Ana Pérez');
    expect(detailHtml).toContain('Líder');
    expect(detailHtml.indexOf('>Grupo 1<')).toBeLessThan(detailHtml.indexOf('>X<'));
  });
});
