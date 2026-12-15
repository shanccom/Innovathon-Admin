/**
 * Shared configuration: cache keys, error factory, Script Properties and the
 * per-request memo. See README.md for the full list of properties.
 */

// ---------------------------------------------------------------------------
// Cache settings
// ---------------------------------------------------------------------------

var CACHE_KEYS = {
  deliverables: 'deliverables:status',
  tokenPrefix: 'access:token:',
};
var DELIVERABLES_CACHE_SECONDS = 60;
var TOKEN_CACHE_MAX_SECONDS = 300;

// ---------------------------------------------------------------------------
// Errors & config
// ---------------------------------------------------------------------------

/** Error carrying a public error code. Only `code` and `details` reach clients. */
function accessError(code, details) {
  var error = new Error(code);
  error.accessCode = code;
  error.details = details || null;
  return error;
}

// Per-execution memo: Script Properties are fetched in one call and each
// spreadsheet is opened once per request. Reset at every entry point so
// access changes in the sheets still apply on the next request.
var requestMemo_ = { properties: null, spreadsheets: {} };

function resetRequestMemo_() {
  requestMemo_ = { properties: null, spreadsheets: {} };
}

function getProperty_(key) {
  if (!requestMemo_.properties) {
    requestMemo_.properties = PropertiesService.getScriptProperties().getProperties() || {};
  }
  var value = requestMemo_.properties[key];
  return value === null || value === undefined ? '' : String(value).trim();
}

function requireProperty(key) {
  var value = getProperty_(key);
  if (!value) throw accessError('CONFIG_MISSING', { key: key });
  return value;
}

function propertyOrDefault(key, fallback) {
  return getProperty_(key) || fallback;
}

function getSettings() {
  return {
    usersSheetName: propertyOrDefault('USERS_SHEET_NAME', 'Usuarios'),
    teamsSheetName: propertyOrDefault('TEAMS_SHEET_NAME', 'Equipos'),
    membersSheetName: propertyOrDefault('MEMBERS_SHEET_NAME', 'Integrantes'),
    responsesSheetName: propertyOrDefault('RESPONSES_SHEET_NAME', 'Form_Responses'),
    teamQuestionTitle: propertyOrDefault('TEAM_QUESTION_TITLE', 'Equipo'),
  };
}

/**
 * Opens a spreadsheet by the ID stored in `propertyKey`. A wrong ID or missing
 * permission becomes SPREADSHEET_UNAVAILABLE naming the property (not the ID).
 */
function openSpreadsheetByProperty(propertyKey) {
  var id = requireProperty(propertyKey);
  if (requestMemo_.spreadsheets[id]) return requestMemo_.spreadsheets[id];
  try {
    var spreadsheet = SpreadsheetApp.openById(id);
    requestMemo_.spreadsheets[id] = spreadsheet;
    return spreadsheet;
  } catch (error) {
    console.error('SPREADSHEET_UNAVAILABLE', propertyKey, error && error.message ? error.message : error);
    throw accessError('SPREADSHEET_UNAVAILABLE', { key: propertyKey });
  }
}
