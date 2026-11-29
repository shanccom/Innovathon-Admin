import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { GoogleOAuthProvider } from '@react-oauth/google';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AUTH_CONFIG } from '../infrastructure/config/auth.config';
import {
  parseJwt,
  decodeBase64Url,
  getStoredUser,
  processLoginCredential,
  revalidateSession,
  AuthContext,
} from '../application/context/AuthContext';
import { LoginPage } from '../presentation/pages/login/LoginPage';
import { UnauthorizedPage } from '../presentation/pages/unauthorized/UnauthorizedPage';
import { AuthUser } from '../domain/models/auth-user.model';
import { AccessError, AccessErrorCode } from '../domain/models/access-error.model';
import { AppModuleId, UserAccess } from '../domain/models/module-access.model';
import { UserAccessRepository } from '../domain/repositories/user-access.repository';
import {
  AppsScriptUserAccessRepository,
  parseAccessResponse,
} from '../infrastructure/repositories/apps-script-user-access.repository';
import {
  canSeeDashboard,
  firstAllowedPath,
  resolveModuleRedirect,
  resolvePostLoginPath,
  visibleModules,
} from '../presentation/components/auth/module-routing';

// Mock storage for Node/Vitest test environment
function createStorageMock() {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, value: string) => {
      store[key] = String(value);
    },
    removeItem: (key: string) => {
      delete store[key];
    },
    clear: () => {
      store = {};
    },
  };
}

const mockStorage = createStorageMock();
(globalThis as unknown as { localStorage: unknown }).localStorage = mockStorage;

declare const Buffer: {
  from: (data: string | Uint8Array, encoding?: string) => { toString: (encoding?: string) => string };
};

// Helper to create valid JWT string for tests
function createMockJwt(payload: Record<string, unknown>): string {
  const header = { alg: 'RS256', typ: 'JWT' };
  const encode = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString('base64url');
  return `${encode(header)}.${encode(payload)}.mocksignature`;
}

const futureExp = () => Math.floor(Date.now() / 1000) + 3600;

function grantingRepository(modules: AppModuleId[], email = 'admin@innovathon.pe'): UserAccessRepository {
  return { getMyAccess: vi.fn(async (): Promise<UserAccess> => ({ email, modules })) };
}

function failingRepository(error: unknown): UserAccessRepository {
  return {
    getMyAccess: vi.fn(async (): Promise<UserAccess> => {
      throw error;
    }),
  };
}

function makeUser(modules: AppModuleId[], overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'usr-123',
    email: 'admin@innovathon.pe',
    name: 'Admin Test',
    picture: 'https://example.com/avatar.jpg',
    modules,
    idToken: createMockJwt({ sub: 'usr-123', email: 'admin@innovathon.pe', exp: futureExp() }),
    ...overrides,
  };
}

function storeSession(user: AuthUser, exp: number = futureExp()) {
  mockStorage.setItem(AUTH_CONFIG.storageKey, JSON.stringify({ ...user, exp }));
}

function storedSession(): Record<string, unknown> | null {
  const raw = mockStorage.getItem(AUTH_CONFIG.storageKey);
  return raw ? JSON.parse(raw) : null;
}

