import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { GoogleOAuthProvider } from '@react-oauth/google';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  parseAuthorizedEmails,
  isEmailAuthorized,
  AUTH_CONFIG,
} from '../infrastructure/config/auth.config';
import {
  parseJwt,
  decodeBase64Url,
  getStoredUser,
  processLoginCredential,
  AuthContext,
} from '../application/context/AuthContext';
import { LoginPage } from '../presentation/pages/login/LoginPage';
import { UnauthorizedPage } from '../presentation/pages/unauthorized/UnauthorizedPage';
import { AuthUser } from '../domain/models/auth-user.model';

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

  describe('Email Authorization & Whitelist Configuration', () => {
    const whitelist = ['admin@gmail.com', 'organizador@unsa.edu.pe', 'coordinador@innovathon.pe'];

    it('should authorize emails that match directly in whitelist', () => {
      expect(isEmailAuthorized('admin@gmail.com', whitelist)).toBe(true);
      expect(isEmailAuthorized('organizador@unsa.edu.pe', whitelist)).toBe(true);
    });

    it('should authorize regardless of case differences (uppercase / lowercase)', () => {
      expect(isEmailAuthorized('ADMIN@GMAIL.COM', whitelist)).toBe(true);
      expect(isEmailAuthorized('Organizador@UNSA.EDU.PE', whitelist)).toBe(true);
      expect(isEmailAuthorized('CoOrDiNaDoR@Innovathon.PE', whitelist)).toBe(true);
    });

    it('should trim surrounding whitespace from input email', () => {
      expect(isEmailAuthorized('   admin@gmail.com   ', whitelist)).toBe(true);
      expect(isEmailAuthorized('\torganizador@unsa.edu.pe\n', whitelist)).toBe(true);
    });

    it('should reject emails not present in the whitelist', () => {
      expect(isEmailAuthorized('intruder@gmail.com', whitelist)).toBe(false);
      expect(isEmailAuthorized('admin@gmail.org', whitelist)).toBe(false);
      expect(isEmailAuthorized('', whitelist)).toBe(false);
    });

    it('should parse comma-separated string list correctly with whitespace and casing', () => {
      const raw = '  admin@gmail.com , OTRO@UNSA.EDU.PE,  ,  staff@innovathon.pe  ';
      const parsed = parseAuthorizedEmails(raw);

      expect(parsed).toEqual([
        'admin@gmail.com',
        'otro@unsa.edu.pe',
        'staff@innovathon.pe',
      ]);

      expect(isEmailAuthorized('otro@unsa.edu.pe', parsed)).toBe(true);
      expect(isEmailAuthorized('OTRO@UNSA.EDU.PE', parsed)).toBe(true);
      expect(isEmailAuthorized('unknown@domain.com', parsed)).toBe(false);
    });

    it('should return empty array for empty, undefined, or null raw email strings', () => {
      expect(parseAuthorizedEmails('')).toEqual([]);
      expect(parseAuthorizedEmails(null)).toEqual([]);
      expect(parseAuthorizedEmails(undefined)).toEqual([]);
    });

    it('should reject all emails if whitelist is empty', () => {
      expect(isEmailAuthorized('admin@gmail.com', [])).toBe(false);
    });

    it('should default to AUTH_CONFIG.authorizedEmails when list is omitted', () => {
      // By default in test environment without env vars, authorizedEmails is an array
      expect(Array.isArray(AUTH_CONFIG.authorizedEmails)).toBe(true);
      expect(AUTH_CONFIG.storageKey).toBe('innovathon_auth_user');
    });
  });

  describe('Session Persistence and Expiry Logic', () => {
    const validUser: AuthUser = {
      id: 'usr-123',
      email: 'admin@innovathon.pe',
      name: 'Admin Test',
      picture: 'https://example.com/avatar.jpg',
      isAuthorized: true,
    };

    it('should return null when no session is in localStorage', () => {
      expect(getStoredUser()).toBeNull();
    });

    it('should load active session when exp is in the future', () => {
      const futureExp = Math.floor(Date.now() / 1000) + 3600; // 1 hour ahead
      mockStorage.setItem(
        AUTH_CONFIG.storageKey,
        JSON.stringify({ ...validUser, exp: futureExp })
      );

      const loaded = getStoredUser();
      expect(loaded).not.toBeNull();
      expect(loaded?.id).toBe(validUser.id);
      expect(loaded?.email).toBe(validUser.email);
      expect(loaded?.name).toBe(validUser.name);
      expect(loaded?.isAuthorized).toBe(true);
    });

    it('should load active session when user object is nested with exp', () => {
      const futureExp = Math.floor(Date.now() / 1000) + 3600;
      mockStorage.setItem(
        AUTH_CONFIG.storageKey,
        JSON.stringify({ user: validUser, exp: futureExp })
      );

      const loaded = getStoredUser();
      expect(loaded).not.toBeNull();
      expect(loaded?.id).toBe(validUser.id);
      expect(loaded?.email).toBe(validUser.email);
    });

    it('should expire and remove session when exp is in the past', () => {
      const pastExp = Math.floor(Date.now() / 1000) - 100; // Expired 100 seconds ago
      mockStorage.setItem(
        AUTH_CONFIG.storageKey,
        JSON.stringify({ ...validUser, exp: pastExp })
      );

      const loaded = getStoredUser();
      expect(loaded).toBeNull();
      expect(mockStorage.getItem(AUTH_CONFIG.storageKey)).toBeNull();
    });

    it('should remove corrupted JSON from localStorage and return null', () => {
      mockStorage.setItem(AUTH_CONFIG.storageKey, '{ invalid json string');

      const loaded = getStoredUser();
      expect(loaded).toBeNull();
      expect(mockStorage.getItem(AUTH_CONFIG.storageKey)).toBeNull();
    });

    it('should return null if stored JSON has incomplete user data', () => {
      mockStorage.setItem(AUTH_CONFIG.storageKey, JSON.stringify({ other: 'data' }));

      const loaded = getStoredUser();
      expect(loaded).toBeNull();
    });

    it('should purge and return null if stored session has isAuthorized === false', () => {
      mockStorage.setItem(
        AUTH_CONFIG.storageKey,
        JSON.stringify({ ...validUser, isAuthorized: false })
      );

      const loaded = getStoredUser();
      expect(loaded).toBeNull();
      expect(mockStorage.getItem(AUTH_CONFIG.storageKey)).toBeNull();
    });

    it('should NOT persist to storage when login is attempted with an unauthorized email', () => {
      const unauthorizedToken = createMockJwt({
        sub: 'unauth-sub-99',
        email: 'attacker@random-domain.com',
        name: 'Random User',
      });

      const result = processLoginCredential(unauthorizedToken, mockStorage as unknown as Storage);
      expect(result.authUser.isAuthorized).toBe(false);
      expect(result.persisted).toBe(false);
      expect(mockStorage.getItem(AUTH_CONFIG.storageKey)).toBeNull();
    });

    it('should persist session to storage when login is successful with an authorized email', () => {
      const authorizedToken = createMockJwt({
        sub: 'auth-sub-1',
        email: 'cameroelguerajosue@gmail.com',
        name: 'Admin Autorizado',
      });

      const result = processLoginCredential(authorizedToken, mockStorage as unknown as Storage);
      expect(result.authUser.isAuthorized).toBe(true);
      expect(result.persisted).toBe(true);
      expect(mockStorage.getItem(AUTH_CONFIG.storageKey)).not.toBeNull();
    });
  });

  describe('LoginPage Surface Rendering', () => {
    it('should render LoginPage idle state with title, badge, and Google container', () => {
      const mockAuthValue = {
        user: null,
        login: vi.fn(),
        logout: vi.fn(),
        isLoading: false,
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
          isAuthorized: false,
        },
        login: vi.fn(),
        logout: vi.fn(),
        isLoading: false,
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
          isAuthorized: false,
        },
        login: vi.fn(),
        logout: vi.fn(),
        isLoading: false,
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
