import { APPS_SCRIPT_ENDPOINTS } from '../config/endpoints.config';

export interface Recipient {
  id: string;
  name: string;
  role: string;
  area: string;
  label: string | null;
  marked: boolean;
  generated: boolean;
  url: string;
}

interface Report {
  generated: number;
  recovered: number;
  failed: number;
  skipped: number;
  warnings: number;
}

const messages: Record<string, string> = {
  NOT_CONFIGURED: 'Falta configurar la URL /exec de Certificados 2026 en api/certificates.js.',
  INVALID_TOKEN: 'La sesión ha vencido. Vuelve a iniciar sesión.',
  FORBIDDEN: 'Tu cuenta no tiene acceso a Certificados.',
  SELECTION_CHANGED: 'La selección cambió en la hoja. Actualiza el padrón.',
  BUSY: 'Ya se está generando un lote. Espera a que termine y actualiza el padrón.',
  CONFLICT: 'Hay un PDF que no coincide con el padrón. Revisa la hoja y Drive.',
  CONFIGURATION: 'Revisa las propiedades del script y ejecuta checkStandaloneSetup en el editor de Apps Script.',
  DEPLOYMENT_ACCESS: 'Google rechazó el acceso al despliegue. Revisa los permisos del nuevo /exec.',
  DEPLOYMENT_RESPONSE: 'El nuevo /exec no devolvió JSON. Revisa que la versión activa incluya WebApp.gs y doPost.',
  ACCESS_UNAVAILABLE: 'No se pudo comprobar el acceso con el servicio de autenticación. No se abrió el padrón.',
  ROSTER_ACCESS: 'Apps Script no pudo abrir el Sheet nuevo. Revisa SPREADSHEET_ID y el acceso de la cuenta que ejecuta.',
  ROSTER_TAB: 'No se encontró la pestaña indicada en ROSTER_SHEET_NAME.',
  ROSTER_INVALID: 'Revisa los encabezados, los IDs y los nombres de las filas marcadas del padrón.',
  GENERATION_FAILED: 'No se pudo confirmar la generación. Revisa Ejecuciones y actualiza el padrón antes de reintentar.',
};

function isRecipient(row: Recipient) {
  return row && [row.id, row.name, row.role, row.area, row.url].every(value => typeof value === 'string')
    && (row.label === null || typeof row.label === 'string')
    && typeof row.marked === 'boolean' && typeof row.generated === 'boolean'
    && (!row.url || /^https:\/\/drive\.google\.com\//.test(row.url));
}

export function requestCertificates(token: string, ids?: undefined, signal?: AbortSignal, fetcher?: typeof fetch): Promise<Recipient[]>;
export function requestCertificates(token: string, ids: string[], signal?: AbortSignal, fetcher?: typeof fetch): Promise<Report>;
export async function requestCertificates(token: string, ids?: string[], signal?: AbortSignal, fetcher = fetch) {
  const fallback = 'No se pudo confirmar la operación. Actualiza el padrón antes de volver a intentarlo.';
  if (!token) throw new Error(messages.INVALID_TOKEN);
  const response = await fetcher(APPS_SCRIPT_ENDPOINTS.certificates, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(ids ? { action: 'generate', ids } : { action: 'list' }),
    cache: 'no-store', redirect: 'error', signal,
  }).catch(() => { throw new Error(fallback); });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.ok !== true) {
    const base = Object.hasOwnProperty.call(messages, result?.error) ? messages[result.error] : fallback;
    const stage = result?.error === 'GENERATION_FAILED' && /^[A-Z_]{2,24}$/.test(result?.stage || '')
      ? ` (Etapa: ${result.stage})`
      : '';
    throw new Error(`${base}${stage}`);
  }
  const data = result.data;
  if (!ids && Array.isArray(data?.rows) && data.rows.every(isRecipient)) return data.rows;
  if (ids && ['generated', 'recovered', 'failed', 'skipped', 'warnings'].every(key =>
    Number.isSafeInteger(data?.[key]) && data[key] >= 0)) return data;
  throw new Error(fallback);
}