describe('Authentication Module - Unit Tests', () => {
  beforeEach(() => {
    mockStorage.clear();
    vi.restoreAllMocks();
  });

  describe('JWT Decoding & Base64Url Parsing', () => {
    it('should correctly parse a standard JWT payload with basic claims', () => {
      const payload = {
        sub: 'google-sub-12345',
        email: 'admin@innovathon.pe',
        name: 'Administrador Demo',
        picture: 'https://lh3.googleusercontent.com/photo.jpg',
        exp: Math.floor(Date.now() / 1000) + 3600,
      };
      const token = createMockJwt(payload);

      const decoded = parseJwt(token);
      expect(decoded.sub).toBe('google-sub-12345');
      expect(decoded.email).toBe('admin@innovathon.pe');
      expect(decoded.name).toBe('Administrador Demo');
      expect(decoded.picture).toBe('https://lh3.googleusercontent.com/photo.jpg');
      expect(decoded.exp).toBe(payload.exp);
    });

    it('should correctly decode UTF-8 characters and accented names in JWT payload', () => {
      const payload = {
        sub: 'google-sub-999',
        email: 'maria.jose@innovathon.pe',
        name: 'María José Peña Álvarez Ñandú',
        exp: Math.floor(Date.now() / 1000) + 7200,
      };
      const token = createMockJwt(payload);

      const decoded = parseJwt(token);
      expect(decoded.name).toBe('María José Peña Álvarez Ñandú');
      expect(decoded.email).toBe('maria.jose@innovathon.pe');
    });

    it('should handle URL-safe base64 characters (- and _) correctly', () => {
      // String with characters producing + and / in standard base64:
      const payload = {
        sub: 'sub-with-special-chars-??>>>',
        email: 'test+special@example.com',
        name: 'Test <<< Special >>>',
      };
      const token = createMockJwt(payload);
      const decoded = parseJwt(token);
      expect(decoded.sub).toBe(payload.sub);
      expect(decoded.email).toBe(payload.email);
    });

    it('should throw an error for malformed JWT strings', () => {
      expect(() => parseJwt('')).toThrow(/Invalid JWT/);
      expect(() => parseJwt('single-part-token')).toThrow(/Invalid JWT/);
      expect(() => parseJwt('header.invalid-base64-json%%.sig')).toThrow();
    });

    it('should throw an error if essential claims (sub, email) are missing', () => {
      const tokenWithoutEmail = createMockJwt({ sub: '12345', name: 'No Email' });
      expect(() => parseJwt(tokenWithoutEmail)).toThrow(/missing essential claims/);

      const tokenWithoutSub = createMockJwt({ email: 'test@example.com', name: 'No Sub' });
      expect(() => parseJwt(tokenWithoutSub)).toThrow(/missing essential claims/);
    });

    it('should return empty string when decoding empty base64 string', () => {
      expect(decodeBase64Url('')).toBe('');
    });
  });

  describe('Login decision flow (processLoginCredential)', () => {
    const exp = futureExp();
    const credential = createMockJwt({
      sub: 'google-sub-1',
      email: 'admin@innovathon.pe',
      name: 'Admin Autorizado',
      picture: 'https://example.com/a.jpg',
      exp,
    });
    const storage = mockStorage as unknown as Storage;

    it('persists the session with modules, idToken and exp and targets the first allowed module', async () => {
      const repository = grantingRepository(['comunicados', 'certificados']);

      const outcome = await processLoginCredential(credential, repository, storage);

      expect(repository.getMyAccess).toHaveBeenCalledWith(credential);
      expect(outcome.status).toBe('authorized');
      if (outcome.status !== 'authorized') return;
      expect(outcome.redirectTo).toBe('/certificados');
      expect(outcome.user).toEqual({
        id: 'google-sub-1',
        email: 'admin@innovathon.pe',
        name: 'Admin Autorizado',
        picture: 'https://example.com/a.jpg',
        modules: ['certificados', 'comunicados'],
        idToken: credential,
      });
      expect(storedSession()).toMatchObject({
        id: 'google-sub-1',
        modules: ['certificados', 'comunicados'],
        idToken: credential,
        exp,
      });
    });

    it('rejects FORBIDDEN accounts without persisting and returns the profile for feedback', async () => {
      const outcome = await processLoginCredential(credential, failingRepository(new AccessError('FORBIDDEN')), storage);

      expect(outcome).toEqual({
        status: 'forbidden',
        profile: { email: 'admin@innovathon.pe', name: 'Admin Autorizado', picture: 'https://example.com/a.jpg' },
      });
      expect(storedSession()).toBeNull();
    });

    it('treats an active user with zero modules as forbidden', async () => {
      const outcome = await processLoginCredential(credential, grantingRepository([]), storage);

      expect(outcome.status).toBe('forbidden');
      expect(storedSession()).toBeNull();
    });

    it('reports INVALID_TOKEN when the backend rejects the token', async () => {
      const outcome = await processLoginCredential(credential, failingRepository(new AccessError('INVALID_TOKEN')), storage);

      expect(outcome).toEqual({ status: 'error', reason: 'INVALID_TOKEN' });
      expect(storedSession()).toBeNull();
    });

    it('reports INVALID_TOKEN for a malformed credential without calling the backend', async () => {
      const repository = grantingRepository(['asistencias']);
      const outcome = await processLoginCredential('not-a-jwt', repository, storage);

      expect(outcome).toEqual({ status: 'error', reason: 'INVALID_TOKEN' });
      expect(repository.getMyAccess).not.toHaveBeenCalled();
    });

    it.each<[string, unknown, string]>([
      ['AccessError NETWORK', new AccessError('NETWORK'), 'NETWORK'],
      ['AccessError SERVER', new AccessError('SERVER'), 'SERVER'],
      ['an unexpected Error', new Error('boom'), 'NETWORK'],
    ])('reports a retryable error for %s', async (_label, error, reason) => {
      const outcome = await processLoginCredential(credential, failingRepository(error), storage);

      expect(outcome).toEqual({ status: 'error', reason });
      expect(storedSession()).toBeNull();
    });
  });

  describe('Session restore (getStoredUser)', () => {
    it('returns null when no session is in storage', () => {
      expect(getStoredUser()).toBeNull();
    });

    it('restores an unexpired session with modules and idToken', () => {
      const user = makeUser(['asistencias', 'entregables']);
      storeSession(user);

      expect(getStoredUser()).toEqual(user);
    });

    it('restores a session nested under a user key', () => {
      const user = makeUser(['entregables']);
      mockStorage.setItem(AUTH_CONFIG.storageKey, JSON.stringify({ user, exp: futureExp() }));

      expect(getStoredUser()?.id).toBe(user.id);
    });

    it('drops unknown module ids from the stored session', () => {
      const user = makeUser(['certificados']);
      mockStorage.setItem(
        AUTH_CONFIG.storageKey,
        JSON.stringify({ ...user, modules: ['admin', 'certificados'], exp: futureExp() })
      );

      expect(getStoredUser()?.modules).toEqual(['certificados']);
    });

    it('expires and removes a session whose exp is in the past', () => {
      storeSession(makeUser(['asistencias']), Math.floor(Date.now() / 1000) - 100);

      expect(getStoredUser()).toBeNull();
      expect(storedSession()).toBeNull();
    });

    it('removes corrupted JSON and returns null', () => {
      mockStorage.setItem(AUTH_CONFIG.storageKey, '{ invalid json string');

      expect(getStoredUser()).toBeNull();
      expect(mockStorage.getItem(AUTH_CONFIG.storageKey)).toBeNull();
    });

    it('purges legacy whitelist sessions (no idToken / modules)', () => {
      mockStorage.setItem(
        AUTH_CONFIG.storageKey,
        JSON.stringify({ id: 'u', email: 'a@b.pe', name: 'A', isAuthorized: true, exp: futureExp() })
      );

      expect(getStoredUser()).toBeNull();
      expect(storedSession()).toBeNull();
    });

    it('purges sessions without any granted module', () => {
      storeSession(makeUser([]));

      expect(getStoredUser()).toBeNull();
      expect(storedSession()).toBeNull();
    });
  });

  describe('Background revalidation (revalidateSession)', () => {
    const storage = mockStorage as unknown as Storage;

    it('keeps the session when modules are unchanged', async () => {
      const user = makeUser(['asistencias', 'certificados']);
      storeSession(user);
      const repository = grantingRepository(['certificados', 'asistencias']);

      const outcome = await revalidateSession(user, repository, storage);

      expect(repository.getMyAccess).toHaveBeenCalledWith(user.idToken);
      expect(outcome).toEqual({ action: 'keep' });
      expect(storedSession()).not.toBeNull();
    });

    it('updates the stored session when modules changed', async () => {
      const user = makeUser(['asistencias']);
      storeSession(user);

      const outcome = await revalidateSession(user, grantingRepository(['asistencias', 'entregables']), storage);

      expect(outcome).toEqual({ action: 'update', user: { ...user, modules: ['asistencias', 'entregables'] } });
      expect(storedSession()).toMatchObject({ modules: ['asistencias', 'entregables'], idToken: user.idToken });
      expect(typeof storedSession()?.exp).toBe('number');
    });

    it.each<AccessErrorCode>(['FORBIDDEN', 'INVALID_TOKEN'])('logs out and clears storage on %s', async (code) => {
      const user = makeUser(['asistencias']);
      storeSession(user);

      const outcome = await revalidateSession(user, failingRepository(new AccessError(code)), storage);

      expect(outcome).toEqual({ action: 'logout' });
      expect(storedSession()).toBeNull();
    });

    it('logs out when access is revoked down to zero modules', async () => {
      const user = makeUser(['asistencias']);
      storeSession(user);

      const outcome = await revalidateSession(user, grantingRepository([]), storage);

      expect(outcome).toEqual({ action: 'logout' });
      expect(storedSession()).toBeNull();
    });

    it.each<AccessErrorCode>(['NETWORK', 'SERVER'])('keeps the session on transient %s errors', async (code) => {
      const user = makeUser(['asistencias']);
      storeSession(user);

      const outcome = await revalidateSession(user, failingRepository(new AccessError(code)), storage);

      expect(outcome).toEqual({ action: 'keep' });
      expect(storedSession()).not.toBeNull();
    });

    it('does not clear a newer session that belongs to another token', async () => {
      const stale = makeUser(['asistencias'], { idToken: 'stale-token' });
      const fresh = makeUser(['certificados']);
      storeSession(fresh);

      const outcome = await revalidateSession(stale, failingRepository(new AccessError('FORBIDDEN')), storage);

      expect(outcome).toEqual({ action: 'logout' });
      expect(storedSession()).toMatchObject({ idToken: fresh.idToken });
    });
  });

  describe('Apps Script access repository (JSONP)', () => {
    const endpoint = 'https://script.google.com/macros/s/test/exec';

    it('requests getMyAccess with the encoded ID token and parses modules', async () => {
      const fetcher = vi.fn(async (_url: string): Promise<unknown> => ({
        ok: true,
        email: 'Admin@Innovathon.pe',
        modules: ['entregables', 'unknown', 'asistencias', 'asistencias'],
      }));
      const repository = new AppsScriptUserAccessRepository(endpoint, fetcher);

      const access = await repository.getMyAccess('a.b+c/d');

      expect(fetcher).toHaveBeenCalledWith(`${endpoint}?action=getMyAccess&idToken=a.b%2Bc%2Fd`);
      expect(access).toEqual({ email: 'admin@innovathon.pe', modules: ['asistencias', 'entregables'] });
    });

    it('maps a transport failure to NETWORK', async () => {
      const fetcher = vi.fn(async (_url: string): Promise<unknown> => {
        throw new Error('timeout');
      });
      const repository = new AppsScriptUserAccessRepository(endpoint, fetcher);

      await expect(repository.getMyAccess('token')).rejects.toMatchObject({ code: 'NETWORK' });
    });

    it.each<[string, AccessErrorCode]>([
      ['INVALID_TOKEN', 'INVALID_TOKEN'],
      ['FORBIDDEN', 'FORBIDDEN'],
      ['CONFIG_MISSING', 'SERVER'],
      ['SHEET_NOT_FOUND', 'SERVER'],
      ['UNKNOWN_ACTION', 'SERVER'],
      ['INTERNAL_ERROR', 'SERVER'],
    ])('maps backend error %s to %s', (error, code) => {
      expect(() => parseAccessResponse({ ok: false, error })).toThrow(
        expect.objectContaining({ name: 'AccessError', code })
      );
    });

    it.each<[string, unknown]>([
      ['null', null],
      ['a string', 'cb()'],
      ['an array', []],
      ['missing email and modules', { ok: true }],
      ['missing modules', { ok: true, email: 'a@b.pe' }],
      ['empty email', { ok: true, email: '', modules: [] }],
      ['non-array modules', { ok: true, email: 'a@b.pe', modules: 'asistencias' }],
    ])('rejects a malformed payload (%s) as SERVER', (_label, payload) => {
      expect(() => parseAccessResponse(payload)).toThrow(expect.objectContaining({ code: 'SERVER' }));
    });

    it('accepts an active user with zero modules', () => {
      expect(parseAccessResponse({ ok: true, email: 'a@b.pe', modules: [] })).toEqual({ email: 'a@b.pe', modules: [] });
    });
  });

  describe('Module routing guards', () => {
    it('allows a granted module (no redirect)', () => {
      expect(resolveModuleRedirect(makeUser(['certificados']), 'certificados')).toBeNull();
    });

    it('redirects a missing module to the first allowed module', () => {
      expect(resolveModuleRedirect(makeUser(['entregables', 'comunicados']), 'asistencias')).toBe('/comunicados');
    });

    it('redirects to /unauthorized when the user has no module', () => {
      expect(resolveModuleRedirect(makeUser([]), 'asistencias')).toBe('/unauthorized');
      expect(firstAllowedPath(makeUser([]))).toBe('/unauthorized');
    });

    it('redirects anonymous users to /login', () => {
      expect(resolveModuleRedirect(null, 'asistencias')).toBe('/login');
    });

    it('returns to the requested page after login only if its module is granted', () => {
      const user = makeUser(['certificados', 'entregables']);
      expect(resolvePostLoginPath(user, '/entregables')).toBe('/entregables');
      expect(resolvePostLoginPath(user, '/asistencias')).toBe('/certificados');
      expect(resolvePostLoginPath(user, '/')).toBe('/certificados');
      expect(resolvePostLoginPath(user)).toBe('/certificados');
    });

    it('shows the dashboard only when every module is granted', () => {
      const fullAdmin = makeUser(['asistencias', 'certificados', 'comunicados', 'entregables']);
      expect(canSeeDashboard(fullAdmin)).toBe(true);
      expect(firstAllowedPath(fullAdmin)).toBe('/');
      expect(resolvePostLoginPath(fullAdmin, '/')).toBe('/');

      const partial = makeUser(['asistencias', 'certificados', 'comunicados']);
      expect(canSeeDashboard(partial)).toBe(false);
      expect(firstAllowedPath(partial)).toBe('/asistencias');
      expect(canSeeDashboard(null)).toBe(false);
    });

    it('shows only granted modules in the sidebar, in canonical order', () => {
      expect(visibleModules(makeUser(['entregables', 'asistencias'])).map((m) => m.path)).toEqual([
        '/asistencias',
        '/entregables',
      ]);
      expect(visibleModules(null)).toEqual([]);
    });
  });

  describe('LoginPage Surface Rendering', () => {
    it('should render LoginPage idle state with title, badge, and Google container', () => {
      const mockAuthValue = {
        user: null,
        login: vi.fn(),
        logout: vi.fn(),
        status: 'idle' as const,
      };

      const html = renderToStaticMarkup(
        React.createElement(
          GoogleOAuthProvider,
          {
            clientId: 'test-client-id',
            children: React.createElement(
              MemoryRouter,
              null,
              React.createElement(
                AuthContext.Provider,
                { value: mockAuthValue },
                React.createElement(LoginPage)
              )
            ),
          }
        )
      );

      expect(html).toContain('Iniciar Sesión');
      expect(html).toContain('Panel Administrativo');
      expect(html).toContain('auth-google-wrapper');
      expect(html).toContain('Tu cuenta institucional o autorizada');
      expect(html).toContain('login-brand');
      expect(html).not.toContain('login-brand-name');
      expect(html).toContain('login-form-panel');
      expect(html).toContain('login-stage');
      if (!AUTH_CONFIG.clientId) {
        expect(html).toContain('El inicio de sesión con Google no está configurado');
      }
    });
  });

  describe('UnauthorizedPage Surface Rendering', () => {
    it('should render unauthorized user avatar, email, and 403 alert correctly', () => {
      const mockAuthValue = {
        user: {
          id: 'u-unauth-1',
          email: 'unauthorized.user@gmail.com',
          name: 'Persona Externa',
          picture: 'https://lh3.googleusercontent.com/avatar.jpg',
          modules: [],
          idToken: 'token',
        },
        login: vi.fn(),
        logout: vi.fn(),
        status: 'idle' as const,
      };

      const html = renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(
            AuthContext.Provider,
            { value: mockAuthValue },
            React.createElement(UnauthorizedPage)
          )
        )
      );

      expect(html).toContain('Acceso Restringido (403)');
      expect(html).toContain('Cuenta No Autorizada');
      expect(html).toContain('unauthorized.user@gmail.com');
      expect(html).toContain('Persona Externa');
      expect(html).toContain('src="https://lh3.googleusercontent.com/avatar.jpg"');
      expect(html).toContain('Cerrar sesión e intentar con otra cuenta');
    });

    it('should render avatar placeholder with initial if user has no picture', () => {
      const mockAuthValue = {
        user: {
          id: 'u-unauth-2',
          email: 'no.photo@gmail.com',
          name: 'Usuario Sin Foto',
          modules: [],
          idToken: 'token',
        },
        login: vi.fn(),
        logout: vi.fn(),
        status: 'idle' as const,
      };

      const html = renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(
            AuthContext.Provider,
            { value: mockAuthValue },
            React.createElement(UnauthorizedPage)
          )
        )
      );

      expect(html).toContain('class="auth-user-avatar-placeholder"');
      expect(html).toContain('>U<');
      expect(html).toContain('no.photo@gmail.com');
    });
  });
});
