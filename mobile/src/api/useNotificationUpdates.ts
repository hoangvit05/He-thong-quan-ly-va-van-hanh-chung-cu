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
    function stop() {
      generation++;
      socket?.removeAllListeners();
      socket?.disconnect();
      socket = null;
      if (!disposed) setConnected(false);
    }
    async function start() {
      stop(); const attempt = generation;
      try {
        const snapshot = await tokenStore.snapshot();
        const baseUrl = apiClient.defaults.baseURL?.replace(/\/+$/, '');
        if (disposed || attempt !== generation || !snapshot.token || !baseUrl) return;
        const client = io(baseUrl, {
          autoConnect: false, auth: { token: snapshot.token }, transports: ['websocket'],
          reconnectionAttempts: 5, timeout: 10000,
        });
        socket = client;
        let serverDisconnects = 0;
        client.on('connect', () => {
          if (!disposed && socket === client) { serverDisconnects = 0; setConnected(true); latest.current(); }
        });
        client.on('notification:new', () => {
          if (!disposed && socket === client) latest.current();
        });
        client.on('disconnect', (reason: string) => {
          if (!disposed && socket === client) {
            setConnected(false);
            if (reason === 'io server disconnect' && serverDisconnects < 3) {
              serverDisconnects++;
              client.connect();
            }
          }
        });
        client.on('connect_error', () => { if (!disposed && socket === client) setConnected(false); });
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
