function testAuth() {
  // Esta función fuerza a Google a solicitar los permisos completos de Drive y Slides
  var file = DriveApp.createFile('__perm_test__.txt', 'test');
  var copy = file.makeCopy('__perm_copy__.txt');
  file.setTrashed(true);
  copy.setTrashed(true);

  // Solicitar permisos de Google Slides
  var pres = SlidesApp.create('__perm_slides_test__');
  DriveApp.getFileById(pres.getId()).setTrashed(true);
}

function doGet(e) {
  var callback = e && e.parameter && e.parameter.callback;
  var action = e && e.parameter && e.parameter.action;
  var population = (e && e.parameter && e.parameter.population) || 'organizers';

  try {
    var properties = PropertiesService.getScriptProperties();

    if (action === 'generateCertificates') {
      return handleGenerateCertificates(e, properties, callback);
    }

    if (action === 'updateTemplateType') {
      return handleUpdateTemplateType(e, properties, callback);
    }

    if (action === 'updateSendCertificate') {
      return handleUpdateSendCertificate(e, properties, callback, population);
    }

    if (action === 'updateBulkSendCertificate') {
      return handleBulkUpdateSendCertificate(e, properties, callback, population);
    }

    if (action === 'regenerateCertificate') {
      return handleRegenerateCertificate(e, properties, callback, population);
    }

    // Default read action
    if (population === 'participants') {
      return handleReadParticipants(properties, callback);
    }

    return handleReadOrganizers(properties, callback);
  } catch (error) {
    return respond(callback, { success: false, error: error.message });
  }
}

function handleReadOrganizers(properties, callback) {
  var spreadsheetId = properties.getProperty('ORGANIZERS_SPREADSHEET_ID');
  var sheetName = properties.getProperty('ORGANIZERS_SHEET_NAME');
  if (!spreadsheetId || !sheetName) {
    throw new Error('Faltan las propiedades de configuración de la hoja de organizadores.');
  }

  var sheet = SpreadsheetApp.openById(spreadsheetId).getSheetByName(sheetName);
  if (!sheet) throw new Error('No se encontró la pestaña de organizadores configurada.');

  var lastCol = sheet.getLastColumn();
  if (lastCol < 1) return respond(callback, { success: true, organizers: [] });

  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h).trim().normalize('NFC').replace(/\s+/g, ' ');
  });

  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return respond(callback, { success: true, organizers: [] });

  function findHeaderIndex(candidates) {
    for (var i = 0; i < candidates.length; i++) {
      var candidate = candidates[i].toLowerCase();
      for (var h = 0; h < headers.length; h++) {
        var headerClean = headers[h].toLowerCase();
        if (headerClean === candidate || headerClean.indexOf(candidate) !== -1) {
          return h;
        }
      }
    }
    return -1;
  }

  var identifierIdx = findHeaderIndex(['identificador', 'código', 'codigo', 'id', 'ticket', 'dni', 'documento']);
  var dniIdx = findHeaderIndex(['dni', 'documento']);
  var firstNameIdx = findHeaderIndex(['nombres completos', 'nombres y apellidos', 'nombre completo', 'nombres', 'nombre']);
  var lastNameIdx = findHeaderIndex(['apellidos completos', 'apellidos', 'apellido']);
  var roleIdx = findHeaderIndex(['rol que desempeñas', 'rol', 'cargo', 'puesto', 'función', 'funcion']);
  var areaIdx = findHeaderIndex(['area de interes', 'área de interés', 'area', 'área', 'comité', 'comite', 'equipo']);
  var sendCertIdx = findHeaderIndex(['enviar certificado', 'certificado', 'enviar']);
  var genStatusIdx = findHeaderIndex(['estado generacion', 'estado generación', 'estado']);
  var drivePdfIdx = findHeaderIndex(['url drive pdf', 'url pdf', 'enlace pdf', 'drive pdf', 'pdf']);
  var templateIdx = headers.indexOf('TIPO DE PLANTILLA');

  if (firstNameIdx < 0) {
    throw new Error('Falta una columna requerida para la vista de certificados. Cabeceras encontradas: [' + headers.join(', ') + ']');
  }

  function readColumn(index) {
    return index < 0 ? Array(lastRow - 1).fill('') : sheet.getRange(2, index + 1, lastRow - 1, 1).getValues().map(function (cell) { return cell[0]; });
  }

  var idCol = readColumn(identifierIdx);
  var dniCol = readColumn(dniIdx);
  var firstCol = readColumn(firstNameIdx);
  var lastColData = readColumn(lastNameIdx);
  var roleCol = readColumn(roleIdx);
  var areaCol = readColumn(areaIdx);
  var sendCertCol = readColumn(sendCertIdx);
  var genStatusCol = readColumn(genStatusIdx);
  var drivePdfCol = readColumn(drivePdfIdx);
  var templateCol = readColumn(templateIdx);

  var organizers = [];
  for (var i = 0; i < lastRow - 1; i++) {
    var rawId = String(idCol[i] || '').trim();
    var rawDni = String(dniCol[i] || '').trim();
    var identifier = rawId || rawDni || ('ORG-' + (i + 1));

    var fName = String(firstCol[i] || '').trim();
    var lName = String(lastColData[i] || '').trim();
    var fullName = lName ? (fName + ' ' + lName).trim() : fName;
    if (!fullName && !identifier) continue;

    var role = String(roleCol[i] || '').trim();
    var area = String(areaCol[i] || '').trim();
    var sendCertVal = sendCertCol[i];
    var sendCert = sendCertVal === true || String(sendCertVal).toLowerCase() === 'true';

    organizers.push({
      identifier: identifier,
      dni: rawDni,
      fullName: fullName,
      role: role,
      templateType: normalizeTemplateType(templateCol[i]),
      area: area,
      sendCertificate: sendCert,
      generationStatus: String(genStatusCol[i] || '').trim(),
      drivePdfUrl: String(drivePdfCol[i] || '').trim()
    });
  }

  return respond(callback, { success: true, organizers: organizers });
}

