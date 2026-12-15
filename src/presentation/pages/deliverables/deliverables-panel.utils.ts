/**
 * Pure helpers for the deliverables panel: filtering, pagination, formatting
 * and chart geometry. No React, no DOM, no clock access. Statuses always come
 * precomputed from the domain report; nothing here re-derives them.
 */
import {
  DELIVERABLES,
  type DeliverableConfig,
  type DeliverableId,
  type DeliverableStatus,
  type DeliverableStatusCounts,
  type DeliverablesWarning,
  type TeamDeliverablesRow,
  type TeamDeliverablesSummary,
  type TeamOverallStatus,
} from '../../../domain/models/deliverable.model';
import { normalizeTeamName } from '../../../domain/services/deliverables-report.service';

export const DELIVERABLES_PAGE_SIZE = 10;
export const DELIVERABLES_TIME_ZONE = 'America/Lima';

/* -------------------------------------------------------------------------- */
/* Filtering                                                                  */
/* -------------------------------------------------------------------------- */

export type OverallFilter = 'all' | TeamOverallStatus;

export interface TeamFilter {
  search: string;
  overall: OverallFilter;
}

/** Keeps the original order. Matches code, custom name, or any member's name. */
export function filterTeams(rows: TeamDeliverablesRow[], filter: TeamFilter): TeamDeliverablesRow[] {
  const needle = normalizeTeamName(filter.search);
  return rows.filter((row) => {
    if (filter.overall !== 'all' && row.overall !== filter.overall) return false;
    if (!needle) return true;
    if (
      normalizeTeamName(row.team).includes(needle) ||
      normalizeTeamName(row.code).includes(needle) ||
      normalizeTeamName(row.name).includes(needle)
    ) {
      return true;
    }
    return row.members.some((member) => normalizeTeamName(member.name).includes(needle));
  });
}

/* -------------------------------------------------------------------------- */
/* Pagination                                                                 */
/* -------------------------------------------------------------------------- */

export interface PageSlice<T> {
  items: T[];
  /** Clamped 1-based page actually shown. */
  page: number;
  totalPages: number;
  totalItems: number;
  /** 1-based index of the first visible item; 0 when empty. */
  from: number;
  /** 1-based index of the last visible item; 0 when empty. */
  to: number;
}

export function paginate<T>(items: T[], page: number, pageSize: number = DELIVERABLES_PAGE_SIZE): PageSlice<T> {
  const size = Math.max(1, Math.floor(pageSize));
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / size));
  const requested = Number.isFinite(page) ? Math.floor(page) : 1;
  const current = Math.min(Math.max(1, requested), totalPages);
  const start = (current - 1) * size;
  const pageItems = items.slice(start, start + size);
  return {
    items: pageItems,
    page: current,
    totalPages,
    totalItems,
    from: pageItems.length > 0 ? start + 1 : 0,
    to: start + pageItems.length,
  };
}

export type PageToken = number | 'gap';

/**
 * Page buttons to render: always first and last, a window around the current
 * page, and 'gap' markers where pages are skipped. Short ranges are listed whole.
 */
export function pageTokens(current: number, totalPages: number, siblings = 1): PageToken[] {
  if (totalPages <= 0) return [];
  const all = Array.from({ length: totalPages }, (_, i) => i + 1);
  if (totalPages <= 5 + siblings * 2) return all;

  const start = Math.max(2, current - siblings);
  const end = Math.min(totalPages - 1, current + siblings);
  const tokens: PageToken[] = [1];
  if (start > 2) tokens.push('gap');
  for (let p = start; p <= end; p++) tokens.push(p);
  if (end < totalPages - 1) tokens.push('gap');
  tokens.push(totalPages);
  return tokens;
}

/* -------------------------------------------------------------------------- */
/* Formatting                                                                 */
/* -------------------------------------------------------------------------- */

export const EMPTY_VALUE = '—';

/** Formats an ISO timestamp for Peru (es-PE). Missing or invalid input yields "—". */
export function formatDateTime(iso: string | null | undefined, timeZone: string = DELIVERABLES_TIME_ZONE): string {
  if (!iso) return EMPTY_VALUE;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return EMPTY_VALUE;
  try {
    return new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(ms);
  } catch {
    return new Date(ms).toISOString();
  }
}

export function deliverableLabel(id: DeliverableId, deliverables: DeliverableConfig[] = DELIVERABLES): string {
  return deliverables.find((d) => d.id === id)?.label ?? id;
}

