import { AccessError } from '../../domain/models/access-error.model';
import {
  DELIVERABLES,
  type DeliverableConfig,
  type DeliverableId,
  type DeliverableSubmission,
  type DeliverablesSnapshot,
  type DeliverablesWarning,
  type TeamInfo,
  type TeamMember,
} from '../../domain/models/deliverable.model';
import { DeliverablesRepository } from '../../domain/repositories/deliverables.repository';
import { fetchViaJsonp } from '../api/jsonp.client';
import { APPS_SCRIPT_ENDPOINTS } from '../config/endpoints.config';

export type JsonpFetcher = (url: string) => Promise<unknown>;

const DELIVERABLES_TIMEOUT_MS = 30_000;

const defaultFetcher: JsonpFetcher = (url) =>
  fetchViaJsonp(url, {
    timeoutMs: DELIVERABLES_TIMEOUT_MS,
    errorMessage: 'No se pudo conectar con Apps Script para obtener los entregables.',
    callbackPrefix: '__jsonp_deliverables',
    logLabel: '[AppsScriptDeliverables]',
    // The URL carries the Google ID token.
    redactUrlInLogs: true,
  });

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseMembers(raw: unknown): TeamMember[] {
  if (!Array.isArray(raw)) return [];
  const members: TeamMember[] = [];
  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    const name = typeof entry.name === 'string' ? entry.name.trim() : '';
    const role = typeof entry.role === 'string' ? entry.role.trim() : '';
    if (!name) continue;
    members.push({ name, role });
  }
  return members;
}

function parseTeams(raw: unknown[]): TeamInfo[] {
  const teams: TeamInfo[] = [];
  for (const entry of raw) {
    if (typeof entry === 'string') {
      const code = entry.trim();
      if (code) teams.push({ code, name: '', members: [] });
      continue;
    }
    if (!isRecord(entry) || typeof entry.code !== 'string') continue;
    const code = entry.code.trim();
    if (!code) continue;
    const name = typeof entry.name === 'string' ? entry.name.trim() : '';
    teams.push({ code, name, members: parseMembers(entry.members) });
  }
  return teams;
}

function parseUrls(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((url): url is string => typeof url === 'string')
    .map((url) => url.trim())
    .filter((url) => url.length > 0);
}

/** Keeps only item ids configured for the deliverable; missing items become []. */
function parseFiles(deliverable: DeliverableConfig, raw: unknown): Record<string, string[]> {
  const source = isRecord(raw) ? raw : {};
  const files: Record<string, string[]> = {};
  for (const item of deliverable.items) {
    files[item.id] = parseUrls(source[item.id]);
  }
  return files;
}

function parseSubmissions(deliverable: DeliverableConfig, raw: unknown): DeliverableSubmission[] {
  if (!Array.isArray(raw)) return [];
  const submissions: DeliverableSubmission[] = [];
  for (const entry of raw) {
    if (!isRecord(entry) || typeof entry.team !== 'string') continue;
    const team = entry.team.trim();
    if (!team) continue;
    submissions.push({
      team,
      submittedAt: typeof entry.submittedAt === 'string' ? entry.submittedAt : '',
      files: parseFiles(deliverable, entry.files),
    });
  }
  return submissions;
}

function parseWarnings(raw: unknown): DeliverablesWarning[] {
  if (!Array.isArray(raw)) return [];
  const knownIds = new Set<string>(DELIVERABLES.map((d) => d.id));
  const warnings: DeliverablesWarning[] = [];
  for (const entry of raw) {
    if (!isRecord(entry) || typeof entry.deliverableId !== 'string' || !knownIds.has(entry.deliverableId)) {
      continue;
    }
    const deliverableId = entry.deliverableId as DeliverableId;
    if (typeof entry.missingSheet === 'string') {
      warnings.push({ deliverableId, kind: 'missingSheet', name: entry.missingSheet });
    } else if (typeof entry.missingHeader === 'string') {
      warnings.push({ deliverableId, kind: 'missingHeader', name: entry.missingHeader });
    }
  }
  return warnings;
}

/**
 * Validates the deliverablesStatus payload. Unknown deliverable or item ids are
 * ignored, missing deliverables become empty lists and non-string URLs are
 * dropped. Backend errors other than INVALID_TOKEN / FORBIDDEN and top-level
 * shape mismatches map to SERVER.
 */
export function parseDeliverablesResponse(payload: unknown): DeliverablesSnapshot {
  if (!isRecord(payload)) {
    throw new AccessError('SERVER', 'Malformed deliverables response');
  }

  if (payload.ok !== true) {
    const code = payload.error;
    if (code === 'INVALID_TOKEN' || code === 'FORBIDDEN') throw new AccessError(code);
    const backendCode = typeof code === 'string' && code ? code : 'UNKNOWN';
    const key = typeof payload.key === 'string' && payload.key ? payload.key : '';
    const detail = key ? `${backendCode}: ${key}` : backendCode;
    throw new AccessError('SERVER', `Deliverables backend error: ${detail}`, detail);
  }

  if (!Array.isArray(payload.teams) || !isRecord(payload.deliverables)) {
    throw new AccessError('SERVER', 'Malformed deliverables response');
  }

  const rawDeliverables = payload.deliverables;
  const submissionsByDeliverable = {} as Record<DeliverableId, DeliverableSubmission[]>;
  for (const deliverable of DELIVERABLES) {
    submissionsByDeliverable[deliverable.id] = parseSubmissions(deliverable, rawDeliverables[deliverable.id]);
  }

  return {
    generatedAt: typeof payload.generatedAt === 'string' ? payload.generatedAt : '',
    teams: parseTeams(payload.teams),
    submissionsByDeliverable,
    warnings: parseWarnings(payload.warnings),
  };
}

export class AppsScriptDeliverablesRepository implements DeliverablesRepository {
  constructor(
    private readonly endpoint: string = APPS_SCRIPT_ENDPOINTS.access,
    private readonly fetcher: JsonpFetcher = defaultFetcher
  ) {}

  async getDeliverablesStatus(idToken: string): Promise<DeliverablesSnapshot> {
    if (!this.endpoint) {
      throw new AccessError('SERVER', 'Deliverables endpoint is not configured');
    }
    if (!idToken) {
      throw new AccessError('INVALID_TOKEN');
    }

    const separator = this.endpoint.includes('?') ? '&' : '?';
    const url = `${this.endpoint}${separator}action=deliverablesStatus&idToken=${encodeURIComponent(idToken)}`;

    let payload: unknown;
    try {
      payload = await this.fetcher(url);
    } catch {
      throw new AccessError('NETWORK');
    }
    return parseDeliverablesResponse(payload);
  }
}

export const appsScriptDeliverablesRepository = new AppsScriptDeliverablesRepository();
