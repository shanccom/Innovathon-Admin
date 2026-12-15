/**
 * Pure functions that turn raw deliverable submissions into per-team status
 * reports and dashboard aggregates. No I/O, no clock access.
 */
import {
  DELIVERABLES,
  type DeliverableConfig,
  type DeliverableId,
  type DeliverableStatusCounts,
  type DeliverableStatusResult,
  type DeliverableSubmission,
  type MergedDeliverableItem,
  type TeamDeliverableResult,
  type TeamDeliverablesReport,
  type TeamDeliverablesRow,
  type TeamDeliverablesSummary,
  type TeamInfo,
  type UnmatchedSubmission,
} from '../models/deliverable.model';

/** Join key for team names: trim, collapse whitespace, lowercase, strip accents. */
export function normalizeTeamName(name: string): string {
  return String(name ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function timestampOf(submittedAt: string): number {
  const ms = Date.parse(submittedAt);
  return Number.isNaN(ms) ? Number.NEGATIVE_INFINITY : ms;
}

function cleanFiles(files: string[] | undefined): string[] {
  if (!Array.isArray(files)) return [];
  return files.map((f) => String(f ?? '').trim()).filter((f) => f.length > 0);
}

/**
 * Merges every submission of ONE team for ONE deliverable. For each item the
 * latest (by submittedAt) non-empty file list wins, so a later response that
 * leaves an item blank never erases an earlier upload. Ties keep the one that
 * appears later in the input. Unparseable dates sort as the oldest.
 */
export function mergeSubmissions(
  deliverable: DeliverableConfig,
  submissions: DeliverableSubmission[],
): MergedDeliverableItem[] {
  const ordered = submissions
    .map((submission, index) => ({ submission, index }))
    .sort((a, b) => timestampOf(a.submission.submittedAt) - timestampOf(b.submission.submittedAt) || a.index - b.index);

  return deliverable.items.map((item) => {
    let merged: MergedDeliverableItem = { itemId: item.id, files: [], submittedAt: null };
    for (const { submission } of ordered) {
      const files = cleanFiles(submission.files ? submission.files[item.id] : undefined);
      if (files.length > 0) {
        merged = { itemId: item.id, files, submittedAt: submission.submittedAt };
      }
    }
    return merged;
  });
}

export function computeDeliverableStatus(
  deliverable: DeliverableConfig,
  mergedItems: MergedDeliverableItem[],
): DeliverableStatusResult {
  const total = deliverable.items.length;
  const uploadedIds = new Set(mergedItems.filter((i) => i.files.length > 0).map((i) => i.itemId));
  const uploaded = deliverable.items.filter((item) => uploadedIds.has(item.id)).length;

  const status = uploaded === 0 ? 'not_sent' : uploaded === total ? 'sent' : 'partial';
  return { status, uploaded, total };
}

function toTeamInfo(entry: TeamInfo | string): TeamInfo {
  if (typeof entry === 'string') {
    return { code: entry.trim(), name: '', members: [] };
  }
  return {
    code: String(entry.code ?? '').trim(),
    name: String(entry.name ?? '').trim(),
    members: Array.isArray(entry.members) ? entry.members : [],
  };
}

/**
 * Resolves a submission's `team` string against known teams:
 * 1) exact match on `code`, 2) prefix before `—` / `–` / ` - ` matching `code`,
 * 3) unique exact match on custom `name`.
 */
function resolveSubmissionTeamKey(
  rawTeam: string,
  byCode: Map<string, string>,
  byName: Map<string, string>,
): string | null {
  const fullKey = normalizeTeamName(rawTeam);
  if (!fullKey) return null;
  if (byCode.has(fullKey)) return byCode.get(fullKey)!;

  const prefixMatch = rawTeam.split(/\s*[—–]\s*|\s+-\s+/)[0];
  const prefixKey = normalizeTeamName(prefixMatch);
  if (prefixKey && byCode.has(prefixKey)) return byCode.get(prefixKey)!;

  return byName.get(fullKey) ?? null;
}

/**
 * Builds the per-team report. Teams are joined primarily by immutable `code`
 * (including composite Form labels like `Grupo 1 — X`), with fallback to unique
 * custom `name`. Unrecognized submissions are returned in `unmatched`.
 */
export function buildTeamDeliverablesReport(
  teams: Array<TeamInfo | string>,
  submissionsByDeliverable: Partial<Record<DeliverableId, DeliverableSubmission[]>>,
  deliverables: DeliverableConfig[] = DELIVERABLES,
): TeamDeliverablesReport {
  const knownTeams = new Map<string, TeamInfo>();
  const byCode = new Map<string, string>();
  const nameCounts = new Map<string, number>();
  const nameToKey = new Map<string, string>();

  for (const raw of teams) {
    const info = toTeamInfo(raw);
    const key = normalizeTeamName(info.code);
    if (!key || knownTeams.has(key)) continue;
    knownTeams.set(key, info);
    byCode.set(key, key);

    const nameKey = normalizeTeamName(info.name);
    if (nameKey && nameKey !== key) {
      nameCounts.set(nameKey, (nameCounts.get(nameKey) ?? 0) + 1);
      nameToKey.set(nameKey, key);
    }
  }

  const byName = new Map<string, string>();
  nameToKey.forEach((teamKey, nameKey) => {
    if (nameCounts.get(nameKey) === 1) byName.set(nameKey, teamKey);
  });

  const unmatched: UnmatchedSubmission[] = [];
  // deliverableId -> teamKey -> submissions
  const grouped = new Map<DeliverableId, Map<string, DeliverableSubmission[]>>();

  for (const deliverable of deliverables) {
    const byTeam = new Map<string, DeliverableSubmission[]>();
    grouped.set(deliverable.id, byTeam);
    for (const submission of submissionsByDeliverable[deliverable.id] ?? []) {
      const key = resolveSubmissionTeamKey(submission.team, byCode, byName);
      if (!key) {
        unmatched.push({ deliverableId: deliverable.id, submission });
        continue;
      }
      const list = byTeam.get(key);
      if (list) list.push(submission);
      else byTeam.set(key, [submission]);
    }
  }

  const rows: TeamDeliverablesRow[] = [];
  knownTeams.forEach((info, teamKey) => {
    const results = {} as Record<DeliverableId, TeamDeliverableResult>;
    let allSent = deliverables.length > 0;

    for (const deliverable of deliverables) {
      const submissions = grouped.get(deliverable.id)?.get(teamKey) ?? [];
      const items = mergeSubmissions(deliverable, submissions);
      const status = computeDeliverableStatus(deliverable, items);
      results[deliverable.id] = { deliverableId: deliverable.id, ...status, items };
      if (status.status !== 'sent') allSent = false;
    }

    rows.push({
      code: info.code,
      name: info.name,
      team: info.name || info.code,
      teamKey,
      members: info.members,
      overall: allSent ? 'complete' : 'incomplete',
      deliverables: results,
    });
  });

  return { teams: rows, unmatched };
}

function percent(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

/** Dashboard aggregates. All percentages are integers 0-100 and 0 when there are no teams. */
export function summarizeReport(
  report: TeamDeliverablesReport,
  deliverables: DeliverableConfig[] = DELIVERABLES,
): TeamDeliverablesSummary {
  const totalTeams = report.teams.length;
  let completeTeams = 0;
  let teamsWithPartial = 0;
  let teamsWithNothingSent = 0;

  const byDeliverable = {} as Record<DeliverableId, DeliverableStatusCounts>;
  for (const deliverable of deliverables) {
    byDeliverable[deliverable.id] = { sent: 0, partial: 0, not_sent: 0, sentPercent: 0 };
  }

  for (const row of report.teams) {
    if (row.overall === 'complete') completeTeams++;
    let anyPartial = false;
    let allNotSent = true;

    for (const deliverable of deliverables) {
      const result = row.deliverables[deliverable.id];
      const status = result ? result.status : 'not_sent';
      byDeliverable[deliverable.id][status]++;
      if (status === 'partial') anyPartial = true;
      if (status !== 'not_sent') allNotSent = false;
    }

    if (anyPartial) teamsWithPartial++;
    if (allNotSent) teamsWithNothingSent++;
  }

  for (const deliverable of deliverables) {
    const counts = byDeliverable[deliverable.id];
    counts.sentPercent = percent(counts.sent, totalTeams);
  }

  return {
    totalTeams,
    completeTeams,
    teamsWithPartial,
    teamsWithNothingSent,
    completePercent: percent(completeTeams, totalTeams),
    partialPercent: percent(teamsWithPartial, totalTeams),
    nothingSentPercent: percent(teamsWithNothingSent, totalTeams),
    byDeliverable,
  };
}
