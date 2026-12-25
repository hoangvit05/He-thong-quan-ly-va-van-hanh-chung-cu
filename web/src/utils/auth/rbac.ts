import {
  WEB_PORTAL_ROLES,
  MAX_BCRYPT_PASSWORD_BYTES,
  type AppRole,
  type StoredUser,
  type RouteAccessDecision,
} from './types.ts';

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
 * Đường dẫn điều hướng mặc định sau đăng nhập theo vai trò người dùng
 */
export function getRootRedirectPath(role?: AppRole): string {
  switch (role) {
    case 'ADMIN':
      return '/dashboard';
    case 'BQL':
      return '/dashboard';
    case 'TECHNICIAN':
      return '/technician/tasks';
    case 'RESIDENT':
      return '/resident/notifications';
    default:
      return '/login';
  }
}

/**
 * Đánh giá phân quyền truy cập tuyến đường cho RouteGuard (Production & Test dùng chung)
 */
export function evaluateRouteAccess(
  user: StoredUser | null,
  allowedRoles?: AppRole[],
  token?: string | null
): RouteAccessDecision {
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
