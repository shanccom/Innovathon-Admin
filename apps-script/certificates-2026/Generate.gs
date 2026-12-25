function readIssuanceRoster_(sheet, ids, webRequest) {
  try {
    return readCertificateRoster_(sheet, ids);
  } catch (error) {
    if (webRequest) throw new Error('ROSTER_INVALID');
    throw error;
  }
}

function buildCertificatePlan_(webRequest) {
  const properties = PropertiesService.getScriptProperties();
  const sheet = webRequest ? webRequest.sheet : openCertificateRoster_(properties);
  const roster = readIssuanceRoster_(sheet, webRequest && webRequest.ids, webRequest);
  if (webRequest && roster.selected.length !== webRequest.ids.length) {
    throw new Error('SELECTION_CHANGED');
  }
  const labels = new Set(roster.selected.map(certificateLabel_));
  const { routes, tempFolder } = loadCertificateConfig_(properties, webRequest ? labels : undefined);
  const jobs = roster.selected.map(entry => {
    const label = certificateLabel_(entry);
    const route = routes.get(label);
    if (!route) throw new Error(`Unrecognized role or award placement at row ${entry.row}.`);
    return { entry, label, route, fileName: `Certificado - ${entry.id}.pdf` };
  });
  if (!jobs.length) return { sheet, tempFolder, properties, jobs };

  // Look in every destination so a changed role cannot silently duplicate an existing PDF.
  const jobNames = new Map(jobs.map(job => [job.fileName, job]));
  const names = Array.from(jobNames.keys());
  for (let i = 0; i < names.length; i += 20) {
    // Stable IDs are restricted to ASCII alphanumerics, dash and underscore.
    const query = `trashed = false and (${names.slice(i, i + 20).map(name => `title = '${name}'`).join(' or ')})`;
    for (const { outputFolder } of routes.values()) {
      const files = outputFolder.searchFiles(query);
      while (files.hasNext()) {
        const file = files.next();
        const job = jobNames.get(file.getName());
        if (!job) continue;
        if (job.existing || outputFolder.getId() !== job.route.outputFolder.getId() ||
            file.getMimeType() !== 'application/pdf' || file.getDescription() !== certificateOutputStamp_(job)) {
          throw new Error(`Conflicting output for certificate ${job.entry.id}.`);
        }
        job.existing = file;
      }
    }
  }
  for (const job of jobs) {
    if ((job.entry.url && (!job.existing || job.entry.url !== job.existing.getUrl())) ||
        (job.entry.status === 'Generado' && !job.existing)) {
      throw new Error(`Roster and Drive disagree for certificate ${job.entry.id}.`);
    }
  }
  return { sheet, tempFolder, properties, jobs };
}

function certificateOutputStamp_(job) {
  return JSON.stringify(['certificates-2026', job.entry.id, job.label, job.entry.name]);
}

function temporaryCopyKey_(id) {
  return `CERTIFICATE_TEMP_${id}`;
}

function cleanPreviousCopies_(tempFolder, properties, warnings) {
  const registrations = Object.entries(properties.getProperties())
    .filter(([key]) => key.startsWith(temporaryCopyKey_('')));
  if (!registrations.length) return;
  const files = tempFolder.getFiles();
  const registeredCopies = new Map();
  const keys = new Set(registrations.map(([key]) => key));
  while (files.hasNext()) {
    const file = files.next();
    const key = temporaryCopyKey_(file.getId());
    if (keys.has(key)) registeredCopies.set(key, file);
  }
  for (const [key, folderId] of registrations) {
    const id = key.slice(temporaryCopyKey_('').length);
    try {
      const file = registeredCopies.get(key);
      if (folderId === tempFolder.getId() && file) {
        file.setTrashed(true);
      } else if (!DriveApp.getFileById(id).isTrashed()) {
        throw new Error('The registered copy is outside the configured temporary folder.');
      }
      properties.deleteProperty(key);
    } catch (error) {
      warnings.push(`Could not clean temporary copy ${id}: ${error.message}`);
    }
  }
}

function renderCertificatePdf_(job, tempFolder, properties, warnings) {
  const copy = job.route.templateFile.makeCopy(`certificate-${job.entry.id}`, tempFolder);
  const key = temporaryCopyKey_(copy.getId());
  try {
    properties.setProperty(key, tempFolder.getId());
    const deck = SlidesApp.openById(copy.getId());
    const slides = deck.getSlides();
    const target = findUniqueSlideByNote_(slides, job.label);
    const targetId = target.getObjectId();
    for (const slide of slides) {
      if (slide.getObjectId() !== targetId) slide.remove();
    }
    if (target.replaceAllText('{{NOMBRE}}', job.entry.name, true) !== 1) {
      throw new Error('The selected slide must contain exactly one {{NOMBRE}}.');
    }
    deck.saveAndClose();
    const pdf = job.route.outputFolder.createFile(copy.getAs('application/pdf').setName(job.fileName));
    pdf.setDescription(certificateOutputStamp_(job));
    return pdf;
  } finally {
    try {
      copy.setTrashed(true);
      properties.deleteProperty(key);
    } catch (error) {
      warnings.push(`${job.entry.id}: Could not trash temporary copy ${copy.getId()}: ${error.message}`);
    }
  }
}

function runCertificateBatch_(report, webRequest) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(0)) throw new Error('Another certificate batch is running.');
  try {
    const { sheet, tempFolder, properties, jobs } = buildCertificatePlan_(webRequest);
    report.selected = jobs.length;
    cleanPreviousCopies_(tempFolder, properties, report.warnings);
    const completed = [];
    for (const job of jobs) {
      if (job.existing && job.entry.status === 'Generado' && job.entry.url) {
        report.skipped++;
        continue;
      }
      try {
        const pdf = job.existing || renderCertificatePdf_(job, tempFolder, properties, report.warnings);
        completed.push({ job, url: pdf.getUrl() });
      } catch (error) {
        report.errors.push(`${job.entry.id}: ${error.message}`);
      }
    }
    if (completed.length) {
      const roster = readIssuanceRoster_(sheet, [], webRequest);
      for (const { job, url } of completed) {
        try {
          recordCertificate_(sheet, roster, job.entry, url);
          if (job.existing) report.recovered++;
          else report.generated++;
        } catch (error) {
          report.errors.push(`${job.entry.id}: ${error.message}`);
        }
      }
      SpreadsheetApp.flush();
    }
  } finally {
    lock.releaseLock();
  }
}
