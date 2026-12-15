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
 * Copies the active teams list (`CODIGO — NOMBRE` or `CODIGO`) into the team
 * dropdown of every deliverable form. Never wipes choices when no teams.
 */
function syncTeamsToForms() {
  resetRequestMemo_();
  var settings = getSettings();
  var teams = readTeams();
  var choices = [];
  for (var t = 0; t < teams.length; t++) {
    var label = formatTeamFormLabel(teams[t]);
    if (label) choices.push(label);
  }

  var summary = { teams: choices.length, skipped: false, forms: [] };

  if (!choices.length) {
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
        question.setChoiceValues(choices);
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

/**
 * Installable onEdit handler for the "Datos de Acceso y Equipos" spreadsheet.
 * Clears deliverables cache when `Equipos` or `Integrantes` changes, and
 * syncs the 3 Google Forms automatically whenever `Equipos` is edited.
 */
function onTeamsSheetEdit(e) {
  resetRequestMemo_();
  var settings = getSettings();
  var sheetName = e && e.range && typeof e.range.getSheet === 'function' ? e.range.getSheet().getName() : '';

  if (!sheetName || normalizeHeader(sheetName) === normalizeHeader(settings.teamsSheetName)) {
    syncTeamsToForms();
    return;
  }
  if (normalizeHeader(sheetName) === normalizeHeader(settings.membersSheetName)) {
    cacheRemove(CACHE_KEYS.deliverables);
  }
}

/** Adds an "Innovathon" menu when the script is bound to the spreadsheet. */
function onOpen() {
  if (typeof SpreadsheetApp === 'undefined' || typeof SpreadsheetApp.getUi !== 'function') return;
  try {
    SpreadsheetApp.getUi()
      .createMenu('Innovathon')
      .addItem('Sincronizar formularios ahora', 'syncTeamsToForms')
      .addItem('Activar sincronización automática', 'installSheetEditTrigger')
      .addToUi();
  } catch (error) {
    // Not running in a UI-bound spreadsheet context.
  }
}

/** Installs an installable onEdit trigger on ACCESS_SPREADSHEET_ID (idempotent). */
function installSheetEditTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'onTeamsSheetEdit') return false;
  }
  var spreadsheetId = requireProperty('ACCESS_SPREADSHEET_ID');
  ScriptApp.newTrigger('onTeamsSheetEdit').forSpreadsheet(spreadsheetId).onEdit().create();
  return true;
}

/** Optional: installs an hourly fallback trigger for syncTeamsToForms (idempotent). */
function installSyncTrigger() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'syncTeamsToForms') return false;
  }
  ScriptApp.newTrigger('syncTeamsToForms').timeBased().everyHours(1).create();
  return true;
}
