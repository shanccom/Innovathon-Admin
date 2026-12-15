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

var TEAM_CODE_HEADER = 'codigo';
var TEAM_NAME_HEADER = 'nombre';
var MEMBER_TEAM_HEADER = 'codigo_equipo';
var MEMBER_NAME_HEADER = 'nombre';
var MEMBER_ROLE_HEADER = 'rol';

function cleanCellText_(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Members from the `Integrantes` sheet (`CODIGO_EQUIPO | NOMBRE | ROL`),
 * grouped by normalized team code. Returns `{}` if the tab does not exist yet.
 */
function readTeamMembersByCode_() {
  var spreadsheet = openSpreadsheetByProperty('ACCESS_SPREADSHEET_ID');
  var sheet = spreadsheet.getSheetByName(getSettings().membersSheetName);
  if (!sheet) return {};

  var values = sheet.getDataRange().getValues();
  if (values.length < 2) return {};

  var headers = values[0];
  var teamIdx = columnIndex(headers, MEMBER_TEAM_HEADER);
  var nameIdx = columnIndex(headers, MEMBER_NAME_HEADER);
  var roleIdx = columnIndex(headers, MEMBER_ROLE_HEADER);
  if (teamIdx === -1 || nameIdx === -1) return {};

  var byCode = {};
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var teamCode = cleanCellText_(cellAt(row, teamIdx));
    if (!teamCode) continue;

    var name = cleanCellText_(cellAt(row, nameIdx));
    if (!name) continue;
    var role = roleIdx !== -1 ? cleanCellText_(cellAt(row, roleIdx)) : '';

    var key = normalizeHeader(teamCode);
    if (!byCode[key]) byCode[key] = [];
    byCode[key].push({ name: name, role: role });
  }
  return byCode;
}

/**
 * Active teams from `Equipos` (`CODIGO | NOMBRE | ACTIVO`) joined with `Integrantes`.
 * Also supports legacy single-column `Equipo` sheets when `CODIGO` header is absent.
 */
function readTeams() {
  var values = openAccessSheet(getSettings().teamsSheetName).getDataRange().getValues();
  if (!values.length) return [];

  var settings = getSettings();
  var headers = values[0];
  var codeIdx = columnIndex(headers, TEAM_CODE_HEADER);
  var nameIdx = columnIndex(headers, TEAM_NAME_HEADER);
  var activeIdx = columnIndex(headers, ACTIVE_HEADER);

  var hasStructuredHeader = codeIdx !== -1;
  var startRow = hasStructuredHeader ? 1 : 0;
  if (!hasStructuredHeader) codeIdx = 0;

  var headerKey = normalizeHeader(settings.teamQuestionTitle);
  var membersByCode = readTeamMembersByCode_();
  var seen = {};
  var teams = [];

  for (var r = startRow; r < values.length; r++) {
    var row = values[r];
    var code = cleanCellText_(cellAt(row, codeIdx));
    if (!code) continue;

    var key = normalizeHeader(code);
    if (!hasStructuredHeader && r === 0 && (key === 'equipo' || key === headerKey || key === TEAM_CODE_HEADER)) continue;

    if (activeIdx !== -1) {
      var activeCell = cellAt(row, activeIdx);
      if (activeCell !== '' && activeCell !== null && activeCell !== undefined && !isTruthyCell(activeCell)) {
        continue;
      }
    }

    if (seen[key]) continue;
    seen[key] = true;

    var name = nameIdx !== -1 ? cleanCellText_(cellAt(row, nameIdx)) : '';
    teams.push({
      code: code,
      name: name,
      members: membersByCode[key] || [],
    });
  }
  return teams;
}

/** Composite option label for Google Forms dropdowns: `Grupo 1 — X` or `Grupo 1`. */
function formatTeamFormLabel(team) {
  if (!team || !team.code) return '';
  if (team.name && normalizeHeader(team.name) !== normalizeHeader(team.code)) {
    return team.code + ' \u2014 ' + team.name;
  }
  return team.code;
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
