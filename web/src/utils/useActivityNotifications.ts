import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import axiosClient, { getApiBaseUrl } from '../api/axiosClient';
import { API_ENDPOINTS } from '../api/endpoints';
import { type ApiEnvelope, getStoredToken, getStoredUser, subscribeAuthSessionChanges } from './auth';
import {
  ACTIVITY_READ_STORAGE_PREFIX,
  type ActivityEventType,
  type ActivityItem,
  type ActivityReadState,
  countUnreadActivities,
  createDefaultReadState,
  getActivitySeeAllPath,
  isActivityItemUnread,
} from './activityNotifications';

const MAX_ACTIVITY_ITEMS = 30;
const HARD_MAX_ACTIVITY_ITEMS = 50;
const MAX_READ_IDS = 120;
const MAX_SERVER_DISCONNECT_RETRIES = 3;
const SOCKET_STABILITY_WINDOW_MS = 30_000;

const activityReadListeners = new Set<() => void>();

function notifyActivityReadListeners(): void {
  activityReadListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Ignore individual subscriber failures
    }
  });
}

interface IncomingActivitySocketPayload {
  id: string;
  type: ActivityEventType;
  title: string;
  description: string;
  detail?: string;
  createdAt: string;
  actorUserId?: number | null;
  targetPathByRole?: Partial<Record<string, string>>;
}

function readStoredReadState(userId: number | null | undefined): ActivityReadState {
  if (!userId) return createDefaultReadState();
  try {
    if (typeof localStorage === 'undefined') return createDefaultReadState();
    const raw = localStorage.getItem(`${ACTIVITY_READ_STORAGE_PREFIX}${userId}`);
    if (!raw) return createDefaultReadState();
    const parsed = JSON.parse(raw) as Partial<ActivityReadState>;
    if (!parsed || typeof parsed.lastReadAt !== 'string') {
      return createDefaultReadState();
    }
    return {
      lastReadAt: parsed.lastReadAt,
      readIds: Array.isArray(parsed.readIds)
        ? parsed.readIds.filter((id): id is string => typeof id === 'string').slice(-MAX_READ_IDS)
        : [],
    };
  } catch {
    return createDefaultReadState();
  }
}

function saveStoredReadState(userId: number | null | undefined, state: ActivityReadState): void {
  if (!userId) return;
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      `${ACTIVITY_READ_STORAGE_PREFIX}${userId}`,
      JSON.stringify({
        lastReadAt: state.lastReadAt,
        readIds: state.readIds.slice(-MAX_READ_IDS),
      })
    );
  } catch {
    // Ignore storage quota errors
  } finally {
    notifyActivityReadListeners();
  }
}

