import { describe, expect, it, vi } from 'vitest';

// Apps Script evaluates every .gs file of the project in one global scope.
const scriptFiles = import.meta.glob<string>('../../apps-script/access/*.gs', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const source = Object.keys(scriptFiles)
  .sort()
  .map((path) => scriptFiles[path])
  .join('\n');

const CLIENT_ID = 'client-123.apps.googleusercontent.com';
const NOW_SECONDS = Math.floor(Date.now() / 1000);

type Row = unknown[];
type Sheets = Record<string, Record<string, Row[]>>; // spreadsheetId -> sheetName -> values

interface TokenInfo {
  status?: number;
  body?: Record<string, unknown>;
}

interface FormItemMock {
  title: string;
  type: string;
  setChoiceValues: ReturnType<typeof vi.fn>;
}

interface Env {
  properties?: Record<string, string>;
  sheets?: Sheets;
  token?: TokenInfo;
  forms?: Record<string, FormItemMock[]>;
}

const validTokenBody = (overrides: Record<string, unknown> = {}) => ({
  aud: CLIENT_ID,
  iss: 'https://accounts.google.com',
  email: 'Admin@Example.com',
  email_verified: 'true',
  exp: String(NOW_SECONDS + 3600),
  ...overrides,
});

const defaultProperties: Record<string, string> = {
  GOOGLE_CLIENT_ID: CLIENT_ID,
  ACCESS_SPREADSHEET_ID: 'access-ss',
  LIENZOS_FORM_ID: 'lienzos-form',
  LIENZOS_SPREADSHEET_ID: 'lienzos-ss',
  FICHA_TECNICA_FORM_ID: 'ficha-form',
  FICHA_TECNICA_SPREADSHEET_ID: 'ficha-ss',
  PITCH_FORM_ID: 'pitch-form',
  PITCH_SPREADSHEET_ID: 'pitch-ss',
};

const usersSheet: Row[] = [
  ['Email', 'Activo', 'Asistencias', 'Certificados', 'Comunicados', 'Entregables'],
  ['admin@example.com', true, true, false, 'x', true],
  ['viewer@example.com', true, true, false, false, false],
  ['inactive@example.com', false, true, true, true, true],
];

const teamsSheet: Row[] = [['Equipo'], ['Alfa'], ['  Beta  '], [''], ['alfa'], ['Gamma']];

const defaultSheets = (): Sheets => ({
  'access-ss': { Usuarios: usersSheet, Equipos: teamsSheet },
  'lienzos-ss': {
    Form_Responses: [
      ['Marca temporal', 'Equipo', '1. 5 WHYS', '3.  Skateholder   Map'],
      [new Date('2026-11-20T10:00:00Z'), 'Alfa', 'https://drive/a1, https://drive/a2 ,', 'https://drive/s1'],
    ],
  },
  'ficha-ss': {
    Form_Responses: [
      ['Marca temporal', 'Equipo', 'Ficha Técnica – Banco de Soluciones'],
      [new Date('2026-11-21T10:00:00Z'), 'Beta', 'https://drive/f1'],
    ],
  },
  'pitch-ss': {
    Form_Responses: [['Marca temporal', 'Equipo', 'Presentación del pitch final']],
  },
});

function createEnv(env: Env = {}) {
  const properties = env.properties ?? defaultProperties;
  const sheets = env.sheets ?? defaultSheets();
  const token = env.token ?? { status: 200, body: validTokenBody() };
  const forms = env.forms ?? {};
  const cacheStore = new Map<string, string>();

  const fetch = vi.fn(() => ({
    getResponseCode: () => token.status ?? 200,
    getContentText: () => JSON.stringify(token.body ?? {}),
  }));

  const getProperties = vi.fn(() => ({ ...properties }));
  const fullReads = vi.fn();
  const mockSheet = (values: unknown[][]) => ({
    getDataRange: () => ({
      getValues: () => {
        fullReads();
        return values;
      },
    }),
    getLastColumn: () => values.reduce((max, row) => Math.max(max, row.length), 0),
    getRange: (_row: number, _col: number, _rows: number, cols: number) => ({
      getValues: () => [(values[0] ?? []).slice(0, cols)],
    }),
  });
  const openById = vi.fn((id: string) => ({
    getSheetByName: (name: string) => {
      const values = sheets[id]?.[name];
      return values ? mockSheet(values) : null;
    },
    getSheets: () => Object.values(sheets[id] ?? {}).map(mockSheet),
  }));

  const globals = {
    PropertiesService: {
      getScriptProperties: () => ({ getProperties }),
    },
    SpreadsheetApp: { openById },
    CacheService: {
      getScriptCache: () => ({
        get: (key: string) => cacheStore.get(key) ?? null,
        put: (key: string, value: string) => void cacheStore.set(key, value),
        remove: (key: string) => void cacheStore.delete(key),
      }),
    },
    UrlFetchApp: { fetch },
    ContentService: {
      MimeType: { JSON: 'application/json', JAVASCRIPT: 'application/javascript' },
      createTextOutput: (content: string) => ({ setMimeType: (mime: string) => ({ content, mime }) }),
    },
    FormApp: {
      ItemType: { LIST: 'LIST', MULTIPLE_CHOICE: 'MULTIPLE_CHOICE', TEXT: 'TEXT' },
      openById: (id: string) => ({
        getItems: () =>
          (forms[id] ?? []).map((item) => ({
            getTitle: () => item.title,
            getType: () => item.type,
            asListItem: () => item,
            asMultipleChoiceItem: () => item,
          })),
      }),
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      computeDigest: (_algorithm: string, value: string) =>
        // Deterministic fake digest returning signed bytes like the real API.
        Array.from(value).map((char) => (char.charCodeAt(0) % 256) - 128),
    },
    ScriptApp: { getProjectTriggers: () => [], newTrigger: vi.fn() },
    console: { log: vi.fn(), error: vi.fn() },
  };

  const names = Object.keys(globals);
  const factory = new Function(
    ...names,
    `${source}; return { doGet: doGet, syncTeamsToForms: syncTeamsToForms, onTeamsSheetEdit: onTeamsSheetEdit };`
  );
  const api = factory(...names.map((n) => globals[n as keyof typeof globals])) as {
    doGet: (e: unknown) => { content: string; mime: string };
    syncTeamsToForms: () => Record<string, unknown>;
    onTeamsSheetEdit: (e?: unknown) => void;
  };

  const call = (parameter: Record<string, string>) => {
    const result = api.doGet({ parameter });
    return { ...result, body: JSON.parse(result.content) };
  };

  return { ...api, call, fetch, cacheStore, globals, getProperties, openById, fullReads };
}

describe('access Apps Script: token verification', () => {
  const cases: Array<[string, TokenInfo]> = [
    ['wrong audience', { status: 200, body: validTokenBody({ aud: 'other-client' }) }],
    ['expired token', { status: 200, body: validTokenBody({ exp: String(NOW_SECONDS - 10) }) }],
    ['unverified email', { status: 200, body: validTokenBody({ email_verified: 'false' }) }],
    ['wrong issuer', { status: 200, body: validTokenBody({ iss: 'evil.example.com' }) }],
    ['non-200 response', { status: 400, body: { error: 'invalid_token' } }],
  ];

  it.each(cases)('rejects %s with INVALID_TOKEN', (_label, token) => {
    const { call } = createEnv({ token });
    expect(call({ action: 'getMyAccess', idToken: 'tok' }).body).toEqual({ ok: false, error: 'INVALID_TOKEN' });
  });

  it('rejects a missing token without calling tokeninfo', () => {
    const { call, fetch } = createEnv();
    expect(call({ action: 'getMyAccess' }).body).toEqual({ ok: false, error: 'INVALID_TOKEN' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('caches a successful verification and does not refetch', () => {
    const { call, fetch } = createEnv();
    call({ action: 'getMyAccess', idToken: 'tok' });
    call({ action: 'getMyAccess', idToken: 'tok' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('reports CONFIG_MISSING with the key name', () => {
    const { GOOGLE_CLIENT_ID: _omit, ...rest } = defaultProperties;
    const { call } = createEnv({ properties: rest });
    expect(call({ action: 'getMyAccess', idToken: 'tok' }).body).toEqual({
      ok: false,
      error: 'CONFIG_MISSING',
      key: 'GOOGLE_CLIENT_ID',
    });
  });
});

describe('access Apps Script: getMyAccess', () => {
  it('returns the normalized email and granted modules in canonical order', () => {
    const { call } = createEnv();
    expect(call({ action: 'getMyAccess', idToken: 'tok' }).body).toEqual({
      ok: true,
      email: 'admin@example.com',
      modules: ['asistencias', 'comunicados', 'entregables'],
    });
  });

  it.each(['unknown@example.com', 'inactive@example.com'])('returns FORBIDDEN for %s', (email) => {
    const { call } = createEnv({ token: { status: 200, body: validTokenBody({ email }) } });
    expect(call({ action: 'getMyAccess', idToken: 'tok' }).body).toEqual({ ok: false, error: 'FORBIDDEN' });
  });

  it('denies everyone when the activo column is missing', () => {
    const sheets = defaultSheets();
    sheets['access-ss'].Usuarios = [['email', 'entregables'], ['admin@example.com', true]];
    const { call } = createEnv({ sheets });
    expect(call({ action: 'getMyAccess', idToken: 'tok' }).body.error).toBe('FORBIDDEN');
  });
});

describe('access Apps Script: deliverablesStatus', () => {
  it('is forbidden without the entregables module', () => {
    const { call } = createEnv({ token: { status: 200, body: validTokenBody({ email: 'viewer@example.com' }) } });
    expect(call({ action: 'deliverablesStatus', idToken: 'tok' }).body).toEqual({ ok: false, error: 'FORBIDDEN' });
  });

  it('returns raw submissions mapped by normalized headers', () => {
    const { call } = createEnv();
    const { body } = call({ action: 'deliverablesStatus', idToken: 'tok' });

    expect(body.ok).toBe(true);
    expect(typeof body.generatedAt).toBe('string');
    expect(body.teams).toEqual([
      { code: 'Alfa', name: '', members: [] },
      { code: 'Beta', name: '', members: [] },
      { code: 'Gamma', name: '', members: [] },
    ]);

    const [lienzos] = body.deliverables.lienzos;
    expect(lienzos.team).toBe('Alfa');
    expect(lienzos.submittedAt).toBe('2026-11-20T10:00:00.000Z');
    expect(lienzos.files['5-whys']).toEqual(['https://drive/a1', 'https://drive/a2']);
    expect(lienzos.files['stakeholder-map']).toEqual(['https://drive/s1']);
    expect(lienzos.files.hmw).toEqual([]);

    expect(body.deliverables['ficha-tecnica']).toEqual([
      { team: 'Beta', submittedAt: '2026-11-21T10:00:00.000Z', files: { 'ficha-tecnica': ['https://drive/f1'] } },
    ]);
    expect(body.deliverables.pitch).toEqual([]);
  });

  it('reports missing item headers in warnings without crashing', () => {
    const { call } = createEnv();
    const { body } = call({ action: 'deliverablesStatus', idToken: 'tok' });
    const missing = body.warnings.map((w: { missingHeader: string }) => w.missingHeader);

    expect(body.warnings).toContainEqual({ deliverableId: 'lienzos', missingHeader: '2. HMW (¿Como podríamos?)' });
    expect(missing).not.toContain('1. 5 WHYS');
    expect(missing).not.toContain('3. Skateholder Map');
    expect(missing).not.toContain('Ficha técnica - Banco de soluciones');
  });

  it('finds the response tab by its headers when it is not named Form_Responses', () => {
    const sheets = defaultSheets();
    sheets['lienzos-ss'] = {
      Notas: [['Comentarios'], ['algo']],
      'Respuestas de formulario 1': sheets['lienzos-ss'].Form_Responses,
    };
    const { call, fullReads } = createEnv({ sheets });
    const { body } = call({ action: 'deliverablesStatus', idToken: 'tok' });

    expect(body.deliverables.lienzos).toHaveLength(1);
    expect(body.deliverables.lienzos[0].team).toBe('Alfa');
    // Usuarios, Equipos and the three response tabs: "Notas" is probed by header only.
    expect(fullReads).toHaveBeenCalledTimes(5);
    expect(body.warnings).not.toContainEqual({ deliverableId: 'lienzos', missingSheet: 'Form_Responses' });
  });

  it('warns missingSheet when no tab has the response headers', () => {
    const sheets = defaultSheets();
    sheets['pitch-ss'] = { Hoja1: [['Otra cosa']] };
    const { call } = createEnv({ sheets });
    const { body } = call({ action: 'deliverablesStatus', idToken: 'tok' });

    expect(body.deliverables.pitch).toEqual([]);
    expect(body.warnings).toContainEqual({ deliverableId: 'pitch', missingSheet: 'Form_Responses' });
  });
});

describe('access Apps Script: syncTeamsToForms', () => {
  const formItem = (title: string, type: string): FormItemMock => ({ title, type, setChoiceValues: vi.fn() });

  it('sets the team list on the Equipo dropdown of each form', () => {
    const lienzosTeam = formItem(' equipo ', 'LIST');
    const lienzosOther = formItem('Equipo', 'TEXT');
    const fichaTeam = formItem('Equipo', 'MULTIPLE_CHOICE');
    const { syncTeamsToForms, cacheStore } = createEnv({
      forms: { 'lienzos-form': [lienzosOther, lienzosTeam], 'ficha-form': [fichaTeam], 'pitch-form': [] },
    });
    cacheStore.set('deliverables:status', '{"ok":true}');

    const summary = syncTeamsToForms();

    expect(lienzosTeam.setChoiceValues).toHaveBeenCalledWith(['Alfa', 'Beta', 'Gamma']);
    expect(lienzosOther.setChoiceValues).not.toHaveBeenCalled();
    expect(fichaTeam.setChoiceValues).toHaveBeenCalledWith(['Alfa', 'Beta', 'Gamma']);
    expect(summary.forms).toEqual([
      { deliverableId: 'lienzos', status: 'updated' },
      { deliverableId: 'ficha-tecnica', status: 'updated' },
      { deliverableId: 'pitch', status: 'question_not_found' },
    ]);
    expect(cacheStore.has('deliverables:status')).toBe(false);
  });

  it('skips without touching forms when there are no teams', () => {
    const sheets = defaultSheets();
    sheets['access-ss'].Equipos = [['Equipo'], ['']];
    const dropdown = formItem('Equipo', 'LIST');
    const { syncTeamsToForms } = createEnv({ sheets, forms: { 'lienzos-form': [dropdown] } });

    const summary = syncTeamsToForms();

    expect(summary).toMatchObject({ skipped: true, reason: 'NO_TEAMS' });
    expect(dropdown.setChoiceValues).not.toHaveBeenCalled();
  });

  it('reads structured Equipos + Integrantes, skips inactive teams, and formats composite form labels', () => {
    const sheets = defaultSheets();
    sheets['access-ss'].Equipos = [
      ['CODIGO', 'NOMBRE', 'ACTIVO'],
      ['Grupo 1', 'X', true],
      ['Grupo 2', '', true],
      ['Grupo 3', 'Inactivo', false],
    ];
    sheets['access-ss'].Integrantes = [
      ['CODIGO_EQUIPO', 'NOMBRE', 'ROL'],
      ['Grupo 1', 'Ana Pérez', 'Líder'],
      ['Grupo 1', 'Luis Gómez', 'Integrante'],
      ['Grupo 2', 'Carla Ruiz', ''],
    ];

    const lienzosTeam = formItem('Equipo', 'LIST');
    const { call, syncTeamsToForms, onTeamsSheetEdit, cacheStore } = createEnv({
      sheets,
      forms: { 'lienzos-form': [lienzosTeam], 'ficha-form': [], 'pitch-form': [] },
    });

    const { body } = call({ action: 'deliverablesStatus', idToken: 'tok' });
    expect(body.teams).toEqual([
      {
        code: 'Grupo 1',
        name: 'X',
        members: [
          { name: 'Ana Pérez', role: 'Líder' },
          { name: 'Luis Gómez', role: 'Integrante' },
        ],
      },
      {
        code: 'Grupo 2',
        name: '',
        members: [{ name: 'Carla Ruiz', role: '' }],
      },
    ]);

    syncTeamsToForms();
    expect(lienzosTeam.setChoiceValues).toHaveBeenCalledWith(['Grupo 1 — X', 'Grupo 2']);

    // Editing Integrantes clears deliverables cache without touching forms.
    lienzosTeam.setChoiceValues.mockClear();
    cacheStore.set('deliverables:status', '{"ok":true}');
    onTeamsSheetEdit({ range: { getSheet: () => ({ getName: () => 'Integrantes' }) } });
    expect(cacheStore.has('deliverables:status')).toBe(false);
    expect(lienzosTeam.setChoiceValues).not.toHaveBeenCalled();

    // Editing Equipos re-syncs forms automatically.
    onTeamsSheetEdit({ range: { getSheet: () => ({ getName: () => 'Equipos' }) } });
    expect(lienzosTeam.setChoiceValues).toHaveBeenCalledWith(['Grupo 1 — X', 'Grupo 2']);
  });
});

describe('access Apps Script: routing and response', () => {
  it('returns UNKNOWN_ACTION for unregistered actions', () => {
    const { call } = createEnv();
    expect(call({ action: 'syncTeamsToForms' }).body).toEqual({ ok: false, error: 'UNKNOWN_ACTION' });
    expect(call({ action: 'toString' }).body).toEqual({ ok: false, error: 'UNKNOWN_ACTION' });
  });

  it('wraps JSONP for a valid callback', () => {
    const { doGet } = createEnv();
    const result = doGet({ parameter: { action: 'nope', callback: 'cb_1' } });
    expect(result.mime).toBe('application/javascript');
    expect(result.content).toBe('cb_1({"ok":false,"error":"UNKNOWN_ACTION"});');
  });

  it('falls back to JSON for an invalid callback name', () => {
    const { doGet } = createEnv();
    const result = doGet({ parameter: { action: 'nope', callback: 'alert(1)//' } });
    expect(result.mime).toBe('application/json');
    expect(JSON.parse(result.content)).toEqual({ ok: false, error: 'UNKNOWN_ACTION' });
  });

  it('reports SPREADSHEET_UNAVAILABLE naming the property when a spreadsheet cannot be opened', () => {
    const env = createEnv();
    // The mocked global object is shared by reference with the evaluated script.
    env.openById.mockImplementation(() => {
      throw new Error('boom secret');
    });
    const { body, content } = env.call({ action: 'getMyAccess', idToken: 'tok' });
    expect(body).toEqual({ ok: false, error: 'SPREADSHEET_UNAVAILABLE', key: 'ACCESS_SPREADSHEET_ID' });
    expect(content).not.toContain('secret');
    expect(env.globals.console.error).toHaveBeenCalled();
  });

  it('hides internal error details behind INTERNAL_ERROR', () => {
    const env = createEnv();
    env.openById.mockImplementation(() => ({
      getSheetByName: () => {
        throw new Error('boom secret');
      },
      getSheets: () => [],
    }));
    const { body, content } = env.call({ action: 'getMyAccess', idToken: 'tok' });
    expect(body).toEqual({ ok: false, error: 'INTERNAL_ERROR' });
    expect(content).not.toContain('secret');
    expect(env.globals.console.error).toHaveBeenCalled();
  });

  it('loads every script file', () => {
    expect(Object.keys(scriptFiles).map((path) => path.split('/').pop()).sort()).toEqual([
      'Access.gs',
      'Auth.gs',
      'Config.gs',
      'Deliverables.gs',
      'TeamsSync.gs',
      'Utils.gs',
      'WebApp.gs',
    ]);
  });

  it('reads properties once and opens each spreadsheet once per request', () => {
    const env = createEnv();
    expect(env.call({ action: 'deliverablesStatus', idToken: 'tok' }).body.ok).toBe(true);
    expect(env.getProperties).toHaveBeenCalledTimes(1);
    const openedIds = env.openById.mock.calls.map(([id]) => id);
    expect(openedIds.sort()).toEqual(['access-ss', 'ficha-ss', 'lienzos-ss', 'pitch-ss']);

    // A new request starts fresh, so sheet edits apply immediately.
    env.call({ action: 'getMyAccess', idToken: 'tok' });
    expect(env.getProperties).toHaveBeenCalledTimes(2);
  });

  it('reports SHEET_NOT_FOUND when the users sheet is missing', () => {
    const { call } = createEnv({ sheets: {} });
    expect(call({ action: 'getMyAccess', idToken: 'tok' }).body).toEqual({ ok: false, error: 'SHEET_NOT_FOUND' });
  });
});
