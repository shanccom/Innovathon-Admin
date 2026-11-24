import { AuthUser } from '../../../domain/models/auth-user.model';
import {
  APP_MODULES,
  APP_MODULE_META,
  AppModuleId,
  AppModuleMeta,
  firstAllowedModule,
  hasAllModules,
} from '../../../domain/models/module-access.model';

export const LOGIN_PATH = '/login';
export const UNAUTHORIZED_PATH = '/unauthorized';
export const DASHBOARD_PATH = '/';

/** The dashboard aggregates data from every module, so it requires all of them. */
export function canSeeDashboard(user: AuthUser | null): boolean {
  return hasAllModules(user);
}

/** Landing path for a user: first granted module, or /unauthorized when none. */
export function firstAllowedPath(user: AuthUser | null): string {
  if (!user) return LOGIN_PATH;
  if (canSeeDashboard(user)) return DASHBOARD_PATH;
  const moduleId = firstAllowedModule(user);
  return moduleId ? APP_MODULE_META[moduleId].path : UNAUTHORIZED_PATH;
}

/** Where to send a user opening a module route, or null when access is granted. */
export function resolveModuleRedirect(user: AuthUser | null, moduleId: AppModuleId): string | null {
  if (!user) return LOGIN_PATH;
  if (user.modules.indexOf(moduleId) !== -1) return null;
  return firstAllowedPath(user);
}

export function moduleForPath(pathname: string): AppModuleId | null {
  for (const moduleId of APP_MODULES) {
    const path = APP_MODULE_META[moduleId].path;
    if (pathname === path || pathname.startsWith(`${path}/`)) return moduleId;
  }
  return null;
}

/** After login: return to the requested page if it is a granted module, else land on the first one. */
export function resolvePostLoginPath(user: AuthUser, fromPath?: string | null): string {
  const requested = fromPath ? moduleForPath(fromPath) : null;
  if (fromPath && requested && resolveModuleRedirect(user, requested) === null) return fromPath;
  return firstAllowedPath(user);
}

/** Navigation entries the user may see, in APP_MODULES order. */
export function visibleModules(user: AuthUser | null): AppModuleMeta[] {
  if (!user) return [];
  return APP_MODULES.filter((moduleId) => user.modules.indexOf(moduleId) !== -1).map(
    (moduleId) => APP_MODULE_META[moduleId]
  );
}
