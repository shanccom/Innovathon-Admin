function accessCacheKey_(idToken) {
  try {
    if (typeof Utilities === 'undefined' || !Utilities.computeDigest || !Utilities.base64EncodeWebSafe) return null;
    const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, idToken);
    return 'CERT2026_ACC_' + Utilities.base64EncodeWebSafe(bytes).slice(0, 44);
  } catch {
    return null;
  }
}

// The existing Access deployment verifies the Google ID token and reads Usuarios.
// Never accept an authorization URL, spreadsheet, or template from the caller.
function certificateAccess_(idToken) {
  const cacheKey = accessCacheKey_(idToken);
  try {
    if (cacheKey && typeof CacheService !== 'undefined' && CacheService.getScriptCache().get(cacheKey) === 'OK') {
      return null;
    }
  } catch {
    // Cache is purely an optimization.
  }
  const accessUrl = 'https://script.google.com/macros/s/AKfycbxDv6rZk3VLpozNT3K5dvcSSdYWMl77xmwrCSUkbwBXZ2xWqBBLVf-o6lXJrNOpii2gXw/exec';
  try {
    const response = UrlFetchApp.fetch(`${accessUrl}?action=getMyAccess&idToken=${encodeURIComponent(idToken)}`,
      { muteHttpExceptions: true });
    if (response.getResponseCode() !== 200) return 'ACCESS_UNAVAILABLE';
    const access = JSON.parse(response.getContentText());
    if (access?.ok === false && ['INVALID_TOKEN', 'FORBIDDEN'].includes(access.error)) return access.error;
    if (access?.ok !== true || !Array.isArray(access.modules) ||
        typeof access.email !== 'string' || !access.email.trim()) return 'ACCESS_UNAVAILABLE';
    if (!access.modules.includes('certificados')) return 'FORBIDDEN';
    try {
      if (cacheKey && typeof CacheService !== 'undefined') CacheService.getScriptCache().put(cacheKey, 'OK', 120);
    } catch {
      // Ignore cache write errors.
    }
    return null;
  } catch {
    return 'ACCESS_UNAVAILABLE';
  }
}

function rosterFailureCode_(error) {
  if (['ROSTER_ACCESS', 'ROSTER_TAB'].includes(error.message)) return error.message;
  if (error.message.startsWith('Missing script property:')) return 'CONFIGURATION';
  return 'ROSTER_INVALID';
}

function certificateWebRequest_(request) {
  if (!request || typeof request !== 'object' || Array.isArray(request)) {
    return { ok: false, error: 'INVALID_REQUEST' };
  }
  const { action, idToken, ids } = request;
  if (typeof idToken !== 'string' || !idToken || idToken.length > 4096) {
    return { ok: false, error: 'INVALID_TOKEN' };
  }
  if (!['list', 'generate'].includes(action) ||
      Object.keys(request).some(key => !['action', 'idToken', 'ids'].includes(key)) ||
      (action === 'list' && ids !== undefined) ||
      (action === 'generate' && (!Array.isArray(ids) || !ids.length || ids.length > 5 ||
        new Set(ids).size !== ids.length ||
        ids.some(id => typeof id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id))))) {
    return { ok: false, error: 'INVALID_REQUEST' };
  }
  const denied = certificateAccess_(idToken);
  if (denied) return { ok: false, error: denied };
  let sheet;
  try {
    sheet = openCertificateRoster_(PropertiesService.getScriptProperties());
  } catch (error) {
    return { ok: false, error: rosterFailureCode_(error) };
  }
  if (action === 'list') {
    let byId;
    try {
      ({ byId } = readCertificateRoster_(sheet));
    } catch (error) {
      return { ok: false, error: rosterFailureCode_(error) };
    }
    const allowed = new Set(certificateRoutes_().flatMap(group => group[2].map(pair => pair[0])));
    const rows = Array.from(byId.values(), entry => {
      const label = certificateLabel_(entry);
      const url = /^https:\/\/drive\.google\.com\//.test(entry.url) ? entry.url : '';
      return {
        id: entry.id, name: entry.name, role: entry.role, area: entry.area,
        label: allowed.has(label) ? label : null, marked: entry.marked,
        generated: entry.status === 'Generado' && Boolean(url), url,
      };
    });
    return { ok: true, data: { rows } };
  }
  const report = { generated: 0, recovered: 0, skipped: 0, errors: [], warnings: [] };
  runCertificateBatch_(report, { sheet, ids });
  return { ok: true, data: {
    generated: report.generated, recovered: report.recovered, skipped: report.skipped,
    failed: report.errors.length, warnings: report.warnings.length,
  } };
}

function doPost(e) {
  let request;
  try {
    request = JSON.parse(e.postData.contents);
  } catch {
    request = null;
  }
  let result;
  try {
    result = certificateWebRequest_(request);
  } catch (error) {
    // Do not return exceptions, upstream URLs, or token-bearing request details.
    let code = 'GENERATION_FAILED';
    let stage = null;
    if (error.message === 'Another certificate batch is running.') code = 'BUSY';
    if (error.message === 'SELECTION_CHANGED') code = 'SELECTION_CHANGED';
    if (error.message === 'ROSTER_INVALID') code = 'ROSTER_INVALID';
    if (/^(Conflicting output|Roster and Drive disagree)/.test(error.message)) code = 'CONFLICT';
    if (/^(Missing |Duplicate |Expected |Slide |Unrecognized )/.test(error.message)) code = 'CONFIGURATION';
    if (code === 'GENERATION_FAILED' && /^[A-Z_]{2,24}$/.test(error.stage || '')) stage = error.stage;
    result = stage ? { ok: false, error: code, stage } : { ok: false, error: code };
    if (!result.ok && error.detail) {
      const action = ['list', 'generate'].includes(request?.action) ? request.action : 'unknown';
      console.warn(`certificates ${action}: ${code}${stage ? ` [${stage}]` : ''} - ${String(error.detail).replace(/https?:\/\/\S+/g, '[url]')}`);
    }
  }
  if (!result.ok && !result.stage) {
    const action = ['list', 'generate'].includes(request?.action) ? request.action : 'unknown';
    console.warn(`certificates ${action}: ${result.error}`);
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

// Run from the standalone editor to authorize scopes and verify the configured roster.
// It does not generate PDFs, make an Access request, or log user data.
function checkStandaloneSetup() {
  let result;
  try {
    const sheet = openCertificateRoster_(PropertiesService.getScriptProperties());
    readCertificateRoster_(sheet);
    result = { ok: true };
  } catch (error) {
    result = { ok: false, error: rosterFailureCode_(error) };
  }
  console.log(`certificates setup: ${result.ok ? 'OK' : result.error}`);
  return result;
}
