// ===================================================
// AUTH SESSION & USER UTILITY
// Phụ trách: Đăng Hoàng (Web Lead)
// ===================================================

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

export const ALL_ROLES: AppRole[] = ['ADMIN', 'BQL', 'TECHNICIAN', 'RESIDENT'];
export const WEB_PORTAL_ROLES: AppRole[] = ['ADMIN', 'BQL', 'TECHNICIAN', 'RESIDENT'];

/**
 * Đọc token an toàn từ localStorage (chống lưu chuỗi 'undefined' / 'null')
 */
export function getStoredToken(): string | null {
  try {
    const token = localStorage.getItem('token');
    if (!token || token === 'undefined' || token === 'null' || token.trim() === '') {
      return null;
    }
    return token.trim();
  } catch {
    return null;
  }
}

/**
 * Đọc user an toàn từ localStorage (chống cú pháp JSON hỏng gây crash giao diện)
 */
export function getStoredUser(): StoredUser | null {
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
 * Thiết lập phiên đăng nhập vào localStorage một cách an toàn cho Web Portal
 * (ADMIN, BQL, TECHNICIAN và RESIDENT đã phê duyệt, đang hoạt động).
 */
export function setAuthSession(token: string, user: StoredUser): boolean {
  if (!token || typeof token !== 'string' || token === 'undefined' || token === 'null' || !token.trim()) {
    return false;
  }
  if (!user || typeof user !== 'object' || !user.role || !WEB_PORTAL_ROLES.includes(user.role)) {
    return false;
  }
  if (user.isActive === false) {
    return false;
  }
  if (user.role === 'RESIDENT' && user.isApproved === false) {
    return false;
  }
  try {
    localStorage.setItem('token', token.trim());
    localStorage.setItem('user', JSON.stringify(user));
    return true;
  } catch {
    return false;
  }
}

import { clearAllWebIdempotencyKeys } from './idempotency.ts';

export const WEB_AUTH_REDIRECT_NOTICE_KEY = 'web_auth_redirect_notice';
export const MAX_BCRYPT_PASSWORD_BYTES = 72;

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
 * Xóa sạch dữ liệu phiên đăng nhập
 */
export function clearAuthSession(): void {
  try {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
  } catch {
    // Không ném lỗi nếu localStorage bị chặn
  }
  clearAllWebIdempotencyKeys();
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
export function isAuthenticated(): boolean {
  const token = getStoredToken();
  const user = getStoredUser();
  if (!token || !user || !user.role || !WEB_PORTAL_ROLES.includes(user.role)) {
    return false;
  }
  if (user.isActive === false) return false;
  if (user.role === 'RESIDENT' && user.isApproved === false) return false;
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
  allowedRoles?: AppRole[]
): RouteAccessDecision {
  const token = getStoredToken();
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

/**
 * Xử lý gắn Authorization token và định dạng dữ liệu cho request (Dùng chung cho Axios interceptor)
 */
export function applyRequestAuth<T extends { headers?: Record<string, string>; data?: unknown }>(
  config: T,
  tokenGetter: () => string | null = getStoredToken
): T {
  const token = tokenGetter();
  if (token) {
    config.headers = config.headers || {};
    config.headers['Authorization'] = `Bearer ${token}`;
  }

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

/**
 * Xử lý lỗi HTTP response, bao gồm 401/403 Session Handling, Retry-After, Request-Id và thông báo lỗi thân thiện
 */
export function formatAxiosError(
  error: any,
  clearSession: () => void = clearAuthSession,
  currentPath?: string,
  redirectFn?: (path: string) => void
): FormattedAxiosError {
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

  // Xử lý 401 hoặc 403 tài khoản bị vô hiệu hóa / chưa duyệt: xóa phiên và chuyển về /login một lần
  const shouldInvalidateSession =
    status === 401 || (status === 403 && isAccountDisabledOrUnapproved403(backendData));

  if (shouldInvalidateSession) {
    clearSession();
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
      } else if (typeof window !== 'undefined' && typeof window.location?.replace === 'function') {
        window.location.replace('/login');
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
