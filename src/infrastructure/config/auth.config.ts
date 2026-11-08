/**
 * Authentication configuration and authorization helpers for Innovathon Admin.
 */

export function parseAuthorizedEmails(rawEmails?: string | null): string[] {
  if (!rawEmails) return [];
  return rawEmails
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email.length > 0);
}

export const AUTH_CONFIG = {
  clientId: (typeof import.meta !== 'undefined' && import.meta.env?.VITE_GOOGLE_CLIENT_ID) || '',
  authorizedEmails: parseAuthorizedEmails(
    typeof import.meta !== 'undefined' ? import.meta.env?.VITE_AUTHORIZED_ADMIN_EMAILS : undefined
  ),
  storageKey: 'innovathon_auth_user',
} as const;

export function isEmailAuthorized(
  email: string,
  authorizedList: readonly string[] | string[] = AUTH_CONFIG.authorizedEmails
): boolean {
  if (!email) return false;
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail) return false;
  return authorizedList.some((item) => item.trim().toLowerCase() === normalizedEmail);
}
