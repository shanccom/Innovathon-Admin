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
 * Files: Config (properties, memo, errors), Utils (pure helpers, cache),
 * Auth (token verification), Access (users/teams sheets, authorization),
 * Deliverables (response sheets), WebApp (entry point, actions) and
 * TeamsSync (editor-only form sync). All share one global scope.
 */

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

/** Built lazily: Apps Script loads files in order, so a top-level map could
 * reference handlers from files that are not loaded yet. */
function getActions_() {
  return {
    getMyAccess: getMyAccessAction,
    deliverablesStatus: deliverablesStatusAction,
  };
}

// ---------------------------------------------------------------------------
// Web entry point
// ---------------------------------------------------------------------------

function doGet(e) {
  var params = (e && e.parameter) || {};
  var callback = params.callback;
  resetRequestMemo_();

  try {
    var action = params.action || '';
    var actions = getActions_();
    var handler = Object.prototype.hasOwnProperty.call(actions, action) ? actions[action] : null;
    if (!handler) return respond(callback, { ok: false, error: 'UNKNOWN_ACTION' });
    return respond(callback, handler(params));
  } catch (error) {
    return respond(callback, errorPayload(error));
  }
}

function errorPayload(error) {
  if (error && error.accessCode) {
    var payload = { ok: false, error: error.accessCode };
    // Only property names are exposed, never IDs or values.
    if (error.details && error.details.key) payload.key = error.details.key;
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
