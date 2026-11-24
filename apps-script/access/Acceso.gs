/**
 * Innovathon Admin - Access & Deliverables web app.
 *
 * Every request must carry a Google ID token (`idToken`). The script verifies it
 * server-side and authorizes against the "Usuarios" sheet before returning data.
 * Spreadsheet and form IDs are read from Script Properties (see README.md).
 *
 * The ID token travels as a query parameter because JSONP only supports GET.
 * This is an accepted tradeoff: ID tokens are short-lived (~1h) and are only
 * ever sent to this web app over HTTPS.
 *
 * The header/cell rules below mirror src/domain/models/module-access.model.ts
 * and src/domain/models/deliverable.model.ts. Keep them in sync.
 */

// ---------------------------------------------------------------------------
// Constants (mirror the TS domain)
// ---------------------------------------------------------------------------

var APP_MODULES = ['asistencias', 'certificados', 'comunicados', 'entregables'];
var EMAIL_HEADER = 'email';
var ACTIVE_HEADER = 'activo';
var TRUTHY_VALUES = ['true', 'verdadero', '1', 'x', 'si'];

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

var CACHE_KEYS = {
  deliverables: 'deliverables:status',
  tokenPrefix: 'access:token:',
};
var DELIVERABLES_CACHE_SECONDS = 60;
var TOKEN_CACHE_MAX_SECONDS = 300;

var TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo?id_token=';
var VALID_ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];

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

function getProperty_(key) {
  var value = PropertiesService.getScriptProperties().getProperty(key);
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
    responsesSheetName: propertyOrDefault('RESPONSES_SHEET_NAME', 'Form_Responses'),
    teamQuestionTitle: propertyOrDefault('TEAM_QUESTION_TITLE', 'Equipo'),
  };
}

// ---------------------------------------------------------------------------
// Pure helpers (ported from module-access.model.ts)
// ---------------------------------------------------------------------------

/**
 * Lowercases, trims, collapses whitespace and strips accents. Additionally
 * unifies dash variants (en/em dash, minus, etc.) so form titles typed with
 * different dashes still match.
 */
