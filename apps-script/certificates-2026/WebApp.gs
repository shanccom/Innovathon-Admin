// The existing Access deployment verifies the Google ID token and reads Usuarios.
// Never accept an authorization URL, spreadsheet, or template from the caller.
function certificateAccess_(idToken) {
  const accessUrl = 'https://script.google.com/macros/s/AKfycbxDv6rZk3VLpozNT3K5dvcSSdYWMl77xmwrCSUkbwBXZ2xWqBBLVf-o6lXJrNOpii2gXw/exec';
  const response = UrlFetchApp.fetch(`${accessUrl}?action=getMyAccess&idToken=${encodeURIComponent(idToken)}`,
    { muteHttpExceptions: true });
  if (response.getResponseCode() !== 200) return 'UNAVAILABLE';
  const access = JSON.parse(response.getContentText());
  if (access.ok !== true || !Array.isArray(access.modules) ||
      typeof access.email !== 'string' || !access.email.trim()) {
    return access.error === 'INVALID_TOKEN' ? 'INVALID_TOKEN' : 'FORBIDDEN';
  }
  return access.modules.includes('certificados') ? null : 'FORBIDDEN';
}

function certificateWebRequest_(request) {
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
  const properties = PropertiesService.getScriptProperties();
  const spreadsheetId = properties.getProperty('SPREADSHEET_ID');
  const tab = properties.getProperty('ROSTER_SHEET_NAME');
  if (!spreadsheetId || !tab) return { ok: false, error: 'CONFIGURATION' };
  const sheet = SpreadsheetApp.openById(spreadsheetId).getSheetByName(tab);
  if (!sheet) return { ok: false, error: 'CONFIGURATION' };
  if (action === 'list') {
    const { byId } = readCertificateRoster_(sheet);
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
  let result;
  try {
    result = certificateWebRequest_(JSON.parse(e.postData.contents));
  } catch (error) {
    // Do not return exceptions, upstream URLs, or token-bearing request details.
    let code = 'UNAVAILABLE';
    if (error.message === 'Another certificate batch is running.') code = 'BUSY';
    if (error.message === 'SELECTION_CHANGED') code = 'SELECTION_CHANGED';
    if (/^(Conflicting output|Roster and Drive disagree)/.test(error.message)) code = 'CONFLICT';
    if (/^(Missing |Duplicate |Expected |Slide |Unrecognized )/.test(error.message)) code = 'CONFIGURATION';
    result = { ok: false, error: code };
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}
