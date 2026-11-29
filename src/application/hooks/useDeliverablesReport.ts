import { useCallback, useEffect, useRef, useState } from 'react';
import { type AccessErrorCode, isAccessError } from '../../domain/models/access-error.model';
import { useAuth } from '../context/AuthContext';
import {
  type DeliverablesReportResult,
  getDeliverablesReportUseCase,
} from '../use-cases/get-deliverables-report.use-case';

export type DeliverablesErrorAction = 'logout' | 'retry' | 'none';

export interface DeliverablesErrorDecision {
  code: AccessErrorCode;
  message: string;
  action: DeliverablesErrorAction;
}

const ERROR_DECISIONS: Record<AccessErrorCode, Omit<DeliverablesErrorDecision, 'code'>> = {
  INVALID_TOKEN: { message: 'Tu sesión expiró. Vuelve a iniciar sesión.', action: 'logout' },
  FORBIDDEN: { message: 'No tienes permiso para ver los entregables.', action: 'none' },
  NETWORK: {
    message: 'No se pudo conectar con el servidor de entregables. Revisa tu conexión e inténtalo de nuevo.',
    action: 'retry',
  },
  SERVER: {
    message: 'El servidor de entregables respondió con un error. Inténtalo de nuevo en unos minutos.',
    action: 'retry',
  },
};

/** Maps any failure to a user-facing message and the action the UI should take. */
export function resolveDeliverablesError(error: unknown): DeliverablesErrorDecision {
  const code: AccessErrorCode = isAccessError(error) ? error.code : 'SERVER';
  const decision = { code, ...ERROR_DECISIONS[code] };
  const detail = isAccessError(error) ? error.detail : undefined;
  return detail ? { ...decision, message: `${decision.message} (Código: ${detail})` } : decision;
}

export interface DeliverablesReportState {
  data: DeliverablesReportResult | null;
  loading: boolean;
  error: string | null;
  errorCode: AccessErrorCode | null;
  refresh: () => void;
}

export function useDeliverablesReport(): DeliverablesReportState {
  const { user, logout } = useAuth();
  const idToken = user?.idToken ?? '';

  const [data, setData] = useState<DeliverablesReportResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<AccessErrorCode | null>(null);

  // Only the latest request may update state; bumping it also discards
  // in-flight responses on unmount or token change.
  const requestIdRef = useRef(0);

  const refresh = useCallback(() => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    setErrorCode(null);

    getDeliverablesReportUseCase
      .execute(idToken)
      .then((result) => {
        if (requestId !== requestIdRef.current) return;
        setData(result);
        setLoading(false);
      })
      .catch((cause: unknown) => {
        if (requestId !== requestIdRef.current) return;
        const decision = resolveDeliverablesError(cause);
        // Keep the last good data on transient failures; drop it otherwise.
        if (decision.action !== 'retry') setData(null);
        setError(decision.message);
        setErrorCode(decision.code);
        setLoading(false);
        if (decision.action === 'logout') logout();
      });
  }, [idToken, logout]);

  useEffect(() => {
    refresh();
    return () => {
      requestIdRef.current++;
    };
  }, [refresh]);

  return { data, loading, error, errorCode, refresh };
}
