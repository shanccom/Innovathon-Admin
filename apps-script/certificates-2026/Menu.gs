function onOpen() {
  SpreadsheetApp.getUi().createMenu('Certificados')
    .addItem('Validar lote', 'validateBatch')
    .addItem('Generar PDFs', 'generateBatch')
    .addToUi();
}

function validateBatch() {
  const report = { selected: 0, errors: [] };
  try {
    report.selected = buildCertificatePlan_().jobs.length;
  } catch (error) {
    report.errors.push(error.message);
  }
  SpreadsheetApp.getUi().alert([
    report.errors.length ? 'Validation failed.' : `Validation passed. Selected rows: ${report.selected}.`,
    ...report.errors,
  ].join('\n'));
  return report;
}

function generateBatch() {
  const report = { selected: 0, generated: 0, recovered: 0, skipped: 0, errors: [], warnings: [] };
  try {
    runCertificateBatch_(report);
  } catch (error) {
    report.errors.push(error.message);
  }
  SpreadsheetApp.getUi().alert([
    `Generated: ${report.generated}. Recovered: ${report.recovered}. Skipped: ${report.skipped}.`,
    ...report.errors, ...report.warnings,
  ].join('\n'));
  return report;
}
