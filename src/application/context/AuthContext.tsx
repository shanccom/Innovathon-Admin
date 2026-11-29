import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  ReactNode,
} from 'react';
import { GoogleOAuthProvider, googleLogout } from '@react-oauth/google';
import { AuthUser } from '../../domain/models/auth-user.model';
import { isAccessError } from '../../domain/models/access-error.model';
import {
  APP_MODULE_META,
  AppModuleId,
  firstAllowedModule,
  sameModules,
  sanitizeModules,
} from '../../domain/models/module-access.model';
import { UserAccessRepository } from '../../domain/repositories/user-access.repository';
import { AUTH_CONFIG } from '../../infrastructure/config/auth.config';
import { appsScriptUserAccessRepository } from '../../infrastructure/repositories/apps-script-user-access.repository';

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

export type AuthStatus = 'idle' | 'verifying';

export interface RejectedProfile {
  email: string;
  name: string;
  picture?: string;
}

export type LoginErrorReason = 'INVALID_TOKEN' | 'NETWORK' | 'SERVER';

export type LoginOutcome =
  | { status: 'authorized'; user: AuthUser; redirectTo: string }
  | { status: 'forbidden'; profile: RejectedProfile }
  | { status: 'error'; reason: LoginErrorReason };

export type RevalidationOutcome =
  | { action: 'keep' }
  | { action: 'update'; user: AuthUser }
  | { action: 'logout' };

export interface AuthContextValue {
  user: AuthUser | null;
  login: (credential: string) => Promise<LoginOutcome>;
  logout: () => void;
  status: AuthStatus;
}

type SessionStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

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
 * The signature is verified server-side by the access backend.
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

function readTokenExp(idToken: string): number | undefined {
  try {
    const exp = parseJwt(idToken).exp;
    return typeof exp === 'number' ? exp : undefined;
  } catch {
    return undefined;
  }
}

/** Writes the session; exp comes from the ID token so both expire together. */
export function persistSession(
  user: AuthUser,
  storage: SessionStorage | null,
  storageKey = AUTH_CONFIG.storageKey
): void {
  if (!storage) return;
  const session: StoredAuthSession = { ...user, exp: readTokenExp(user.idToken) };
  try {
    storage.setItem(storageKey, JSON.stringify(session));
  } catch (storageError) {
    console.error('Failed to persist session to localStorage', storageError);
  }
}

/** Removes the stored session only if it still belongs to the given ID token. */
function clearSessionIfOwned(
  idToken: string,
  storage: SessionStorage | null,
  storageKey = AUTH_CONFIG.storageKey
): void {
  if (!storage) return;
  try {
    const raw = storage.getItem(storageKey);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    const stored = parsed.user || parsed;
    if (stored?.idToken === idToken) storage.removeItem(storageKey);
  } catch {
    try {
      storage.removeItem(storageKey);
    } catch {
      // Ignore storage errors
    }
  }
}

/**
 * Retrieves the stored user session, discarding expired, malformed or
 * module-less sessions (including legacy whitelist sessions without a token).
 */
export function getStoredUser(
  storageKey: string = AUTH_CONFIG.storageKey,
  storage: SessionStorage | null = getSafeStorage()
): AuthUser | null {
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

    const stored = parsed.user || parsed;
    const modules = sanitizeModules(stored?.modules);
    const isValid =
      !!stored &&
      typeof stored.email === 'string' &&
      typeof stored.id === 'string' &&
      typeof stored.idToken === 'string' &&
      stored.idToken.length > 0 &&
      modules.length > 0;

    if (!isValid) {
      storage.removeItem(storageKey);
      return null;
    }

    return {
      id: stored.id,
      email: stored.email,
      name: stored.name || stored.email,
      picture: stored.picture,
      modules,
      idToken: stored.idToken,
    };
  } catch {
    try {
      storage.removeItem(storageKey);
    } catch {
      // Ignore storage errors
    }
    return null;
  }
}

function toLoginErrorReason(error: unknown): LoginErrorReason {
  if (isAccessError(error)) {
    if (error.code === 'INVALID_TOKEN') return 'INVALID_TOKEN';
    if (error.code === 'SERVER') return 'SERVER';
  }
  return 'NETWORK';
}