function normalizeTemplateType(value) {
  var key = String(value || '').trim().toLowerCase();
  if (key === 'organizador' || key === 'organizer') return 'organizer';
  if (key === 'voluntario' || key === 'volunteer') return 'volunteer';
  return '';
}

function handleUpdateTemplateType(e, properties, callback) {
  var value = normalizeTemplateType(e.parameter.value);
  if (!value) throw new Error('Selecciona Organizador o Voluntario como tipo de emisión.');
  var sheet = SpreadsheetApp.openById(properties.getProperty('ORGANIZERS_SPREADSHEET_ID')).getSheetByName(properties.getProperty('ORGANIZERS_SHEET_NAME'));
  if (!sheet) throw new Error('No se encontró la pestaña configurada.');
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
  var idIdx = headers.indexOf('IDENTIFICADOR');
  if (idIdx < 0) idIdx = headers.indexOf('DNI');
  if (idIdx < 0) idIdx = headers.indexOf('Código');
  if (idIdx < 0) idIdx = headers.indexOf('Codigo');
  if (idIdx < 0) idIdx = headers.indexOf('ID');
  if (idIdx < 0) throw new Error('No se encontró la columna de identificador.');
  var targetRow = -1;
  for (var r = 2; r <= sheet.getLastRow(); r++) {
    if (String(sheet.getRange(r, idIdx + 1).getValue()).trim() === String(e.parameter.identifier).trim()) { targetRow = r; break; }
  }
  if (targetRow < 0) throw new Error('No se encontró el registro con identificador: ' + e.parameter.identifier);
  var templateIdx = headers.indexOf('TIPO DE PLANTILLA');
  if (templateIdx < 0) {
    templateIdx = headers.length;
    sheet.getRange(1, templateIdx + 1).setValue('TIPO DE PLANTILLA');
  }
  sheet.getRange(targetRow, templateIdx + 1).setValue(value === 'organizer' ? 'Organizador' : 'Voluntario');
  return respond(callback, { success: true });
}

