import axios from 'axios';
import type { InternalAxiosRequestConfig, AxiosResponse } from 'axios';
import {
  applyRequestAuth,
  formatAxiosError,
  getActiveSessionAbortSignal,
  getAuthSessionEpoch,
  type RequestAuthStampedConfig,
} from '../utils/auth.ts';

/**
 * Xác định Base URL cho API theo môi trường:
 * - Development: Mặc định http://localhost:5000 nếu không có cấu hình VITE_API_URL.
 * - Production: Sử dụng VITE_API_URL được cấu hình rõ ràng, hoặc chuỗi rỗng '' (same-origin relative path /api)
 *   để tuyệt đối không gọi nhầm về localhost trên máy người dùng trong bản production.
 * - Ghi chú quan trọng: VITE_API_URL là API origin (ví dụ: 'http://localhost:5000' hoặc 'https://api.chungcu.vn').
 *   Không bao gồm tiền tố '/api' ở cuối vì các endpoints trong endpoints.ts đã chứa sẵn tiền tố '/api'.
 */
export function getApiBaseUrl(customEnvUrl?: string, customIsDev?: boolean): string {
  const envUrl =
    typeof customEnvUrl === 'string'
      ? customEnvUrl
      : typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL;

  if (typeof envUrl === 'string' && envUrl.trim() !== '') {
    let cleaned = envUrl.trim().replace(/\/+$/, '');
    if (cleaned.endsWith('/api')) {
      cleaned = cleaned.slice(0, -4).replace(/\/+$/, '');
    }
    return cleaned;
  }

  const isDev =
    typeof customIsDev === 'boolean'
      ? customIsDev
      : Boolean(typeof import.meta !== 'undefined' && import.meta.env?.DEV);

  if (isDev) {
    return 'http://localhost:5000';
  }

  return '';
}

function attachSessionAbortSignal(config: RequestAuthStampedConfig): void {
  if (config._bypassSessionAbort) return;
  const sessionSignal = getActiveSessionAbortSignal();
  if (!sessionSignal) return;

  const callerSignal = config.signal;
  if (!callerSignal) {
    config.signal = sessionSignal;
    return;
  }

  if (typeof AbortController === 'undefined') {
    return;
  }

  const combined = new AbortController();
  const abortCombined = () => {
    try {
      combined.abort();
    } catch {
      // Ignore duplicate abort
    }
    sessionSignal.removeEventListener('abort', abortCombined);
    callerSignal.removeEventListener('abort', abortCombined);
  };

  if (sessionSignal.aborted || callerSignal.aborted) {
    abortCombined();
  } else {
    sessionSignal.addEventListener('abort', abortCombined, { once: true });
    callerSignal.addEventListener('abort', abortCombined, { once: true });
  }
  config.signal = combined.signal;
}

export const axiosClient = axios.create({
  baseURL: getApiBaseUrl(),
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

axiosClient.interceptors.request.use(
  (config) => {
    const processed = applyRequestAuth(config as unknown as RequestAuthStampedConfig);
    attachSessionAbortSignal(processed);
    return processed as unknown as InternalAxiosRequestConfig;
  },
  (error) => Promise.reject(error)
);

axiosClient.interceptors.response.use(
  (response: AxiosResponse) => {
    const cfg = response?.config as unknown as RequestAuthStampedConfig | undefined;
    if (
      cfg &&
      !cfg._bypassSessionAbort &&
      typeof cfg.__authSessionEpoch === 'number' &&
      cfg.__authSessionEpoch !== getAuthSessionEpoch()
    ) {
      return Promise.reject(
        formatAxiosError({
          code: 'ERR_CANCELED',
          name: 'CanceledError',
          config: cfg,
          message: 'Stale response discarded after actor switch',
        })
      );
    }
    return response.data;
  },
  (error) => Promise.reject(formatAxiosError(error))
);

export { applyRequestAuth, formatAxiosError };
export default axiosClient;
