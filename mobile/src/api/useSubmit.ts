import axios from 'axios';
import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient } from './apiClient';
import { Envelope, errorMessage, extractRetryAfterSeconds, unwrap } from './resident';

export interface SubmitOptions {
  headers?: Record<string, string>;
}

export type SubmitResult<T> =
  | { ok: true; data: T; replayed: boolean }
  | { ok: false; aborted: boolean; status?: number; retryAfter?: number; errorMessage: string };

// A synchronous lock prevents double taps before React commits disabled state.
// Aborting stops stale UI updates; it does not undo a write already accepted by the server.
export function useSubmit<T>() {
  const request = useRef<AbortController | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => { request.current?.abort(); }, []);

  const clearError = useCallback(() => {
    setError('');
  }, []);

  async function submitDetailed(url: string, body: unknown, options?: SubmitOptions): Promise<SubmitResult<T>> {
    if (request.current) {
      return { ok: false, aborted: true, errorMessage: '' };
    }
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setError('');
    try {
      const response = await apiClient.post<Envelope<T>>(url, body, {
        signal: controller.signal,
        headers: options?.headers,
      });
      const data = unwrap(response.data);
      const rawReplayed = (response.headers as Record<string, unknown> | undefined)?.['idempotency-replayed'];
      const replayed = rawReplayed === 'true' || rawReplayed === true;
      if (controller.signal.aborted) {
        return { ok: false, aborted: true, errorMessage: '' };
      }
      return { ok: true, data, replayed };
    } catch (cause) {
      const status = axios.isAxiosError(cause) ? cause.response?.status : undefined;
      const retryAfter = extractRetryAfterSeconds(cause);
      const msg = errorMessage(cause);
      if (!controller.signal.aborted) {
        setError(msg);
      }
      return {
        ok: false,
        aborted: controller.signal.aborted,
        status,
        retryAfter,
        errorMessage: msg,
      };
    } finally {
      if (request.current === controller) request.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  async function submit(url: string, body: unknown, options?: SubmitOptions): Promise<T | null> {
    const result = await submitDetailed(url, body, options);
    return result.ok ? result.data : null;
  }

  return { submit, submitDetailed, clearError, pending, error };
}