function handleReadParticipants(properties, callback) {
  var spreadsheetId = properties.getProperty('PARTICIPANTS_SPREADSHEET_ID');
  var sheetName = properties.getProperty('PARTICIPANTS_SHEET_NAME');
  if (!spreadsheetId || !sheetName) {
    return respond(callback, { success: true, participants: [] });
  }

  var sheet = SpreadsheetApp.openById(spreadsheetId).getSheetByName(sheetName);
  if (!sheet) {
    return respond(callback, { success: true, participants: [] });
  }

  var lastCol = sheet.getLastColumn();
  if (lastCol < 1) return respond(callback, { success: true, participants: [] });

  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h).trim().normalize('NFC').replace(/\s+/g, ' ');
  });

  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return respond(callback, { success: true, participants: [] });

  function findHeaderIndex(candidates) {
    for (var i = 0; i < candidates.length; i++) {
      var candidate = candidates[i].toLowerCase();
      for (var h = 0; h < headers.length; h++) {
        var headerClean = headers[h].toLowerCase();
        if (headerClean === candidate || headerClean.indexOf(candidate) !== -1) {
          return h;
        }
      }
    }
    return -1;
  }

  var codigoIdx = findHeaderIndex(['código', 'codigo']);
  var dniIdx = findHeaderIndex(['dni', 'documento']);
  var nameIdx = findHeaderIndex(['nombres y apellidos', 'nombre completo', 'nombres', 'nombre']);
  var roleIdx = findHeaderIndex(['rol', 'reto', 'eje']);
  var teamIdx = findHeaderIndex(['equipo', 'nombre del equipo', 'institución de procedencia', 'institucion']);
  var emailIdx = findHeaderIndex(['correo personal', 'correo', 'email']);
  var sendCertIdx = headers.indexOf('ENVIAR CERTIFICADO');
  var genStatusIdx = headers.indexOf('ESTADO GENERACION');
  var drivePdfIdx = headers.indexOf('URL DRIVE PDF');

  function readColumn(index) {
    return index < 0 ? Array(lastRow - 1).fill('') : sheet.getRange(2, index + 1, lastRow - 1, 1).getValues().map(function (cell) { return cell[0]; });
  }

  var codigoCol = readColumn(codigoIdx);
  var dniCol = readColumn(dniIdx);
  var nameCol = readColumn(nameIdx);
  var roleCol = readColumn(roleIdx);
  var teamCol = readColumn(teamIdx);
  var emailCol = readColumn(emailIdx);
  var sendCertCol = readColumn(sendCertIdx);
  var genStatusCol = readColumn(genStatusIdx);
  var drivePdfCol = readColumn(drivePdfIdx);

  var participants = [];
  for (var i = 0; i < lastRow - 1; i++) {
    var rawCodigo = String(codigoCol[i] || '').trim();
    var rawDni = String(dniCol[i] || '').trim();
    var identifier = rawCodigo || rawDni;
    if (!identifier) continue;

    var fullName = String(nameCol[i] || '').trim();
    var role = String(roleCol[i] || '').trim();
    var team = String(teamCol[i] || '').trim() || 'Sin equipo';
    var email = String(emailCol[i] || '').trim();
    var sendCertVal = sendCertCol[i];
    var sendCert = sendCertVal === true || String(sendCertVal).toLowerCase() === 'true';

    participants.push({
      identifier: identifier,
      dni: rawDni,
      fullName: fullName,
      role: role,
      team: team,
      email: email,
      sendCertificate: sendCert,
      generationStatus: String(genStatusCol[i] || '').trim(),
      drivePdfUrl: String(drivePdfCol[i] || '').trim()
    });
  }

  return respond(callback, { success: true, participants: participants });
}

function handleUpdateSendCertificate(e, properties, callback, population) {
  var identifier = e && e.parameter && e.parameter.identifier;
  var value = e && e.parameter && e.parameter.value;

  var isParticipants = population === 'participants';
  var propPrefix = isParticipants ? 'PARTICIPANTS_' : 'ORGANIZERS_';
  var spreadsheetId = properties.getProperty(propPrefix + 'SPREADSHEET_ID');
  var sheetName = properties.getProperty(propPrefix + 'SHEET_NAME');

  if (!spreadsheetId || !sheetName) {
    throw new Error('Faltan las propiedades de configuración de la hoja para ' + population + '.');
  }

  var sheet = SpreadsheetApp.openById(spreadsheetId).getSheetByName(sheetName);
  if (!sheet) throw new Error('No se encontró la pestaña configurada.');

  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(function (h) {
    return String(h).trim().normalize('NFC').replace(/\s+/g, ' ');
  });

  var sendCertColIndex = headers.indexOf('ENVIAR CERTIFICADO');
  if (sendCertColIndex < 0) {
    return respond(callback, { success: false, error: 'No se encontró la columna ENVIAR CERTIFICADO.' });
  }

  var statusColIndex = headers.indexOf('ESTADO GENERACION');

  var identifierColIndex = -1;
  if (isParticipants) {
    identifierColIndex = headers.indexOf('Código');
    if (identifierColIndex < 0) identifierColIndex = headers.indexOf('Codigo');
    if (identifierColIndex < 0) identifierColIndex = headers.indexOf('DNI');
    if (identifierColIndex < 0) identifierColIndex = headers.indexOf('IDENTIFICADOR');
    if (identifierColIndex < 0) identifierColIndex = headers.indexOf('ID');
  } else {
    identifierColIndex = headers.indexOf('IDENTIFICADOR');
    if (identifierColIndex < 0) identifierColIndex = headers.indexOf('DNI');
    if (identifierColIndex < 0) identifierColIndex = headers.indexOf('Código');
    if (identifierColIndex < 0) identifierColIndex = headers.indexOf('Codigo');
    if (identifierColIndex < 0) identifierColIndex = headers.indexOf('ID');
  }

  if (identifierColIndex < 0) {
    return respond(callback, { success: false, error: 'No se encontró la columna de identificador.' });
  }

  var lastRow = sheet.getLastRow();
  var targetRow = -1;
  for (var i = 2; i <= lastRow; i++) {
    var cellVal = String(sheet.getRange(i, identifierColIndex + 1).getValue()).trim();
    if (cellVal === String(identifier).trim()) {
      targetRow = i;
      break;
    }
  }

  if (targetRow < 0) {
    return respond(callback, { success: false, error: 'No se encontró el registro con identificador: ' + identifier });
  }

  var boolValue = value === 'true' || value === true;
  var currentStatus = statusColIndex >= 0 ? String(sheet.getRange(targetRow, statusColIndex + 1).getValue() || '').trim() : '';

  sheet.getRange(targetRow, sendCertColIndex + 1).setValue(boolValue);

  if (statusColIndex >= 0) {
    if (boolValue) {
      if (currentStatus !== 'Generado') {
        sheet.getRange(targetRow, statusColIndex + 1).setValue('Pendiente');
      }
    } else {
      if (currentStatus !== 'Generado') {
        sheet.getRange(targetRow, statusColIndex + 1).setValue('');
      }
    }
  }

  return respond(callback, { success: true });
}

