/**
 * Typed failure of the access check against the backend.
 *
 * - INVALID_TOKEN: the Google ID token was rejected (expired, wrong audience...).
 * - FORBIDDEN: the account is unknown, inactive or has no module granted.
 * - NETWORK: the backend could not be reached (retryable).
 * - SERVER: the backend answered with a misconfiguration or internal error (retryable).
 */
export type AccessErrorCode = 'INVALID_TOKEN' | 'FORBIDDEN' | 'NETWORK' | 'SERVER';

export class AccessError extends Error {
  readonly code: AccessErrorCode;
  /** Backend diagnostic safe to show (e.g. "CONFIG_MISSING: LIENZOS_SPREADSHEET_ID"). */
  readonly detail?: string;

  constructor(code: AccessErrorCode, message?: string, detail?: string) {
    super(message ?? `Access check failed: ${code}`);
    this.name = 'AccessError';
    this.code = code;
    this.detail = detail;
  }
}

export function isAccessError(value: unknown): value is AccessError {
  return value instanceof AccessError;
}