export function useActivityNotifications(rawLimit: number = MAX_ACTIVITY_ITEMS) {
  const effectiveLimit = Math.max(1, Math.min(HARD_MAX_ACTIVITY_ITEMS, Math.floor(rawLimit || MAX_ACTIVITY_ITEMS)));
  const isMountedRef = useRef(true);
  const fetchSeqRef = useRef(0);

  const [sessionState, setSessionState] = useState(() => ({
    token: getStoredToken(),
    role: getStoredUser()?.role,
    userId: getStoredUser()?.id ?? null,
  }));

  const [items, setItems] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [readState, setReadState] = useState<ActivityReadState>(() =>
    readStoredReadState(getStoredUser()?.id ?? null)
  );

  useEffect(() => {
    isMountedRef.current = true;
    const syncSession = () => {
      const nextToken = getStoredToken();
      const nextUser = getStoredUser();
      setSessionState((prev) => {
        if (
          prev.token === nextToken &&
          prev.role === nextUser?.role &&
          prev.userId === (nextUser?.id ?? null)
        ) {
          return prev;
        }
        return {
          token: nextToken,
          role: nextUser?.role,
          userId: nextUser?.id ?? null,
        };
      });
    };
    syncSession();
    const unsub = subscribeAuthSessionChanges(syncSession);
    return () => {
      isMountedRef.current = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    // Xóa sạch danh sách cũ ngay lập tức khi đổi tài khoản / vai trò (chống rò rỉ chéo giữa các actor)
    fetchSeqRef.current += 1;
    setItems([]);
    setReadState(readStoredReadState(sessionState.userId));
    const syncReadState = () => {
      if (!isMountedRef.current) return;
      setReadState(readStoredReadState(sessionState.userId));
    };
    activityReadListeners.add(syncReadState);
    return () => {
      activityReadListeners.delete(syncReadState);
    };
  }, [sessionState.userId, sessionState.role, sessionState.token]);

  const fetchActivity = useCallback(async () => {
    if (!sessionState.token || !sessionState.userId) {
      setItems([]);
      return;
    }
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    try {
      const res = (await axiosClient.get(
        `${API_ENDPOINTS.NOTIFICATIONS.ACTIVITY}?limit=${effectiveLimit}`
      )) as unknown as ApiEnvelope<ActivityItem[]>;
      if (seq !== fetchSeqRef.current || !isMountedRef.current) return;
      if (res?.success && Array.isArray(res.data)) {
        setItems(res.data.slice(0, effectiveLimit));
      }
    } catch {
      // Fail silently for passive notification bell
    } finally {
      if (seq === fetchSeqRef.current && isMountedRef.current) {
        setLoading(false);
      }
    }
  }, [effectiveLimit, sessionState.token, sessionState.userId]);

  useEffect(() => {
    void fetchActivity();
  }, [fetchActivity]);

  // Socket.IO realtime cho cả 4 actor
  useEffect(() => {
    let disposed = false;
    let generation = 0;
    let socket: Socket | null = null;
    let stabilityTimer: ReturnType<typeof setTimeout> | null = null;

    const clearStability = () => {
      if (stabilityTimer) {
        clearTimeout(stabilityTimer);
        stabilityTimer = null;
      }
    };

    const stop = () => {
      generation += 1;
      clearStability();
      socket?.removeAllListeners();
      socket?.disconnect();
      socket = null;
    };

    const start = () => {
      if (disposed) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const token = sessionState.token;
      const role = sessionState.role;
      const baseUrl = getApiBaseUrl() || (typeof window !== 'undefined' ? window.location.origin : '');
      if (!token || !role || !baseUrl) {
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
          timeout: 10_000,
        });

        socket = client;
        let serverDisconnects = 0;
        let exhausted = false;

        client.on('connect', () => {
          if (disposed || socket !== client || attempt !== generation) return;
          clearStability();
          stabilityTimer = setTimeout(() => {
            if (!disposed && socket === client && attempt === generation) {
              serverDisconnects = 0;
            }
          }, SOCKET_STABILITY_WINDOW_MS);
        });

        client.on('activity:new', (payload: IncomingActivitySocketPayload) => {
          if (disposed || socket !== client || attempt !== generation) return;
          if (!payload || typeof payload.id !== 'string') return;
          const resolvedPath =
            (payload.targetPathByRole && role && payload.targetPathByRole[role]) ||
            getActivitySeeAllPath(role);
          const nextItem: ActivityItem = {
            id: payload.id,
            type: payload.type,
            title: payload.title,
            description: payload.description,
            ...(typeof payload.detail === 'string' ? { detail: payload.detail } : {}),
            createdAt: payload.createdAt || new Date().toISOString(),
            actorUserId: payload.actorUserId ?? null,
            targetPath: resolvedPath,
          };
          setItems((prev) => {
            const deduped = prev.filter((it) => it.id !== nextItem.id);
            return [nextItem, ...deduped].slice(0, effectiveLimit);
          });
        });

        client.on('auth:revoked', () => {
          if (disposed || socket !== client || attempt !== generation) return;
          exhausted = true;
          stop();
        });

        client.on('disconnect', (reason: string) => {
          clearStability();
          if (disposed || socket !== client || attempt !== generation) return;
          if (reason === 'io server disconnect') {
            if (exhausted || serverDisconnects >= MAX_SERVER_DISCONNECT_RETRIES) {
              exhausted = true;
              return;
            }
            serverDisconnects += 1;
            client.connect();
          }
        });

        client.connect();
      } catch {
        // Ignore socket connection errors in restricted environments
      }
    };

    const handleVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        start();
        void fetchActivity();
      } else {
        stop();
      }
    };

    start();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }

    return () => {
      disposed = true;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
      stop();
    };
  }, [effectiveLimit, fetchActivity, sessionState.role, sessionState.token, sessionState.userId]);

  const markAsRead = useCallback(
    (itemId: string) => {
      if (!itemId) return;
      setReadState((prev) => {
        if (prev.readIds.includes(itemId)) return prev;
        const next: ActivityReadState = {
          lastReadAt: prev.lastReadAt,
          readIds: [...prev.readIds, itemId].slice(-MAX_READ_IDS),
        };
        saveStoredReadState(sessionState.userId, next);
        return next;
      });
    },
    [sessionState.userId]
  );

  const markAllAsRead = useCallback(() => {
    const latestMs = items.reduce((max, item) => {
      const t = new Date(item.createdAt).getTime();
      return Number.isNaN(t) ? max : Math.max(max, t);
    }, Date.now());
    const next: ActivityReadState = {
      lastReadAt: new Date(Math.max(Date.now(), latestMs)).toISOString(),
      readIds: [],
    };
    saveStoredReadState(sessionState.userId, next);
    setReadState(next);
  }, [items, sessionState.userId]);

  const isUnread = useCallback(
    (item: ActivityItem) => isActivityItemUnread(item, sessionState.userId, readState),
    [readState, sessionState.userId]
  );

  const unreadCount = useMemo(
    () => countUnreadActivities(items, sessionState.userId, readState),
    [items, readState, sessionState.userId]
  );

  return {
    items,
    unreadCount,
    loading,
    isUnread,
    markAsRead,
    markAllAsRead,
    refresh: fetchActivity,
  };
}