function handleBulkUpdateSendCertificate(e, properties, callback, population) {
  var rawIdentifiers = e && e.parameter && e.parameter.identifiers;
  var value = e && e.parameter && e.parameter.value;
  var boolValue = value === 'true' || value === true;

  var identifiers = [];
  if (rawIdentifiers) {
    try {
      identifiers = JSON.parse(rawIdentifiers);
    } catch (err) {
      identifiers = String(rawIdentifiers).split(',').map(function (id) { return id.trim(); }).filter(Boolean);
    }
  }

  if (!Array.isArray(identifiers) || identifiers.length === 0) {
    return respond(callback, { success: false, error: 'No se especificaron identificadores para la actualización masiva.' });
  }

  var isParticipants = population === 'participants';
  var propPrefix = isParticipants ? 'PARTICIPANTS_' : 'ORGANIZERS_';
  var spreadsheetId = properties.getProperty(propPrefix + 'SPREADSHEET_ID');
  var sheetName = properties.getProperty(propPrefix + 'SHEET_NAME');

  if (!spreadsheetId || !sheetName) {
    throw new Error('Faltan las propiedades de configuración de la hoja para ' + population + '.');
  }

  var sheet = SpreadsheetApp.openById(spreadsheetId).getSheetByName(sheetName);
  if (!sheet) throw new Error('No se encontró la pestaña configurada.');

  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(function (h) {
    return String(h).trim().normalize('NFC').replace(/\s+/g, ' ');
  });

  var sendCertColIndex = headers.indexOf('ENVIAR CERTIFICADO');
  if (sendCertColIndex < 0) {
    return respond(callback, { success: false, error: 'No se encontró la columna ENVIAR CERTIFICADO.' });
  }

  var statusColIndex = headers.indexOf('ESTADO GENERACION');

  var identifierColIndex = -1;
  if (isParticipants) {
    identifierColIndex = headers.indexOf('Código');
    if (identifierColIndex < 0) identifierColIndex = headers.indexOf('Codigo');
    if (identifierColIndex < 0) identifierColIndex = headers.indexOf('DNI');
    if (identifierColIndex < 0) identifierColIndex = headers.indexOf('IDENTIFICADOR');
    if (identifierColIndex < 0) identifierColIndex = headers.indexOf('ID');
  } else {
    identifierColIndex = headers.indexOf('IDENTIFICADOR');
    if (identifierColIndex < 0) identifierColIndex = headers.indexOf('DNI');
    if (identifierColIndex < 0) identifierColIndex = headers.indexOf('Código');
    if (identifierColIndex < 0) identifierColIndex = headers.indexOf('Codigo');
    if (identifierColIndex < 0) identifierColIndex = headers.indexOf('ID');
  }

  if (identifierColIndex < 0) {
    return respond(callback, { success: false, error: 'No se encontró la columna de identificador.' });
  }

  var idSet = {};
  identifiers.forEach(function (id) {
    idSet[String(id).trim()] = true;
  });

  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return respond(callback, { success: true, updatedCount: 0 });
  }

  var numRows = lastRow - 1;
  var idValues = sheet.getRange(2, identifierColIndex + 1, numRows, 1).getValues();
  var sendCertRange = sheet.getRange(2, sendCertColIndex + 1, numRows, 1);
  var sendCertValues = sendCertRange.getValues();

  var statusRange = statusColIndex >= 0 ? sheet.getRange(2, statusColIndex + 1, numRows, 1) : null;
  var statusValues = statusRange ? statusRange.getValues() : null;

  var updatedCount = 0;
  var modifiedSend = false;
  var modifiedStatus = false;

  for (var i = 0; i < numRows; i++) {
    var idVal = String(idValues[i][0]).trim();
    if (!idSet[idVal]) continue;

    var currentStatus = statusValues ? String(statusValues[i][0] || '').trim() : '';

    if (boolValue) {
      if (sendCertValues[i][0] !== true) {
        sendCertValues[i][0] = true;
        modifiedSend = true;
      }
      if (statusValues && currentStatus !== 'Generado' && currentStatus !== 'Pendiente') {
        statusValues[i][0] = 'Pendiente';
        modifiedStatus = true;
      }
      updatedCount++;
    } else {
      // If unmarking, protect already 'Generado' records
      if (currentStatus === 'Generado') {
        continue;
      }
      if (sendCertValues[i][0] !== false) {
        sendCertValues[i][0] = false;
        modifiedSend = true;
      }
      if (statusValues && currentStatus !== '') {
        statusValues[i][0] = '';
        modifiedStatus = true;
      }
      updatedCount++;
    }
  }

  if (modifiedSend) {
    sendCertRange.setValues(sendCertValues);
  }
  if (modifiedStatus && statusRange) {
    statusRange.setValues(statusValues);
  }

  return respond(callback, { success: true, updatedCount: updatedCount });
}