/**
 * Login decision flow: decodes the Google credential, asks the access backend
 * for the granted modules and persists the session only when at least one
 * module is granted. FORBIDDEN and "zero modules" are both a rejection.
 */
export async function processLoginCredential(
  credential: string,
  repository: UserAccessRepository,
  storage: SessionStorage | null = getSafeStorage()
): Promise<LoginOutcome> {
  let payload: GoogleJwtPayload;
  try {
    payload = parseJwt(credential);
  } catch {
    return { status: 'error', reason: 'INVALID_TOKEN' };
  }

  const profile: RejectedProfile = {
    email: payload.email,
    name: payload.name || payload.email,
    picture: payload.picture,
  };

  let modules: AppModuleId[];
  try {
    modules = sanitizeModules((await repository.getMyAccess(credential)).modules);
  } catch (error) {
    if (isAccessError(error) && error.code === 'FORBIDDEN') {
      return { status: 'forbidden', profile };
    }
    return { status: 'error', reason: toLoginErrorReason(error) };
  }

  const firstModule = firstAllowedModule({ email: payload.email, modules });
  if (!firstModule) {
    return { status: 'forbidden', profile };
  }

  const user: AuthUser = {
    id: payload.sub,
    ...profile,
    modules,
    idToken: credential,
  };
  persistSession(user, storage);

  return { status: 'authorized', user, redirectTo: APP_MODULE_META[firstModule].path };
}

/**
 * Background revalidation of a restored session. Revoked access or a rejected
 * token logs out; changed modules update the session; transient failures keep it.
 */
export async function revalidateSession(
  user: AuthUser,
  repository: UserAccessRepository,
  storage: SessionStorage | null = getSafeStorage()
): Promise<RevalidationOutcome> {
  let modules: AppModuleId[];
  try {
    modules = sanitizeModules((await repository.getMyAccess(user.idToken)).modules);
  } catch (error) {
    if (isAccessError(error) && (error.code === 'FORBIDDEN' || error.code === 'INVALID_TOKEN')) {
      clearSessionIfOwned(user.idToken, storage);
      return { action: 'logout' };
    }
    return { action: 'keep' };
  }

  if (modules.length === 0) {
    clearSessionIfOwned(user.idToken, storage);
    return { action: 'logout' };
  }

  if (sameModules(modules, user.modules)) {
    return { action: 'keep' };
  }

  const updated: AuthUser = { ...user, modules };
  persistSession(updated, storage);
  return { action: 'update', user: updated };
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export interface AuthProviderProps {
  children: ReactNode;
  accessRepository?: UserAccessRepository;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({
  children,
  accessRepository = appsScriptUserAccessRepository,
}) => {
  const [user, setUser] = useState<AuthUser | null>(() => getStoredUser());
  const [status, setStatus] = useState<AuthStatus>('idle');
  const restoredUserRef = useRef<AuthUser | null>(user);

  const logout = useCallback((): void => {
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
  }, []);

  // Revalidate a session restored from storage once, in the background.
  useEffect(() => {
    const restored = restoredUserRef.current;
    if (!restored) return;

    let cancelled = false;
    revalidateSession(restored, accessRepository, getSafeStorage()).then((outcome) => {
      if (cancelled || outcome.action === 'keep') return;
      setUser((current) => {
        // Ignore the result if the session changed meanwhile (logout / new login).
        if (current?.idToken !== restored.idToken) return current;
        return outcome.action === 'update' ? outcome.user : null;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [accessRepository]);

  const login = useCallback(
    async (credential: string): Promise<LoginOutcome> => {
      setStatus('verifying');
      try {
        const outcome = await processLoginCredential(credential, accessRepository, getSafeStorage());
        if (outcome.status === 'authorized') {
          setUser(outcome.user);
        }
        return outcome;
      } finally {
        setStatus('idle');
      }
    },
    [accessRepository]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      login,
      logout,
      status,
    }),
    [user, login, logout, status]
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
