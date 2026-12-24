# Generate Innovathon 2026 certificate PDFs from the roster

This spreadsheet-bound project supplies both the Certificates Admin API and the spreadsheet menu. Both use the same script lock, three Slides presentations and eleven existing Drive subfolders. Neither sends mail nor writes `CERTIFICADO ENVIADO`.

## Connect the new production roster

1. Use the **new** `GENERACION_CERTIFICADOS`, not the previous organizer/participant files. Keep the original presentations intact; only temporary copies are modified.
2. Open **Extensions → Apps Script** from the new spreadsheet. Update `Config.gs`, `Roster.gs`, `Generate.gs`, `Menu.gs` and add `WebApp.gs` in that same project. Enable the manifest view in project settings and copy `appsscript.json` into the manifest. The API needs explicit spreadsheet access and external requests to verify the Admin session.
3. In **Project Settings → Script properties**, add the following values. For Drive and Slides, use the resource ID, not the full URL.

| Property | Value |
|---|---|
| `SPREADSHEET_ID` | New spreadsheet ID between `/spreadsheets/d/` and `/edit`, not the tab `gid`. Use the same file the project is bound to. Web executions cannot rely on the active spreadsheet. |
| `ROSTER_SHEET_NAME` | Exact tab name inside the bound spreadsheet |
| `OUTPUT_ROOT_FOLDER_ID` | Real `Certificados` root containing the three output groups |
| `TEMP_FOLDER_ID` | A separate working folder for disposable Slides copies, never a final output folder |
| `PARTICIPANTS_DECK_ID` | `PLANTILLA-PARTICIPANTES` |
| `ORGANIZATION_DECK_ID` | `PLANTILLA-ORGANIZADORES, VOLUNTARIOS, DIRECTORES, COORDINADORES` |
| `GUESTS_DECK_ID` | `PLANTILLA-MENTORES, PONENTES Y JURADOS` |

4. The deployment owner needs access to the new roster and templates, plus write and cleanup access to the working and output folders. Restrict spreadsheet editors to trusted operators: the bound menu uses their own permissions. Reload the spreadsheet and authorize the updated scopes.
5. In this same project choose **Deploy → New deployment → Web app**. Run as the deploying account. The server must be able to POST without an interactive Google session; only use a deployment allowing that if your organization's policy permits it. Do not deploy the legacy `Certificados.gs` here. The `doPost` handler requires a Google ID token and checks `certificados` via the existing Access service before opening the roster. `WebApp.gs` pins the Access deployment to the current Admin `access` URL. If Access is redeployed, keep those two references aligned. This upstream Access API takes the token in its query string; never log the URL.
6. The supplied 2026 `/exec` URL is configured in `CERTIFICATES_2026_EXEC_URL` in `api/certificates.js`. Vite dev, Vite preview and Vercel share this single server-side setting. If replacing the deployment, update the binding and its expected destination in `tests/certificates-relay.test.js`. Restart Vite and rebuild/redeploy the Admin after changing it. An empty value returns `NOT_CONFIGURED`; there is no fallback. Do not put tokens, Sheet IDs or passwords in that file.
7. Use the same authorized Google login in the Admin. The web client sends a bearer token to the same-origin `POST /api/certificates` relay, never a browser query token. Keep the local and production origins registered for the existing Google sign-in client. Production requires the Vercel function, not static `dist` hosting alone. For future Apps Script releases, update the deployment version to retain its URL. Do not run two script projects against these folders.

## Roster, decks, and destinations

Use these exact headers in row 1, in any order:

| Column | Setup |
|---|---|
| `ID CERTIFICADO` | Assign a unique permanent ID before marking a row, e.g. `CERT-001`. Use plain text, 1–64 letters, digits, `_` or `-`, starting with a letter or digit. Matching ignores case. Do not reuse or derive IDs from row number, email, or recipient name. |
| `NOMBRE COMPLETO` | Name as it must appear in the PDF |
| `ROL` | One of the role values below |
| `ÁREA` | Award placement only for `Ganador`; otherwise ignored by the renderer |
| `GENERAR PDF` | Standard checkbox: checked rows are selected |
| `ESTADO PDF`, `URL PDF` | Leave empty for new certificates; the script records `Generado` and the Drive URL |

Keep any email columns if useful to the roster, but the script neither uses them for routing nor sends anything.

The trimmed speaker notes on each target slide must consist of the exact lowercase label below. Add exactly one `{{NOMBRE}}` to a text shape on each target slide. Do not use page position as a selector.

| `ROL` | `ÁREA` (if needed) | Notes label | Existing destination below the root |
|---|---|---|---|
| Participante | — | `participante` | `Participantes/Participante` |
| Ganador | Primer puesto | `primer_puesto` | `Participantes/PrimerPuesto` |
| Ganador | Segundo puesto | `segundo_puesto` | `Participantes/SegundoPuesto` |
| Ganador | Tercer puesto | `tercer_puesto` | `Participantes/TercerPuesto` |
| Coordinador | — | `coordinador` | `Organizacion/Coordinador` |
| Director | — | `director` | `Organizacion/Director` |
| Organizador | — | `organizador` | `Organizacion/Organizador` |
| Voluntario | — | `voluntario` | `Organizacion/Voluntario` |
| Jurado | — | `jurado` | `Mentores-Jurados-Ponentes/Jurado` |
| Mentor | — | `mentor` | `Mentores-Jurados-Ponentes/Mentor` |
| Ponente | — | `ponente` | `Mentores-Jurados-Ponentes/Ponente` |

Do not use `Plantillas Certificados` as an output folder. The script never creates missing destinations or guesses alternative routes.

## Run directly in the configured destinations

1. Mark actual rows under `GENERAR PDF`. The sheet menu **Certificados → Validar lote** checks all eleven routes without writing to Sheets or Drive.
2. Select recipients in the Admin or use **Certificados → Generar PDFs** in the Sheet for all marked rows. Do not edit or sort the roster or change templates while the batch runs. The lock prevents simultaneous script batches, not manual edits.
3. Check the final destination, one-page layout, rendered name and roster link. The Admin only requests selected IDs; the server verifies the checkbox and reads all generation inputs itself.
4. Run again with the same selection. Expect no new files. If a roster write failed, a retry records the existing `Certificado - <id>.pdf` only if its issuance metadata still matches the name and template in the roster. A missing or mismatched record blocks the batch rather than linking a stale PDF. Do not edit the PDF metadata, rename or move issued PDFs, or change an issued ID to retry. Resolve a reported conflict manually before retrying. A later generation run also retries cleanup of copies registered in its configured working folder.

## Admin sections

Open `#/certificados` in the Admin and choose **Participantes y puestos**, **Organización**, or **Mentores, jurados y ponentes**. The design filters and search narrow the current section. Selection resets when switching sections or filters. **Seleccionar filas habilitadas visibles** includes only visible marked rows without a completed PDF. Review the count and confirm before writing to the final folders. Requests are sent sequentially in groups of at most five IDs. If a request is interrupted, refresh the roster before retrying; the server may still finish that request.

Local verification: `npm.cmd test -- src/__tests__/certificate-2026-pdf.test.ts src/__tests__/certificates-admin.test.tsx tests/certificates-relay.test.js` on Windows (use `npm` elsewhere). Simulated services do not establish live Google permissions or PDF layout.
