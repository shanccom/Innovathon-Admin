# Generate Innovathon 2026 certificate PDFs from the roster

The standalone Apps Script project supplies the Certificates Admin API. It uses the configured spreadsheet ID, three Slides presentations and eleven existing Drive subfolders. It neither sends mail nor writes `CERTIFICADO ENVIADO`.

## Connect the new production roster

1. Use the **new** `GENERACION_CERTIFICADOS`, not the previous organizer/participant files. Keep the original presentations intact; only temporary copies are modified.
2. Open the **standalone Apps Script project** that owns the new `/exec`. Update `Config.gs`, `Roster.gs`, `Generate.gs` and `WebApp.gs` in that project. Do not run `doPost` from the editor. `Menu.gs` is optional and only useful in an existing bound deployment; it is not needed for the standalone app. Enable the manifest view and update `appsscript.json` for full Sheets access and outbound verification requests.
3. In **Project Settings → Script properties**, add the following values. For Drive and Slides, use the resource ID, not the full URL.

| Property | Value |
|---|---|
| `SPREADSHEET_ID` | New spreadsheet ID between `/spreadsheets/d/` and `/edit`, not the tab `gid`. Required for the standalone project. |
| `ROSTER_SHEET_NAME` | Exact tab name inside that spreadsheet |
| `OUTPUT_ROOT_FOLDER_ID` | Real `Certificados` root containing the three output groups |
| `TEMP_FOLDER_ID` | A separate working folder for disposable Slides copies, never a final output folder |
| `PARTICIPANTS_DECK_ID` | `PLANTILLA-PARTICIPANTES` |
| `ORGANIZATION_DECK_ID` | `PLANTILLA-ORGANIZADORES, VOLUNTARIOS, DIRECTORES, COORDINADORES` |
| `GUESTS_DECK_ID` | `PLANTILLA-MENTORES, PONENTES Y JURADOS` |

4. From the editor, run `checkStandaloneSetup` as the deployment owner and authorize the scopes if prompted. It reads only the configured roster and logs `certificates setup: OK` or a diagnostic code. It does not create PDFs. The owner also needs permission to copy templates and write to the working/output folders.
5. In **Deploy → Manage deployments**, edit the deployment that owns the supplied `/exec` URL and select a new version. Run as the deploying account. The server must be able to POST without an interactive Google session; use only settings allowed by your organization's policy. The handler checks the Google ID token and `certificados` via the existing Access service before opening the roster. Never log the Access URL with its token.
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

1. Mark actual rows under `GENERAR PDF`. Use the Admin to check that the roster loads.
2. Select recipients in the Admin and confirm. Do not edit or sort the roster or change templates while the batch runs. The lock prevents simultaneous script batches, not manual edits. Each request checks duplicate filenames across all destinations, opens only relevant decks and rereads the roster once before writing results, with targeted checks of the headers and recipient data before each row write.
3. Check the final destination, one-page layout, rendered name and roster link. The Admin only requests selected IDs; the server verifies the checkbox and reads all generation inputs itself.
4. Run again with the same selection. Expect no new files. If a roster write failed, a retry records the existing `Certificado - <id>.pdf` only if its issuance metadata still matches the name and template in the roster. A missing or mismatched record blocks the batch rather than linking a stale PDF. Do not edit the PDF metadata, rename or move issued PDFs, or change an issued ID to retry. Resolve a reported conflict manually before retrying. A later generation run also retries cleanup of copies registered in its configured working folder.

## Admin sections

Open `#/certificados` in the Admin and choose **Participantes y puestos**, **Organización**, or **Mentores, jurados y ponentes**. The design filters and search narrow the current section. Selection resets when switching sections or filters. **Seleccionar filas habilitadas visibles** includes only visible marked rows without a completed PDF. Review the count and confirm before writing to the final folders. Requests are sent sequentially in groups of at most five IDs. If a request is interrupted, refresh the roster before retrying; the server may still finish that request.

Local verification: `npm.cmd test -- src/__tests__/certificate-2026-pdf.test.ts src/__tests__/certificates-admin.test.tsx tests/certificates-relay.test.js` on Windows (use `npm` elsewhere). Simulated services do not establish live Google permissions or PDF layout.

## Diagnose a failed request

| Code | What to verify |
|---|---|
| `DEPLOYMENT_ACCESS` / `DEPLOYMENT_RESPONSE` | Exact `/exec`, active deployed version, permission policy, and presence of `WebApp.gs` |
| `ACCESS_UNAVAILABLE` | Existing Access web app and outbound Apps Script authorization |
| `CONFIGURATION` | Required script properties, starting with `SPREADSHEET_ID` and `ROSTER_SHEET_NAME` |
| `ROSTER_ACCESS` / `ROSTER_TAB` | Owner access to the new file and exact tab name |
| `ROSTER_INVALID` | Headers, unique text IDs and names of marked rows |
| `GENERATION_FAILED` | Apps Script **Executions** and current roster before retrying; partial PDFs can already exist |

Inspect only codes and sanitized logs. Never share request headers, cookies or ID tokens.
