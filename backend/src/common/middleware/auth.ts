import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import prisma from '../../database/prisma';
import { sanitizeForLog } from './error-handler';
import '../types/auth';

const INSECURE_DEFAULT_SECRETS = ['super-secret-jwt-key', 'secret', '123456', 'jwt-secret', 'default', 'password'];

/**
 * Lấy JWT Secret động và kiểm tra tính an toàn nghiêm ngặt
 */
export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  const isProduction = process.env.NODE_ENV === 'production';

  if (isProduction) {
    if (!secret || INSECURE_DEFAULT_SECRETS.includes(secret.toLowerCase()) || secret.length < 32) {
      throw new Error(
        '[FATAL SECURITY ERROR] Ứng dụng từ chối khởi động ở môi trường Production: JWT_SECRET bị thiếu, quá ngắn (< 32 ký tự), hoặc đang dùng giá trị mặc định không an toàn! Vui lòng cấu hình JWT_SECRET mạnh trong biến môi trường.'
      );
    }
    return secret;
  }

  return secret || 'super-secret-jwt-key';
}

/**
 * Kiểm tra tính hợp lệ của JWT Secret khi khởi động ứng dụng (Fail-Fast)
 */
export function validateJwtSecretAtStartup(): void {
  getJwtSecret();
}

export interface DbPrincipalSyncResult {
  ok: boolean;
  errorCode?: 'USER_NOT_FOUND' | 'ACCOUNT_NOT_APPROVED' | 'AUTH_DB_UNAVAILABLE';
  user?: {
    id: number;
    role: Role;
    username: string;
    fullName: string;
    roomId: number | null;
  };
}

/**
 * Đồng bộ danh tính người dùng trực tiếp từ Database sau khi JWT đã được xác thực chữ ký.
 * Chống sử dụng token cũ khi user bị xóa, đổi role, thu hồi phê duyệt hoặc đổi căn hộ.
 * Fail-closed khi Database gặp sự cố kết nối.
 */
export async function syncAuthenticatedPrincipalFromDb(userId: number): Promise<DbPrincipalSyncResult> {
  try {
    const dbUser = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        username: true,
        fullName: true,
        roomId: true,
        isApproved: true,
      },
    });

    if (!dbUser) {
      return { ok: false, errorCode: 'USER_NOT_FOUND' };
    }

    if (dbUser.role === Role.RESIDENT && dbUser.isApproved === false) {
      return { ok: false, errorCode: 'ACCOUNT_NOT_APPROVED' };
    }

    return {
      ok: true,
      user: {
        id: dbUser.id,
        role: dbUser.role,
        username: dbUser.username,
        fullName: dbUser.fullName,
        roomId: dbUser.roomId ?? null,
      },
    };
  } catch (err: any) {
    const rawMsg =
      typeof err?.message === 'string' && err.message.trim()
        ? err.message
        : typeof err === 'string' && err.trim()
          ? err
          : 'Database verification failed';
    const sanitized =
      sanitizeForLog(rawMsg).replace(
        /(api[_-]?key|secret[_-]?key|x-api-key)[=:\s]+[^\s&"'}]+/gi,
        '$1=[REDACTED]'
      ) || 'Database verification failed';
    console.error('[Auth Middleware DB Sync Error]:', sanitized);
    return { ok: false, errorCode: 'AUTH_DB_UNAVAILABLE' };
  }
}

function respondAuthError(res: Response, authError?: string): void {
  if (authError === 'TOKEN_EXPIRED') {
    res.status(401).json({
      success: false,
      data: null,
      message: 'Phiên đăng nhập đã hết hạn (Token Expired). Vui lòng đăng nhập lại.',
    });
    return;
  }

  if (authError === 'INVALID_SIGNATURE' || authError === 'INVALID_TOKEN') {
    res.status(401).json({
      success: false,
      data: null,
      message: 'Mã xác thực không hợp lệ (Invalid Token Signature hoặc sai chữ ký bí mật).',
    });
    return;
  }

  if (authError === 'USER_NOT_FOUND') {
    res.status(401).json({
      success: false,
      data: null,
      message: 'Tài khoản không còn tồn tại hoặc phiên đăng nhập không hợp lệ.',
    });
    return;
  }

  if (authError === 'ACCOUNT_NOT_APPROVED') {
    res.status(403).json({
      success: false,
      data: null,
      message: 'Tài khoản cư dân chưa được phê duyệt hoặc đã bị thu hồi quyền truy cập.',
    });
    return;
  }

  if (authError === 'AUTH_DB_UNAVAILABLE') {
    res.status(503).json({
      success: false,
      data: null,
      message: 'Không thể xác minh phiên đăng nhập do lỗi kết nối cơ sở dữ liệu.',
    });
    return;
  }

  res.status(401).json({
    success: false,
    data: null,
    message: 'Yêu cầu đăng nhập. Vui lòng cung cấp Authorization Bearer Token hợp lệ.',
  });
}

