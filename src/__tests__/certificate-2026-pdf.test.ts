import { describe, expect, it, vi } from 'vitest';

const sources = import.meta.glob<string>('../../apps-script/certificates-2026/*.gs', {
  eager: true, query: '?raw', import: 'default',
});

const groups = [
  ['Participantes', ['Participante', 'PrimerPuesto', 'SegundoPuesto', 'TercerPuesto'], ['participante', 'primer_puesto', 'segundo_puesto', 'tercer_puesto']],
  ['Organizacion', ['Coordinador', 'Director', 'Organizador', 'Voluntario'], ['coordinador', 'director', 'organizador', 'voluntario']],
  ['Mentores-Jurados-Ponentes', ['Jurado', 'Mentor', 'Ponente'], ['jurado', 'mentor', 'ponente']],
] as const;
type Cell = string | boolean | number;
const headers = ['ID CERTIFICADO', 'NOMBRE COMPLETO', 'ROL', 'ÁREA', 'GENERAR PDF', 'ESTADO PDF', 'URL PDF'];
const person = (role = 'Mentor', area = '', id = 'A-1'): Cell[] => [id, 'María Núñez', role, area, true, '', ''];
const iterator = <T>(items: readonly T[]) => {
  let i = 0;
  return { hasNext: () => i < items.length, next: () => items[i++] };
};