function handleRegenerateCertificate(e, properties, callback, population) {
  var identifier = e && e.parameter && e.parameter.identifier;
  if (!identifier) {
    return respond(callback, { success: false, error: 'No se especificó un identificador para regenerar el certificado.' });
  }

  var isParticipants = population === 'participants';
  var propPrefix = isParticipants ? 'PARTICIPANTS_' : 'ORGANIZERS_';
  var spreadsheetId = properties.getProperty(propPrefix + 'SPREADSHEET_ID');
  var sheetName = properties.getProperty(propPrefix + 'SHEET_NAME');

  if (!spreadsheetId || !sheetName) {
    throw new Error('Faltan las propiedades de configuración de la hoja para ' + population + '.');
  }

  var sheet = SpreadsheetApp.openById(spreadsheetId).getSheetByName(sheetName);
  if (!sheet) throw new Error('No se encontró la pestaña configurada.');

  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(function (h) {
    return String(h).trim().normalize('NFC').replace(/\s+/g, ' ');
  });

  var sendCertColIndex = headers.indexOf('ENVIAR CERTIFICADO');
  var statusColIndex = headers.indexOf('ESTADO GENERACION');
  var urlColIndex = headers.indexOf('URL DRIVE PDF');

  var identifierColIndex = -1;
  if (isParticipants) {
    identifierColIndex = headers.indexOf('Código');
    if (identifierColIndex < 0) identifierColIndex = headers.indexOf('Codigo');
    if (identifierColIndex < 0) identifierColIndex = headers.indexOf('DNI');
    if (identifierColIndex < 0) identifierColIndex = headers.indexOf('IDENTIFICADOR');
    if (identifierColIndex < 0) identifierColIndex = headers.indexOf('ID');
  } else {
    identifierColIndex = headers.indexOf('IDENTIFICADOR');
    if (identifierColIndex < 0) identifierColIndex = headers.indexOf('DNI');
    if (identifierColIndex < 0) identifierColIndex = headers.indexOf('Código');
    if (identifierColIndex < 0) identifierColIndex = headers.indexOf('Codigo');
    if (identifierColIndex < 0) identifierColIndex = headers.indexOf('ID');
  }

  if (identifierColIndex < 0) {
    return respond(callback, { success: false, error: 'No se encontró la columna de identificador.' });
  }

  var lastRow = sheet.getLastRow();
  var targetRow = -1;
  for (var i = 2; i <= lastRow; i++) {
    var cellVal = String(sheet.getRange(i, identifierColIndex + 1).getValue()).trim();
    if (cellVal === String(identifier).trim()) {
      targetRow = i;
      break;
    }
  }

  if (targetRow < 0) {
    return respond(callback, { success: false, error: 'No se encontró el registro con identificador: ' + identifier });
  }

  if (sendCertColIndex >= 0) {
    sheet.getRange(targetRow, sendCertColIndex + 1).setValue(true);
  }
  if (statusColIndex >= 0) {
    sheet.getRange(targetRow, statusColIndex + 1).setValue('Pendiente');
  }
  if (urlColIndex >= 0) {
    sheet.getRange(targetRow, urlColIndex + 1).setValue('');
  }

  return respond(callback, { success: true, identifier: identifier, generationStatus: 'Pendiente' });
}

