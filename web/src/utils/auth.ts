// ===================================================
// AUTH SESSION, MULTI-ACTOR VAULT & RBAC UTILITY
// Phụ trách: Đăng Hoàng (Web Lead)
// ===================================================

import { clearAllWebIdempotencyKeys } from './idempotency.ts';
import { getPortalMode, setDemoSessionActive, type PortalMode } from './portalMode.ts';
import {
  ALL_ROLES,
  WEB_PORTAL_ROLES,
  TEST_SESSION_VAULT_STORAGE_KEY,
  WEB_AUTH_REDIRECT_NOTICE_KEY,
  MAX_BCRYPT_PASSWORD_BYTES,
  isValidAuthToken,
  isEligiblePortalUser,
  type AppRole,
  type StoredUser,
  type LoginResponseData,
  type ApiEnvelope,
  type SessionSlotEntry,
  type TestSessionVaultState,
  type AuthSessionSnapshot,
  type RouteAccessDecision,
  type RequestAuthStampedConfig,
  type FormattedAxiosError,
} from './auth/types.ts';
import {
  getRootRedirectPath,
  validateWebPassword,
  evaluateRouteAccess as evaluateRouteAccessCore,
} from './auth/rbac.ts';
import {
  applyRequestAuthWithBridge,
  formatAxiosErrorWithBridge,
} from './auth/axiosHelpers.ts';

export {
  ALL_ROLES,
  WEB_PORTAL_ROLES,
  TEST_SESSION_VAULT_STORAGE_KEY,
  WEB_AUTH_REDIRECT_NOTICE_KEY,
  MAX_BCRYPT_PASSWORD_BYTES,
  isValidAuthToken,
  isEligiblePortalUser,
  getRootRedirectPath,
  validateWebPassword,
};
export type {
  AppRole,
  StoredUser,
  LoginResponseData,
  ApiEnvelope,
  SessionSlotEntry,
  TestSessionVaultState,
  AuthSessionSnapshot,
  RouteAccessDecision,
  RequestAuthStampedConfig,
  FormattedAxiosError,
};

// Fallback in-memory cho môi trường không có sessionStorage (VD: unit test tối giản)
let memoryTestVault: TestSessionVaultState | null = null;
let authSessionEpoch = 1;
let activeAbortController: AbortController | null =
  typeof AbortController !== 'undefined' ? new AbortController() : null;
const authListeners = new Set<() => void>();

export function subscribeAuthSessionChanges(listener: () => void): () => void {
  authListeners.add(listener);
  return () => {
    authListeners.delete(listener);
  };
}

function notifyAuthSessionListeners(): void {
  authListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Ignore individual subscriber failures
    }
  });
}

export function getAuthSessionEpoch(): number {
  return authSessionEpoch;
}

export function getActiveSessionAbortSignal(): AbortSignal | undefined {
  return activeAbortController?.signal;
}

/**
 * Tăng epoch và hủy toàn bộ HTTP request in-flight của phiên trước đó
 * để ngăn response đến muộn ghi đè state của actor mới.
 */
export function advanceAuthSessionEpoch(abortPending = true): number {
  if (abortPending && activeAbortController) {
    try {
      activeAbortController.abort();
    } catch {
      // Ignore abort errors
    }
    activeAbortController = typeof AbortController !== 'undefined' ? new AbortController() : null;
  }
  authSessionEpoch += 1;
  return authSessionEpoch;
}

function createDefaultTestVault(): TestSessionVaultState {
  return {
    activeActor: 'ADMIN',
    slots: {},
  };
}

function sanitizeTestVault(raw: unknown): TestSessionVaultState {
  const clean = createDefaultTestVault();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return clean;
  }

  const obj = raw as { activeActor?: unknown; slots?: unknown };
  if (typeof obj.activeActor === 'string' && WEB_PORTAL_ROLES.includes(obj.activeActor as AppRole)) {
    clean.activeActor = obj.activeActor as AppRole;
  }

  if (obj.slots && typeof obj.slots === 'object' && !Array.isArray(obj.slots)) {
    const seenUserIds = new Set<number>();
    for (const role of WEB_PORTAL_ROLES) {
      const rawEntry = (obj.slots as Record<string, unknown>)[role];
      if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) continue;
      const entry = rawEntry as Partial<SessionSlotEntry>;
      if (!isValidAuthToken(entry.token) || !isEligiblePortalUser(entry.user)) continue;
      if (entry.user.role !== role) continue;

      if (typeof entry.user.id === 'number') {
        if (seenUserIds.has(entry.user.id)) continue;
        seenUserIds.add(entry.user.id);
      }

      clean.slots[role] = {
        token: entry.token.trim(),
        user: entry.user,
        loggedInAt: typeof entry.loggedInAt === 'string' ? entry.loggedInAt : '',
      };
    }
  }

  return clean;
}

