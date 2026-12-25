import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import axiosClient from '../api/axiosClient';
import { API_ENDPOINTS } from '../api/endpoints';
import { MENU_ITEMS } from '../constants/menu';
import {
  activateDemoSessions,
  clearAuthSession,
  getAuthSnapshot,
  getRootRedirectPath,
  logoutAllTestSessions,
  logoutSession,
  logoutSlotSession,
  setAuthSession,
  setSlotAuthSession,
  subscribeAuthSessionChanges,
  switchTestActorSession,
  WEB_PORTAL_ROLES,
  type AppRole,
  type AuthSessionSnapshot,
  type SessionSlotEntry,
  type StoredUser,
} from '../utils/auth';
import {
  getPortalMode,
  getPortalModeConfig,
  type PortalMode,
  type PortalModeConfig,
} from '../utils/portalMode';

export interface ActorSlotInfo {
  role: AppRole;
  isActive: boolean;
  isLoggedIn: boolean;
  user: StoredUser | null;
  isLocked: boolean;
}

export interface AuthContextValue {
  mode: PortalMode;
  modeConfig: PortalModeConfig;
  isTestMode: boolean;
  isRealMode: boolean;
  activeActor: AppRole | undefined;
  activeUser: StoredUser | null;
  user: StoredUser | null;
  activeToken: string | null;
  activeRole: AppRole | undefined;
  isAuthenticated: boolean;
  isSwitchingActor: boolean;
  slots: Partial<Record<AppRole, SessionSlotEntry>>;
  loggedInCount: number;
  sessionEpoch: number;
  actorSlots: ActorSlotInfo[];
  loginIntoSession: (
    token: string,
    user: StoredUser,
    targetSlot?: AppRole
  ) => { ok: boolean; error?: string };
  enterDemoMode: (
    sessions: Partial<Record<AppRole, { token: string; user: StoredUser }>>,
    defaultActor?: AppRole
  ) => { ok: boolean; error?: string };
  switchActor: (
    targetActor: AppRole
  ) => { switched: boolean; hasSession: boolean; activeUser: StoredUser | null };
  logoutActiveSlot: () => Promise<void>;
  logoutSlot: (targetSlot: AppRole) => Promise<void>;
  logoutAllSlots: () => Promise<void>;
  clearActiveSession: () => void;
  rememberActorPath: (role: AppRole, pathWithSearch: string) => void;
  getActorDestinationPath: (role: AppRole) => string;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function isPathAllowedForRole(role: AppRole, rawPath: string): boolean {
  const pathname = rawPath.split('?')[0];
  if (!pathname || pathname === '/' || pathname === '/login' || pathname === '/unauthorized') {
    return false;
  }
  if (pathname === '/notifications') {
    return true;
  }
  if (pathname === '/account' && role !== 'RESIDENT') {
    return true;
  }
  return MENU_ITEMS.some((item) => item.path === pathname && item.roles.includes(role));
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [snapshot, setSnapshot] = useState<AuthSessionSnapshot>(() => getAuthSnapshot(getPortalMode()));
  const mode = snapshot.mode;
  const modeConfig = useMemo(() => getPortalModeConfig(mode), [mode]);

  const [isSwitchingActor, setIsSwitchingActor] = useState(false);
  const lastPathsRef = useRef<Partial<Record<AppRole, string>>>({});
  const switchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshSnapshot = useCallback(() => {
    setSnapshot(getAuthSnapshot(getPortalMode()));
  }, []);

  useEffect(() => {
    refreshSnapshot();
    const unsubscribe = subscribeAuthSessionChanges(refreshSnapshot);

    const handleStorageChange = (event: StorageEvent) => {
      if (mode === 'real' && (event.key === 'token' || event.key === 'user' || event.key === null)) {
        refreshSnapshot();
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', handleStorageChange);
    }

    return () => {
      unsubscribe();
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', handleStorageChange);
      }
      if (switchTimerRef.current) {
        clearTimeout(switchTimerRef.current);
        switchTimerRef.current = null;
      }
    };
  }, [mode, refreshSnapshot]);

  const loginIntoSession = useCallback(
    (token: string, user: StoredUser, targetSlot?: AppRole): { ok: boolean; error?: string } => {
      if (mode === 'test') {
        const slotRole = targetSlot ?? snapshot.activeActor ?? user.role;
        if (!slotRole) {
          return { ok: false, error: 'Chưa xác định được vai trò để đăng nhập.' };
        }
        const res = setSlotAuthSession(slotRole, token, user, { activate: true, mode: 'test' });
        refreshSnapshot();
        return res;
      }

      const saved = setAuthSession(token, user, 'real');
      lastPathsRef.current = {};
      refreshSnapshot();
      return saved
        ? { ok: true }
        : { ok: false, error: 'Không thể khởi tạo phiên đăng nhập an toàn.' };
    },
    [mode, refreshSnapshot, snapshot.activeActor]
  );

  const enterDemoMode = useCallback(
    (
      sessions: Partial<Record<AppRole, { token: string; user: StoredUser }>>,
      defaultActor: AppRole = 'BQL'
    ): { ok: boolean; error?: string } => {
      lastPathsRef.current = {};
      const res = activateDemoSessions(sessions, defaultActor);
      refreshSnapshot();
      return res;
    },
    [refreshSnapshot]
  );

  const switchActor = useCallback(
    (targetActor: AppRole) => {
      if (mode !== 'test') {
        return {
          switched: false,
          hasSession: Boolean(snapshot.isAuthenticated && snapshot.activeUser?.role === targetActor),
          activeUser: snapshot.activeUser,
        };
      }

      setIsSwitchingActor(true);
      if (switchTimerRef.current) {
        clearTimeout(switchTimerRef.current);
      }
      const result = switchTestActorSession(targetActor, 'test');
      refreshSnapshot();
      switchTimerRef.current = setTimeout(() => {
        setIsSwitchingActor(false);
        switchTimerRef.current = null;
      }, 150);

      return {
        switched: result.ok,
        hasSession: result.hasSession,
        activeUser: result.activeUser,
      };
    },
    [mode, refreshSnapshot, snapshot.activeUser, snapshot.isAuthenticated]
  );

  const logoutSlot = useCallback(
    async (targetSlot: AppRole) => {
      if (mode !== 'test') {
        await logoutSession(
          () =>
            axiosClient.post(API_ENDPOINTS.AUTH.LOGOUT, {}, {
              _bypassSessionAbort: true,
              _skipSessionInvalidation: true,
            } as Record<string, unknown>),
          () => clearAuthSession('real')
        );
        lastPathsRef.current = {};
        refreshSnapshot();
        return;
      }

      delete lastPathsRef.current[targetSlot];
      await logoutSlotSession(
        targetSlot,
        (slotToken) =>
          axiosClient.post(API_ENDPOINTS.AUTH.LOGOUT, {}, {
            headers: { Authorization: `Bearer ${slotToken}` },
            _bypassSessionAbort: true,
            _explicitActorSlot: targetSlot,
            _skipSessionInvalidation: true,
          } as Record<string, unknown>),
        'test'
      );
      refreshSnapshot();
    },
    [mode, refreshSnapshot]
  );

  const logoutActiveSlot = useCallback(async () => {
    const target = snapshot.activeActor ?? snapshot.activeUser?.role;
    if (!target) {
      clearAuthSession(mode);
      refreshSnapshot();
      return;
    }
    await logoutSlot(target);
  }, [logoutSlot, mode, refreshSnapshot, snapshot.activeActor, snapshot.activeUser?.role]);

  const logoutAllSlots = useCallback(async () => {
    if (mode !== 'test') {
      await logoutActiveSlot();
      return;
    }
    lastPathsRef.current = {};
    await logoutAllTestSessions((slotToken, role) =>
      axiosClient.post(API_ENDPOINTS.AUTH.LOGOUT, {}, {
        headers: { Authorization: `Bearer ${slotToken}` },
        _bypassSessionAbort: true,
        _explicitActorSlot: role,
        _skipSessionInvalidation: true,
      } as Record<string, unknown>)
    );
    refreshSnapshot();
  }, [logoutActiveSlot, mode, refreshSnapshot]);

  const clearActiveSession = useCallback(() => {
    clearAuthSession(mode);
    refreshSnapshot();
  }, [mode, refreshSnapshot]);

  const rememberActorPath = useCallback((role: AppRole, pathWithSearch: string) => {
    if (isPathAllowedForRole(role, pathWithSearch)) {
      lastPathsRef.current[role] = pathWithSearch;
    }
  }, []);

  const getActorDestinationPath = useCallback((role: AppRole): string => {
    const saved = lastPathsRef.current[role];
    if (saved && isPathAllowedForRole(role, saved)) {
      return saved;
    }
    return getRootRedirectPath(role);
  }, []);

  const actorSlots: ActorSlotInfo[] = useMemo(() => {
    return WEB_PORTAL_ROLES.map((role) => {
      const slotEntry = snapshot.slots[role];
      const isLoggedIn = Boolean(slotEntry?.token && slotEntry?.user);
      const isActive = snapshot.activeActor === role;
      const isLocked = mode === 'real' && snapshot.activeUser?.role !== role;
      return {
        role,
        isActive,
        isLoggedIn,
        user: slotEntry?.user ?? null,
        isLocked,
      };
    });
  }, [mode, snapshot.activeActor, snapshot.activeUser?.role, snapshot.slots]);

  const loggedInCount = useMemo(
    () => actorSlots.filter((item) => item.isLoggedIn).length,
    [actorSlots]
  );

  const value: AuthContextValue = useMemo(
    () => ({
      mode,
      modeConfig,
      isTestMode: mode === 'test',
      isRealMode: mode === 'real',
      activeActor: snapshot.activeActor,
      activeUser: snapshot.activeUser,
      user: snapshot.activeUser,
      activeToken: snapshot.activeToken,
      activeRole: snapshot.activeUser?.role,
      isAuthenticated: snapshot.isAuthenticated,
      isSwitchingActor,
      slots: snapshot.slots,
      loggedInCount,
      sessionEpoch: snapshot.epoch,
      actorSlots,
      loginIntoSession,
      enterDemoMode,
      switchActor,
      logoutActiveSlot,
      logoutSlot,
      logoutAllSlots,
      clearActiveSession,
      rememberActorPath,
      getActorDestinationPath,
    }),
    [
      actorSlots,
      clearActiveSession,
      getActorDestinationPath,
      isSwitchingActor,
      loggedInCount,
      loginIntoSession,
      enterDemoMode,
      logoutActiveSlot,
      logoutAllSlots,
      logoutSlot,
      mode,
      modeConfig,
      rememberActorPath,
      snapshot.activeActor,
      snapshot.activeToken,
      snapshot.activeUser,
      snapshot.epoch,
      snapshot.isAuthenticated,
      snapshot.slots,
      switchActor,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth phải được sử dụng bên trong <AuthProvider>.');
  }
  return ctx;
}

export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}
