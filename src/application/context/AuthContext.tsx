import React, { createContext, useContext, useState, useMemo, ReactNode } from 'react';
import { GoogleOAuthProvider, googleLogout } from '@react-oauth/google';
import { AuthUser } from '../../domain/models/auth-user.model';
import { AUTH_CONFIG, isEmailAuthorized } from '../../infrastructure/config/auth.config';

export interface GoogleJwtPayload {
  sub: string;
  email: string;
  name: string;
  picture?: string;
  exp?: number;
  [key: string]: unknown;
}

export interface StoredAuthSession extends AuthUser {
  exp?: number;
}

export interface AuthContextValue {
  user: AuthUser | null;
  login: (credential: string) => AuthUser;
  logout: () => void;
  isLoading: boolean;
}

/**
 * Decodes a base64url-encoded string with full UTF-8 support.
 */
export function decodeBase64Url(base64Url: string): string {
  if (!base64Url) return '';
  let base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }

  if (typeof atob === 'function') {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }

  const nodeBuffer = (globalThis as unknown as {
    Buffer?: { from: (str: string, enc: string) => { toString: (enc: string) => string } };
  }).Buffer;

  if (nodeBuffer) {
    return nodeBuffer.from(base64, 'base64').toString('utf-8');
  }

  throw new Error('Base64 decoding is not supported in this runtime environment');
}

/**
 * Parses and verifies the format of a Google Identity Services JWT credential.
 */
export function parseJwt(token: string): GoogleJwtPayload {
  if (!token || typeof token !== 'string') {
    throw new Error('Invalid JWT: token must be a non-empty string');
  }

  const parts = token.split('.');
  if (parts.length < 2 || !parts[1]) {
    throw new Error('Invalid JWT format: missing payload segment');
  }

  const payloadJson = decodeBase64Url(parts[1]);
  const payload = JSON.parse(payloadJson) as GoogleJwtPayload;

  if (!payload.sub || !payload.email) {
    throw new Error('Invalid JWT payload: missing essential claims (sub, email)');
  }

  return payload;
}

/**
 * Safely resolves the storage mechanism across browser and test runtimes.
 */
function getSafeStorage(): Storage | null {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  if (typeof localStorage !== 'undefined') {
    return localStorage;
  }
  return null;
}

/**
 * Retrieves the stored user session from localStorage, checking for expiration.
 */
export function getStoredUser(storageKey = AUTH_CONFIG.storageKey): AuthUser | null {
  const storage = getSafeStorage();
  if (!storage) return null;

  try {
    const raw = storage.getItem(storageKey);
    if (!raw) return null;

    const parsed = JSON.parse(raw);
    const exp = typeof parsed.exp === 'number' ? parsed.exp : parsed.user?.exp;

    if (typeof exp === 'number' && exp * 1000 <= Date.now()) {
      storage.removeItem(storageKey);
      return null;
    }

    const user: AuthUser = parsed.user || parsed;
    if (user && typeof user.email === 'string' && typeof user.id === 'string') {
      if (!user.isAuthorized) {
        storage.removeItem(storageKey);
        return null;
      }
      return {
        id: user.id,
        email: user.email,
        name: user.name || user.email,
        picture: user.picture,
        isAuthorized: true,
      };
    }

    return null;
  } catch {
    try {
      storage.removeItem(storageKey);
    } catch {
      // Ignore storage errors
    }
    return null;
  }
}

/**
 * Processes a Google credential token, validates authorization against the whitelist,
 * and persists the session to storage only if authorized.
 */
export function processLoginCredential(
  credential: string,
  storage: Storage | null = getSafeStorage()
): { authUser: AuthUser; persisted: boolean } {
  const payload = parseJwt(credential);
  const authorized = isEmailAuthorized(payload.email);

  const authUser: AuthUser = {
    id: payload.sub,
    email: payload.email,
    name: payload.name || payload.email,
    picture: payload.picture,
    isAuthorized: authorized,
  };

  if (!authorized) {
    // Unapproved accounts are never written to storage
    return { authUser, persisted: false };
  }

  const sessionToStore: StoredAuthSession = {
    ...authUser,
    exp: payload.exp,
  };

  if (storage) {
    try {
      storage.setItem(AUTH_CONFIG.storageKey, JSON.stringify(sessionToStore));
    } catch (storageError) {
      console.error('Failed to persist session to localStorage', storageError);
    }
  }

  return { authUser, persisted: true };
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(() => getStoredUser());
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const login = (credential: string): AuthUser => {
    setIsLoading(true);
    try {
      const { authUser, persisted } = processLoginCredential(credential, getSafeStorage());
      if (persisted) {
        setUser(authUser);
      }
      return authUser;
    } finally {
      setIsLoading(false);
    }
  };

  const logout = (): void => {
    const storage = getSafeStorage();
    if (storage) {
      try {
        storage.removeItem(AUTH_CONFIG.storageKey);
      } catch (storageError) {
        console.error('Failed to clear session from localStorage', storageError);
      }
    }

    setUser(null);

    try {
      googleLogout();
    } catch {
      // Safe fallback if Google GSI library is not ready
    }
  };

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      login,
      logout,
      isLoading,
    }),
    [user, isLoading]
  );

  return (
    <GoogleOAuthProvider clientId={AUTH_CONFIG.clientId || 'innovathon-auth-client'} locale="es">
      <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
    </GoogleOAuthProvider>
  );
};

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
