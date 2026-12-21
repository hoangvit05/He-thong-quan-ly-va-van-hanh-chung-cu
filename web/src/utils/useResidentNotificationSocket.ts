import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { getApiBaseUrl } from '../api/axiosClient';
import { getStoredToken, getStoredUser, subscribeAuthSessionChanges } from './auth';

export const MAX_SERVER_DISCONNECT_RETRIES = 3;
export const SOCKET_STABILITY_WINDOW_MS = 30000;

/**
 * Kết nối Socket.IO realtime để tự động làm mới bảng tin cư dân khi có `notification:new`.
 * Luôn đồng bộ với active session hiện tại: ngắt kết nối cũ ngay khi đổi actor hoặc thu hồi JWT,
 * và chỉ giữ kết nối khi tab đang hiển thị cho vai trò RESIDENT hợp lệ.
 */
export function useResidentNotificationSocket(
  onRefresh: (reason: 'connect' | 'notification:new') => void
): boolean {
  const latestRefreshRef = useRef(onRefresh);
  latestRefreshRef.current = onRefresh;
  const [connected, setConnected] = useState(false);

  const [sessionState, setSessionState] = useState(() => ({
    token: getStoredToken(),
    role: getStoredUser()?.role,
    userId: getStoredUser()?.id,
  }));

  useEffect(() => {
    const syncSession = () => {
      const nextToken = getStoredToken();
      const nextUser = getStoredUser();
      setSessionState((prev) => {
        if (
          prev.token === nextToken &&
          prev.role === nextUser?.role &&
          prev.userId === nextUser?.id
        ) {
          return prev;
        }
        return { token: nextToken, role: nextUser?.role, userId: nextUser?.id };
      });
    };

    syncSession();
    return subscribeAuthSessionChanges(syncSession);
  }, []);

  useEffect(() => {
    let disposed = false;
    let generation = 0;
    let socket: Socket | null = null;
    let stabilityTimer: ReturnType<typeof setTimeout> | null = null;

    const clearStabilityTimer = () => {
      if (stabilityTimer) {
        clearTimeout(stabilityTimer);
        stabilityTimer = null;
      }
    };

    const stop = () => {
      generation += 1;
      clearStabilityTimer();
      socket?.removeAllListeners();
      socket?.disconnect();
      socket = null;
      if (!disposed) setConnected(false);
    };

    const start = () => {
      if (disposed) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

      const token = sessionState.token;
      const baseUrl = getApiBaseUrl() || (typeof window !== 'undefined' ? window.location.origin : '');
      if (!token || sessionState.role !== 'RESIDENT' || !baseUrl) {
        stop();
        return;
      }

      stop();
      const attempt = generation;

      try {
        const client = io(baseUrl.replace(/\/+$/, ''), {
          autoConnect: false,
          auth: { token },
          transports: ['websocket', 'polling'],
          reconnectionAttempts: 5,
          timeout: 10000,
        });

        socket = client;
        let serverDisconnects = 0;
        let exhausted = false;

        client.on('connect', () => {
          if (disposed || socket !== client || attempt !== generation) return;
          clearStabilityTimer();
          stabilityTimer = setTimeout(() => {
            if (!disposed && socket === client && attempt === generation) {
              serverDisconnects = 0;
            }
          }, SOCKET_STABILITY_WINDOW_MS);
          setConnected(true);
          latestRefreshRef.current('connect');
        });

        client.on('notification:new', () => {
          if (!disposed && socket === client && attempt === generation) {
            latestRefreshRef.current('notification:new');
          }
        });

        client.on('auth:revoked', () => {
          if (disposed || socket === client || attempt !== generation) return;
          exhausted = true;
          stop();
        });

        client.on('disconnect', (reason: string) => {
          clearStabilityTimer();
          if (disposed || socket !== client || attempt !== generation) return;
          setConnected(false);
          if (reason === 'io server disconnect') {
            if (exhausted || serverDisconnects >= MAX_SERVER_DISCONNECT_RETRIES) {
              exhausted = true;
              return;
            }
            serverDisconnects += 1;
            client.connect();
          }
        });

        client.on('connect_error', () => {
          clearStabilityTimer();
          if (!disposed && socket === client && attempt !== generation) return;
          if (!disposed && socket === client && attempt === generation) {
            setConnected(false);
          }
        });

        client.connect();
      } catch {
        if (!disposed) setConnected(false);
      }
    };

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        start();
      } else {
        stop();
      }
    };

    start();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      disposed = true;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      stop();
    };
  }, [sessionState.role, sessionState.token, sessionState.userId]);

  return connected;
}
