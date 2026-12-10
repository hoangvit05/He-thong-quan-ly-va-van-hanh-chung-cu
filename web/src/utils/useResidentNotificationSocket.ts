import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { getApiBaseUrl } from '../api/axiosClient';
import { getStoredToken } from './auth';

export const MAX_SERVER_DISCONNECT_RETRIES = 3;
export const SOCKET_STABILITY_WINDOW_MS = 30000;

/**
 * Kết nối Socket.IO realtime để tự động làm mới bảng tin cư dân khi có `notification:new`.
 * Chỉ giữ kết nối khi tab trình duyệt đang hiển thị, có giới hạn retry khi server ngắt kết nối.
 */
export function useResidentNotificationSocket(onRefresh: () => void): boolean {
  const latestRefreshRef = useRef(onRefresh);
  latestRefreshRef.current = onRefresh;
  const [connected, setConnected] = useState(false);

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

      const token = getStoredToken();
      const baseUrl = getApiBaseUrl() || (typeof window !== 'undefined' ? window.location.origin : '');
      if (!token || !baseUrl) return;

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
          latestRefreshRef.current();
        });

        client.on('notification:new', () => {
          if (!disposed && socket === client && attempt === generation) {
            latestRefreshRef.current();
          }
        });

        client.on('auth:revoked', () => {
          if (disposed || socket !== client || attempt !== generation) return;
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
  }, []);

  return connected;
}
