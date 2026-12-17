import { getPortalMode, type PortalMode } from '../portalMode.ts';
import {
  WEB_PORTAL_ROLES,
  isValidAuthToken,
  type AppRole,
  type FormattedAxiosError,
  type RequestAuthStampedConfig,
  type TestSessionVaultState,
} from './types.ts';

export interface AuthSessionAxiosBridge {
  getStoredToken: (mode?: PortalMode) => string | null;
  getAuthSessionEpoch: () => number;
  getActiveActorRole: (mode?: PortalMode) => AppRole | undefined;
  readTestSessionVault: () => TestSessionVaultState;
  clearAuthSlot: (targetSlot: AppRole, options?: { mode?: PortalMode; expectedToken?: string }) => void;
  clearAuthSession: (mode?: PortalMode) => void;
  saveAuthRedirectNotice: (message: string) => void;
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

function findSlotRoleByToken(
  readVault: () => TestSessionVaultState,
  token?: string | null
): AppRole | undefined {
  if (!isValidAuthToken(token)) return undefined;
  const trimmed = token.trim();
  const vault = readVault();
  for (const role of WEB_PORTAL_ROLES) {
    if (vault.slots[role]?.token === trimmed) {
      return role;
    }
  }
  return undefined;
}

/**
 * Gắn Authorization token và đánh dấu epoch phiên cho request
 */
export function applyRequestAuthWithBridge<T extends RequestAuthStampedConfig>(
  config: T,
  bridge: Pick<AuthSessionAxiosBridge, 'getStoredToken' | 'getAuthSessionEpoch' | 'getActiveActorRole'>,
  tokenGetter: () => string | null = bridge.getStoredToken
): T {
  config.headers = config.headers || {};

  const explicitAuth = config.headers['Authorization'] || config.headers['authorization'];
  const token = explicitAuth
    ? explicitAuth.replace(/^Bearer\s+/i, '').trim()
    : config._explicitAuthToken || tokenGetter();

  if (token && !explicitAuth) {
    config.headers['Authorization'] = `Bearer ${token}`;
  } else if (config._explicitAuthToken && !explicitAuth) {
    config.headers['Authorization'] = `Bearer ${config._explicitAuthToken}`;
  }

  config.__authSessionEpoch = bridge.getAuthSessionEpoch();
  config.__authActorRole = config._explicitActorSlot ?? (explicitAuth ? undefined : bridge.getActiveActorRole());
  config.__authTokenSnapshot = token || null;

  const isFormData = typeof FormData !== 'undefined' && config.data instanceof FormData;
  if (isFormData && config.headers) {
    delete config.headers['Content-Type'];
  }

  return config;
}

/**
 * Xử lý lỗi HTTP response, cô lập epoch cũ và thu hồi đúng khe phiên bị hết hạn/khóa
 */
export function formatAxiosErrorWithBridge(
  error: any,
  bridge: Pick<
    AuthSessionAxiosBridge,
    'getAuthSessionEpoch' | 'readTestSessionVault' | 'clearAuthSlot' | 'clearAuthSession' | 'saveAuthRedirectNotice'
  >,
  clearSession: () => void = bridge.clearAuthSession,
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
  const effectiveActorRole =
    reqActorRole ?? (mode === 'test' ? findSlotRoleByToken(bridge.readTestSessionVault, reqTokenSnapshot) : undefined);
  const isStaleEpoch =
    !error?.config?._bypassSessionAbort &&
    typeof reqEpoch === 'number' &&
    reqEpoch !== bridge.getAuthSessionEpoch();

  const shouldInvalidateSession =
    !error?.config?._skipSessionInvalidation &&
    (status === 401 || (status === 403 && isAccountDisabledOrUnapproved403(backendData)));

  if (shouldInvalidateSession) {
    if (isStaleEpoch) {
      if (mode === 'test' && effectiveActorRole) {
        bridge.clearAuthSlot(effectiveActorRole, {
          mode: 'test',
          expectedToken: reqTokenSnapshot || undefined,
        });
      }
    } else {
      if (mode === 'test' && effectiveActorRole && clearSession === bridge.clearAuthSession) {
        bridge.clearAuthSlot(effectiveActorRole, {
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
        bridge.saveAuthRedirectNotice(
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
