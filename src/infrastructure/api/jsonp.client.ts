/**
 * Shared JSONP transport for Google Apps Script web apps.
 *
 * Apps Script /exec URLs do not send CORS headers for cross-origin fetches, so
 * reads go through a <script> tag whose payload calls a unique global callback.
 */

export interface JsonpOptions {
  /** Milliseconds before the request is rejected. */
  timeoutMs?: number;
  /** Message of the Error used on timeout or script load failure. */
  errorMessage?: string;
  /** Prefix of the global callback name (must be a valid JS identifier). */
  callbackPrefix?: string;
  /** Label used in the console when the script fails to load. */
  logLabel?: string;
  /** Omit the request URL from logs (e.g. when it carries a credential). */
  redactUrlInLogs?: boolean;
}

export const DEFAULT_JSONP_TIMEOUT_MS = 35_000;
const DEFAULT_ERROR_MESSAGE = 'No se pudo conectar con Apps Script. Verifica la URL y el despliegue.';

let callbackCounter = 0;

function nextCallbackName(prefix: string): string {
  callbackCounter += 1;
  return `${prefix}_${Date.now()}_${callbackCounter}_${Math.random().toString(36).slice(2)}`;
}

export function fetchViaJsonp(url: string, options: JsonpOptions = {}): Promise<unknown> {
  const {
    timeoutMs = DEFAULT_JSONP_TIMEOUT_MS,
    errorMessage = DEFAULT_ERROR_MESSAGE,
    callbackPrefix = '__jsonp',
    logLabel = '[JSONP]',
    redactUrlInLogs = false,
  } = options;

  return new Promise((resolve, reject) => {
    const callbackName = nextCallbackName(callbackPrefix);
    const registry = window as unknown as Record<string, unknown>;
    const script = document.createElement('script');
    script.crossOrigin = 'anonymous';
    let settled = false;

    const cleanup = () => {
      delete registry[callbackName];
      if (script.parentNode) script.parentNode.removeChild(script);
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(errorMessage));
    }, timeoutMs);

    registry[callbackName] = (payload: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      resolve(payload);
    };

    script.src = `${url}${url.includes('?') ? '&' : '?'}callback=${callbackName}`;
    script.onerror = (event) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      console.error(
        `${logLabel} Fallo al cargar script JSONP:`,
        redactUrlInLogs ? '[url omitida]' : script.src,
        event
      );
      reject(new Error(errorMessage));
    };

    document.body.appendChild(script);
  });
}
