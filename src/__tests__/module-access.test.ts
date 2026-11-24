import { describe, expect, it } from 'vitest';
import {
  APP_MODULES,
  APP_MODULE_META,
  findUserAccess,
  firstAllowedModule,
  hasModule,
  isTruthyCell,
  parseUserAccessRow,
} from '../domain/models/module-access.model';

const HEADERS = ['email', 'activo', 'asistencias', 'certificados', 'comunicados', 'entregables'];

describe('Module access - parseUserAccessRow', () => {
  it('grants only the modules marked truthy', () => {
    const access = parseUserAccessRow(HEADERS, ['Ana@Example.com ', true, 'TRUE', '', 'no', 'x']);
    expect(access).toEqual({ email: 'ana@example.com', modules: ['asistencias', 'entregables'] });
  });

  it('returns null for inactive users', () => {
    expect(parseUserAccessRow(HEADERS, ['a@x.com', false, true, true, true, true])).toBeNull();
    expect(parseUserAccessRow(HEADERS, ['a@x.com', '', true, true, true, true])).toBeNull();
    expect(parseUserAccessRow(HEADERS, ['a@x.com', 'FALSE', true, true, true, true])).toBeNull();
  });

  it('returns null for missing or blank email', () => {
    expect(parseUserAccessRow(HEADERS, ['   ', true, true, true, true, true])).toBeNull();
    expect(parseUserAccessRow(HEADERS, [null, true, true, true, true, true])).toBeNull();
    expect(parseUserAccessRow(['activo', 'asistencias'], [true, true])).toBeNull();
  });

  it('returns null when the activo column is missing', () => {
    expect(parseUserAccessRow(['email', 'asistencias'], ['a@x.com', true])).toBeNull();
  });

  it('does not grant modules whose column is missing or whose cell is out of range', () => {
    const access = parseUserAccessRow(['email', 'activo', 'certificados'], ['a@x.com', true, true]);
    expect(access?.modules).toEqual(['certificados']);
    const shortRow = parseUserAccessRow(HEADERS, ['a@x.com', true]);
    expect(shortRow?.modules).toEqual([]);
  });

  it('matches headers case, accent and whitespace insensitively', () => {
    const headers = ['  EMAIL ', 'Activo', 'Asistencías', 'CERTIFICADOS', ' Comunicados  ', 'Entregables'];
    const access = parseUserAccessRow(headers, ['a@x.com', 'sí', 1, 'Verdadero', ' si ', 'X']);
    expect(access?.modules).toEqual(['asistencias', 'certificados', 'comunicados', 'entregables']);
  });

  it('ignores unknown extra columns', () => {
    const headers = ['nombre', 'email', 'activo', 'admin', 'entregables'];
    const access = parseUserAccessRow(headers, ['Ana', 'a@x.com', true, true, true]);
    expect(access).toEqual({ email: 'a@x.com', modules: ['entregables'] });
  });
});

describe('Module access - isTruthyCell', () => {
  it.each([true, 'TRUE', 'true', 'VERDADERO', '1', 1, 'x', 'X', 'sí', 'SÍ', 'si', '  true  '])(
    'treats %j as truthy',
    (value) => {
      expect(isTruthyCell(value)).toBe(true);
    },
  );

  it.each([false, 'FALSE', 'no', '0', 0, 2, '', '   ', null, undefined, 'yes', 'ok', {}, []])(
    'treats %j as not granted',
    (value) => {
      expect(isTruthyCell(value)).toBe(false);
    },
  );
});

describe('Module access - findUserAccess', () => {
  const rows = [
    ['other@x.com', true, true, true, true, true],
    ['ana@example.com', true, false, true, false, false],
  ];

  it('finds the user by normalized email', () => {
    expect(findUserAccess(HEADERS, rows, '  ANA@example.com ')).toEqual({
      email: 'ana@example.com',
      modules: ['certificados'],
    });
  });

  it('returns null for unknown or blank email', () => {
    expect(findUserAccess(HEADERS, rows, 'nobody@x.com')).toBeNull();
    expect(findUserAccess(HEADERS, rows, '')).toBeNull();
  });

  it('lets the first matching row decide, so an inactive row is not overridden by a later duplicate', () => {
    const dupRows = [
      ['ana@example.com', false, true, true, true, true],
      ['ana@example.com', true, true, true, true, true],
    ];
    expect(findUserAccess(HEADERS, dupRows, 'ana@example.com')).toBeNull();
  });
});

describe('Module access - hasModule & firstAllowedModule', () => {
  it('checks granted modules', () => {
    const access = { email: 'a@x.com', modules: ['comunicados' as const] };
    expect(hasModule(access, 'comunicados')).toBe(true);
    expect(hasModule(access, 'asistencias')).toBe(false);
    expect(hasModule(null, 'asistencias')).toBe(false);
  });

  it('returns the first allowed module in APP_MODULES order', () => {
    expect(firstAllowedModule({ email: 'a@x.com', modules: ['entregables', 'certificados'] })).toBe('certificados');
    expect(firstAllowedModule({ email: 'a@x.com', modules: [] })).toBeNull();
    expect(firstAllowedModule(null)).toBeNull();
  });

  it('exposes metadata with routes for every module', () => {
    expect(APP_MODULES.map((id) => APP_MODULE_META[id].path)).toEqual([
      '/asistencias',
      '/certificados',
      '/comunicados',
      '/entregables',
    ]);
  });
});