function handleGenerateCertificates(e, properties, callback) {
  var population = (e && e.parameter && e.parameter.population) || 'organizers';
  var isParticipants = population === 'participants';

  var driveFolderId = properties.getProperty('DRIVE_FOLDER_ID');
  var templateId = properties.getProperty('TEMPLATE_CERTIFICATES_ID') || (isParticipants
    ? properties.getProperty('TEMPLATE_PARTICIPANTS_ID')
    : properties.getProperty('TEMPLATE_ORGANIZERS_ID'));

  if (!driveFolderId) {
    throw new Error('Falta la propiedad DRIVE_FOLDER_ID en Script Properties.');
  }
  if (!templateId) {
    throw new Error('Falta la plantilla de Slides configurada para ' + population + '.');
  }

  var propPrefix = isParticipants ? 'PARTICIPANTS_' : 'ORGANIZERS_';
  var spreadsheetId = properties.getProperty(propPrefix + 'SPREADSHEET_ID');
  var sheetName = properties.getProperty(propPrefix + 'SHEET_NAME');

  var sheet = SpreadsheetApp.openById(spreadsheetId).getSheetByName(sheetName);
  if (!sheet) throw new Error('No se encontró la pestaña configurada.');

  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) {
    return String(h).trim().normalize('NFC').replace(/\s+/g, ' ');
  });

  var sendCertColIdx = headers.indexOf('ENVIAR CERTIFICADO');
  var statusColIdx = headers.indexOf('ESTADO GENERACION');
  var urlColIdx = headers.indexOf('URL DRIVE PDF');

  var targetFolder = DriveApp.getFolderById(driveFolderId);
  var templateFile = DriveApp.getFileById(templateId);

  // Buscar automáticamente la subcarpeta correspondiente ('Organizadores' o 'Participantes')
  var destFolder = targetFolder;
  if (typeof targetFolder.getFolders === 'function') {
    var subfolderKey = isParticipants ? 'participante' : 'organizador';
    var allSubfolders = targetFolder.getFolders();
    while (allSubfolders.hasNext()) {
      var folder = allSubfolders.next();
      if (folder.getName().toLowerCase().indexOf(subfolderKey) >= 0) {
        destFolder = folder;
        break;
      }
    }
  }

  var generatedCount = 0;
  var results = [];

  // Parse items if passed in parameters, else read rows where ENVIAR CERTIFICADO is true
  var itemsJson = e && e.parameter && e.parameter.items;
  var itemsToProcess = [];
  if (itemsJson) {
    try {
      itemsToProcess = JSON.parse(itemsJson);
    } catch (parseErr) {
      itemsToProcess = [];
    }
  }

  var identifierColIdx = isParticipants ? headers.indexOf('Código') : headers.indexOf('IDENTIFICADOR');
  if (identifierColIdx < 0) identifierColIdx = headers.indexOf('DNI');
  if (identifierColIdx < 0) identifierColIdx = headers.indexOf('Codigo');
  if (identifierColIdx < 0) identifierColIdx = headers.indexOf('Código');
  if (identifierColIdx < 0) identifierColIdx = headers.indexOf('ID');

  var nameColIdx = isParticipants ? headers.indexOf('Nombres y apellidos') : headers.indexOf('NOMBRES COMPLETOS');
  if (nameColIdx < 0) nameColIdx = headers.indexOf('Nombres y apellidos');
  if (nameColIdx < 0) nameColIdx = headers.indexOf('Nombre completo');
  if (nameColIdx < 0) nameColIdx = headers.indexOf('Nombres');
  if (nameColIdx < 0) nameColIdx = headers.indexOf('Nombre');

  var roleColIdx = isParticipants ? headers.indexOf('Rol') : headers.indexOf('ROL QUE DESEMPEÑAS');
  if (roleColIdx < 0) roleColIdx = headers.indexOf('ROL');
  if (roleColIdx < 0) roleColIdx = headers.indexOf('Rol');
  if (roleColIdx < 0) roleColIdx = headers.indexOf('Cargo');

  var areaColIdx = isParticipants ? headers.indexOf('Equipo') : headers.indexOf('AREA DE INTERES');
  if (areaColIdx < 0) areaColIdx = headers.indexOf('Área');
  if (areaColIdx < 0) areaColIdx = headers.indexOf('Area');
  if (areaColIdx < 0) areaColIdx = headers.indexOf('Equipo');

  var allRowsData = null;
  try {
    allRowsData = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  } catch (err) {}

  var templateColIdx = headers.indexOf('TIPO DE PLANTILLA');
  var sourceSlides = SlidesApp.openById(templateId).getSlides();
  var jobs = [];

  for (var r = 2; r <= lastRow; r++) {
    var rowData = allRowsData && allRowsData[r - 2] ? allRowsData[r - 2] : null;

    var sendVal = rowData && sendCertColIdx >= 0
      ? rowData[sendCertColIdx]
      : (sendCertColIdx >= 0 ? sheet.getRange(r, sendCertColIdx + 1).getValue() : false);
    var isMarked = sendVal === true || String(sendVal).toLowerCase() === 'true';

    var idVal = rowData && identifierColIdx >= 0
      ? String(rowData[identifierColIdx] || '').trim()
      : (identifierColIdx >= 0 ? String(sheet.getRange(r, identifierColIdx + 1).getValue()).trim() : '');
    if (!idVal) continue;

    // Filter by itemsToProcess if supplied
    var matchedItem = null;
    var matchedItems = [];
    if (itemsToProcess.length > 0) {
      for (var k = 0; k < itemsToProcess.length; k++) {
        if (String(itemsToProcess[k].identifier).trim() === idVal) {
          if (!matchedItem) matchedItem = itemsToProcess[k];
          matchedItems.push(itemsToProcess[k]);
        }
      }
      if (!matchedItem) continue;
    } else if (!isMarked) {
      continue;
    }

    var fullName = matchedItem && matchedItem.fullName
      ? matchedItem.fullName
      : (rowData && nameColIdx >= 0 ? String(rowData[nameColIdx] || '').trim() : (nameColIdx >= 0 ? String(sheet.getRange(r, nameColIdx + 1).getValue()).trim() : ''));
    var role = roleColIdx >= 0 ? String(sheet.getRange(r, roleColIdx + 1).getValue() || '').trim() : '';
    var area = matchedItem && (matchedItem.area || matchedItem.team)
      ? (matchedItem.area || matchedItem.team)
      : (rowData && areaColIdx >= 0 ? String(rowData[areaColIdx] || '').trim() : (areaColIdx >= 0 ? String(sheet.getRange(r, areaColIdx + 1).getValue()).trim() : ''));
    var currentStatus = statusColIdx >= 0 ? String(sheet.getRange(r, statusColIdx + 1).getValue() || '').trim().toLowerCase() : '';
    var templateType = isParticipants ? 'participant' : role.toLowerCase() === 'director de área' ? 'area_director' : normalizeTemplateType(templateColIdx >= 0 ? sheet.getRange(r, templateColIdx + 1).getValue() : '');
    for (var m = 0; m < matchedItems.length; m++) {
      if (!Object.prototype.hasOwnProperty.call(matchedItems[m], 'templateType')) continue;
      var requestedTemplate = matchedItems[m].templateType;
      if (['organizer', 'volunteer', 'area_director', 'participant'].indexOf(requestedTemplate) < 0) {
        throw new Error('El tipo de plantilla solicitado para ' + idVal + ' no es válido.');
      }
      if (requestedTemplate !== templateType) {
        throw new Error('El tipo de plantilla solicitado para ' + idVal + ' no coincide con el tipo guardado o asignado (' + templateType + '). Actualiza la vista antes de generar.');
      }
    }
    if (currentStatus === 'generado' || currentStatus === 'emitido') continue;
    if (!templateType) throw new Error('Selecciona el tipo de emisión para ' + idVal + ' antes de generar.');
    selectSlideForRecipient(sourceSlides, templateType);
    jobs.push({ row: r, identifier: idVal, fullName: fullName, role: role, area: area, templateType: templateType });
  }

  // Validate the whole batch before writing headers, copying slides or exporting PDFs.
  if (jobs.length && statusColIdx < 0) {
    lastCol++;
    sheet.getRange(1, lastCol).setValue('ESTADO GENERACION');
    statusColIdx = lastCol - 1;
  }
  if (jobs.length && urlColIdx < 0) {
    lastCol++;
    sheet.getRange(1, lastCol).setValue('URL DRIVE PDF');
    urlColIdx = lastCol - 1;
  }

  // Cache group folder lookups to avoid repeated Drive API calls per person
  var groupFolderCache = {};

  for (var j = 0; j < jobs.length; j++) {
    var job = jobs[j];
    r = job.row;
    idVal = job.identifier;
    fullName = job.fullName;
    role = job.role;
    area = job.area;

    // Crear copia de trabajo temporal del slide
    var copyFile = templateFile.makeCopy('__temp_slide__' + idVal);
    var slideDoc = SlidesApp.openById(copyFile.getId());
    var slides = slideDoc.getSlides();

    // Select the appropriate slide and remove the others
    var targetSlide = selectSlideForRecipient(slides, job.templateType);
    if (targetSlide && slides.length > 1) {
      for (var s = slides.length - 1; s >= 0; s--) {
        if (slides[s] !== targetSlide) {
          if (typeof slides[s].remove === 'function') {
            slides[s].remove();
          }
        }
      }
    }

    var activeSlide = targetSlide;
    if (activeSlide) {
      // Reemplazo tolerante de nombre completo
      activeSlide.replaceAllText('{{NOMBRE_COMPLETO}}', fullName);
      activeSlide.replaceAllText('{{NOMBRECOMPLETO}}', fullName);
      activeSlide.replaceAllText('{{NOMBRES_COMPLETOS}}', fullName);
      activeSlide.replaceAllText('{{NOMBRE}}', fullName);

      // Reemplazo de rol
      activeSlide.replaceAllText('{{ROL}}', role);
      activeSlide.replaceAllText('{{ROL_QUE_DESEMPEÑAS}}', role);

      // Reemplazo de área / equipo
      activeSlide.replaceAllText('{{AREA}}', area);
      activeSlide.replaceAllText('{{AREA_DE_INTERES}}', area);
      activeSlide.replaceAllText('{{EQUIPO}}', area);

      // Clear obsolete placeholders; hours are never emitted.
      activeSlide.replaceAllText('{{HORAS_ACADEMICAS}}', '');
      activeSlide.replaceAllText('{{HORAS}}', '');
    }
    slideDoc.saveAndClose();

    // Exportar PDF dentro de una carpeta individual con el nombre de la persona
    // Para organizadores se agrupa según el rol: "Directores de Área" vs "Voluntarios y Organizadores"
    var groupFolder = destFolder;
    if (!isParticipants && typeof destFolder.getFoldersByName === 'function') {
      var groupFolderName = job.templateType === 'area_director' ? 'Directores de Área' : 'Voluntarios y Organizadores';
      if (!groupFolderCache[groupFolderName]) {
        var groupFolders = destFolder.getFoldersByName(groupFolderName);
        groupFolderCache[groupFolderName] = groupFolders.hasNext() ? groupFolders.next() : destFolder.createFolder(groupFolderName);
      }
      groupFolder = groupFolderCache[groupFolderName];
    }

    var personFolder = groupFolder;
    if (typeof groupFolder.getFoldersByName === 'function') {
      var personFolders = groupFolder.getFoldersByName(fullName);
      personFolder = personFolders.hasNext() ? personFolders.next() : groupFolder.createFolder(fullName);
    }

    var pdfBlob = copyFile.getAs('application/pdf');
    pdfBlob.setName('Certificado - ' + fullName + '.pdf');
    var pdfFile = personFolder.createFile(pdfBlob);

    // Eliminar copia temporal
    try {
      copyFile.setTrashed(true);
    } catch (trashErr) {}

    var pdfUrl = pdfFile.getUrl();

    generatedCount++;
    results.push({
      identifier: idVal,
      fullName: fullName,
      status: 'Generado',
      pdfUrl: pdfUrl
    });
  }

  // Batch-write all statuses and URLs after the generation loop
  for (var u = 0; u < results.length; u++) {
    var jobRow = jobs[u].row;
    sheet.getRange(jobRow, statusColIdx + 1).setValue('Generado');
    sheet.getRange(jobRow, urlColIdx + 1).setValue(results[u].pdfUrl);
  }
  if (typeof SpreadsheetApp.flush === 'function') {
    SpreadsheetApp.flush();
  }

  return respond(callback, {
    success: true,
    generatedCount: generatedCount,
    results: results
  });
}

