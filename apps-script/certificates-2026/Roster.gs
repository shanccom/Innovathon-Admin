function rosterValue_(value) {
  return String(value == null ? '' : value).trim().normalize('NFC');
}

function openCertificateRoster_(properties) {
  const spreadsheetId = requiredProperty_(properties, 'SPREADSHEET_ID');
  const tab = requiredProperty_(properties, 'ROSTER_SHEET_NAME');
  let spreadsheet;
  try {
    spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  } catch {
    throw new Error('ROSTER_ACCESS');
  }
  const sheet = spreadsheet.getSheetByName(tab);
  if (!sheet) throw new Error('ROSTER_TAB');
  return sheet;
}

function certificateEntry_(values, columns, row) {
  const get = name => rosterValue_(values[columns[name]]);
  const rawId = values[columns['ID CERTIFICADO']];
  return {
    id: typeof rawId === 'string' ? rosterValue_(rawId).toLowerCase() : '',
    row, name: get('NOMBRE COMPLETO'), role: get('ROL').toLowerCase(), area: get('ÁREA').toLowerCase(),
    marked: values[columns['GENERAR PDF']] === true,
    status: get('ESTADO PDF'), url: get('URL PDF'),
  };
}

function readCertificateRoster_(sheet, requestedIds) {
  const [headers = [], ...rows] = sheet.getDataRange().getValues();
  const columns = {};
  for (const name of ['ID CERTIFICADO', 'NOMBRE COMPLETO', 'ROL', 'ÁREA', 'GENERAR PDF', 'ESTADO PDF', 'URL PDF']) {
    const matches = headers.map(rosterValue_).flatMap((header, index) => header === name ? [index] : []);
    if (matches.length !== 1) throw new Error(`Expected exactly one roster column: ${name}.`);
    columns[name] = matches[0];
  }
  const byId = new Map();
  const selected = [];
  rows.forEach((values, index) => {
    const entry = certificateEntry_(values, columns, index + 2);
    const { id } = entry;
    if (id) {
      if (byId.has(id)) throw new Error(`Duplicate certificate ID at row ${entry.row}: ${id}.`);
      byId.set(id, entry);
    }
    if (entry.marked && (!requestedIds || requestedIds.includes(id))) {
      if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id)) throw new Error(`Missing or invalid certificate ID at row ${entry.row}.`);
      if (!entry.name || namePlaceholders_().some(token => entry.name.includes(token))) {
        throw new Error(`Missing or invalid recipient name at row ${entry.row}.`);
      }
      selected.push(entry);
    }
  });
  return { columns, byId, selected };
}

function certificateLabel_(entry) {
  const awards = new Map([
    ['primer puesto', 'primer_puesto'],
    ['segundo puesto', 'segundo_puesto'],
    ['tercer puesto', 'tercer_puesto'],
  ]);
  if (entry.role === 'ganador') return awards.get(entry.area);
  return [...awards.values()].includes(entry.role) ? undefined : entry.role;
}

function recordCertificate_(sheet, { columns, byId }, entry, url, verifiedHeaders) {
  const current = byId.get(entry.id);
  if (!current) throw new Error('Roster entry no longer exists.');
  const width = Math.max(...Object.values(columns)) + 1;
  const headers = verifiedHeaders || sheet.getRange(1, 1, 1, width).getValues()[0];
  if (Object.entries(columns).some(([name, index]) => rosterValue_(headers[index]) !== name)) {
    throw new Error('Roster columns moved during generation; refresh before retrying.');
  }
  const [values] = sheet.getRange(current.row, 1, 1, width).getValues();
  const live = certificateEntry_(values, columns, current.row);
  if (live.id !== entry.id || !live.marked || live.name !== entry.name ||
      certificateLabel_(live) !== certificateLabel_(entry) || (live.url && live.url !== url)) {
    throw new Error('Roster entry changed during generation; review it before retrying.');
  }
  sheet.getRange(current.row, columns['URL PDF'] + 1).setValue(url);
  sheet.getRange(current.row, columns['ESTADO PDF'] + 1).setValue('Generado');
}
