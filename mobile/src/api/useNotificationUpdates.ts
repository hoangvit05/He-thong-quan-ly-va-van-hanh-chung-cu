import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { io, Socket } from 'socket.io-client';
import { apiClient, tokenStore } from './apiClient';

export const MAX_SERVER_DISCONNECT_RETRIES = 3;
export const SOCKET_STABILITY_WINDOW_MS = 30000;

// Foreground in-app delivery only; server chooses authorized rooms.
export function useNotificationUpdates(refresh: () => void) {
  const latest = useRef(refresh); latest.current = refresh;
  const [connected, setConnected] = useState(false);
  useFocusEffect(useCallback(() => {
    let disposed = false;
    let generation = 0;
    let socket: Socket | null = null;
    let connectedVersion: number | null = null;
    let appActive = !AppState.currentState || AppState.currentState === 'active';
    let stabilityTimer: ReturnType<typeof setTimeout> | null = null;

    function clearStabilityTimer() {
      if (stabilityTimer) {
        clearTimeout(stabilityTimer);
        stabilityTimer = null;
      }
    }

    function stop() {
      generation++;
      clearStabilityTimer();
      connectedVersion = null;
      socket?.removeAllListeners();
      socket?.disconnect();
      socket = null;
      if (!disposed) setConnected(false);
    }

    async function start(force = false) {
      if (disposed || !appActive) return;
      const callGeneration = generation;
      const preflight = await tokenStore.snapshot();
      if (disposed || !appActive || callGeneration !== generation) return;
      if (!force && socket && connectedVersion === preflight.version && preflight.token) {
        return;
      }
      stop();
      const attempt = generation;
      try {
        const snapshot = await tokenStore.snapshot();
        const baseUrl = apiClient.defaults.baseURL?.replace(/\/+$/, '');
        if (disposed || !appActive || attempt !== generation || !snapshot.token || !baseUrl) return;
        const client = io(baseUrl, {
          autoConnect: false, auth: { token: snapshot.token }, transports: ['websocket'],
          reconnectionAttempts: 5, timeout: 10000,
        });
        socket = client;
        connectedVersion = snapshot.version;
        let serverDisconnects = 0;
        let exhausted = false;

        client.on('connect', () => {
          if (disposed || socket !== client || attempt !== generation) return;
          clearStabilityTimer();
          // Only reset server-disconnect retry budget after sustained stability.
          stabilityTimer = setTimeout(() => {
            if (!disposed && socket === client && attempt === generation) {
              serverDisconnects = 0;
            }
          }, SOCKET_STABILITY_WINDOW_MS);
          setConnected(true);
          latest.current();
        });

        client.on('notification:new', () => {
          if (!disposed && socket === client && attempt === generation) {
            latest.current();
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
            serverDisconnects++;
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
    }

    const unsubscribe = tokenStore.subscribe((event) => {
      if (event === 'set') {
        if (!disposed && appActive) void start(true);
      } else {
        stop();
      }
    });

    if (appActive) void start(true);
    const subscription = AppState.addEventListener('change', (state) => {
      appActive = state === 'active';
      if (appActive) {
        void start(false);
      } else {
        stop();
      }
    });

    return () => {
      disposed = true;
      unsubscribe();
      subscription.remove();
      stop();
    };
  }, []));
  return connected;
}
