/**
 * Authentication configuration for Innovathon Admin.
 * Authorization (which modules a user may open) is resolved server-side by the
 * access Apps Script (APPS_SCRIPT_ENDPOINTS.access).
 */
export const AUTH_CONFIG = {
  clientId: (typeof import.meta !== 'undefined' && import.meta.env?.VITE_GOOGLE_CLIENT_ID) || '',
  storageKey: 'innovathon_auth_user',
} as const;