export function readTestSessionVault(): TestSessionVaultState {
  try {
    if (typeof sessionStorage !== 'undefined') {
      const raw = sessionStorage.getItem(TEST_SESSION_VAULT_STORAGE_KEY);
      if (!raw || raw === 'undefined' || raw === 'null') {
        return createDefaultTestVault();
      }
      const parsed = JSON.parse(raw);
      return sanitizeTestVault(parsed);
    }
  } catch {
    // Fallback to in-memory vault when sessionStorage fails
  }
  return memoryTestVault ? sanitizeTestVault(memoryTestVault) : createDefaultTestVault();
}

function writeTestSessionVault(vault: TestSessionVaultState): boolean {
  const sanitized = sanitizeTestVault(vault);
  memoryTestVault = sanitized;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(TEST_SESSION_VAULT_STORAGE_KEY, JSON.stringify(sanitized));
    }
    return true;
  } catch {
    return typeof sessionStorage === 'undefined';
  }
}

export function resetMemoryTestVaultForTests(): void {
  memoryTestVault = null;
  setDemoSessionActive(false);
  authSessionEpoch = 1;
  activeAbortController = typeof AbortController !== 'undefined' ? new AbortController() : null;
}

function readRealToken(): string | null {
  try {
    const token = localStorage.getItem('token');
    if (!isValidAuthToken(token)) {
      return null;
    }
    return token.trim();
  } catch {
    return null;
  }
}

function readRealUser(): StoredUser | null {
  try {
    const raw = localStorage.getItem('user');
    if (!raw || raw === 'undefined' || raw === 'null' || raw.trim() === '') {
      return null;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }
    return parsed as StoredUser;
  } catch {
    return null;
  }
}

/**
 * Đọc token của phiên đang hoạt động (tự động tương thích TEST MODE và REAL MODE).
 */
export function getStoredToken(mode: PortalMode = getPortalMode()): string | null {
  if (mode === 'test') {
    const vault = readTestSessionVault();
    const entry = vault.slots[vault.activeActor];
    return entry && isValidAuthToken(entry.token) ? entry.token.trim() : null;
  }
  return readRealToken();
}

/**
 * Đọc thông tin user của phiên đang hoạt động (tự động tương thích TEST MODE và REAL MODE).
 */
export function getStoredUser(mode: PortalMode = getPortalMode()): StoredUser | null {
  if (mode === 'test') {
    const vault = readTestSessionVault();
    const entry = vault.slots[vault.activeActor];
    return entry && isEligiblePortalUser(entry.user) ? entry.user : null;
  }
  return readRealUser();
}

export function getActiveActorRole(mode: PortalMode = getPortalMode()): AppRole | undefined {
  if (mode === 'test') {
    return readTestSessionVault().activeActor;
  }
  return readRealUser()?.role;
}

export function getAuthSnapshot(mode: PortalMode = getPortalMode()): AuthSessionSnapshot {
  if (mode === 'test') {
    const vault = readTestSessionVault();
    const activeEntry = vault.slots[vault.activeActor];
    const activeToken =
      activeEntry && isValidAuthToken(activeEntry.token) ? activeEntry.token.trim() : null;
    const activeUser =
      activeEntry && isEligiblePortalUser(activeEntry.user) ? activeEntry.user : null;

    return {
      mode,
      activeActor: vault.activeActor,
      activeUser,
      activeToken,
      isAuthenticated: Boolean(activeToken && activeUser),
      slots: vault.slots,
      epoch: authSessionEpoch,
    };
  }

  const activeToken = readRealToken();
  const activeUser = readRealUser();
  const isAuthed = Boolean(activeToken && activeUser && isEligiblePortalUser(activeUser));
  const activeActor = activeUser?.role;
  const singleSlot: Partial<Record<AppRole, SessionSlotEntry>> = {};
  if (isAuthed && activeActor && activeToken && activeUser) {
    singleSlot[activeActor] = {
      token: activeToken,
      user: activeUser,
      loggedInAt: '',
    };
  }

  return {
    mode: 'real',
    activeActor,
    activeUser,
    activeToken,
    isAuthenticated: isAuthed,
    slots: singleSlot,
    epoch: authSessionEpoch,
  };
}