function normalizeHeader(value) {
  return String(value === null || value === undefined ? '' : value)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[‐-―−﹘﹣－]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Strict truthiness for sheet cells: only explicit "yes" values count. */
function isTruthyCell(value) {
  if (value === true) return true;
  if (typeof value === 'number') return value === 1;
  if (typeof value !== 'string') return false;
  return TRUTHY_VALUES.indexOf(normalizeHeader(value)) !== -1;
}

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function columnIndex(headers, name) {
  var target = normalizeHeader(name);
  for (var i = 0; i < headers.length; i++) {
    if (normalizeHeader(headers[i]) === target) return i;
  }
  return -1;
}

function cellAt(row, index) {
  return index >= 0 && index < row.length ? row[index] : undefined;
}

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

/** Splits a file-upload cell (comma-separated Drive URLs) into clean URLs. */
function splitFileCell(value) {
  if (value === null || value === undefined) return [];
  var parts = String(value).split(',');
  var urls = [];
  for (var i = 0; i < parts.length; i++) {
    var url = parts[i].trim();
    if (url) urls.push(url);
  }
  return urls;
}

function toIsoString(value) {
  if (value instanceof Date) return isNaN(value.getTime()) ? '' : value.toISOString();
  if (value === null || value === undefined || value === '') return '';
  var parsed = new Date(value);
  return isNaN(parsed.getTime()) ? String(value) : parsed.toISOString();
}

// ---------------------------------------------------------------------------
// Cache helpers (cache failures never break a request)
// ---------------------------------------------------------------------------

function cacheGetJson(key) {
  try {
    var raw = CacheService.getScriptCache().get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    return null;
  }
}

function cachePutJson(key, value, seconds) {
  try {
    CacheService.getScriptCache().put(key, JSON.stringify(value), seconds);
  } catch (error) {
    // Values over 100KB or transient cache errors: skip caching.
  }
}

function cacheRemove(key) {
  try {
    CacheService.getScriptCache().remove(key);
  } catch (error) {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// Token verification
// ---------------------------------------------------------------------------

function sha256Hex(value) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value, Utilities.Charset.UTF_8);
  var hex = '';
  for (var i = 0; i < bytes.length; i++) {
    var byte = (bytes[i] + 256) % 256;
    hex += (byte < 16 ? '0' : '') + byte.toString(16);
  }
  return hex;
}

/** Verifies a Google ID token and returns the normalized email. Throws INVALID_TOKEN. */
function verifyIdToken(idToken) {
  if (!idToken || typeof idToken !== 'string') throw accessError('INVALID_TOKEN');

  var clientId = requireProperty('GOOGLE_CLIENT_ID');
  var cacheKey = CACHE_KEYS.tokenPrefix + sha256Hex(idToken);
  var cached = cacheGetJson(cacheKey);
  if (cached && cached.email && cached.exp * 1000 > Date.now()) return cached.email;

  var response = UrlFetchApp.fetch(TOKENINFO_URL + encodeURIComponent(idToken), {
    method: 'get',
    muteHttpExceptions: true,
  });
  if (response.getResponseCode() !== 200) throw accessError('INVALID_TOKEN');

  var info;
  try {
    info = JSON.parse(response.getContentText());
  } catch (error) {
    throw accessError('INVALID_TOKEN');
  }

  var exp = Number(info.exp);
  var emailVerified = info.email_verified === true || info.email_verified === 'true';
  var email = normalizeEmail(info.email);
  var valid =
    info.aud === clientId &&
    VALID_ISSUERS.indexOf(info.iss) !== -1 &&
    emailVerified &&
    !!email &&
    isFinite(exp) &&
    exp * 1000 > Date.now();
  if (!valid) throw accessError('INVALID_TOKEN');

  var remaining = Math.floor(exp - Date.now() / 1000);
  var ttl = Math.min(TOKEN_CACHE_MAX_SECONDS, remaining);
  if (ttl > 0) cachePutJson(cacheKey, { email: email, exp: exp }, ttl);
  return email;
}

// ---------------------------------------------------------------------------
// Sheets
// ---------------------------------------------------------------------------

function openAccessSheet(sheetName) {
  var spreadsheet = SpreadsheetApp.openById(requireProperty('ACCESS_SPREADSHEET_ID'));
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

// ---------------------------------------------------------------------------
// Deliverables
// ---------------------------------------------------------------------------

function readDeliverableSubmissions(deliverable, settings, warnings) {
  var spreadsheet = SpreadsheetApp.openById(requireProperty(deliverable.spreadsheetKey));
  var sheet = spreadsheet.getSheetByName(settings.responsesSheetName);
  if (!sheet) {
    warnings.push({ deliverableId: deliverable.id, missingSheet: settings.responsesSheetName });
    return [];
  }

  var values = sheet.getDataRange().getValues();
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

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

function getMyAccessAction(params) {
  var access = requireAccess(params);
  return { ok: true, email: access.email, modules: access.modules };
}

/** Raw data only: the frontend domain computes statuses (single source of truth). */
function deliverablesStatusAction(params) {
  requireAccess(params, 'entregables');
  var cached = cacheGetJson(CACHE_KEYS.deliverables);
  if (cached && cached.ok) return cached;

  var payload = buildDeliverablesPayload();
  cachePutJson(CACHE_KEYS.deliverables, payload, DELIVERABLES_CACHE_SECONDS);
  return payload;
}

var ACTIONS = {
  getMyAccess: getMyAccessAction,
  deliverablesStatus: deliverablesStatusAction,
};

// ---------------------------------------------------------------------------
// Web entry point
// ---------------------------------------------------------------------------

function doGet(e) {
  var params = (e && e.parameter) || {};
  var callback = params.callback;

  try {
    var action = params.action || '';
    var handler = Object.prototype.hasOwnProperty.call(ACTIONS, action) ? ACTIONS[action] : null;
    if (!handler) return respond(callback, { ok: false, error: 'UNKNOWN_ACTION' });
    return respond(callback, handler(params));
  } catch (error) {
    return respond(callback, errorPayload(error));
  }
}

function errorPayload(error) {
  if (error && error.accessCode) {
    var payload = { ok: false, error: error.accessCode };
    if (error.accessCode === 'CONFIG_MISSING' && error.details) payload.key = error.details.key;
    return payload;
  }
  console.error('INTERNAL_ERROR', error && error.stack ? error.stack : error);
  return { ok: false, error: 'INTERNAL_ERROR' };
}

function respond(callback, value) {
  var json = JSON.stringify(value);
  if (callback && /^[A-Za-z_$][\w$.]*$/.test(callback)) {
    return ContentService.createTextOutput(callback + '(' + json + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

// ---------------------------------------------------------------------------
// Editor / trigger functions (not exposed via the web app)
// ---------------------------------------------------------------------------

function findTeamQuestion(form, title) {
  var target = normalizeHeader(title);
  var items = form.getItems();
  for (var i = 0; i < items.length; i++) {
    if (normalizeHeader(items[i].getTitle()) !== target) continue;
    var type = items[i].getType();
    if (type === FormApp.ItemType.LIST) return items[i].asListItem();
    if (type === FormApp.ItemType.MULTIPLE_CHOICE) return items[i].asMultipleChoiceItem();
  }
  return null;
}

/**
 * Copies the teams list into the team dropdown of every deliverable form.
 * Run from the editor or a time trigger. Never wipes choices when no teams.
 */
function syncTeamsToForms() {
  var settings = getSettings();
  var teams = readTeams();
  var summary = { teams: teams.length, skipped: false, forms: [] };

  if (!teams.length) {
    summary.skipped = true;
    summary.reason = 'NO_TEAMS';
    console.log('syncTeamsToForms: ' + JSON.stringify(summary));
    return summary;
  }

  for (var i = 0; i < DELIVERABLES.length; i++) {
    var deliverable = DELIVERABLES[i];
    var result = { deliverableId: deliverable.id, status: 'updated' };
    try {
      var form = FormApp.openById(requireProperty(deliverable.formKey));
      var question = findTeamQuestion(form, settings.teamQuestionTitle);
      if (question) {
        question.setChoiceValues(teams);
      } else {
        result.status = 'question_not_found';
      }
    } catch (error) {
      result.status = 'error';
      result.error = error && error.accessCode ? error.accessCode : String(error && error.message || error);
    }
    summary.forms.push(result);
  }

  cacheRemove(CACHE_KEYS.deliverables);
  console.log('syncTeamsToForms: ' + JSON.stringify(summary));
  return summary;
}

/** Optional: installs an hourly trigger for syncTeamsToForms (idempotent). */
function installSyncTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'syncTeamsToForms') return false;
  }
  ScriptApp.newTrigger('syncTeamsToForms').timeBased().everyHours(1).create();
  return true;
}
