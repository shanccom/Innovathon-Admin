function stageError_(stage, error) {
  if (error && /^[A-Z_]{2,24}$/.test(error.stage || '')) return error;
  const message = String(error && error.message || error || '');
  if (message === 'Another certificate batch is running.' ||
      message === 'SELECTION_CHANGED' ||
      message === 'ROSTER_INVALID' ||
      /^(Conflicting output|Roster and Drive disagree)/.test(message) ||
      /^(Missing |Duplicate |Expected |Slide |Unrecognized |Each template |The temporary )/.test(message)) {
    return error instanceof Error ? error : new Error(message);
  }
  const tagged = new Error(`STAGE_${stage}`);
  tagged.stage = stage;
  tagged.detail = ((error && error.name ? `${error.name}: ` : '') + message).slice(0, 140);
  return tagged;
}

function runStage_(stage, fn) {
  try {
    return fn();
  } catch (error) {
    throw stageError_(stage, error);
  }
}

function readIssuanceRoster_(sheet, ids, webRequest) {
  try {
    return readCertificateRoster_(sheet, ids);
  } catch (error) {
    if (webRequest) throw new Error('ROSTER_INVALID');
    throw error;
  }
}

function certificateTypeDisplay_(label) {
  const labels = {
    participante: 'PARTICIPANTE',
    primer_puesto: 'PRIMER PUESTO',
    segundo_puesto: 'SEGUNDO PUESTO',
    tercer_puesto: 'TERCER PUESTO',
    coordinador: 'COORDINADOR',
    director: 'DIRECTOR',
    organizador: 'ORGANIZADOR',
    voluntario: 'VOLUNTARIO',
    jurado: 'JURADO',
    mentor: 'MENTOR',
    ponente: 'PONENTE',
  };
  return labels[label] || String(label || '').replace(/_/g, ' ').trim().toUpperCase();
}