/**
 * Lưu phiên vào đúng khe actor trong TEST MODE.
 */
export function setSlotAuthSession(
  targetSlot: AppRole,
  token: string,
  user: StoredUser,
  options: { activate?: boolean; mode?: PortalMode } = {}
): { ok: boolean; error?: string } {
  const mode = options.mode ?? getPortalMode();

  if (!isValidAuthToken(token)) {
    return { ok: false, error: 'Token xác thực không hợp lệ.' };
  }
  if (!user || typeof user !== 'object' || !user.role || !WEB_PORTAL_ROLES.includes(user.role)) {
    return { ok: false, error: 'Vai trò người dùng không được hỗ trợ trên Web Portal.' };
  }
  if (user.isActive === false) {
    return { ok: false, error: 'Tài khoản của bạn đã bị vô hiệu hóa.' };
  }
  if (user.role === 'RESIDENT' && user.isApproved === false) {
    return { ok: false, error: 'Tài khoản cư dân đang chờ Ban quản lý phê duyệt.' };
  }
  if (user.role !== targetSlot) {
    return {
      ok: false,
      error: `Tài khoản [${user.username || 'người dùng'}] có vai trò ${user.role}, không khớp với khe ${targetSlot} đang chọn.`,
    };
  }

  if (mode !== 'test') {
    const saved = setAuthSession(token, user, 'real');
    return saved
      ? { ok: true }
      : { ok: false, error: 'Không thể lưu phiên đăng nhập trên trình duyệt.' };
  }

  const vault = readTestSessionVault();
  if (typeof user.id === 'number') {
    for (const role of WEB_PORTAL_ROLES) {
      if (role !== targetSlot && vault.slots[role]?.user?.id === user.id) {
        return {
          ok: false,
          error: `Tài khoản ID #${user.id} đang được gắn cho khe ${role}. Không được dùng chung một tài khoản cho nhiều slot.`,
        };
      }
    }
  }

  const nextVault: TestSessionVaultState = {
    activeActor: options.activate === false ? vault.activeActor : targetSlot,
    slots: {
      ...vault.slots,
      [targetSlot]: {
        token: token.trim(),
        user,
        loggedInAt: new Date().toISOString(),
      },
    },
  };

  if (!writeTestSessionVault(nextVault)) {
    return { ok: false, error: 'Không thể lưu phiên vào sessionStorage của trình duyệt.' };
  }

  advanceAuthSessionEpoch(true);
  notifyAuthSessionListeners();
  return { ok: true };
}

/**
 * Thiết lập phiên đăng nhập an toàn (lớp tương thích chuẩn cho Web Portal & LoginPage).
 */
export function setAuthSession(
  token: string,
  user: StoredUser,
  mode: PortalMode = getPortalMode()
): boolean {
  if (!isValidAuthToken(token)) {
    return false;
  }
  if (!isEligiblePortalUser(user) || !user.role) {
    return false;
  }

  if (mode === 'test') {
    return setSlotAuthSession(user.role, token, user, { activate: true, mode: 'test' }).ok;
  }

  try {
    setDemoSessionActive(false);
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(TEST_SESSION_VAULT_STORAGE_KEY);
    }
    memoryTestVault = null;
    localStorage.setItem('token', token.trim());
    localStorage.setItem('user', JSON.stringify(user));
    advanceAuthSessionEpoch(true);
    notifyAuthSessionListeners();
    return true;
  } catch {
    return false;
  }
}

/**
 * Kích hoạt chế độ DEMO runtime với đủ 4 phiên JWT thật từ Backend.
 * Xóa phiên REAL MODE cũ để tránh lẫn lộn trạng thái giữa 2 chế độ.
 */