export function itemLabel(
  deliverableId: DeliverableId,
  itemId: string,
  deliverables: DeliverableConfig[] = DELIVERABLES,
): string {
  const config = deliverables.find((d) => d.id === deliverableId);
  return config?.items.find((i) => i.id === itemId)?.label ?? itemId;
}

export function describeWarning(warning: DeliverablesWarning): string {
  const prefix = warning.kind === 'missingHeader' ? 'Columna no encontrada' : 'Hoja no encontrada';
  return `${prefix}: ${warning.name} (${deliverableLabel(warning.deliverableId)})`;
}

export function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** Integer percentage 0-100; 0 when the total is 0. */
export function percentOf(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

/* -------------------------------------------------------------------------- */
/* Donut ("Estado general")                                                   */
/* -------------------------------------------------------------------------- */

export type OverallSegmentKey = 'complete' | 'partial' | 'mixed' | 'nothing';

export interface DonutSegment {
  key: OverallSegmentKey;
  label: string;
  value: number;
  /** Arc length along the circumference. */
  length: number;
  /** Start offset along the circumference (0 = 12 o'clock when the ring is rotated -90deg). */
  offset: number;
}

export const OVERALL_SEGMENT_LABELS: Record<OverallSegmentKey, string> = {
  complete: 'Completos',
  partial: 'Lienzos a medias',
  mixed: 'Otros incompletos',
  nothing: 'Sin entregables',
};

/**
 * Splits teams into disjoint groups using the summary's own definitions.
 * "Complete", "with a partial deliverable" and "nothing sent" never overlap;
 * every remaining team is incomplete without any partial deliverable (some
 * deliverables fully sent, others not sent at all) and lands in "mixed".
 */
export function overallBreakdown(summary: TeamDeliverablesSummary): Record<OverallSegmentKey, number> {
  const complete = summary.completeTeams;
  const partial = summary.teamsWithPartial;
  const nothing = summary.teamsWithNothingSent;
  const mixed = Math.max(0, summary.totalTeams - complete - partial - nothing);
  return { complete, partial, mixed, nothing };
}

export function donutCircumference(radius: number): number {
  return 2 * Math.PI * radius;
}

export function donutSegments(summary: TeamDeliverablesSummary, radius: number): DonutSegment[] {
  const breakdown = overallBreakdown(summary);
  const keys: OverallSegmentKey[] = ['complete', 'partial', 'mixed', 'nothing'];
  const total = keys.reduce((acc, key) => acc + breakdown[key], 0);
  const circumference = donutCircumference(radius);
  let offset = 0;
  return keys.map((key) => {
    const value = breakdown[key];
    const length = total > 0 ? (value / total) * circumference : 0;
    const segment: DonutSegment = { key, label: OVERALL_SEGMENT_LABELS[key], value, length, offset };
    offset += length;
    return segment;
  });
}

/* -------------------------------------------------------------------------- */
/* Grouped bars ("Resumen por entregable")                                    */
/* -------------------------------------------------------------------------- */

export const BAR_STATUSES: DeliverableStatus[] = ['sent', 'partial', 'not_sent'];

/**
 * Statuses a deliverable can actually reach: "partial" only exists when it has
 * more than one item (a single-file form is either sent or not).
 */
export function statusesFor(deliverable: DeliverableConfig): DeliverableStatus[] {
  return deliverable.items.length > 1 ? BAR_STATUSES : BAR_STATUSES.filter((s) => s !== 'partial');
}

export interface BarChartDimensions {
  width: number;
  height: number;
  padding: { top: number; right: number; bottom: number; left: number };
  barWidth: number;
  barGap: number;
}

export const DEFAULT_BAR_DIMENSIONS: BarChartDimensions = {
  width: 640,
  height: 280,
  padding: { top: 28, right: 16, bottom: 40, left: 40 },
  barWidth: 34,
  barGap: 8,
};

export interface BarGeometry {
  status: DeliverableStatus;
  value: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BarGroupGeometry {
  deliverableId: DeliverableId;
  label: string;
  /** Horizontal center of the group (label anchor). */
  centerX: number;
  bars: BarGeometry[];
}

export interface BarTick {
  value: number;
  y: number;
}

export interface BarChartGeometry {
  groups: BarGroupGeometry[];
  ticks: BarTick[];
  /** Y of the baseline (value 0). */
  baseline: number;
  plotLeft: number;
  plotRight: number;
  max: number;
}

/** A "nice" axis step (1, 2, 5 x 10^n) giving at most ~maxTicks intervals. */
export function niceStep(max: number, maxTicks = 4): number {
  if (max <= 0) return 1;
  const raw = max / maxTicks;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const normalized = raw / magnitude;
  const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return Math.max(1, nice * magnitude);
}

/**
 * Lays out one group per deliverable with a bar per status. The scale tops out
 * at the rounded-up team count, so every group is read against the same total.
 */
export function barChartGeometry(
  byDeliverable: Record<DeliverableId, DeliverableStatusCounts>,
  totalTeams: number,
  deliverables: DeliverableConfig[] = DELIVERABLES,
  dims: BarChartDimensions = DEFAULT_BAR_DIMENSIONS,
): BarChartGeometry {
  const { width, height, padding, barWidth, barGap } = dims;
  const plotLeft = padding.left;
  const plotRight = width - padding.right;
  const plotTop = padding.top;
  const baseline = height - padding.bottom;
  const plotHeight = baseline - plotTop;

  const observedMax = deliverables.reduce((acc, d) => {
    const counts = byDeliverable[d.id];
    return counts ? Math.max(acc, counts.sent, counts.partial, counts.not_sent) : acc;
  }, 0);
  const dataMax = Math.max(totalTeams, observedMax, 1);
  const step = niceStep(dataMax);
  const max = Math.ceil(dataMax / step) * step;

  const scale = (value: number) => (value / max) * plotHeight;

  const groupCount = Math.max(1, deliverables.length);
  const groupWidth = (plotRight - plotLeft) / groupCount;
  const groups = deliverables.map((deliverable, index) => {
    const statuses = statusesFor(deliverable);
    const clusterWidth = statuses.length * barWidth + (statuses.length - 1) * barGap;
    const centerX = plotLeft + groupWidth * index + groupWidth / 2;
    const startX = centerX - clusterWidth / 2;
    const counts = byDeliverable[deliverable.id] ?? { sent: 0, partial: 0, not_sent: 0, sentPercent: 0 };
    const bars = statuses.map((status, barIndex) => {
      const value = Math.max(0, counts[status]);
      const barHeight = scale(value);
      return {
        status,
        value,
        x: startX + barIndex * (barWidth + barGap),
        y: baseline - barHeight,
        width: barWidth,
        height: barHeight,
      };
    });
    return { deliverableId: deliverable.id, label: deliverable.label, centerX, bars };
  });

  const ticks: BarTick[] = [];
  for (let value = 0; value <= max; value += step) {
    ticks.push({ value, y: baseline - scale(value) });
  }

  return { groups, ticks, baseline, plotLeft, plotRight, max };
}

/* -------------------------------------------------------------------------- */
/* Item coverage ("Avance por lienzo")                                        */
/* -------------------------------------------------------------------------- */

export interface ItemCoverage {
  itemId: string;
  label: string;
  /** Teams that uploaded at least one file for this item. */
  teams: number;
}

export interface DeliverableCoverage {
  deliverableId: DeliverableId;
  label: string;
  totalTeams: number;
  items: ItemCoverage[];
}

/**
 * How many teams uploaded each item of the multi-item deliverable (the 8
 * lienzos). Reads the item merges the domain already computed. Null when no
 * deliverable has more than one item.
 */
export function buildItemCoverage(
  rows: TeamDeliverablesRow[],
  deliverables: DeliverableConfig[] = DELIVERABLES,
): DeliverableCoverage | null {
  const config = deliverables.reduce<DeliverableConfig | null>(
    (best, d) => (d.items.length > 1 && (!best || d.items.length > best.items.length) ? d : best),
    null,
  );
  if (!config) return null;

  const counts = new Map<string, number>(config.items.map((i) => [i.id, 0]));
  for (const row of rows) {
    for (const item of row.deliverables[config.id]?.items ?? []) {
      if (item.files.length > 0 && counts.has(item.itemId)) {
        counts.set(item.itemId, (counts.get(item.itemId) ?? 0) + 1);
      }
    }
  }

  return {
    deliverableId: config.id,
    label: config.label,
    totalTeams: rows.length,
    items: config.items.map((item) => ({ itemId: item.id, label: item.label, teams: counts.get(item.id) ?? 0 })),
  };
}
