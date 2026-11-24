import { UserAccess } from '../models/module-access.model';

export interface UserAccessRepository {
  /**
   * Resolves the modules granted to the owner of the Google ID token.
   * Rejects with an AccessError on any failure.
   */
  getMyAccess(idToken: string): Promise<UserAccess>;
}
