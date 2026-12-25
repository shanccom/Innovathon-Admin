function certificateRoutes_() {
  return [
    ['PARTICIPANTS_DECK_ID', 'Participantes', [
      ['participante', 'Participante'],
      ['primer_puesto', 'PrimerPuesto'],
      ['segundo_puesto', 'SegundoPuesto'],
      ['tercer_puesto', 'TercerPuesto'],
    ]],
    ['ORGANIZATION_DECK_ID', 'Organizacion', [
      ['coordinador', 'Coordinador'],
      ['director', 'Director'],
      ['organizador', 'Organizador'],
      ['voluntario', 'Voluntario'],
    ]],
    ['GUESTS_DECK_ID', 'Mentores-Jurados-Ponentes', [
      ['jurado', 'Jurado'],
      ['mentor', 'Mentor'],
      ['ponente', 'Ponente'],
    ]],
  ];
}

function requiredProperty_(properties, key) {
  const value = String(properties.getProperty(key) || '').trim();
  if (!value) throw new Error(`Missing script property: ${key}.`);
  return value;
}

function uniqueFolder_(parent, name) {
  const matches = parent.getFoldersByName(name);
  if (!matches.hasNext()) throw new Error(`Missing destination folder: ${name}.`);
  const folder = matches.next();
  if (matches.hasNext()) throw new Error(`Duplicate destination folder: ${name}.`);
  return folder;
}

function findUniqueSlideByNote_(slides, label) {
  const matches = [];
  slides.forEach((slide, index) => {
    try {
      const notesPage = slide.getNotesPage && slide.getNotesPage();
      const notes = notesPage && notesPage.getSpeakerNotesShape();
      if (notes && notes.getText().asString().trim() === label) {
        matches.push({ slide, index });
      }
    } catch {
      // Skip slides whose notes page cannot be read as text.
    }
  });
  if (matches.length !== 1) {
    throw new Error(`Expected exactly one slide with notes "${label}"; found ${matches.length}.`);
  }
  return matches[0];
}

function namePlaceholders_() {
  return ['{{NOMBRE_COMPLETO}}', '{{NOMBRECOMPLETO}}', '{{NOMBRES_COMPLETOS}}', '{{NOMBRE}}'];
}

function countNameFields_(elements) {
  const placeholders = namePlaceholders_();
  let count = 0;
  let foundToken = null;
  for (const element of elements) {
    try {
      const type = element.getPageElementType();
      if (type === SlidesApp.PageElementType.GROUP) {
        const nested = countNameFields_(element.asGroup().getChildren());
        count += nested.count;
        if (!foundToken && nested.token) foundToken = nested.token;
        continue;
      }
      if (type !== SlidesApp.PageElementType.SHAPE) continue;
      const text = element.asShape().getText();
      if (!text) continue;
      const raw = text.asString();
      for (const token of placeholders) {
        const hits = raw.split(token).length - 1;
        if (hits > 0) {
          count += hits;
          if (!foundToken) foundToken = token;
        }
      }
    } catch {
      // Decorative/imported shapes in Google Slides can throw when calling getText().
    }
  }
  return { count, token: foundToken };
}

function configCacheKey_(rootId, tempId, deckIds) {
  return `CERT2026_CFG2_${rootId}_${tempId}_${deckIds.join('_')}`.slice(0, 240);
}

