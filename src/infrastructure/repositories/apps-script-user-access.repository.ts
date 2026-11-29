import { AccessError } from '../../domain/models/access-error.model';
import { UserAccess, normalizeEmail, sanitizeModules } from '../../domain/models/module-access.model';
import { UserAccessRepository } from '../../domain/repositories/user-access.repository';
import { fetchViaJsonp } from '../api/jsonp.client';
import { APPS_SCRIPT_ENDPOINTS } from '../config/endpoints.config';

export type JsonpFetcher = (url: string) => Promise<unknown>;

const ACCESS_TIMEOUT_MS = 20_000;

const defaultFetcher: JsonpFetcher = (url) =>
  fetchViaJsonp(url, {
    timeoutMs: ACCESS_TIMEOUT_MS,
    errorMessage: 'No se pudo conectar con Apps Script para verificar el acceso.',
    callbackPrefix: '__jsonp_access',
    logLabel: '[AppsScriptAccess]',
    // The URL carries the Google ID token.
    redactUrlInLogs: true,
  });

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates the getMyAccess payload. Unknown module ids are dropped; any shape
 * mismatch or backend error other than INVALID_TOKEN / FORBIDDEN maps to SERVER.
 */
export function parseAccessResponse(payload: unknown): UserAccess {
  if (!isRecord(payload)) {
    throw new AccessError('SERVER', 'Malformed access response');
  }

  if (payload.ok !== true) {
    const code = payload.error;
    if (code === 'INVALID_TOKEN' || code === 'FORBIDDEN') throw new AccessError(code);
    throw new AccessError('SERVER', `Access backend error: ${String(code ?? 'UNKNOWN')}`);
  }

  const email = normalizeEmail(payload.email);
  if (!email || !Array.isArray(payload.modules)) {
    throw new AccessError('SERVER', 'Malformed access response');
  }

  return { email, modules: sanitizeModules(payload.modules) };
}

export class AppsScriptUserAccessRepository implements UserAccessRepository {
  constructor(
    private readonly endpoint: string = APPS_SCRIPT_ENDPOINTS.access,
    private readonly fetcher: JsonpFetcher = defaultFetcher
  ) {}

  async getMyAccess(idToken: string): Promise<UserAccess> {
    if (!this.endpoint) {
      throw new AccessError('SERVER', 'Access endpoint is not configured');
    }
    if (!idToken) {
      throw new AccessError('INVALID_TOKEN');
    }

    const separator = this.endpoint.includes('?') ? '&' : '?';
    const url = `${this.endpoint}${separator}action=getMyAccess&idToken=${encodeURIComponent(idToken)}`;

    let payload: unknown;
    try {
      payload = await this.fetcher(url);
    } catch {
      throw new AccessError('NETWORK');
    }
    return parseAccessResponse(payload);
  }
}

export const appsScriptUserAccessRepository = new AppsScriptUserAccessRepository();
