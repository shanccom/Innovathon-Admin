# Authentication

How users sign in to the admin panel, how access is decided, and how the session is kept and ended. It covers the frontend (React) and the access backend (Google Apps Script).

## Overview

Sign-in uses **Google Identity Services**. The panel never sees a password. Google gives the frontend an **ID token** (a signed JWT). The frontend sends that token to the access backend, which verifies it with Google and looks up the user's modules in the `Usuarios` sheet. The panel only opens the modules the user has been granted.

There are two layers, and each one has a single job:

| Layer | Decides | Where |
|---|---|---|
| Frontend | Whether a session exists, which routes are visible, when to log out | `src/application/context/AuthContext.tsx` and `src/presentation/components/auth/` |
| Backend | Whether the token is genuine and which modules the user has | `apps-script/access/Auth.gs` and `apps-script/access/Access.gs` |

The frontend's checks are for user experience only. The backend is the authority: every data request is checked again there.

## Sign-in flow

1. **Google button.** `LoginPage` renders `GoogleLogin` from `@react-oauth/google`. It runs inside `GoogleOAuthProvider`, which takes the client ID from `VITE_GOOGLE_CLIENT_ID`. If that variable is empty, the page shows a configuration error and no button.
2. **Credential.** After the user picks an account, Google returns `credential`, which is the raw ID token (JWT).
3. **Format check (frontend).** `processLoginCredential` decodes the payload with `parseJwt` and requires `sub` and `email`. This only checks the format. It does not verify the signature, and it does not trust the token for anything else.
4. **Access request (frontend → backend).** The frontend calls `getMyAccess` with the token (see [API](#api)).
5. **Token verification (backend).** `verifyIdToken` in `Auth.gs`:
   - Calls Google's `tokeninfo` endpoint with the token.
   - Requires `aud` to equal the `GOOGLE_CLIENT_ID` script property.
   - Requires `iss` to be `accounts.google.com` or `https://accounts.google.com`.
   - Requires `email_verified` to be true.
   - Requires `exp` to be in the future.
   - Any failed check returns `INVALID_TOKEN`. A missing `GOOGLE_CLIENT_ID` property returns `CONFIG_MISSING` instead.
6. **Module lookup (backend).** `requireAccess` in `Access.gs` reads `Usuarios`:
   - The user must be listed, with `activo` checked. Unknown and inactive users both get `FORBIDDEN`, so the response never reveals which one applies.
   - The result is the list of checked modules (`asistencias`, `certificados`, `comunicados`, `entregables`).
7. **Decision (frontend).** `processLoginCredential` applies these rules:
   - Access denied (`FORBIDDEN`) or no modules → `forbidden`. The user sees the "unauthorized" screen with the account they tried.
   - Modules granted → the session is stored and the user goes to the first module they can open.
   - Invalid token → `INVALID_TOKEN` message, and the user can try another account.
   - Network or server failure → an error message, and the user can retry.

## Session

- **Storage.** The session lives in `localStorage` under the key `innovathon_auth_user` (`src/infrastructure/config/auth.config.ts`). It holds `id`, `email`, `name`, `picture`, `modules`, the `idToken`, and `exp`.
- **Expiry.** `exp` comes from the ID token (about one hour). `getStoredUser` discards an expired session on read.
- **Invalid sessions.** Malformed sessions, sessions without a token, and sessions without modules are removed. This includes old sessions from the previous email whitelist.
- **Revalidation.** When the page loads with a stored session, `revalidateSession` calls `getMyAccess` in the background:
  - `FORBIDDEN` or `INVALID_TOKEN` → the session is cleared and the user is logged out.
  - No modules left → logged out.
  - Modules changed → the stored modules are updated.
  - Any other error (for example, offline) → the session is kept. A temporary failure never logs the user out.
- **Logout.** `logout` removes the stored session, clears the user in memory, and calls `googleLogout()`. Logout is also what the UI calls when the backend rejects the token.

## Route protection

| Guard | Component | Rule |
|---|---|---|
| Signed in | `ProtectedRoute` | No user → redirect to `/login`, remembering the original route |
| Module | `RequireModule` | Missing module → redirect to the user's first allowed module |
| Home | `ModuleHomeRedirect` | Sends `/` to the first allowed module |
| Unknown path | `App.tsx` | `*` → `/` |

The module routes are in `src/app/App.tsx`. Adding a module means adding it to the `Usuarios` sheet, to `APP_MODULE_META`, and to a `RequireModule` route.

## API

Every request is a GET to the web app's `/exec` URL with `idToken` as a query parameter. The app uses JSONP, which only supports GET, so the token travels in the URL. This is an accepted tradeoff: ID tokens last about an hour and are only sent over HTTPS.

| Action | Requires module | Response |
|---|---|---|
| `getMyAccess` | none (any active user) | `{ ok: true, email, modules }` |
| `deliverablesStatus` | `entregables` | Raw deliverables data (see `apps-script/access/README.md`) |

Errors come back as `{ ok: false, error }`. The auth-related codes are `INVALID_TOKEN` and `FORBIDDEN`. The frontend maps them to messages in `src/application/hooks/useDeliverablesReport.ts` and `LoginPage.tsx`.

Backend caching:

- Verified tokens: up to 5 minutes (`TOKEN_CACHE_MAX_SECONDS`), keyed by a SHA-256 hash of the token. The cache never outlives the token's own `exp`.
- `Usuarios` is read on every request, so access changes take effect immediately.

## Configuration

| Where | Key | Purpose |
|---|---|---|
| Frontend env | `VITE_GOOGLE_CLIENT_ID` | OAuth client ID for the Google button |
| Apps Script property | `GOOGLE_CLIENT_ID` | Must be the same client ID; checked against the token's `aud` |
| Apps Script property | `ACCESS_SPREADSHEET_ID` | Spreadsheet with `Usuarios` and `Equipos` |
| Apps Script property | `USERS_SHEET_NAME` | Optional; defaults to `Usuarios` |

If the two client IDs differ, every login fails with `INVALID_TOKEN`. That is the most common setup mistake.

## The rest of the Apps Script

Authentication is only one part of `apps-script/access/`. The other parts:

- **Deliverables (`Deliverables.gs`, `WebApp.gs`).** `deliverablesStatus` reads the response sheets of the three forms (Lienzos, Ficha Técnica and Pitch Final). It finds columns by header, not by position, and returns raw data only. The frontend computes sent / partial / not sent. The result is cached for 60 seconds.
- **Teams (`Access.gs`, `TeamsSync.gs`).** The `Equipos` sheet is the list of teams. `syncTeamsToForms` copies it into the team dropdown of each form. Run it from the editor after changing `Equipos`. `installSyncTrigger` does the same every hour.
- **Configuration.** Form IDs, spreadsheet IDs and sheet names are Script Properties. A missing one returns `CONFIG_MISSING`.

For file layout, every Script Property, sheet format, deployment steps and the full API, see [apps-script/access/README.md](../apps-script/access/README.md).

## Security notes

- **Token in `localStorage`.** The ID token is readable by any script running on the page. A cross-site scripting bug would expose it until it expires. Keep the panel free of unsanitized HTML.
- **Client-side decoding is not verification.** `parseJwt` only reads the payload. Only the backend's `tokeninfo` check counts.
- **Token in the URL.** It appears in request logs on the Google side. It is short-lived and HTTPS-only.
- **Access is default-deny.** A user needs `activo` plus each module. Duplicate emails in `Usuarios` use the first row.

## Where to look

| Concern | File |
|---|---|
| Google button and login UI | `src/presentation/pages/login/LoginPage.tsx` |
| Login decision, session, revalidation | `src/application/context/AuthContext.tsx` |
| Route guards | `src/presentation/components/auth/ProtectedRoute.tsx`, `RequireModule.tsx` |
| Frontend access repository | `src/infrastructure/repositories/apps-script-user-access.repository.ts` |
| Token verification | `apps-script/access/Auth.gs` |
| Access rules and `Usuarios` | `apps-script/access/Access.gs` |
| Actions and responses | `apps-script/access/WebApp.gs` |
| Backend setup and properties | `apps-script/access/README.md` |
