# Access & Deliverables Apps Script

Web app that authorizes admin panel users and serves deliverable submission status.

## Script Properties

| Key | Description |
|---|---|
| `GOOGLE_CLIENT_ID` | OAuth client ID used by the frontend; the ID token `aud` must match it |
| `ACCESS_SPREADSHEET_ID` | Spreadsheet holding the `Usuarios` and `Equipos` sheets |
| `USERS_SHEET_NAME` | Defaults to `Usuarios` |
| `TEAMS_SHEET_NAME` | Defaults to `Equipos` |

Deliverable form and response sheet IDs are added in phase 2.

## Sheets

`Usuarios`: `email | activo | asistencias | certificados | comunicados | entregables` (checkboxes). Access is denied by default.

`Equipos`: one team name per row; source for the team dropdown in the deliverable forms.

## Deploy

Paste `Acceso.gs` and `appsscript.json` into a new Apps Script project, set the Script Properties and deploy as a web app (execute as owner, access: anyone).
