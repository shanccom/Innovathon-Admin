# Access & Deliverables Apps Script

Web app that authorizes admin panel users and serves raw deliverable submission data. Status computation (sent / partial / not sent) happens in the frontend domain, which is the single source of truth.

## Script Properties

| Key | Required | Description |
|---|---|---|
| `GOOGLE_CLIENT_ID` | yes | OAuth client ID used by the frontend; the ID token `aud` must match it |
| `ACCESS_SPREADSHEET_ID` | yes | Spreadsheet holding the users and teams sheets |
| `USERS_SHEET_NAME` | no | Defaults to `Usuarios` |
| `TEAMS_SHEET_NAME` | no | Defaults to `Equipos` |
| `RESPONSES_SHEET_NAME` | no | Response tab in each deliverable spreadsheet. Defaults to `Form_Responses` |
| `TEAM_QUESTION_TITLE` | no | Title of the team question / response column. Defaults to `Equipo` |
| `LIENZOS_FORM_ID` | yes | Google Form for Lienzos |
| `LIENZOS_SPREADSHEET_ID` | yes | Response spreadsheet for Lienzos |
| `FICHA_TECNICA_FORM_ID` | yes | Google Form for Ficha Técnica |
| `FICHA_TECNICA_SPREADSHEET_ID` | yes | Response spreadsheet for Ficha Técnica |
| `PITCH_FORM_ID` | yes | Google Form for Pitch Final |
| `PITCH_SPREADSHEET_ID` | yes | Response spreadsheet for Pitch Final |

A missing required property returns `{ ok: false, error: "CONFIG_MISSING", key: "<KEY>" }`.

## Sheets

**`Usuarios`** (in `ACCESS_SPREADSHEET_ID`): `email | activo | asistencias | certificados | comunicados | entregables`, using checkboxes. Access is denied by default: a user needs `activo` checked plus each module checked. Accepted "yes" values: checked box, `1`, `true`, `verdadero`, `x`, `si`/`sí`. If an email appears twice, the first row wins.

**`Equipos`** (in `ACCESS_SPREADSHEET_ID`): header `Equipo` in A1, one team name per row below.

**Deliverables**: each deliverable (Lienzos, Ficha Técnica, Pitch) has its own response spreadsheet with a tab named `Form_Responses`. Columns are matched by header (case, accents, extra spaces and dash variants are ignored):

- `Marca temporal` (submission timestamp)
- `Equipo` (team)
- one column per item, titled exactly like the form question (see `src/domain/models/deliverable.model.ts`, `responseHeader`). File-upload cells hold comma-separated Drive URLs.

A missing item column is treated as empty and reported in `warnings`.

## Forms

In each deliverable form, the team question must be a **Dropdown** titled `Equipo`. Its options are managed by `syncTeamsToForms`, not by hand.

## Syncing teams

Run `syncTeamsToForms` from the Apps Script editor after editing `Equipos`. It copies the team list into the `Equipo` dropdown of the three forms and logs a summary. If `Equipos` is empty, it does nothing (existing options are kept).

Optional: run `installSyncTrigger` once to sync automatically every hour. Running it again does not create duplicates.

## API

All requests are `GET <exec URL>?action=<name>&idToken=<Google ID token>[&callback=<fn>]` (JSONP when `callback` is a valid identifier).

| Action | Requires | Response |
|---|---|---|
| `getMyAccess` | active user | `{ ok, email, modules: string[] }` |
| `deliverablesStatus` | `entregables` | `{ ok, generatedAt, teams: string[], deliverables: { [id]: { team, submittedAt, files: { [itemId]: string[] } }[] }, warnings }` |

Errors: `{ ok: false, error }` with `INVALID_TOKEN`, `FORBIDDEN`, `CONFIG_MISSING`, `SHEET_NOT_FOUND`, `UNKNOWN_ACTION` or `INTERNAL_ERROR`.

Caching: verified tokens up to 5 min and deliverables payload 1 min. `Usuarios` is read on every request, so access changes apply immediately.

## Deploy

1. Create an Apps Script project and paste `Acceso.gs` and `appsscript.json` (enable "Show appsscript.json" in project settings).
2. Set the Script Properties above.
3. Run `syncTeamsToForms` once from the editor to grant permissions.
4. Deploy > New deployment > Web app: execute as **me**, access **Anyone**.
5. Put the `/exec` URL in the frontend config. That is the only value the frontend needs.

After code changes, update the existing deployment (Manage deployments > Edit > New version) so the URL stays the same.
