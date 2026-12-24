# Generate Innovathon 2026 certificate PDFs from the roster

This standalone, spreadsheet-bound script generates PDFs from three Slides presentations into eleven existing Drive subfolders. It does not send email, publish a web endpoint, or change the existing Admin module.

## Install in the pilot spreadsheet

1. Create a pilot copy of `GENERACION_CERTIFICADOS` with fictional recipients and a separate output folder tree. Keep the original presentations unmodified by the generator: it renders from temporary copies.
2. Open **Extensions → Apps Script** from the pilot spreadsheet. Add `Config.gs`, `Roster.gs`, `Generate.gs`, and `Menu.gs` to that bound project. Enable the manifest view in project settings and copy `appsscript.json` into the manifest.
3. In **Project Settings → Script properties**, add the following values. For Drive and Slides, use the resource ID, not the full URL.

| Property | Value |
|---|---|
| `ROSTER_SHEET_NAME` | Exact tab name inside the bound spreadsheet |
| `OUTPUT_ROOT_FOLDER_ID` | Pilot root that contains the three output groups; later, the actual `Certificados` root |
| `TEMP_FOLDER_ID` | A separate working folder for disposable Slides copies, never a final output folder |
| `PARTICIPANTS_DECK_ID` | `PLANTILLA-PARTICIPANTES` |
| `ORGANIZATION_DECK_ID` | `PLANTILLA-ORGANIZADORES, VOLUNTARIOS, DIRECTORES, COORDINADORES` |
| `GUESTS_DECK_ID` | `PLANTILLA-MENTORES, PONENTES Y JURADOS` |

4. Grant intended operators spreadsheet editing access, permission to copy the three source decks, and write and cleanup access for their working and output folders. Reload the spreadsheet and authorize when first prompted by Google. No web deployment or scheduled trigger is needed. Limit editors of the bound spreadsheet to trusted operators.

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

## Run and verify

1. Mark only the pilot rows and select **Certificados → Validar lote**. This reads the roster and verifies all eleven routes without writing to Sheets or Drive.
2. Select **Certificados → Generar PDFs**. Do not edit or sort the roster or change the templates or destinations while the batch runs. The lock prevents simultaneous script batches, not manual edits.
3. Inspect one PDF for each design with long and accented fictional names. Verify the correct folder, a single page, the rendered name, the roster link, and no leftover working copies.
4. Run again with the same selection. Expect no new files. If a roster write failed, a retry records the existing `Certificado - <id>.pdf` only if its issuance metadata still matches the name and template in the roster. A missing or mismatched record blocks the batch rather than linking a stale PDF. Do not edit the PDF metadata, rename or move issued PDFs, or change an issued ID to retry. Resolve a reported conflict manually before retrying. A later generation run also retries cleanup of copies registered in its configured working folder.
5. After the pilot, install the same project files on the production roster, set its properties, and start with a small batch. The legacy Admin endpoint remains unchanged.

Local verification: `npm.cmd test -- src/__tests__/certificate-2026-pdf.test.ts` on Windows, or `npm test -- src/__tests__/certificate-2026-pdf.test.ts` elsewhere. These tests use simulated Google services; they do not prove live permissions or PDF layout.
