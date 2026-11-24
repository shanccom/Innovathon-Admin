/**
 * Module access control (pure domain logic).
 *
 * Source of truth is the "Usuarios" sheet with columns:
 *   email | activo | asistencias | certificados | comunicados | entregables
 *
 * Deny by default: anything that is not explicitly truthy grants nothing.
 * Kept dependency-free so it can be ported verbatim to Apps Script.
 */

export const APP_MODULES = ['asistencias', 'certificados', 'comunicados', 'entregables'] as const;

export type AppModuleId = (typeof APP_MODULES)[number];

export interface AppModuleMeta {
  id: AppModuleId;
  label: string;
  path: string;
}

export const APP_MODULE_META: Record<AppModuleId, AppModuleMeta> = {
  asistencias: { id: 'asistencias', label: 'Asistencias', path: '/asistencias' },
  certificados: { id: 'certificados', label: 'Certificados', path: '/certificados' },
  comunicados: { id: 'comunicados', label: 'Comunicados', path: '/comunicados' },
  entregables: { id: 'entregables', label: 'Entregables', path: '/entregables' },
};

export interface UserAccess {
  email: string;
  modules: AppModuleId[];
}

const EMAIL_HEADER = 'email';
const ACTIVE_HEADER = 'activo';

const TRUTHY_VALUES = ['true', 'verdadero', '1', 'x', 'si'];

/** Lowercases, trims, collapses whitespace and strips accents. */
export function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[‐-―−﹘﹣－]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Strict truthiness for sheet cells: only explicit "yes" values count. */
export function isTruthyCell(value: unknown): boolean {
  if (value === true) return true;
  if (typeof value === 'number') return value === 1;
  if (typeof value !== 'string') return false;
  return TRUTHY_VALUES.indexOf(normalizeHeader(value)) !== -1;
}

export function normalizeEmail(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function columnIndex(headers: string[], name: string): number {
  for (let i = 0; i < headers.length; i++) {
    if (normalizeHeader(headers[i]) === name) return i;
  }
  return -1;
}

function cellAt(row: unknown[], index: number): unknown {
  return index >= 0 && index < row.length ? row[index] : undefined;
}

export function parseUserAccessRow(headers: string[], row: unknown[]): UserAccess | null {
  const email = normalizeEmail(cellAt(row, columnIndex(headers, EMAIL_HEADER)));
  if (!email) return null;

  if (!isTruthyCell(cellAt(row, columnIndex(headers, ACTIVE_HEADER)))) return null;

  const modules: AppModuleId[] = [];
  for (const moduleId of APP_MODULES) {
    if (isTruthyCell(cellAt(row, columnIndex(headers, moduleId)))) modules.push(moduleId);
  }

  return { email, modules };
}

/**
 * The first row whose email matches decides (deny by default): if that row is
 * inactive, later duplicate rows cannot grant access.
 */
export function findUserAccess(headers: string[], rows: unknown[][], email: string): UserAccess | null {
  const target = normalizeEmail(email);
  if (!target) return null;

  const emailIndex = columnIndex(headers, EMAIL_HEADER);
  for (const row of rows) {
    if (normalizeEmail(cellAt(row, emailIndex)) === target) {
      return parseUserAccessRow(headers, row);
    }
  }
  return null;
}

export function hasModule(access: UserAccess | null, moduleId: AppModuleId): boolean {
  return !!access && access.modules.indexOf(moduleId) !== -1;
}

/** True only when every module is granted (full admin). Gates the dashboard. */
export function hasAllModules(access: UserAccess | null): boolean {
  return !!access && APP_MODULES.every((moduleId) => hasModule(access, moduleId));
}

/** First granted module following APP_MODULES order, or null when none. */
export function firstAllowedModule(access: UserAccess | null): AppModuleId | null {
  if (!access) return null;
  for (const moduleId of APP_MODULES) {
    if (hasModule(access, moduleId)) return moduleId;
  }
  return null;
}

/** Keeps only known module ids, without duplicates, in APP_MODULES order. */
export function sanitizeModules(values: unknown): AppModuleId[] {
  if (!Array.isArray(values)) return [];
  return APP_MODULES.filter((moduleId) => values.indexOf(moduleId) !== -1);
}

export function sameModules(a: readonly AppModuleId[], b: readonly AppModuleId[]): boolean {
  const left = sanitizeModules(a);
  const right = sanitizeModules(b);
  return left.length === right.length && left.every((moduleId, i) => moduleId === right[i]);
}