function fixture(rows = [person()]) {
  const matrix: Cell[][] = [[...headers], ...rows];
  const settings: Record<string, string> = {
    ROSTER_SHEET_NAME: 'Padrón', OUTPUT_ROOT_FOLDER_ID: 'root', TEMP_FOLDER_ID: 'temp',
    PARTICIPANTS_DECK_ID: 'deck-0', ORGANIZATION_DECK_ID: 'deck-1', GUESTS_DECK_ID: 'deck-2',
  };
  const alerts: string[] = [];
  const writes = vi.fn((r: number, c: number, value: string) => { matrix[r - 1][c - 1] = value; });
  const readRows = vi.fn(() => matrix.map(row => [...row]));
  const sheet = {
    getDataRange: () => ({ getValues: readRows }),
    getRange: (row: number, col: number, count = 1, width = 1) => ({
      getValue: () => matrix[row - 1]?.[col - 1],
      getValues: () => matrix.slice(row - 1, row - 1 + count).map(values => values.slice(col - 1, col - 1 + width)),
      setValue: (value: string) => writes(row, col, value),
    }),
  };
  const pdfs: { folder: string; name: string; text: string; pages: number; getName(): string; getUrl(): string; getMimeType(): string; getDescription(): string }[] = [];
  const children = new Map<string, string[]>();
  const decks = new Map<string, { note: string; text: string }[]>();
  const slideObjectIds = new WeakMap<{ note: string; text: string }, string>();
  let nextSlideId = 0;
  const objectIdFor = (slide: { note: string; text: string }) => {
    let id = slideObjectIds.get(slide);
    if (!id) { id = `page-${nextSlideId++}`; slideObjectIds.set(slide, id); }
    return id;
  };
  const searchFiles = vi.fn((id: string, query: string) => iterator(pdfs.filter(file =>
    file.folder === id && query.includes(`title = '${file.name}'`))));
  const removed = vi.fn();
  const temporary = new Map<string, { getId(): string; setTrashed(value: boolean): void; isTrashed(): boolean }>();
  const copies = vi.fn((id: string) => {
    const copyId = 'copy-' + id;
    decks.set(copyId, decks.get(id)!.map(slide => ({ ...slide })));
    let trashed = false;
    const copy = {
      getId: () => copyId,
      setTrashed: (value: boolean) => { removed(value); trashed = value; },
      isTrashed: () => trashed,
      getAs: () => ({
        setName: (name: string) => ({
          name, text: decks.get(copyId)![0].text, pages: decks.get(copyId)!.length,
        }),
      }),
    };
    temporary.set(copyId, copy);
    return copy;
  });
  children.set('root', groups.map(group => group[0]));
  groups.forEach(([group, names, notes], index) => {
    children.set(group, [...names]);
    // Reverse page order to make positional selection fail.
    decks.set(`deck-${index}`, [...notes].reverse().map(note => ({ note, text: '{{NOMBRE}}' })));
  });
  const folder = (id: string) => ({
    getId: () => id,
    getFoldersByName: (name: string): ReturnType<typeof iterator<{ getId(): string }>> =>
      iterator((children.get(id) || []).filter(child => child === name).map(folder)),
    getFiles: () => id === 'temp'
      ? iterator([...temporary.values()].filter(file => !file.isTrashed()))
      : iterator(pdfs.filter(file => file.folder === id)),
    searchFiles: (query: string) => searchFiles(id, query),
    createFile: (blob: { name: string; text: string; pages: number }) => {
      let description = '';
      const pdf = {
        ...blob, folder: id, getName: () => blob.name, getMimeType: () => 'application/pdf',
        getUrl: () => `https://drive.google.com/${id}/${blob.name}`,
        getDescription: () => description,
        setDescription: (value: string) => { description = value; },
      };
      pdfs.push(pdf);
      return pdf;
    },
  });
  const release = vi.fn();
  const acquire = vi.fn(() => true);
  const services = {
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (key: string) => settings[key],
      getProperties: () => ({ ...settings }),
      setProperty: (key: string, value: string) => { settings[key] = value; },
      deleteProperty: (key: string) => { delete settings[key]; },
    }) },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({ getSheetByName: (name: string) => name === 'Padrón' ? sheet : null }),
      getUi: () => ({ alert: (message: string) => alerts.push(message) }), flush: vi.fn(),
    },
    LockService: { getScriptLock: () => ({ tryLock: acquire, releaseLock: release }) },
    DriveApp: { getFolderById: folder, getFileById: (id: string) => temporary.get(id) || ({ makeCopy: () => copies(id) }) },
    SlidesApp: {
      PageElementType: { SHAPE: 'shape', GROUP: 'group' },
      openById: (id: string) => ({
        saveAndClose: vi.fn(),
        getSlides: () => decks.get(id)!.map(slide => ({
          getObjectId: () => objectIdFor(slide),
          getNotesPage: () => ({ getSpeakerNotesShape: () => ({ getText: () => ({ asString: () => slide.note }) }) }),
          getPageElements: () => [{ getPageElementType: () => 'shape', asShape: () => ({ getText: () => ({ asString: () => slide.text }) }) }],
          replaceAllText: (token: string, value: string) => {
            const parts = slide.text.split(token);
            slide.text = parts.join(value);
            return parts.length - 1;
          },
          remove: () => decks.get(id)!.splice(decks.get(id)!.indexOf(slide), 1),
        })),
      }),
    },
  };
  const access = vi.fn(() => ({ ok: true, modules: ['certificados'], email: 'operator@example.org' }));
  const open = vi.fn((id: string) => {
    if (id !== 'new-sheet') throw new Error('unexpected spreadsheet');
    return services.SpreadsheetApp.getActiveSpreadsheet();
  });
  const warn = vi.fn();
  function post(body: object, action = 'doPost(e)') {
    const env = {
      ...services,
      SpreadsheetApp: { ...services.SpreadsheetApp, openById: open },
      ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s: string) => ({ setMimeType: () => JSON.parse(s) }) },
      UrlFetchApp: { fetch: () => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify(access()) }) },
      console: { warn, log: warn },
      e: { postData: { contents: JSON.stringify(body) } },
    };
    return new Function(...Object.keys(env), `${Object.values(sources).join('\n')}\nreturn ${action};`)(...Object.values(env));
  }
  function run(action = 'generateBatch') {
    const env = {
      ...services,
      PropertiesService: { getScriptProperties: () => ({
        ...services.PropertiesService.getScriptProperties(),
        getProperty: (key: string) => settings[key] ?? (key === 'SPREADSHEET_ID' ? 'new-sheet' : undefined),
      }) },
      SpreadsheetApp: { ...services.SpreadsheetApp, openById: open },
    };
    return new Function(...Object.keys(env), `${Object.values(sources).join('\n')}\nreturn ${action}();`)(...Object.values(env));
  }
  return { run, post, access, open, matrix, settings, alerts, writes, pdfs, children, decks, copies, removed, acquire, release, temporary, readRows, searchFiles, warn };
}