function readCachedConfig_(cacheKey) {
  try {
    if (typeof CacheService === 'undefined') return null;
    const raw = CacheService.getScriptCache().get(cacheKey);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeCachedConfig_(cacheKey, value) {
  try {
    if (typeof CacheService === 'undefined') return;
    CacheService.getScriptCache().put(cacheKey, JSON.stringify(value), 1200);
  } catch {
    // Cache is purely an optimization.
  }
}

function clearCachedConfig_(properties) {
  try {
    if (typeof CacheService === 'undefined') return;
    const rootId = String(properties.getProperty('OUTPUT_ROOT_FOLDER_ID') || '').trim();
    const tempId = String(properties.getProperty('TEMP_FOLDER_ID') || '').trim();
    const deckIds = certificateRoutes_().map(([prop]) => String(properties.getProperty(prop) || '').trim());
    CacheService.getScriptCache().remove(configCacheKey_(rootId, tempId, deckIds));
  } catch {
    // Ignore cache clear failures.
  }
}

function configStep_(stage, fn) {
  try {
    return fn();
  } catch (error) {
    const message = String(error && error.message || error || '');
    if (/^(Missing |Duplicate |Expected |Slide |Unrecognized |Each template |The temporary )/.test(message)) {
      throw error instanceof Error ? error : new Error(message);
    }
    const tagged = new Error(`STAGE_${stage}`);
    tagged.stage = stage;
    tagged.detail = ((error && error.name ? `${error.name}: ` : '') + message).slice(0, 140);
    throw tagged;
  }
}

function loadCertificateConfig_(properties, selectedLabels, options) {
  const skipCache = Boolean(options && options.skipCache);
  const rootId = requiredProperty_(properties, 'OUTPUT_ROOT_FOLDER_ID');
  const tempId = requiredProperty_(properties, 'TEMP_FOLDER_ID');
  const routeDefs = certificateRoutes_();
  const deckIds = routeDefs.map(([property]) => requiredProperty_(properties, property));
  const usedDecks = new Set();
  for (const id of deckIds) {
    if (usedDecks.has(id)) throw new Error('Each template group must use a different presentation.');
    usedDecks.add(id);
  }

  const cacheKey = configCacheKey_(rootId, tempId, deckIds);
  const canUseCache = !skipCache && Boolean(selectedLabels && selectedLabels.size > 0);
  const cached = canUseCache ? readCachedConfig_(cacheKey) : null;
  const cachedFolders = (cached && cached.folders) || {};
  const cachedSlides = (cached && cached.slides) || {};
  const hasGlobalSearch = typeof DriveApp !== 'undefined' && typeof DriveApp.searchFiles === 'function';

  // Fast path: all 11 destination folder IDs and all selected slide descriptors are cached.
  const allLabels = routeDefs.flatMap(([, , entries]) => entries.map(([label]) => label));
  const foldersCached = allLabels.every(label => typeof cachedFolders[label] === 'string' && cachedFolders[label]);
  const selectedSlidesCached = canUseCache && foldersCached &&
    Array.from(selectedLabels).every(label => cachedSlides[label] && Number.isInteger(cachedSlides[label].slideIndex));

  if (selectedSlidesCached) {
    const tempFolder = configStep_('CONFIG_TEMP', () => DriveApp.getFolderById(tempId));
    const fileCache = new Map();
    const routes = new Map();
    for (const [, , entries] of routeDefs) {
      for (const [label] of entries) {
        const outputFolderId = cachedFolders[label];
        const isSelected = selectedLabels.has(label);
        const outputFolder = (isSelected || !hasGlobalSearch)
          ? configStep_('CONFIG_FOLDER', () => DriveApp.getFolderById(outputFolderId))
          : null;
        let templateFile = null;
        let slideIndex = null;
        let placeholder = null;
        if (isSelected) {
          const slideMeta = cachedSlides[label];
          if (!fileCache.has(slideMeta.templateId)) {
            fileCache.set(slideMeta.templateId, configStep_('CONFIG_DECK_FILE', () => DriveApp.getFileById(slideMeta.templateId)));
          }
          templateFile = fileCache.get(slideMeta.templateId);
          slideIndex = slideMeta.slideIndex;
          placeholder = slideMeta.placeholder || null;
        }
        routes.set(label, { templateFile, outputFolder, outputFolderId, slideIndex, placeholder });
      }
    }
    return { routes, tempFolder, cacheHit: true };
  }

  const root = foldersCached ? null : configStep_('CONFIG_ROOT', () => DriveApp.getFolderById(rootId));
  const tempFolder = configStep_('CONFIG_TEMP', () => DriveApp.getFolderById(tempId));
  const usedFolders = new Set(root ? [root.getId()] : [rootId]);
  const routes = new Map();
  const nextFolders = { ...cachedFolders };
  const nextSlides = { ...cachedSlides };

  routeDefs.forEach(([, group, entries], deckIndex) => {
    const id = deckIds[deckIndex];
    const needsDeck = !selectedLabels || entries.some(([label]) => selectedLabels.has(label));
    const labelsNeedingSlideScan = entries
      .map(([label]) => label)
      .filter(label => (!selectedLabels || selectedLabels.has(label)) && (skipCache || !nextSlides[label]));
    const templateFile = needsDeck ? configStep_('CONFIG_DECK_FILE', () => DriveApp.getFileById(id)) : null;
    const slides = labelsNeedingSlideScan.length
      ? configStep_('CONFIG_SLIDES_OPEN', () => SlidesApp.openById(id).getSlides())
      : [];
    const parent = foldersCached ? null : configStep_('CONFIG_FOLDER', () => uniqueFolder_(root, group));
    if (parent) usedFolders.add(parent.getId());

    for (const [label, name] of entries) {
      const isSelected = !selectedLabels || selectedLabels.has(label);
      let outputFolder = null;
      let outputFolderId = nextFolders[label];
      if (!foldersCached) {
        outputFolder = configStep_('CONFIG_FOLDER', () => uniqueFolder_(parent, name));
        outputFolderId = outputFolder.getId();
        nextFolders[label] = outputFolderId;
      } else if (isSelected || !hasGlobalSearch) {
        outputFolder = configStep_('CONFIG_FOLDER', () => DriveApp.getFolderById(outputFolderId));
      }

      let slideIndex = null;
      let placeholder = null;
      if (isSelected) {
        if (!skipCache && nextSlides[label] && Number.isInteger(nextSlides[label].slideIndex)) {
          slideIndex = nextSlides[label].slideIndex;
          placeholder = nextSlides[label].placeholder || null;
        } else {
          const found = configStep_('CONFIG_SLIDES_SCAN', () => findUniqueSlideByNote_(slides, label));
          const fieldInfo = configStep_('CONFIG_SLIDES_SCAN', () => countNameFields_(found.slide.getPageElements()));
          if (fieldInfo.count !== 1) {
            throw new Error(`Slide "${label}" must contain exactly one {{NOMBRE}} in a text shape.`);
          }
          slideIndex = found.index;
          placeholder = fieldInfo.token;
          nextSlides[label] = { templateId: id, slideIndex, placeholder };
        }
      }
      routes.set(label, { templateFile, outputFolder, outputFolderId, slideIndex, placeholder });
      usedFolders.add(outputFolderId);
    }
  });
  if (usedFolders.has(tempFolder.getId())) throw new Error('The temporary folder must not be an output folder.');
  if (!skipCache) writeCachedConfig_(cacheKey, { folders: nextFolders, slides: nextSlides });
  return { routes, tempFolder, cacheHit: false };
}
