// ---------------------------------------------------------------------------
// Users & teams sheets (mirror src/domain/models/module-access.model.ts)
// ---------------------------------------------------------------------------

var APP_MODULES = ['asistencias', 'certificados', 'comunicados', 'entregables'];
var EMAIL_HEADER = 'email';
var ACTIVE_HEADER = 'activo';
var TRUTHY_VALUES = ['true', 'verdadero', '1', 'x', 'si'];

function parseUserAccessRow(headers, row) {
  var email = normalizeEmail(cellAt(row, columnIndex(headers, EMAIL_HEADER)));
  if (!email) return null;

  if (!isTruthyCell(cellAt(row, columnIndex(headers, ACTIVE_HEADER)))) return null;

  var modules = [];
  for (var i = 0; i < APP_MODULES.length; i++) {
    if (isTruthyCell(cellAt(row, columnIndex(headers, APP_MODULES[i])))) modules.push(APP_MODULES[i]);
  }
  return { email: email, modules: modules };
}

/** First row whose email matches decides (deny by default). */
function findUserAccess(headers, rows, email) {
  var target = normalizeEmail(email);
  if (!target) return null;

  var emailIndex = columnIndex(headers, EMAIL_HEADER);
  for (var i = 0; i < rows.length; i++) {
    if (normalizeEmail(cellAt(rows[i], emailIndex)) === target) {
      return parseUserAccessRow(headers, rows[i]);
    }
  }
  return null;
}

function openAccessSheet(sheetName) {
  var spreadsheet = openSpreadsheetByProperty('ACCESS_SPREADSHEET_ID');
  var sheet = spreadsheet.getSheetByName(sheetName);
  if (!sheet) throw accessError('SHEET_NOT_FOUND', { sheet: sheetName });
  return sheet;
}

/**
 * Returns { headers, rows } read fresh on every request (no cache), so granting
 * or revoking access in the sheet applies immediately.
 */
function loadUsersTable() {
  var values = openAccessSheet(getSettings().usersSheetName).getDataRange().getValues();
  return { headers: values.length ? values[0] : [], rows: values.slice(1) };
}

/** Team names from column A of the teams sheet: trimmed, deduped, header/blank skipped. */
function readTeams() {
  var values = openAccessSheet(getSettings().teamsSheetName).getDataRange().getValues();
  var headerKey = normalizeHeader(getSettings().teamQuestionTitle);
  var seen = {};
  var teams = [];
  for (var r = 0; r < values.length; r++) {
    var name = String(values[r][0] === null || values[r][0] === undefined ? '' : values[r][0])
      .replace(/\s+/g, ' ')
      .trim();
    if (!name) continue;
    var key = normalizeHeader(name);
    if (r === 0 && (key === 'equipo' || key === headerKey)) continue;
    if (seen[key]) continue;
    seen[key] = true;
    teams.push(name);
  }
  return teams;
}

// ---------------------------------------------------------------------------
// Authorization
// ---------------------------------------------------------------------------

/**
 * Verifies the token and returns the user's access. Unknown and inactive
 * users both yield FORBIDDEN so the response never reveals which one applies.
 */
function requireAccess(params, moduleId) {
  var email = verifyIdToken(params && params.idToken);
  var table = loadUsersTable();
  var access = findUserAccess(table.headers, table.rows, email);
  if (!access) throw accessError('FORBIDDEN');
  if (moduleId && access.modules.indexOf(moduleId) === -1) throw accessError('FORBIDDEN');
  return access;
}