function getSlideNotes(slide) {
  if (!slide) return '';
  try {
    if (typeof slide.getNotesPage === 'function') {
      var notesPage = slide.getNotesPage();
      if (notesPage && typeof notesPage.getSpeakerNotesShape === 'function') {
        var shape = notesPage.getSpeakerNotesShape();
        if (shape && typeof shape.getText === 'function') {
          return shape.getText().asString().toLowerCase().trim();
        }
      }
    }
  } catch (err) {}
  return '';
}

function slideTemplateTypes(slide) {
  var labels = { organizador: 'organizer', organizer: 'organizer', voluntario: 'volunteer', volunteer: 'volunteer', 'director de área': 'area_director', area_director: 'area_director', participante: 'participant', participant: 'participant' };
  return getSlideNotes(slide).split(/\r?\n/).map(function (line) {
    var value = line.trim().replace(/^(tipo de plantilla|rol)\s*:\s*/, '');
    return labels[value] || '';
  }).filter(Boolean);
}

function selectSlideForRecipient(slides, templateType) {
  slides = slides || [];
  var matches = slides.filter(function (slide) {
    var types = slideTemplateTypes(slide);
    if (types.length > 1) throw new Error('La diapositiva tiene varias etiquetas de plantilla.');
    return types[0] === templateType;
  });
  if (!matches.length) throw new Error('No se encontró una diapositiva para la plantilla ' + templateType + '.');
  if (matches.length > 1) throw new Error('Hay varias diapositivas para la plantilla ' + templateType + '.');
  return matches[0];
}

function respond(callback, value) {
  if (callback) {
    return ContentService.createTextOutput(callback + '(' + JSON.stringify(value) + ');').setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
