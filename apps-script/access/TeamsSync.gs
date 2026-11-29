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
  resetRequestMemo_();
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
