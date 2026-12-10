import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { Platform } from 'react-native';
import { createTokenStore } from './tokenStore';
import { createSecureTokenStorage } from './secureTokenStorage';
import { API_ENDPOINTS } from './endpoints';
import { isAccountRevoked403 } from './resident';

const defaultApiUrl = Platform.select({
  android: 'http://10.0.2.2:5000',
  ios: 'http://localhost:5000',
  default: 'http://localhost:5000',
});
export const tokenStore = createTokenStore(createSecureTokenStorage());
export async function getAuthToken() { return (await tokenStore.snapshot()).token; }
export async function setAuthToken(token: string) { await tokenStore.set(token); }
export async function clearAuthToken() { await tokenStore.clear(); }

let pendingSessionNotice = '';
export function setPendingSessionNotice(message: string) { pendingSessionNotice = message.trim(); }
export function consumePendingSessionNotice(): string {
  const msg = pendingSessionNotice;
  pendingSessionNotice = '';
  return msg;
}

interface SessionRequest extends InternalAxiosRequestConfig {
  sessionVersion?: number;
}
export const apiClient = axios.create({
  baseURL: process.env.EXPO_PUBLIC_API_URL?.trim() || defaultApiUrl,
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
});
apiClient.interceptors.request.use(async (config: SessionRequest) => {
  // A failed login must never revoke a different authenticated request's session.
  if (config.url === API_ENDPOINTS.AUTH.LOGIN) {
    config.headers.delete('Authorization');
    return config;
  }
  const snapshot = await tokenStore.snapshot();
  if (snapshot.token) {
    config.headers.set('Authorization', 'Bearer ' + snapshot.token);
    config.sessionVersion = snapshot.version;
  }
  return config;
});
apiClient.interceptors.response.use(response => response, async (error: AxiosError) => {
  const config = error.config as SessionRequest | undefined;
  const status = error.response?.status;
  const shouldClear = (status === 401 || isAccountRevoked403(error)) && config?.sessionVersion !== undefined;
  if (shouldClear) {
    const serverMessage = (error.response?.data as { message?: unknown } | undefined)?.message;
    setPendingSessionNotice(
      typeof serverMessage === 'string' && serverMessage.trim()
        ? serverMessage
        : 'Phiên đăng nhập đã hết hạn hoặc bị thu hồi. Vui lòng đăng nhập lại.'
    );
    try {
      await tokenStore.clear(config!.sessionVersion);
    } catch {
      return Promise.reject(new Error('Phiên đã kết thúc nhưng chưa xóa được phiên lưu trên máy. Hãy thử đăng xuất lại.'));
    }
  }
  return Promise.reject(error);
});
