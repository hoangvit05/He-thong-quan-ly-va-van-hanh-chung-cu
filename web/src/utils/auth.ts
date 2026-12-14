// ===================================================
// AUTH SESSION, MULTI-ACTOR VAULT & RBAC UTILITY
// Phụ trách: Đăng Hoàng (Web Lead)
// ===================================================

import { clearAllWebIdempotencyKeys } from './idempotency.ts';
import { getPortalMode, type PortalMode } from './portalMode.ts';

export type AppRole = 'ADMIN' | 'BQL' | 'TECHNICIAN' | 'RESIDENT';

export interface StoredUser {
  id?: number;
  username?: string;
  fullName?: string;
  email?: string;
  phone?: string;
  role?: AppRole;
  roomId?: number | null;
  roomNumber?: string | null;
  isApproved?: boolean;
  isActive?: boolean;
}

export interface LoginResponseData {
  token: string;
  user: StoredUser;
}

export interface ApiEnvelope<T = unknown> {
  success: boolean;
  data: T;
  message: string;
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface SessionSlotEntry {
  token: string;
  user: StoredUser;
  loggedInAt: string;
}

export interface TestSessionVaultState {
  activeActor: AppRole;
  slots: Partial<Record<AppRole, SessionSlotEntry>>;
}

export interface AuthSessionSnapshot {
  mode: PortalMode;
  activeActor: AppRole | undefined;
  activeUser: StoredUser | null;
  activeToken: string | null;
  isAuthenticated: boolean;
  slots: Partial<Record<AppRole, SessionSlotEntry>>;
  epoch: number;
}

export const ALL_ROLES: AppRole[] = ['ADMIN', 'BQL', 'TECHNICIAN', 'RESIDENT'];
export const WEB_PORTAL_ROLES: AppRole[] = ['ADMIN', 'BQL', 'TECHNICIAN', 'RESIDENT'];
export const TEST_SESSION_VAULT_STORAGE_KEY = 'unified_test_session_vault_v1';
export const WEB_AUTH_REDIRECT_NOTICE_KEY = 'web_auth_redirect_notice';
export const MAX_BCRYPT_PASSWORD_BYTES = 72;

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

export function isValidAuthToken(token: unknown): token is string {
  if (typeof token !== 'string') return false;
  const trimmed = token.trim();
  return trimmed !== '' && trimmed !== 'undefined' && trimmed !== 'null';
}

export function isEligiblePortalUser(user: unknown): user is StoredUser {
  if (!user || typeof user !== 'object') return false;
  const candidate = user as StoredUser;
  if (!candidate.role || !WEB_PORTAL_ROLES.includes(candidate.role)) return false;
  if (candidate.isActive === false) return false;
  if (candidate.role === 'RESIDENT' && candidate.isApproved === false) return false;
  return true;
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
 * Lưu phiên vào đúng khe actor trong TEST MODE với các ràng buộc:
 * - Role trả về từ Backend phải khớp targetSlot.
 * - Không dùng chung cùng một tài khoản (user.id) cho nhiều khe khác nhau.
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

export function validateWebPassword(password: string, fieldLabel = 'Mật khẩu'): string | null {
  if (typeof password !== 'string' || password.length === 0) {
    return `${fieldLabel} không được để trống.`;
  }
  if (!password.trim()) {
    return `${fieldLabel} không được chỉ gồm khoảng trắng.`;
  }
  if (password.length < 6) {
    return `${fieldLabel} phải có ít nhất 6 ký tự.`;
  }
  const utf8Bytes = new TextEncoder().encode(password).length;
  if (utf8Bytes > MAX_BCRYPT_PASSWORD_BYTES) {
    return `${fieldLabel} vượt quá giới hạn tối đa ${MAX_BCRYPT_PASSWORD_BYTES} byte UTF-8.`;
  }
  return null;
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
 * Thu hồi phiên của một slot cụ thể trên máy chủ với đúng JWT của slot đó,
 * rồi xóa đúng slot tương ứng mà không làm mất các slot khác.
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
 * Đường dẫn điều hướng mặc định sau đăng nhập theo vai trò người dùng
 */
export function getRootRedirectPath(role?: AppRole): string {
  switch (role) {
    case 'ADMIN':
      return '/admin/accounts';
    case 'BQL':
      return '/dashboard';
    case 'TECHNICIAN':
      return '/technician/tasks';
    case 'RESIDENT':
      return '/resident/profile';
    default:
      return '/login';
  }
}

/**
 * Kết quả phân quyền tuyến đường
 */
export interface RouteAccessDecision {
  allowed: boolean;
  status: 200 | 302 | 403;
  redirect?: string;
  reason?: string;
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
  if (!token || !user || !user.role) {
    return { allowed: false, status: 302, redirect: '/login', reason: 'UNAUTHENTICATED' };
  }

  if (!WEB_PORTAL_ROLES.includes(user.role)) {
    return { allowed: false, status: 403, reason: 'INVALID_ROLE' };
  }

  if (user.isActive === false || (user.role === 'RESIDENT' && user.isApproved === false)) {
    return { allowed: false, status: 403, reason: 'ACCOUNT_INACTIVE_OR_UNAPPROVED' };
  }

  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    return { allowed: false, status: 403, reason: 'ROLE_UNAUTHORIZED' };
  }

  return { allowed: true, status: 200 };
}

export interface RequestAuthStampedConfig {
  headers?: Record<string, string>;
  data?: unknown;
  url?: string;
  signal?: AbortSignal;
  __authSessionEpoch?: number;
  __authActorRole?: AppRole;
  __authTokenSnapshot?: string | null;
  _explicitAuthToken?: string;
  _explicitActorSlot?: AppRole;
  _skipSessionInvalidation?: boolean;
  _bypassSessionAbort?: boolean;
}

/**
 * Xử lý gắn Authorization token và đánh dấu epoch phiên cho request (Dùng chung cho Axios interceptor)
 */
export function applyRequestAuth<T extends RequestAuthStampedConfig>(
  config: T,
  tokenGetter: () => string | null = getStoredToken
): T {
  config.headers = config.headers || {};

  // Nếu caller truyền sẵn header Authorization tường minh (VD: đăng xuất slot khác), giữ nguyên
  const explicitAuth = config.headers['Authorization'] || config.headers['authorization'];
  const token = explicitAuth
    ? explicitAuth.replace(/^Bearer\s+/i, '').trim()
    : config._explicitAuthToken || tokenGetter();

  if (token && !explicitAuth) {
    config.headers['Authorization'] = `Bearer ${token}`;
  } else if (config._explicitAuthToken && !explicitAuth) {
    config.headers['Authorization'] = `Bearer ${config._explicitAuthToken}`;
  }

  config.__authSessionEpoch = getAuthSessionEpoch();
  config.__authActorRole = config._explicitActorSlot ?? (explicitAuth ? undefined : getActiveActorRole());
  config.__authTokenSnapshot = token || null;

  // Nếu gửi dữ liệu dạng FormData (upload media, tệp đính kèm), xóa Content-Type
  // để trình duyệt tự động thiết lập multipart/form-data cùng boundary hợp lệ
  const isFormData = typeof FormData !== 'undefined' && config.data instanceof FormData;
  if (isFormData && config.headers) {
    delete config.headers['Content-Type'];
  }

  return config;
}

export interface FormattedAxiosError {
  status?: number;
  code?: string;
  retryAfter?: number;
  requestId?: string;
  message: string;
  data: unknown;
  raw: unknown;
}

function isAccountDisabledOrUnapproved403(backendData: any): boolean {
  const code = typeof backendData?.code === 'string' ? backendData.code : '';
  if (code === 'ACCOUNT_DEACTIVATED' || code === 'ACCOUNT_NOT_APPROVED') {
    return true;
  }
  const msg = typeof backendData?.message === 'string' ? backendData.message.toLowerCase() : '';
  return msg.includes('vô hiệu hóa') || msg.includes('chưa được phê duyệt') || msg.includes('thu hồi quyền truy cập');
}

function parseRetryAfterHeader(headers: any): number | undefined {
  const raw = headers?.['retry-after'] ?? headers?.['Retry-After'];
  if (raw === undefined || raw === null) return undefined;
  const secs = Number.parseInt(String(raw).trim(), 10);
  return Number.isFinite(secs) && secs > 0 ? secs : undefined;
}

function findSlotRoleByToken(token?: string | null): AppRole | undefined {
  if (!isValidAuthToken(token)) return undefined;
  const trimmed = token.trim();
  const vault = readTestSessionVault();
  for (const role of WEB_PORTAL_ROLES) {
    if (vault.slots[role]?.token === trimmed) {
      return role;
    }
  }
  return undefined;
}

/**
 * Xử lý lỗi HTTP response:
 * - Cô lập request bị hủy hoặc thuộc epoch cũ khi chuyển actor.
 * - Phân biệt rõ 401/403 khóa tài khoản (chỉ xử lý slot tương ứng ở TEST MODE) với 403 thiếu quyền (giữ nguyên phiên).
 */
export function formatAxiosError(
  error: any,
  clearSession: () => void = clearAuthSession,
  currentPath?: string,
  redirectFn?: (path: string) => void,
  modeOverride?: PortalMode
): FormattedAxiosError {
  if (error?.code === 'ERR_CANCELED' || error?.name === 'CanceledError' || error?.name === 'AbortError') {
    return {
      status: 0,
      code: 'REQUEST_ABORTED',
      message: 'Yêu cầu đã được hủy do chuyển phiên làm việc.',
      data: null,
      raw: null,
    };
  }

  const mode = modeOverride ?? getPortalMode();
  const status = error?.response?.status;
  const backendData = error?.response?.data;
  const headers = error?.response?.headers;
  const retryAfter = parseRetryAfterHeader(headers);
  const rawReqId = headers?.['x-request-id'] ?? headers?.['X-Request-Id'];
  const requestId = typeof rawReqId === 'string' && rawReqId.trim() ? rawReqId.trim() : undefined;
  const code = typeof backendData?.code === 'string' ? backendData.code : undefined;

  const backendMsg =
    typeof backendData?.message === 'string' && backendData.message.trim() !== ''
      ? backendData.message.trim()
      : typeof backendData?.error === 'string' && backendData.error.trim() !== ''
      ? backendData.error.trim()
      : null;

  const reqEpoch = error?.config?.__authSessionEpoch as number | undefined;
  const reqActorRole = error?.config?.__authActorRole as AppRole | undefined;
  const reqTokenSnapshot = error?.config?.__authTokenSnapshot as string | null | undefined;
  const effectiveActorRole = reqActorRole ?? (mode === 'test' ? findSlotRoleByToken(reqTokenSnapshot) : undefined);
  const isStaleEpoch =
    !error?.config?._bypassSessionAbort &&
    typeof reqEpoch === 'number' &&
    reqEpoch !== authSessionEpoch;

  const shouldInvalidateSession =
    !error?.config?._skipSessionInvalidation &&
    (status === 401 || (status === 403 && isAccountDisabledOrUnapproved403(backendData)));

  if (shouldInvalidateSession) {
    if (isStaleEpoch) {
      // Request thuộc phiên trước khi chuyển actor: tuyệt đối không chạm phiên hiện tại
      if (mode === 'test' && effectiveActorRole) {
        clearAuthSlot(effectiveActorRole, {
          mode: 'test',
          expectedToken: reqTokenSnapshot || undefined,
        });
      }
    } else {
      if (mode === 'test' && effectiveActorRole && clearSession === clearAuthSession) {
        clearAuthSlot(effectiveActorRole, {
          mode: 'test',
          expectedToken: reqTokenSnapshot || undefined,
        });
      } else {
        clearSession();
      }

      const url = String(error?.config?.url || '');
      const isLoginRequest = url.includes('/auth/login');
      const path = currentPath || (typeof window !== 'undefined' ? window.location.pathname : '');
      const isLoginPage = path === '/login';
      if (!isLoginRequest && !isLoginPage) {
        saveAuthRedirectNotice(
          backendMsg || 'Phiên đăng nhập đã hết hạn hoặc bị thu hồi. Vui lòng đăng nhập lại.'
        );
        if (redirectFn) {
          redirectFn('/login');
        } else if (
          mode === 'real' &&
          typeof window !== 'undefined' &&
          typeof window.location?.replace === 'function'
        ) {
          window.location.replace('/login');
        }
      }
    }
  }

  // Xác định thông báo lỗi thân thiện dựa trên HTTP status code nếu Backend không gửi message cụ thể
  let fallbackMessage = 'Đã xảy ra lỗi khi kết nối tới máy chủ.';
  if (!error?.response) {
    fallbackMessage = 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra đường truyền mạng hoặc liên hệ quản trị viên.';
  } else if (status === 400) {
    fallbackMessage = 'Yêu cầu không hợp lệ hoặc thiếu thông tin bắt buộc.';
  } else if (status === 401) {
    fallbackMessage = 'Phiên đăng nhập đã hết hạn hoặc thông tin xác thực không chính xác.';
  } else if (status === 403) {
    fallbackMessage = 'Bạn không có quyền thực hiện thao tác hoặc truy cập tài nguyên này.';
  } else if (status === 404) {
    fallbackMessage = 'Không tìm thấy tài nguyên yêu cầu trên máy chủ.';
  } else if (status === 409) {
    fallbackMessage = 'Dữ liệu đã tồn tại hoặc xảy ra xung đột trạng thái.';
  } else if (status === 422) {
    fallbackMessage = 'Dữ liệu gửi lên không vượt qua được kiểm tra logic của hệ thống.';
  } else if (status === 429) {
    fallbackMessage = retryAfter
      ? `Quá nhiều yêu cầu gửi tới hệ thống cùng lúc. Vui lòng thử lại sau ${retryAfter} giây.`
      : 'Quá nhiều yêu cầu gửi tới hệ thống cùng lúc. Vui lòng thử lại sau giây lát.';
  } else if (status === 500) {
    fallbackMessage = 'Lỗi máy chủ nội bộ. Vui lòng liên hệ ban quản trị để được hỗ trợ.';
  } else if (status === 502 || status === 503) {
    fallbackMessage = 'Dịch vụ máy chủ tạm thời không sẵn sàng hoặc đang bảo trì. Vui lòng thử lại sau.';
  }

  const message = backendMsg || fallbackMessage || error?.message || 'Đã xảy ra lỗi không xác định.';

  return {
    status,
    code,
    retryAfter,
    requestId,
    message,
    data: backendData?.data ?? null,
    raw: backendData,
  };
}
