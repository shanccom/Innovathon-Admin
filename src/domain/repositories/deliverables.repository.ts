import { DeliverablesSnapshot } from '../models/deliverable.model';

export interface DeliverablesRepository {
  /**
   * Fetches teams and raw deliverable submissions for the owner of the Google
   * ID token. Rejects with an AccessError (INVALID_TOKEN, FORBIDDEN, NETWORK
   * or SERVER) on any failure.
   */
  getDeliverablesStatus(idToken: string): Promise<DeliverablesSnapshot>;
}
