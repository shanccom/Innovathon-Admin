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
  const matches = slides.filter(slide => {
    const notes = slide.getNotesPage().getSpeakerNotesShape();
    return notes && notes.getText().asString().trim() === label;
  });
  if (matches.length !== 1) {
    throw new Error(`Expected exactly one slide with notes "${label}"; found ${matches.length}.`);
  }
  return matches[0];
}

function countNameFields_(elements) {
  return elements.reduce((count, element) => {
    const type = element.getPageElementType();
    if (type === SlidesApp.PageElementType.GROUP) {
      return count + countNameFields_(element.asGroup().getChildren());
    }
    if (type !== SlidesApp.PageElementType.SHAPE) return count;
    return count + element.asShape().getText().asString().split('{{NOMBRE}}').length - 1;
  }, 0);
}

function loadCertificateConfig_(properties, selectedLabels) {
  const root = DriveApp.getFolderById(requiredProperty_(properties, 'OUTPUT_ROOT_FOLDER_ID'));
  const tempFolder = DriveApp.getFolderById(requiredProperty_(properties, 'TEMP_FOLDER_ID'));
  const usedFolders = new Set([root.getId()]);
  const usedDecks = new Set();
  const routes = new Map();
  for (const [property, group, entries] of certificateRoutes_()) {
    const id = requiredProperty_(properties, property);
    if (usedDecks.has(id)) throw new Error('Each template group must use a different presentation.');
    usedDecks.add(id);
    const needsDeck = !selectedLabels || entries.some(([label]) => selectedLabels.has(label));
    const templateFile = needsDeck ? DriveApp.getFileById(id) : null;
    const slides = needsDeck ? SlidesApp.openById(id).getSlides() : [];
    const parent = uniqueFolder_(root, group);
    usedFolders.add(parent.getId());
    for (const [label, name] of entries) {
      const outputFolder = uniqueFolder_(parent, name);
      if (!selectedLabels || selectedLabels.has(label)) {
        const slide = findUniqueSlideByNote_(slides, label);
        if (countNameFields_(slide.getPageElements()) !== 1) {
          throw new Error(`Slide "${label}" must contain exactly one {{NOMBRE}} in a text shape.`);
        }
      }
      routes.set(label, { templateFile, outputFolder });
      usedFolders.add(outputFolder.getId());
    }
  }
  if (usedFolders.has(tempFolder.getId())) throw new Error('The temporary folder must not be an output folder.');
  return { routes, tempFolder };
}
