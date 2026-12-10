import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiClient, clearAuthToken, consumePendingSessionNotice, setAuthToken, tokenStore } from '../api/apiClient';
import { API_ENDPOINTS } from '../api/endpoints';
import { assertResident, Envelope, errorMessage, isAccountRevoked403, Resident, unwrap } from '../api/resident';

export interface SignOutOptions {
  skipServerLogout?: boolean;
  notice?: string;
}

interface AuthState {
  user: Resident | null; restoring: boolean; restoreError: string; sessionNotice: string;
  clearSessionNotice: () => void;
  restore: () => Promise<void>; signIn: (identifier: string, password: string) => Promise<void>;
  signOut: (options?: SignOutOptions) => Promise<void>;
}
const AuthContext = createContext<AuthState | null>(null);
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<Resident | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [restoreError, setRestoreError] = useState('');
  const [sessionNotice, setSessionNotice] = useState('');
  const sequence = useRef(0);
  const clearSessionNotice = useCallback(() => setSessionNotice(''), []);
  const signOut = useCallback(async (options?: SignOutOptions) => {
    sequence.current++;
    if (!options?.skipServerLogout) {
      try {
        const snapshot = await tokenStore.snapshot();
        if (snapshot.token) {
          await apiClient.post(API_ENDPOINTS.AUTH.LOGOUT);
        }
      } catch {
        // Best-effort server revocation; always clear local session even offline.
      }
    }
    setUser(null);
    setRestoring(false);
    setRestoreError('');
    setSessionNotice(options?.notice?.trim() || '');
    try { await clearAuthToken(); }
    catch { setRestoreError('Không xóa được phiên lưu trên máy. Hãy thử đăng xuất lại.'); }
  }, []);
  const restore = useCallback(async () => {
    const attempt = ++sequence.current;
    setRestoring(true);
    setRestoreError('');
    try {
      const snapshot = await tokenStore.snapshot();
      if (sequence.current !== attempt) return;
      if (!snapshot.token) { if (sequence.current === attempt) setUser(null); return; }
      const response = await apiClient.get<Envelope<Resident>>(API_ENDPOINTS.AUTH.ME);
      // An older restore must not clear or replace a newer login.
      if (sequence.current !== attempt) return;
      const resident = unwrap(response.data);
      try { assertResident(resident); }
      catch (cause) {
        if (sequence.current !== attempt) return;
        await clearAuthToken();
        if (sequence.current === attempt) {
          setUser(null);
          setSessionNotice(errorMessage(cause));
        }
        return;
      }
      if (sequence.current === attempt) setUser(resident);
    } catch (cause) {
      if (sequence.current === attempt) {
        if (isAccountRevoked403(cause)) {
          setUser(null);
          setRestoreError('');
          setSessionNotice(errorMessage(cause));
        } else {
          setRestoreError(errorMessage(cause));
        }
      }
    } finally {
      if (sequence.current === attempt) setRestoring(false);
    }
  }, []);
  const signIn = useCallback(async (identifier: string, password: string) => {
    const attempt = ++sequence.current;
    setSessionNotice('');
    const response = await apiClient.post<Envelope<{ token: string; user: Resident }>>(
      API_ENDPOINTS.AUTH.LOGIN, { identifier: identifier.trim(), password });
    const payload = unwrap(response.data);
    assertResident(payload.user);
    if (sequence.current !== attempt) return;
    await setAuthToken(payload.token);
    if (sequence.current === attempt) {
      setRestoreError('');
      setSessionNotice('');
      setRestoring(false);
      setUser(payload.user);
    }
  }, []);
  useEffect(() => {
    const unsubscribe = tokenStore.subscribe((event) => {
      if (event === 'set') return;
      sequence.current++;
      const notice = consumePendingSessionNotice();
      setUser(null);
      setRestoring(false);
      setRestoreError('');
      if (notice) setSessionNotice(notice);
    });
    void restore();
    return () => { sequence.current++; unsubscribe(); };
  }, [restore]);
  return <AuthContext.Provider value={{ user, restoring, restoreError, sessionNotice, clearSessionNotice, restore, signIn, signOut }}>{children}</AuthContext.Provider>;
}
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('AuthProvider is required.');
  return context;
}