describe('Certificates web deployment', () => {
  const idToken = 'a.b.c';
  it('requires verified module access before opening the new spreadsheet or Drive', () => {
    const f = fixture();
    f.settings.SPREADSHEET_ID = 'new-sheet';
    expect(f.post({ action: 'list' }).ok).toBe(false);
    f.access.mockReturnValue({ ok: true, modules: ['asistencias'], email: 'operator@example.org' });
    expect(f.post({ action: 'generate', ids: ['a-1'], idToken })).toMatchObject({ ok: false, error: 'FORBIDDEN' });
    f.access.mockImplementation(() => { throw new Error('secret'); });
    expect(f.post({ action: 'list', idToken })).toEqual({ ok: false, error: 'ACCESS_UNAVAILABLE' });
    expect(f.open).not.toHaveBeenCalled();
    expect(f.copies).not.toHaveBeenCalled();
    expect(f.writes).not.toHaveBeenCalled();
  });

  it('distinguishes standalone configuration, spreadsheet access, and roster errors without leaking details', () => {
    const f = fixture();
    expect(f.post({}, 'checkStandaloneSetup()')).toEqual({ ok: false, error: 'CONFIGURATION' });
    f.settings.SPREADSHEET_ID = 'wrong-sheet';
    expect(f.post({ action: 'list', idToken })).toEqual({ ok: false, error: 'ROSTER_ACCESS' });
    f.settings.SPREADSHEET_ID = 'new-sheet';
    f.matrix[0][0] = 'wrong header';
    expect(f.post({ action: 'list', idToken })).toEqual({ ok: false, error: 'ROSTER_INVALID' });
    expect(f.warn.mock.calls.flat(Infinity).join(' ')).not.toMatch(/a\.b\.c|wrong-sheet|unexpected spreadsheet/);
    expect(f.copies).not.toHaveBeenCalled();
    expect(f.writes).not.toHaveBeenCalled();
  });

  it('queries PDF names across destinations, validates only selected designs, and rereads the roster once', () => {
    const f = fixture([person(), ['B', 'Juan Pérez', 'Mentor', '', true, '', '']]);
    f.settings.SPREADSHEET_ID = 'new-sheet';
    f.decks.get('deck-0')![0].text = 'Unrelated design is unfinished';
    expect(f.post({ action: 'generate', ids: ['a-1', 'b'], idToken })).toMatchObject({ ok: true, data: { generated: 2 } });
    expect(f.searchFiles).toHaveBeenCalledTimes(11);
    expect(f.searchFiles.mock.calls.every(([, query]) =>
      query.includes("title = 'CERTIFICADO - MARÍA NÚÑEZ - MENTOR.pdf'") && query.includes("title = 'CERTIFICADO - JUAN PÉREZ - MENTOR.pdf'"))).toBe(true);
    expect(f.readRows).toHaveBeenCalledTimes(2);
    expect(f.pdfs.map(pdf => pdf.folder)).toEqual(['Mentor', 'Mentor']);
  });

  it('does not write a PDF link to a row moved after batch revalidation', () => {
    const f = fixture([person(), ['B', 'Juan Pérez', 'Mentor', '', true, '', '']]);
    f.settings.SPREADSHEET_ID = 'new-sheet';
    f.readRows.mockImplementationOnce(() => f.matrix.map(row => [...row]))
      .mockImplementationOnce(() => {
        const snapshot = f.matrix.map(row => [...row]);
        [f.matrix[1], f.matrix[2]] = [f.matrix[2], f.matrix[1]];
        return snapshot;
      });
    expect(f.post({ action: 'generate', ids: ['a-1', 'b'], idToken })).toMatchObject({
      ok: true, data: { generated: 0, failed: 2 },
    });
    expect(f.writes).not.toHaveBeenCalled();
    expect(f.pdfs).toHaveLength(2);
    expect(f.post({ action: 'generate', ids: ['a-1', 'b'], idToken })).toMatchObject({
      ok: true, data: { recovered: 2, failed: 0 },
    });
    expect(f.pdfs).toHaveLength(2);
  });

  it('reports duplicate roster IDs as roster failures during generation', () => {
    const f = fixture([person(), person('Mentor', '', 'a-1')]);
    f.settings.SPREADSHEET_ID = 'new-sheet';
    const before = JSON.stringify(f.matrix);
    expect(f.post({ action: 'generate', ids: ['a-1'], idToken })).toEqual({ ok: false, error: 'ROSTER_INVALID' });
    expect(f.warn).toHaveBeenCalledWith('certificates generate: ROSTER_INVALID');
    expect(JSON.stringify(f.matrix)).toBe(before);
    expect(f.pdfs).toHaveLength(0);
  });

  it('preserves manual sent tracking when columns move between commits', () => {
    const f = fixture([person(), ['B', 'Juan Pérez', 'Mentor', '', true, '', '']]);
    f.settings.SPREADSHEET_ID = 'new-sheet';
    f.matrix[0].push('CERTIFICADO ENVIADO');
    f.matrix[1].push('Manual');
    f.matrix[2].push('Manual');
    f.writes.mockImplementation((r, c, value) => {
      f.matrix[r - 1][c - 1] = value;
      if (r === 2 && value === 'Generado') {
        for (const row of f.matrix) [row[6], row[7]] = [row[7], row[6]];
      }
    });
    expect(f.post({ action: 'generate', ids: ['a-1', 'b'], idToken }))
      .toMatchObject({ ok: true, data: { generated: 1, failed: 1 } });
    expect(f.matrix[2][f.matrix[0].indexOf('CERTIFICADO ENVIADO')]).toBe('Manual');
  });

  it('does not link a stale PDF after a recipient edit between commits', () => {
    const f = fixture([person(), ['B', 'Juan Pérez', 'Mentor', '', true, '', '']]);
    f.settings.SPREADSHEET_ID = 'new-sheet';
    f.writes.mockImplementation((r, c, value) => {
      f.matrix[r - 1][c - 1] = value;
      if (r === 2 && value === 'Generado') f.matrix[2][1] = 'Corrected Name';
    });
    expect(f.post({ action: 'generate', ids: ['a-1', 'b'], idToken }))
      .toMatchObject({ ok: true, data: { generated: 1, failed: 1 } });
    expect(f.matrix[2].slice(5)).toEqual(['', '']);
  });

  it('lists one new roster and issues only requested, marked IDs without sending anything', () => {
    const f = fixture([person(), person('Ganador', 'Primer puesto', 'B'), person('Jurado', '', 'C')]);
    f.matrix[0].push('CERTIFICADO ENVIADO', 'CORREO');
    f.matrix[1].push(true, 'private@example.org');
    f.matrix[3][4] = false;
    expect(f.post({ action: 'list', idToken }).ok).toBe(false);
    expect(f.open).not.toHaveBeenCalled();
    f.settings.SPREADSHEET_ID = 'new-sheet';
    const list = f.post({ action: 'list', idToken });
    expect(f.open).toHaveBeenCalledWith('new-sheet');
    expect(list.data.rows.map((row: { label: string }) => row.label)).toEqual(['mentor', 'primer_puesto', 'jurado']);
    expect(JSON.stringify(list)).not.toContain('private@example.org');
    for (const ids of [[], ['a-1', 'a-1'], ['missing'], ['c'], ['a-1', 'c']]) {
      expect(f.post({ action: 'generate', ids, idToken }).ok).toBe(false);
    }
    expect(f.copies).not.toHaveBeenCalled();
    expect(f.post({ action: 'generate', ids: ['a-1'], idToken, name: 'Injected' }).ok).toBe(false);
    expect(f.post({ action: 'generate', ids: ['a-1'], idToken })).toMatchObject({ ok: true, data: { generated: 1 } });
    expect(f.pdfs).toMatchObject([{ folder: 'Mentor', text: 'María Núñez' }]);
    expect(f.matrix[1][7]).toBe(true);
    expect(f.matrix[2].slice(5)).toEqual(['', '']);
    expect(f.alerts).toEqual([]);
    f.acquire.mockReturnValue(false);
    expect(f.post({ action: 'generate', ids: ['b'], idToken })).toEqual({ ok: false, error: 'BUSY' });
  });

  it('returns a sanitized stage code when an unexpected failure happens in a generation phase', () => {
    const f = fixture([person()]);
    f.settings.SPREADSHEET_ID = 'new-sheet';
    f.settings.OUTPUT_ROOT_FOLDER_ID = 'broken-root';
    const originalWarn = f.warn;
    const post = () => {
      const env = {
        PropertiesService: { getScriptProperties: () => ({
          getProperty: (key: string) => f.settings[key],
          getProperties: () => ({ ...f.settings }),
          setProperty: (key: string, value: string) => { f.settings[key] = value; },
          deleteProperty: (key: string) => { delete f.settings[key]; },
        }) },
        SpreadsheetApp: {
          openById: f.open,
          flush: vi.fn(),
        },
        LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: vi.fn() }) },
        DriveApp: {
          getFolderById: (id: string) => {
            if (id === 'broken-root') throw new Error('Permission denied for https://secret.example');
            return { getId: () => id };
          },
          getFileById: vi.fn(),
        },
        SlidesApp: { PageElementType: { SHAPE: 'shape', GROUP: 'group' }, openById: vi.fn() },
        ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s: string) => ({ setMimeType: () => JSON.parse(s) }) },
        UrlFetchApp: { fetch: () => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify(f.access()) }) },
        console: { warn: originalWarn, log: originalWarn },
        e: { postData: { contents: JSON.stringify({ action: 'generate', ids: ['a-1'], idToken }) } },
      };
      return new Function(...Object.keys(env), `${Object.values(sources).join('\n')}\nreturn doPost(e);`)(...Object.values(env));
    };
    expect(post()).toEqual({ ok: false, error: 'GENERATION_FAILED', stage: 'CONFIG_ROOT' });
    expect(f.warn.mock.calls.flat(Infinity).join(' ')).toContain('[CONFIG_ROOT]');
    expect(f.warn.mock.calls.flat(Infinity).join(' ')).not.toContain('https://secret.example');
  });

  it('skips decorative shapes that throw on getText() while still finding {{NOMBRE}}', () => {
    const f = fixture([person()]);
    f.settings.SPREADSHEET_ID = 'new-sheet';
    const post = () => {
      const env = {
        PropertiesService: { getScriptProperties: () => ({
          getProperty: (key: string) => f.settings[key],
          getProperties: () => ({ ...f.settings }),
          setProperty: (key: string, value: string) => { f.settings[key] = value; },
          deleteProperty: (key: string) => { delete f.settings[key]; },
        }) },
        SpreadsheetApp: { openById: f.open, flush: vi.fn() },
        LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: vi.fn() }) },
        DriveApp: {
          getFolderById: (id: string) => ({
            getId: () => id,
            getFoldersByName: (name: string) => {
              const map: Record<string, string[]> = {
                root: ['Participantes', 'Organizacion', 'Mentores-Jurados-Ponentes'],
                Participantes: ['Participante', 'PrimerPuesto', 'SegundoPuesto', 'TercerPuesto'],
                Organizacion: ['Coordinador', 'Director', 'Organizador', 'Voluntario'],
                'Mentores-Jurados-Ponentes': ['Jurado', 'Mentor', 'Ponente'],
              };
              const list = (map[id] || []).filter(child => child === name);
              let i = 0;
              return { hasNext: () => i < list.length, next: () => env.DriveApp.getFolderById(list[i++]) };
            },
            searchFiles: () => ({ hasNext: () => false, next: () => null }),
            getFiles: () => ({ hasNext: () => false, next: () => null }),
            createFile: () => ({ getUrl: () => 'https://drive.google.com/file/d/1/view', setDescription: vi.fn() }),
          }),
          getFileById: () => ({
            makeCopy: () => ({
              getId: () => 'copy-1',
              getAs: () => ({ setName: () => ({}) }),
              setTrashed: vi.fn(),
            }),
          }),
        },
        SlidesApp: {
          PageElementType: { SHAPE: 'shape', GROUP: 'group' },
          openById: () => ({
            saveAndClose: vi.fn(),
            getSlides: () => [{
              getObjectId: () => 'page-0',
              getNotesPage: () => ({ getSpeakerNotesShape: () => ({ getText: () => ({ asString: () => 'mentor' }) }) }),
              getPageElements: () => [
                { getPageElementType: () => 'shape', asShape: () => ({ getText: () => { throw new Error('Shape does not support text'); } }) },
                { getPageElementType: () => 'shape', asShape: () => ({ getText: () => ({ asString: () => '{{NOMBRE}}' }) }) },
              ],
              replaceAllText: (token: string) => token === '{{NOMBRE}}' ? 1 : 0,
              remove: vi.fn(),
            }],
          }),
        },
        ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s: string) => ({ setMimeType: () => JSON.parse(s) }) },
        UrlFetchApp: { fetch: () => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify(f.access()) }) },
        console: { warn: f.warn, log: f.warn },
        e: { postData: { contents: JSON.stringify({ action: 'generate', ids: ['a-1'], idToken }) } },
      };
      return new Function(...Object.keys(env), `${Object.values(sources).join('\n')}\nreturn doPost(e);`)(...Object.values(env));
    };
    expect(post()).toMatchObject({ ok: true, data: { generated: 1, failed: 0 } });
  });

  it('accepts {{NOMBRE_COMPLETO}} and other legacy name placeholders', () => {
    const f = fixture([person()]);
    f.decks.get('deck-2')!.find(slide => slide.note === 'mentor')!.text = '{{NOMBRE_COMPLETO}}';
    expect(f.run()).toMatchObject({ generated: 1, recovered: 0, errors: [] });
    expect(f.pdfs).toMatchObject([{ folder: 'Mentor', text: 'María Núñez', pages: 1 }]);
  });

  it('caches resolved folders/slides incrementally and uses single global DriveApp.searchFiles when available', () => {
    const f = fixture([person('Mentor', '', 'A-1'), person('Mentor', '', 'B-2')]);
    f.settings.SPREADSHEET_ID = 'new-sheet';
    const cacheStore = new Map<string, string>();
    const globalSearch = vi.fn(() => iterator([]));
    const openSlides = vi.fn((id: string) => ({
      saveAndClose: vi.fn(),
      getSlides: () => f.decks.get(id)!.map((slide, i) => ({
        getObjectId: () => `page-${i}`,
        getNotesPage: () => ({ getSpeakerNotesShape: () => ({ getText: () => ({ asString: () => slide.note }) }) }),
        getPageElements: () => [{ getPageElementType: () => 'shape', asShape: () => ({ getText: () => ({ asString: () => slide.text }) }) }],
        replaceAllText: (token: string, value: string) => {
          const parts = slide.text.split(token);
          slide.text = parts.join(value);
          return parts.length - 1;
        },
        remove: () => f.decks.get(id)!.splice(f.decks.get(id)!.indexOf(slide), 1),
      })),
    }));
    const folderFactory = (id: string): Record<string, unknown> => ({
      getId: () => id,
      getFoldersByName: (name: string) => iterator((f.children.get(id) || []).filter(child => child === name).map(folderFactory)),
      getFiles: () => iterator([]),
      searchFiles: vi.fn(() => iterator([])),
      createFile: (blob: { name: string; text: string; pages: number }) => {
        let description = '';
        const pdf = {
          ...blob, folder: id, getName: () => blob.name, getMimeType: () => 'application/pdf',
          getUrl: () => `https://drive.google.com/${id}/${blob.name}`,
          getDescription: () => description, setDescription: (v: string) => { description = v; },
        };
        f.pdfs.push(pdf);
        return pdf;
      },
    });
    const post = (ids: string[]) => {
      const env = {
        PropertiesService: { getScriptProperties: () => ({
          getProperty: (k: string) => f.settings[k],
          getProperties: () => ({ ...f.settings }),
          setProperty: (k: string, v: string) => { f.settings[k] = v; },
          deleteProperty: (k: string) => { delete f.settings[k]; },
        }) },
        CacheService: { getScriptCache: () => ({
          get: (k: string) => cacheStore.get(k) ?? null,
          put: (k: string, v: string) => { cacheStore.set(k, v); },
          remove: (k: string) => { cacheStore.delete(k); },
        }) },
        Utilities: {
          DigestAlgorithm: { SHA_256: 'SHA_256' },
          computeDigest: () => [1, 2, 3, 4],
          base64EncodeWebSafe: () => 'cached-token-digest',
        },
        SpreadsheetApp: { openById: f.open, flush: vi.fn() },
        LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: vi.fn() }) },
        DriveApp: {
          getFolderById: folderFactory,
          getFileById: (id: string) => f.temporary.get(id) || ({ makeCopy: () => f.copies(id) }),
          searchFiles: globalSearch,
        },
        SlidesApp: { PageElementType: { SHAPE: 'shape', GROUP: 'group' }, openById: openSlides },
        ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s: string) => ({ setMimeType: () => JSON.parse(s) }) },
        UrlFetchApp: { fetch: () => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify(f.access()) }) },
        console: { warn: f.warn, log: f.warn },
        e: { postData: { contents: JSON.stringify({ action: 'generate', ids, idToken }) } },
      };
      return new Function(...Object.keys(env), `${Object.values(sources).join('\n')}\nreturn doPost(e);`)(...Object.values(env));
    };

    expect(post(['a-1'])).toMatchObject({ ok: true, data: { generated: 1 } });
    expect(globalSearch).toHaveBeenCalledTimes(1);
    // First call opened template deck-2 + copy-deck-2 (2 calls)
    expect(openSlides).toHaveBeenCalledTimes(2);

    expect(post(['b-2'])).toMatchObject({ ok: true, data: { generated: 1 } });
    expect(globalSearch).toHaveBeenCalledTimes(2);
    // Second call hit cache: skipped opening template deck-2, only opened copy-deck-2 (+1 call)
    expect(openSlides).toHaveBeenCalledTimes(3);
  });
});

