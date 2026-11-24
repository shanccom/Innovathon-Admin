import { AppModuleId } from './module-access.model';

/**
 * Signed-in admin panel user. Only users with at least one granted module are
 * ever held in session, so module membership is the authorization model.
 */
export interface AuthUser {
  id: string; // sub from Google JWT
  email: string;
  name: string;
  picture?: string;
  /** Modules granted by the access backend (never empty for a stored session). */
  modules: AppModuleId[];
  /** Google ID token (short-lived, ~1h) used to authenticate backend calls. */
  idToken: string;
}