export function activateDemoSessions(
  sessions: Partial<Record<AppRole, { token: string; user: StoredUser }>>,
  defaultActor: AppRole = 'BQL'
): { ok: boolean; error?: string } {
  const nextSlots: Partial<Record<AppRole, SessionSlotEntry>> = {};
  const seenIds = new Set<number>();
  const nowIso = new Date().toISOString();

  for (const role of WEB_PORTAL_ROLES) {
    const entry = sessions?.[role];
    if (!entry || !isValidAuthToken(entry.token) || !isEligiblePortalUser(entry.user)) {
      return { ok: false, error: `Thiếu hoặc không hợp lệ phiên DEMO cho vai trò ${role}.` };
    }
    if (entry.user.role !== role) {
      return { ok: false, error: `Tài khoản DEMO của vai trò ${role} không khớp role.` };
    }
    if (typeof entry.user.id === 'number') {
      if (seenIds.has(entry.user.id)) {
        return { ok: false, error: `Tài khoản DEMO bị trùng lặp cho vai trò ${role}.` };
      }
      seenIds.add(entry.user.id);
    }
    nextSlots[role] = {
      token: entry.token.trim(),
      user: entry.user,
      loggedInAt: nowIso,
    };
  }

  const targetActor = WEB_PORTAL_ROLES.includes(defaultActor) ? defaultActor : 'BQL';

  try {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
  } catch {
    // Ignore localStorage cleanup errors
  }

  setDemoSessionActive(true);
  if (!writeTestSessionVault({ activeActor: targetActor, slots: nextSlots })) {
    setDemoSessionActive(false);
    return { ok: false, error: 'Không thể lưu phiên DEMO vào sessionStorage của trình duyệt.' };
  }

  advanceAuthSessionEpoch(true);
  notifyAuthSessionListeners();
  return { ok: true };
}

/**
 * Chuyển đổi actor đang hoạt động trong TEST MODE.
 * Tuyệt đối không xóa JWT các khe khác và không gọi /api/auth/logout.
 */
export function switchTestActorSession(
  targetActor: AppRole,
  mode: PortalMode = getPortalMode()
): { ok: boolean; hasSession: boolean; activeUser: StoredUser | null } {
  if (mode !== 'test' || !WEB_PORTAL_ROLES.includes(targetActor)) {
    return { ok: false, hasSession: false, activeUser: getStoredUser(mode) };
  }

  const vault = readTestSessionVault();
  const slotEntry = vault.slots[targetActor];
  const hasSession = Boolean(
    slotEntry && isValidAuthToken(slotEntry.token) && isEligiblePortalUser(slotEntry.user)
  );

  if (vault.activeActor !== targetActor) {
    advanceAuthSessionEpoch(true);
    writeTestSessionVault({
      activeActor: targetActor,
      slots: vault.slots,
    });
    notifyAuthSessionListeners();
  }

  return {
    ok: true,
    hasSession,
    activeUser: hasSession && slotEntry ? slotEntry.user : null,
  };
}

export function saveAuthRedirectNotice(message: string): void {
  try {
    if (typeof sessionStorage !== 'undefined' && message.trim()) {
      sessionStorage.setItem(WEB_AUTH_REDIRECT_NOTICE_KEY, message.trim());
    }
  } catch {
    // ignore storage failures
  }
}

export function consumeAuthRedirectNotice(): string {
  try {
    if (typeof sessionStorage === 'undefined') return '';
    const msg = sessionStorage.getItem(WEB_AUTH_REDIRECT_NOTICE_KEY) || '';
    if (msg) {
      sessionStorage.removeItem(WEB_AUTH_REDIRECT_NOTICE_KEY);
    }
    return msg;
  } catch {
    return '';
  }
}

/**
 * Xóa chỉ một khe actor cụ thể trong TEST MODE mà không ảnh hưởng các khe còn lại.
 */
export function clearAuthSlot(
  targetSlot: AppRole,
  options: { mode?: PortalMode; expectedToken?: string } = {}
): void {
  const mode = options.mode ?? getPortalMode();
  if (mode !== 'test') {
    clearAuthSession('real');
    return;
  }

  const vault = readTestSessionVault();
  const existing = vault.slots[targetSlot];
  if (!existing) {
    return;
  }
  if (options.expectedToken && existing.token !== options.expectedToken) {
    return;
  }

  const nextSlots = { ...vault.slots };
  delete nextSlots[targetSlot];

  if (vault.activeActor === targetSlot) {
    advanceAuthSessionEpoch(true);
  }
  writeTestSessionVault({
    activeActor: vault.activeActor,
    slots: nextSlots,
  });
  notifyAuthSessionListeners();
}

/**
 * Xóa sạch toàn bộ Session Vault trong TEST MODE (chỉ dùng khi người dùng chọn đăng xuất tất cả).
 */
export function clearAllTestSessions(): void {
  advanceAuthSessionEpoch(true);
  memoryTestVault = null;
  setDemoSessionActive(false);
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem(TEST_SESSION_VAULT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage failures
  }
  clearAllWebIdempotencyKeys();
  notifyAuthSessionListeners();
}

/**
 * Xóa phiên hiện tại (trong REAL MODE xóa toàn bộ phiên; trong TEST MODE chỉ xóa khe đang active).
 */