describe('Certificates 2026 bound menu actions', () => {
  it('writes one PDF and records its exact destination, with no duplicate on repeat', () => {
    const f = fixture();
    expect(f.run()).toMatchObject({ generated: 1, recovered: 0, errors: [] });
    expect(f.pdfs).toMatchObject([{ folder: 'Mentor', name: 'CERTIFICADO - MARÍA NÚÑEZ - MENTOR.pdf', text: 'María Núñez', pages: 1 }]);
    expect(f.matrix[1].slice(5)).toEqual(['Generado', f.pdfs[0].getUrl()]);
    expect(f.removed).toHaveBeenCalledWith(true);
    expect(f.run()).toMatchObject({ generated: 0, skipped: 1, errors: [] });
    expect(f.pdfs).toHaveLength(1);
  });

  it('previews without writes and generates all 11 roles and placements independently of slide order', () => {
    const cases = [
      ['Participante', '', 'Participante'],
      ['Ganador', 'Primer puesto', 'PrimerPuesto'],
      ['Ganador', 'Segundo puesto', 'SegundoPuesto'],
      ['Ganador', 'Tercer puesto', 'TercerPuesto'],
      ['Coordinador', 'Marketing', 'Coordinador'],
      ['Director', 'Logística', 'Director'],
      ['Organizador', 'Directiva', 'Organizador'],
      ['Voluntario', 'Alianzas', 'Voluntario'],
      ['Jurado', '', 'Jurado'],
      ['Mentor', '', 'Mentor'],
      ['Ponente', '', 'Ponente'],
    ];
    const f = fixture(cases.map(([role, area], i) => person(role, area, 'row-' + i)));
    expect(f.run('validateBatch')).toEqual({ selected: 11, errors: [] });
    expect(f.copies).not.toHaveBeenCalled();
    expect(f.writes).not.toHaveBeenCalled();
    expect(f.run()).toMatchObject({ generated: 11, errors: [] });
    expect(f.pdfs.map(pdf => [pdf.folder, pdf.text, pdf.pages])).toEqual(cases.map(([, , folder]) => [folder, 'María Núñez', 1]));
    expect(f.matrix.slice(1).map(row => row.slice(5))).toEqual(f.pdfs.map(pdf => ['Generado', pdf.getUrl()]));
  });

  it.each(['missing placement', 'rank used as role', 'duplicate ID', 'missing folder', 'duplicate folder', 'duplicate slide', 'no name field', 'duplicate name field'])(
    'rejects the whole batch with no writes or copies: %s', problem => {
      const f = fixture([person(), person('Ganador', 'Primer puesto', 'other')]);
      if (problem === 'missing placement') f.matrix[2][3] = '';
      if (problem === 'rank used as role') f.matrix[2][2] = 'primer_puesto';
      if (problem === 'duplicate ID') f.matrix[2][0] = 'a-1';
      if (problem === 'missing folder') f.children.set('Participantes', []);
      if (problem === 'duplicate folder') f.children.get('Participantes')!.push('PrimerPuesto');
      if (problem === 'duplicate slide') f.decks.get('deck-0')!.push({ note: 'primer_puesto', text: '{{NOMBRE}}' });
      if (problem === 'no name field') f.decks.get('deck-0')!.find(slide => slide.note === 'primer_puesto')!.text = 'No name';
      if (problem === 'duplicate name field') f.decks.get('deck-0')!.find(slide => slide.note === 'primer_puesto')!.text = '{{NOMBRE}} {{NOMBRE}}';
      expect(f.run()).toMatchObject({ generated: 0, errors: [expect.any(String)] });
      expect(f.copies).not.toHaveBeenCalled();
      expect(f.writes).not.toHaveBeenCalled();
      expect(f.pdfs).toHaveLength(0);
    },
  );

  it('recovers a Drive PDF after a roster write failure without rendering again', () => {
    const f = fixture();
    f.writes.mockImplementationOnce(() => { throw new Error('Unavailable'); });
    expect(f.run()).toMatchObject({ generated: 0, recovered: 0, errors: ['a-1: Unavailable'] });
    expect(f.pdfs).toHaveLength(1);
    expect(f.matrix[1].slice(5)).toEqual(['', '']);
    expect(f.run()).toMatchObject({ generated: 0, recovered: 1, errors: [] });
    expect(f.copies).toHaveBeenCalledOnce();
    expect(f.matrix[1].slice(5)).toEqual(['Generado', f.pdfs[0].getUrl()]);
  });

  it('does not start a second generation while the lock is held', () => {
    const f = fixture();
    f.acquire.mockReturnValue(false);
    expect(f.run()).toMatchObject({ generated: 0, errors: ['Another certificate batch is running.'] });
    expect(f.release).not.toHaveBeenCalled();
    expect(f.copies).not.toHaveBeenCalled();
    expect(f.writes).not.toHaveBeenCalled();
  });

  it('rejects a boolean stable ID before any write or copy', () => {
    const f = fixture();
    f.matrix[1][0] = true;
    const before = JSON.stringify(f.matrix);
    const errors = ['Missing or invalid certificate ID at row 2.'];
    expect(f.run('validateBatch')).toEqual({ selected: 0, errors });
    expect(f.run()).toMatchObject({ generated: 0, errors });
    expect(JSON.stringify(f.matrix)).toBe(before);
    expect(f.writes).not.toHaveBeenCalled();
    expect(f.copies).not.toHaveBeenCalled();
  });

  it('rejects numeric IDs but preserves leading zeros in text IDs', () => {
    const f = fixture();
    f.matrix[1][0] = 123;
    expect(f.run('validateBatch')).toEqual({
      selected: 0, errors: ['Missing or invalid certificate ID at row 2.'],
    });
    expect(f.pdfs).toHaveLength(0);
    f.matrix[1][0] = '001';
    expect(f.run()).toMatchObject({ generated: 1, errors: [] });
    expect(f.pdfs).toMatchObject([{ name: 'CERTIFICADO - MARÍA NÚÑEZ - MENTOR.pdf' }]);
  });

  it('does not recover a same-name PDF without an issuance stamp', () => {
    const f = fixture();
    f.writes.mockImplementationOnce(() => { throw new Error('URL unavailable'); });
    expect(f.run()).toMatchObject({ errors: ['a-1: URL unavailable'] });
    vi.spyOn(f.pdfs[0], 'getDescription').mockReturnValue('');
    expect(f.run()).toMatchObject({
      generated: 0, recovered: 0, errors: ['Conflicting output for certificate a-1.'],
    });
    expect(f.matrix[1].slice(5)).toEqual(['', '']);
    expect(f.pdfs).toHaveLength(1);
  });

  it('does not link a stale PDF after a recipient name correction between runs', () => {
    const f = fixture();
    f.writes.mockImplementationOnce(() => { throw new Error('URL unavailable'); });
    expect(f.run()).toMatchObject({ errors: ['a-1: URL unavailable'] });
    f.matrix[1][1] = 'María Núñez Rojas';
    expect(f.run()).toMatchObject({ generated: 1, recovered: 0, errors: [] });
    expect(f.pdfs).toMatchObject([
      { name: 'CERTIFICADO - MARÍA NÚÑEZ - MENTOR.pdf', text: 'María Núñez' },
      { name: 'CERTIFICADO - MARÍA NÚÑEZ ROJAS - MENTOR.pdf', text: 'María Núñez Rojas' },
    ]);
    expect(f.matrix[1].slice(5)).toEqual(['Generado', f.pdfs[1].getUrl()]);
    expect(f.copies).toHaveBeenCalledTimes(2);
  });

  it('cleans its orphaned temporary copy on rerun without creating another PDF', () => {
    const f = fixture();
    f.removed.mockImplementationOnce(() => { throw new Error('trash unavailable'); });
    expect(f.run()).toMatchObject({ generated: 1, warnings: [expect.stringContaining('trash unavailable')] });
    expect(f.temporary.get('copy-deck-2')?.isTrashed()).toBe(false);
    expect(f.run()).toMatchObject({ generated: 0, skipped: 1, errors: [], warnings: [] });
    expect(f.temporary.get('copy-deck-2')?.isTrashed()).toBe(true);
    expect(f.copies).toHaveBeenCalledOnce();
    expect(f.pdfs).toHaveLength(1);
  });

  it('reuses a single temporary Slides copy for same-label certificates in one batch', () => {
    const f = fixture([
      ['m-1', 'Ana Torres', 'Mentor', '', true, '', ''],
      ['m-2', 'Luis Ramos', 'Mentor', '', true, '', ''],
      ['m-3', 'Sofía Vega', 'Mentor', '', true, '', ''],
    ]);
    expect(f.run()).toMatchObject({ generated: 3, recovered: 0, errors: [], warnings: [] });
    expect(f.copies).toHaveBeenCalledTimes(1);
    expect(f.removed).toHaveBeenCalledTimes(1);
    expect(f.removed).toHaveBeenCalledWith(true);
    expect(f.pdfs.map(pdf => [pdf.name, pdf.text, pdf.pages])).toEqual([
      ['CERTIFICADO - ANA TORRES - MENTOR.pdf', 'Ana Torres', 1],
      ['CERTIFICADO - LUIS RAMOS - MENTOR.pdf', 'Luis Ramos', 1],
      ['CERTIFICADO - SOFÍA VEGA - MENTOR.pdf', 'Sofía Vega', 1],
    ]);
    expect(f.matrix.slice(1).map(row => row.slice(5))).toEqual(f.pdfs.map(pdf => ['Generado', pdf.getUrl()]));
  });
});
