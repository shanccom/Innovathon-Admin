// ---------------------------------------------------------------------------
// Deliverables (mirror src/domain/models/deliverable.model.ts)
// ---------------------------------------------------------------------------

var RESPONSE_TIMESTAMP_HEADER = 'Marca temporal';

var DELIVERABLES = [
  {
    id: 'lienzos',
    formKey: 'LIENZOS_FORM_ID',
    spreadsheetKey: 'LIENZOS_SPREADSHEET_ID',
    items: [
      { id: '5-whys', responseHeader: '1. 5 WHYS' },
      { id: 'hmw', responseHeader: '2. HMW (¿Como podríamos?)' },
      // Header keeps the form's current spelling ("Skateholder").
      { id: 'stakeholder-map', responseHeader: '3. Skateholder Map' },
      { id: 'jtbd', responseHeader: '4. JTBD (Jobs To Be Done)' },
      { id: 'empathy-map', responseHeader: '5. Empathy Map' },
      { id: 'crazy-8', responseHeader: '6. Crazy 8' },
      { id: 'how-now-wow', responseHeader: '7. How-Now-Wow Matrix' },
      { id: 'value-proposition-canvas', responseHeader: '8. Value Proposition Canvas' },
    ],
  },
  {
    id: 'ficha-tecnica',
    formKey: 'FICHA_TECNICA_FORM_ID',
    spreadsheetKey: 'FICHA_TECNICA_SPREADSHEET_ID',
    items: [{ id: 'ficha-tecnica', responseHeader: 'Ficha técnica - Banco de soluciones' }],
  },
  {
    id: 'pitch',
    formKey: 'PITCH_FORM_ID',
    spreadsheetKey: 'PITCH_SPREADSHEET_ID',
    items: [{ id: 'pitch', responseHeader: 'Presentación del pitch final' }],
  },
];

function hasResponseHeaders(headers, settings) {
  return (
    columnIndex(headers, RESPONSE_TIMESTAMP_HEADER) !== -1 &&
    columnIndex(headers, settings.teamQuestionTitle) !== -1
  );
}

/**
 * Returns the response rows of a deliverable spreadsheet. Prefers the tab named
 * RESPONSES_SHEET_NAME; otherwise picks the first tab whose header row has the
 * timestamp and team columns, so renamed tabs (e.g. "Respuestas de formulario 1")
 * or a Sheets Table name differing from the tab name still work. Candidate
 * tabs are probed by their header row only; just the matching tab is read whole.
 */
function findResponseValues(spreadsheet, settings) {
  var named = spreadsheet.getSheetByName(settings.responsesSheetName);
  if (named) return named.getDataRange().getValues();

  var sheets = typeof spreadsheet.getSheets === 'function' ? spreadsheet.getSheets() : [];
  for (var i = 0; i < sheets.length; i++) {
    var lastColumn = sheets[i].getLastColumn();
    if (!lastColumn) continue;
    var headers = sheets[i].getRange(1, 1, 1, lastColumn).getValues()[0];
    if (hasResponseHeaders(headers, settings)) return sheets[i].getDataRange().getValues();
  }
  return null;
}

function readDeliverableSubmissions(deliverable, settings, warnings) {
  var spreadsheet = openSpreadsheetByProperty(deliverable.spreadsheetKey);
  var values = findResponseValues(spreadsheet, settings);
  if (!values) {
    warnings.push({ deliverableId: deliverable.id, missingSheet: settings.responsesSheetName });
    return [];
  }

  if (!values.length) return [];
  var headers = values[0];

  var timestampIndex = columnIndex(headers, RESPONSE_TIMESTAMP_HEADER);
  var teamIndex = columnIndex(headers, settings.teamQuestionTitle);
  if (timestampIndex === -1) warnings.push({ deliverableId: deliverable.id, missingHeader: RESPONSE_TIMESTAMP_HEADER });
  if (teamIndex === -1) {
    warnings.push({ deliverableId: deliverable.id, missingHeader: settings.teamQuestionTitle });
    return [];
  }

  var itemIndexes = deliverable.items.map(function (item) {
    var index = columnIndex(headers, item.responseHeader);
    if (index === -1) warnings.push({ deliverableId: deliverable.id, missingHeader: item.responseHeader });
    return index;
  });

  var submissions = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var team = String(cellAt(row, teamIndex) === undefined || cellAt(row, teamIndex) === null ? '' : cellAt(row, teamIndex)).trim();
    if (!team) continue;

    var files = {};
    for (var i = 0; i < deliverable.items.length; i++) {
      files[deliverable.items[i].id] = itemIndexes[i] === -1 ? [] : splitFileCell(cellAt(row, itemIndexes[i]));
    }
    submissions.push({ team: team, submittedAt: toIsoString(cellAt(row, timestampIndex)), files: files });
  }
  return submissions;
}

function buildDeliverablesPayload() {
  var settings = getSettings();
  var warnings = [];
  var deliverables = {};
  for (var i = 0; i < DELIVERABLES.length; i++) {
    deliverables[DELIVERABLES[i].id] = readDeliverableSubmissions(DELIVERABLES[i], settings, warnings);
  }
  return {
    ok: true,
    generatedAt: new Date().toISOString(),
    teams: readTeams(),
    deliverables: deliverables,
    warnings: warnings,
  };
}