function sanitizePdfNamePart_(value) {
  return String(value == null ? '' : value)
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

function certificateFileName_(entry, label) {
  const name = sanitizePdfNamePart_(entry.name);
  const type = certificateTypeDisplay_(label);
  return `CERTIFICADO - ${name} - ${type}.pdf`;
}

function escapeDriveQueryValue_(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function buildCertificatePlan_(webRequest) {
  const properties = PropertiesService.getScriptProperties();
  const sheet = webRequest ? webRequest.sheet : openCertificateRoster_(properties);
  const roster = readIssuanceRoster_(sheet, webRequest && webRequest.ids, webRequest);
  if (webRequest && roster.selected.length !== webRequest.ids.length) {
    throw new Error('SELECTION_CHANGED');
  }
  const labels = new Set(roster.selected.map(certificateLabel_));
  const { routes, tempFolder } = runStage_('CONFIG', () =>
    loadCertificateConfig_(properties, webRequest ? labels : undefined, { skipCache: !webRequest }));
  const jobs = roster.selected.map(entry => {
    const label = certificateLabel_(entry);
    const route = routes.get(label);
    if (!route) throw new Error(`Unrecognized role or award placement at row ${entry.row}.`);
    return { entry, label, route, fileName: certificateFileName_(entry, label) };
  });
  if (!jobs.length) return { sheet, tempFolder, properties, jobs };

  // Look in every destination so a changed role cannot silently duplicate an existing PDF.
  const jobNames = new Map();
  for (const job of jobs) {
    if (jobNames.has(job.fileName)) {
      throw new Error(`Conflicting output for certificate ${job.entry.id}.`);
    }
    jobNames.set(job.fileName, job);
  }
  const names = Array.from(jobNames.keys());
  const hasGlobalSearch = typeof DriveApp !== 'undefined' && typeof DriveApp.searchFiles === 'function';
  runStage_('LOOKUP', () => {
    const allFolderIds = Array.from(routes.values(), route => route.outputFolderId || route.outputFolder.getId());
    for (let i = 0; i < names.length; i += 20) {
      const nameClause = names.slice(i, i + 20).map(name => `title = '${escapeDriveQueryValue_(name)}'`).join(' or ');
      if (hasGlobalSearch) {
        const parentClause = allFolderIds.map(id => `'${id}' in parents`).join(' or ');
        const files = DriveApp.searchFiles(`trashed = false and (${parentClause}) and (${nameClause})`);
        while (files.hasNext()) {
          const file = files.next();
          const job = jobNames.get(file.getName());
          if (!job) continue;
          const expectedFolderId = job.route.outputFolderId || job.route.outputFolder.getId();
          const parents = file.getParents();
          let inExpectedFolder = false;
          while (parents.hasNext()) {
            if (parents.next().getId() === expectedFolderId) {
              inExpectedFolder = true;
              break;
            }
          }
          if (job.existing || !inExpectedFolder ||
              file.getMimeType() !== 'application/pdf' || file.getDescription() !== certificateOutputStamp_(job)) {
            throw new Error(`Conflicting output for certificate ${job.entry.id}.`);
          }
          job.existing = file;
        }
      } else {
        const query = `trashed = false and (${nameClause})`;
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
    }
  });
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

function resolveTargetSlide_(slides, label, hintIndex) {
  if (Number.isInteger(hintIndex) && hintIndex >= 0 && hintIndex < slides.length) {
    const candidate = slides[hintIndex];
    const notesPage = candidate.getNotesPage && candidate.getNotesPage();
    const notes = notesPage && notesPage.getSpeakerNotesShape();
    if (notes && notes.getText().asString().trim() === label) {
      return candidate;
    }
  }
  return findUniqueSlideByNote_(slides, label).slide;
}

function trashTemporarySession_(session, properties, warnings, contextId) {
  if (!session || !session.copy) return;
  try {
    session.copy.setTrashed(true);
    properties.deleteProperty(session.key);
  } catch (error) {
    warnings.push(`${contextId}: Could not trash temporary copy ${session.copy.getId()}: ${error.message}`);
  }
}

function replaceNameInTarget_(target, token, nextName) {
  if (token) return target.replaceAllText(token, nextName, true);
  let replaced = 0;
  let matchedToken = null;
  for (const candidate of namePlaceholders_()) {
    const hits = target.replaceAllText(candidate, nextName, true);
    if (hits > 0 && !matchedToken) matchedToken = candidate;
    replaced += hits;
  }
  return replaced;
}

function createTemporarySession_(job, tempFolder, properties, metrics) {
  const copyStart = Date.now();
  const copy = job.route.templateFile.makeCopy(`certificate-${job.entry.id}`, tempFolder);
  if (metrics) {
    metrics.copies++;
    metrics.copyMs += Date.now() - copyStart;
  }
  const key = temporaryCopyKey_(copy.getId());
  properties.setProperty(key, tempFolder.getId());
  let deck;
  let targetId;
  try {
    const openStart = Date.now();
    deck = SlidesApp.openById(copy.getId());
    if (metrics) metrics.openMs += Date.now() - openStart;
    const slides = deck.getSlides();
    const target = resolveTargetSlide_(slides, job.label, job.route.slideIndex);
    targetId = target.getObjectId();
    for (const slide of slides) {
      if (slide.getObjectId() !== targetId) slide.remove();
    }
    const replaced = replaceNameInTarget_(target, job.route.placeholder, job.entry.name);
    if (replaced !== 1) {
      throw new Error('The selected slide must contain exactly one name placeholder.');
    }
    const saveStart = Date.now();
    deck.saveAndClose();
    if (metrics) metrics.saveMs += Date.now() - saveStart;
    return { copy, key, currentToken: job.entry.name, targetId, label: job.label };
  } catch (error) {
    try {
      copy.setTrashed(true);
      properties.deleteProperty(key);
    } catch {
      // Best-effort cleanup; cleanPreviousCopies_ will retry on next run.
    }
    throw error;
  }
}

function updateTemporarySession_(session, job, metrics) {
  const openStart = Date.now();
  const deck = SlidesApp.openById(session.copy.getId());
  if (metrics) metrics.openMs += Date.now() - openStart;
  const slides = deck.getSlides();
  if (slides.length !== 1) return false;
  const target = slides[0];
  if (session.targetId && target.getObjectId() !== session.targetId) return false;
  const replaced = target.replaceAllText(session.currentToken, job.entry.name, true);
  if (replaced !== 1) return false;
  const saveStart = Date.now();
  deck.saveAndClose();
  if (metrics) metrics.saveMs += Date.now() - saveStart;
  session.currentToken = job.entry.name;
  return true;
}

function renderCertificatePdf_(job, tempFolder, properties, warnings, sessions, metrics) {
  let session = sessions ? sessions.get(job.label) : null;
  if (session && session.currentToken && session.currentToken.length >= 2) {
    let reused = false;
    try {
      reused = updateTemporarySession_(session, job, metrics);
    } catch {
      reused = false;
    }
    if (!reused) {
      trashTemporarySession_(session, properties, warnings, job.entry.id);
      sessions.delete(job.label);
      session = null;
    }
  } else if (session) {
    trashTemporarySession_(session, properties, warnings, job.entry.id);
    sessions.delete(job.label);
    session = null;
  }

  if (!session) {
    session = createTemporarySession_(job, tempFolder, properties, metrics);
    if (sessions) sessions.set(job.label, session);
  }

  try {
    const exportStart = Date.now();
    const blob = session.copy.getAs('application/pdf').setName(job.fileName);
    const pdf = job.route.outputFolder.createFile(blob);
    pdf.setDescription(certificateOutputStamp_(job));
    if (metrics) metrics.exportMs += Date.now() - exportStart;
    return pdf;
  } finally {
    if (!sessions) {
      trashTemporarySession_(session, properties, warnings, job.entry.id);
    }
  }
}

function runCertificateBatch_(report, webRequest) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(0)) throw new Error('Another certificate batch is running.');
  const batchStart = Date.now();
  const metrics = { copies: 0, copyMs: 0, openMs: 0, saveMs: 0, exportMs: 0, planMs: 0, writeMs: 0 };
  const sessions = new Map();
  let properties = null;
  try {
    const planStart = Date.now();
    const plan = buildCertificatePlan_(webRequest);
    const { sheet, tempFolder, jobs } = plan;
    properties = plan.properties;
    metrics.planMs = Date.now() - planStart;
    report.selected = jobs.length;
    runStage_('CLEANUP', () => cleanPreviousCopies_(tempFolder, properties, report.warnings));
    const completed = [];
    for (const job of jobs) {
      if (job.existing && job.entry.status === 'Generado' && job.entry.url) {
        report.skipped++;
        continue;
      }
      try {
        const pdf = job.existing || renderCertificatePdf_(job, tempFolder, properties, report.warnings, sessions, metrics);
        completed.push({ job, url: pdf.getUrl() });
      } catch (error) {
        if (typeof clearCachedConfig_ === 'function') clearCachedConfig_(properties);
        report.errors.push(`${job.entry.id}: ${error.message}`);
      }
    }
    if (completed.length) {
      const writeStart = Date.now();
      const roster = readIssuanceRoster_(sheet, [], webRequest);
      const headerWidth = Math.max(...Object.values(roster.columns)) + 1;
      const [verifiedHeaders] = sheet.getRange(1, 1, 1, headerWidth).getValues();
      for (const { job, url } of completed) {
        try {
          recordCertificate_(sheet, roster, job.entry, url, verifiedHeaders);
          if (job.existing) report.recovered++;
          else report.generated++;
        } catch (error) {
          report.errors.push(`${job.entry.id}: ${error.message}`);
        }
      }
      runStage_('FLUSH', () => SpreadsheetApp.flush());
      metrics.writeMs = Date.now() - writeStart;
    }
  } finally {
    if (properties) {
      for (const session of sessions.values()) {
        trashTemporarySession_(session, properties, report.warnings, session.label);
      }
    }
    sessions.clear();
    lock.releaseLock();
    if (typeof console !== 'undefined' && console.log) {
      console.log(
        `certificates batch timing: total=${Date.now() - batchStart}ms plan=${metrics.planMs}ms ` +
        `copies=${metrics.copies} copy=${metrics.copyMs}ms open=${metrics.openMs}ms ` +
        `save=${metrics.saveMs}ms export=${metrics.exportMs}ms write=${metrics.writeMs}ms ` +
        `generated=${report.generated || 0}`
      );
    }
  }
}
