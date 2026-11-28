import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { apiClient } from './apiClient';
import { Envelope, errorMessage, unwrap } from './resident';

// Poll only focused foreground screens; background refresh retains visible content.
export function useResource<T>(url: string | null, refreshInterval = 0) {
  const [result, setResult] = useState<Envelope<T> | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const pending = useRef(false);
  const load = useCallback(async (quiet = false) => {
    if (quiet && pending.current) return;
    controller.current?.abort();
    if (!url) { setResult(null); setError(''); setLoading(false); pending.current = false; return; }
    const request = new AbortController();
    controller.current = request; pending.current = true;
    if (!quiet) { setLoading(true); setResult(null); }
    setError('');
    try {
      const response = await apiClient.get<Envelope<T>>(url, { signal: request.signal });
      unwrap(response.data);
      if (!request.signal.aborted) setResult(response.data);
    } catch (cause) {
      if (!request.signal.aborted) setError(errorMessage(cause));
    } finally {
      if (controller.current === request) pending.current = false;
      if (!request.signal.aborted) setLoading(false);
    }
  }, [url]);
  useFocusEffect(useCallback(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    function pause() {
      if (timer) clearInterval(timer);
      timer = undefined; controller.current?.abort(); pending.current = false; setLoading(false);
    }
    function resume(quiet: boolean) {
      if (timer) clearInterval(timer);
      void load(quiet);
      if (refreshInterval > 0 && url) timer = setInterval(() => { void load(true); }, refreshInterval);
    }
    if (!AppState.currentState || AppState.currentState === 'active') resume(false);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') resume(true); else pause(); });
    return () => { subscription.remove(); pause(); };
  }, [load, refreshInterval, url]));
  return { data: result?.data ?? null, pagination: result?.pagination, error, loading, reload: load };
}