export function clearAuthSession(mode: PortalMode = getPortalMode()): void {
  if (mode === 'test') {
    const vault = readTestSessionVault();
    clearAuthSlot(vault.activeActor, { mode: 'test' });
    return;
  }

  try {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
  } catch {
    // Không ném lỗi nếu localStorage bị chặn
  }
  clearAllWebIdempotencyKeys();
  advanceAuthSessionEpoch(true);
  notifyAuthSessionListeners();
}

/**
 * Thu hồi phiên của một slot cụ thể trên máy chủ với đúng JWT của slot đó.
 */
export async function logoutSlotSession(
  targetSlot: AppRole,
  postLogoutWithToken?: (token: string) => Promise<unknown>,
  mode: PortalMode = getPortalMode()
): Promise<void> {
  if (mode !== 'test') {
    const token = getStoredToken('real');
    await logoutSession(
      token && postLogoutWithToken ? () => postLogoutWithToken(token) : undefined,
      () => clearAuthSession('real')
    );
    return;
  }

  const vault = readTestSessionVault();
  const slotEntry = vault.slots[targetSlot];
  if (slotEntry?.token && postLogoutWithToken) {
    try {
      await postLogoutWithToken(slotEntry.token);
    } catch {
      // Vẫn xóa slot cục bộ nếu mạng gián đoạn hoặc token đã hết hạn
    }
  }
  clearAuthSlot(targetSlot, { mode: 'test', expectedToken: slotEntry?.token });
}

/**
 * Thu hồi toàn bộ các phiên đang có trong TEST MODE trên máy chủ (best-effort) và dọn vault.
 */
export async function logoutAllTestSessions(
  postLogoutWithToken?: (token: string, role: AppRole) => Promise<unknown>
): Promise<void> {
  const vault = readTestSessionVault();
  if (postLogoutWithToken) {
    const tasks = WEB_PORTAL_ROLES.map(async (role) => {
      const token = vault.slots[role]?.token;
      if (!token) return;
      try {
        await postLogoutWithToken(token, role);
      } catch {
        // Ignore single logout error and proceed clearing local vault
      }
    });
    await Promise.allSettled(tasks);
  }
  clearAllTestSessions();
}

/**
 * Thu hồi phiên trên máy chủ (best-effort) trước khi xóa session cục bộ.
 */
export async function logoutSession(
  postLogout?: () => Promise<unknown>,
  clearSession: () => void = clearAuthSession
): Promise<void> {
  const token = getStoredToken();
  if (token && postLogout) {
    try {
      await postLogout();
    } catch {
      // Vẫn xóa phiên cục bộ nếu mạng gián đoạn hoặc token đã hết hạn
    }
  }
  clearSession();
}

/**
 * Kiểm tra trạng thái đã đăng nhập và có vai trò hợp lệ trên Web Portal
 */
export function isAuthenticated(mode: PortalMode = getPortalMode()): boolean {
  const token = getStoredToken(mode);
  const user = getStoredUser(mode);
  if (!token || !user || !isEligiblePortalUser(user)) {
    return false;
  }
  return true;
}

/**
 * Đánh giá phân quyền truy cập tuyến đường cho RouteGuard (Production & Test dùng chung)
 */
export function evaluateRouteAccess(
  user: StoredUser | null,
  allowedRoles?: AppRole[],
  tokenOverride?: string | null
): RouteAccessDecision {
  const token = tokenOverride !== undefined ? tokenOverride : getStoredToken();
  return evaluateRouteAccessCore(user, allowedRoles, token);
}

const axiosBridge = {
  getStoredToken,
  getAuthSessionEpoch,
  getActiveActorRole,
  readTestSessionVault,
  clearAuthSlot,
  clearAuthSession,
  saveAuthRedirectNotice,
};

/**
 * Xử lý gắn Authorization token và đánh dấu epoch phiên cho request (Dùng chung cho Axios interceptor)
 */
export function applyRequestAuth<T extends RequestAuthStampedConfig>(
  config: T,
  tokenGetter: () => string | null = getStoredToken
): T {
  return applyRequestAuthWithBridge(config, axiosBridge, tokenGetter);
}

/**
 * Xử lý lỗi HTTP response (cô lập epoch cũ và xử lý thu hồi phiên theo slot)
 */
export function formatAxiosError(
  error: any,
  clearSession: () => void = clearAuthSession,
  currentPath?: string,
  redirectFn?: (path: string) => void,
  modeOverride?: PortalMode
): FormattedAxiosError {
  return formatAxiosErrorWithBridge(error, axiosBridge, clearSession, currentPath, redirectFn, modeOverride);
}