/**
 * Middleware trích xuất và xác thực thông tin người dùng từ JWT Token + đồng bộ Database
 */
export async function extractUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    req.authError = undefined;
    const authHeader = req.headers.authorization;

    if (authHeader && authHeader.startsWith('Bearer ')) {
      req.user = undefined;
      const token = authHeader.substring(7).trim();
      if (!token) {
        req.authError = 'INVALID_TOKEN';
        return next();
      }

      const secret = getJwtSecret();
      const decoded = jwt.verify(token, secret, { algorithms: ['HS256'] }) as any;
      const decodedId = Number(decoded?.id);

      if (!decoded || !Number.isInteger(decodedId) || decodedId <= 0 || !decoded.role) {
        req.authError = 'INVALID_TOKEN';
        return next();
      }

      const syncResult = await syncAuthenticatedPrincipalFromDb(decodedId);
      if (!syncResult.ok || !syncResult.user) {
        req.user = undefined;
        req.authError = syncResult.errorCode || 'AUTH_ERROR';
        return next();
      }

      req.user = syncResult.user;
      return next();
    }

    // BẢO MẬT: Header giả lập danh tính (x-user-id, x-user-role)
    // 1. Tuyệt đối BỊ CẤM ở môi trường Production bất kể biến môi trường nào
    // 2. Chỉ hoạt động trong development/test khi có cấu hình tường minh ALLOW_DEV_AUTH_HEADERS=true
    const isProduction = process.env.NODE_ENV === 'production';
    const isAllowedEnv =
      process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test';
    const isExplicitlyEnabled =
      !isProduction && isAllowedEnv && process.env.ALLOW_DEV_AUTH_HEADERS === 'true';

    if (isExplicitlyEnabled) {
      const devUserId = req.headers['x-user-id'];
      const devUserRole = req.headers['x-user-role'];
      const devRoomId = req.headers['x-user-room-id'];

      if (devUserId && devUserRole) {
        const parsedDevId = Number(devUserId);
        const roleStr = String(devUserRole).toUpperCase();
        const parsedDevRoomId =
          devRoomId !== undefined && devRoomId !== '' ? Number(devRoomId) : null;

        if (
          Number.isInteger(parsedDevId) &&
          parsedDevId > 0 &&
          Object.values(Role).includes(roleStr as Role) &&
          (parsedDevRoomId === null || (Number.isInteger(parsedDevRoomId) && parsedDevRoomId > 0))
        ) {
          req.user = {
            id: parsedDevId,
            role: roleStr as Role,
            roomId: parsedDevRoomId,
          };
          return next();
        }
      }
    }

    next();
  } catch (error: any) {
    req.user = undefined;
    if (error.name === 'TokenExpiredError') {
      req.authError = 'TOKEN_EXPIRED';
    } else if (error.name === 'JsonWebTokenError') {
      req.authError = 'INVALID_SIGNATURE';
    } else {
      req.authError = 'AUTH_ERROR';
    }
    next();
  }
}

/**
 * Bắt buộc người dùng phải đăng nhập (yêu cầu req.user)
 */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (req.user) {
    return next();
  }

  if (req.authError) {
    respondAuthError(res, req.authError);
    return;
  }

  void extractUser(req, res, () => {
    if (req.user) {
      return next();
    }
    respondAuthError(res, req.authError);
  });
}

/**
 * Phân quyền theo vai trò (Role-based Access Control - RBAC)
 */
export function requireRoles(...allowedRoles: Role[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const handleAuthorization = () => {
      if (!req.user) {
        respondAuthError(res, req.authError);
        return;
      }

      if (!allowedRoles.includes(req.user.role)) {
        res.status(403).json({
          success: false,
          data: null,
          message: `Từ chối truy cập! Vai trò [${req.user.role}] không có quyền thực hiện thao tác này. Cần quyền: [${allowedRoles.join(', ')}].`,
        });
        return;
      }

      next();
    };

    if (req.user || req.authError) {
      handleAuthorization();
    } else {
      void extractUser(req, res, handleAuthorization);
    }
  };
}
