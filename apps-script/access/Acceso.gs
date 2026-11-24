/**
 * Innovathon Admin - Access & Deliverables web app.
 *
 * Every request must carry a Google ID token (`idToken`). The script verifies it
 * server-side and authorizes against the "Usuarios" sheet before returning data.
 * Spreadsheet and form IDs are read from Script Properties (see README.md).
 */

function doGet(e) {
  var params = (e && e.parameter) || {};
  var callback = params.callback;

  try {
    var action = params.action || '';
    var handler = ACTIONS[action];
    if (!handler) {
      return respond(callback, { ok: false, error: 'UNKNOWN_ACTION', action: action });
    }
    return respond(callback, handler(params));
  } catch (error) {
    return respond(callback, { ok: false, error: 'INTERNAL_ERROR', message: String(error && error.message || error) });
  }
}

/**
 * Action registry. Handlers are added in phase 2:
 * getMyAccess, syncTeams, deliverablesStatus.
 */
var ACTIONS = {};

function respond(callback, value) {
  var json = JSON.stringify(value);
  if (callback && /^[A-Za-z_$][\w$.]*$/.test(callback)) {
    return ContentService.createTextOutput(callback + '(' + json + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}
