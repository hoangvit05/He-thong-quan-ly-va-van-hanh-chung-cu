import type { PortalMode } from '../portalMode.ts';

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

export interface RouteAccessDecision {
  allowed: boolean;
  status: 200 | 302 | 403;
  redirect?: string;
  reason?: string;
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

export interface FormattedAxiosError {
  status?: number;
  code?: string;
  retryAfter?: number;
  requestId?: string;
  message: string;
  data: unknown;
  raw: unknown;
}

export const ALL_ROLES: AppRole[] = ['ADMIN', 'BQL', 'TECHNICIAN', 'RESIDENT'];
export const WEB_PORTAL_ROLES: AppRole[] = ['ADMIN', 'BQL', 'TECHNICIAN', 'RESIDENT'];
export const TEST_SESSION_VAULT_STORAGE_KEY = 'unified_test_session_vault_v1';
export const WEB_AUTH_REDIRECT_NOTICE_KEY = 'web_auth_redirect_notice';
export const MAX_BCRYPT_PASSWORD_BYTES = 72;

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
