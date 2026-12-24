function rosterValue_(value) {
  return String(value == null ? '' : value).trim().normalize('NFC');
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
    const get = name => rosterValue_(values[columns[name]]);
    const rawId = values[columns['ID CERTIFICADO']];
    const id = typeof rawId === 'string' ? rosterValue_(rawId).toLowerCase() : '';
    const entry = {
      id, row: index + 2, name: get('NOMBRE COMPLETO'),
      role: get('ROL').toLowerCase(), area: get('ÁREA').toLowerCase(),
      marked: values[columns['GENERAR PDF']] === true,
      status: get('ESTADO PDF'), url: get('URL PDF'),
    };
    if (id) {
      if (byId.has(id)) throw new Error(`Duplicate certificate ID at row ${entry.row}: ${id}.`);
      byId.set(id, entry);
    }
    if (entry.marked && (!requestedIds || requestedIds.includes(id))) {
      if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id)) throw new Error(`Missing or invalid certificate ID at row ${entry.row}.`);
      if (!entry.name || entry.name.includes('{{NOMBRE}}')) throw new Error(`Missing or invalid recipient name at row ${entry.row}.`);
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

function recordCertificate_(sheet, entry, url) {
  const { columns, byId } = readCertificateRoster_(sheet, [entry.id]);
  const current = byId.get(entry.id);
  if (!current || !current.marked || current.name !== entry.name ||
      certificateLabel_(current) !== certificateLabel_(entry) || (current.url && current.url !== url)) {
    throw new Error('Roster entry changed during generation; review it before retrying.');
  }
  sheet.getRange(current.row, columns['URL PDF'] + 1).setValue(url);
  sheet.getRange(current.row, columns['ESTADO PDF'] + 1).setValue('Generado');
  SpreadsheetApp.flush();
}
