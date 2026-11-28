import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { io, Socket } from 'socket.io-client';
import { apiClient, tokenStore } from './apiClient';

// Foreground in-app delivery only; server chooses authorized rooms.
export function useNotificationUpdates(refresh: () => void) {
  const latest = useRef(refresh); latest.current = refresh;
  const [connected, setConnected] = useState(false);
  useFocusEffect(useCallback(() => {
    let disposed = false;
    let generation = 0;
    let socket: Socket | null = null;
    function stop() { generation++; socket?.removeAllListeners(); socket?.disconnect(); socket = null; setConnected(false); }
    async function start() {
      stop(); const attempt = generation;
      try {
        const snapshot = await tokenStore.snapshot();
        if (disposed || attempt !== generation || !snapshot.token) return;
        const client = io(apiClient.defaults.baseURL!, {
          autoConnect: false, auth: { token: snapshot.token }, transports: ['websocket'],
          reconnectionAttempts: 5, timeout: 10000,
        });
        socket = client;
        client.on('connect', () => { if (!disposed) { setConnected(true); latest.current(); } });
        client.on('notification:new', () => { if (!disposed) latest.current(); });
        client.on('disconnect', (reason: string) => {
          if (!disposed) { setConnected(false); if (reason === 'io server disconnect') client.connect(); }
        });
        client.on('connect_error', () => { if (!disposed) setConnected(false); });
        client.connect();
      } catch { if (!disposed) setConnected(false); }
    }
    const unsubscribe = tokenStore.subscribe(stop);
    if (!AppState.currentState || AppState.currentState === 'active') void start();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void start(); else stop();
    });
    return () => { disposed = true; unsubscribe(); subscription.remove(); stop(); };
  }, []));
  return connected;
}
