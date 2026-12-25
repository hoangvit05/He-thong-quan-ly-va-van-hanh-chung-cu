import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { Role, RoomStatus } from '@prisma/client';
import prisma from '../../../database/prisma';
import { getJwtSecret } from '../../../common/middleware/auth';
import { sanitizeForLog } from '../../../common/middleware/error-handler';
import {
  checkAccountLoginLockout,
  clearAccountLoginFailure,
  getClientIp,
  recordAccountLoginFailure,
} from '../../../common/middleware/rate-limit';
import { comparePassword, hashPassword, normalizePhone } from '../../../common/utils/security';
import { disconnectUserSockets, emitActivityEvent } from '../../notifications/notifications.socket';
import { validateLoginInput, validateRegisterInput } from '../auth.validator';

// Precomputed dummy bcrypt hash để triệt tiêu chênh lệch thời gian xử lý (Anti-Timing Attack)
const DUMMY_HASH = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

// =========================================================================
// 1. ĐĂNG NHẬP HỆ THỐNG & CẤP JWT TOKEN
// POST /api/auth/login
// =========================================================================
export async function loginHandler(req: Request, res: Response) {
  try {
    const validation = validateLoginInput(req.body);
    if (!validation.isValid || !validation.parsed) {
      return res.status(400).json({
        success: false,
        data: null,
        message: validation.errors.join('; '),
      });
    }

    const { identifier, password } = validation.parsed;
    const normalizedPhone = normalizePhone(identifier);
    const clientIp = getClientIp(req);
    const baseThrottleKeys = [
      `id:${identifier.toLowerCase()}`,
      `ip:${clientIp}:${identifier.toLowerCase()}`,
      ...(normalizedPhone && normalizedPhone !== identifier
        ? [`id:${normalizedPhone.toLowerCase()}`]
        : []),
    ];

    const preLockCheck = checkAccountLoginLockout(baseThrottleKeys);
    if (preLockCheck.locked) {
      res.setHeader?.('Retry-After', String(preLockCheck.retryAfterSeconds));
      return res.status(429).json({
        success: false,
        data: null,
        message: `Tài khoản tạm thời bị khóa do đăng nhập sai quá 5 lần liên tiếp. Vui lòng thử lại sau ${preLockCheck.retryAfterSeconds} giây.`,
      });
    }

    // 1. Tra cứu tài khoản ưu tiên trường duy nhất (username / email), chỉ fallback sang phone khi không khớp
    let user = await prisma.user.findFirst({
      where: {
        OR: [
          { username: identifier },
          { email: identifier.toLowerCase() },
        ],
      },
      include: { room: true },
    });

    if (!user) {
      const phoneConditions: any[] = [{ phone: identifier }];
      if (normalizedPhone && normalizedPhone !== identifier) {
        phoneConditions.push({ phone: normalizedPhone });
      }
      if (typeof (prisma.user as any).findMany === 'function') {
        const phoneMatches = await prisma.user.findMany({
          where: { OR: phoneConditions },
          include: { room: true },
          take: 2,
        });
        if (phoneMatches.length > 1) {
          return res.status(409).json({
            success: false,
            data: null,
            message: 'Số điện thoại này đang liên kết với nhiều tài khoản. Vui lòng đăng nhập bằng tên đăng nhập hoặc email.',
          });
        }
        user = phoneMatches[0] || null;
      } else {
        user = await prisma.user.findFirst({
          where: { OR: phoneConditions },
          include: { room: true },
        });
      }
    }

    if (user) {
      const accountLockCheck = checkAccountLoginLockout([`user:${user.id}`]);
      if (accountLockCheck.locked) {
        res.setHeader?.('Retry-After', String(accountLockCheck.retryAfterSeconds));
        return res.status(429).json({
          success: false,
          data: null,
          message: `Tài khoản tạm thời bị khóa do đăng nhập sai quá 5 lần liên tiếp. Vui lòng thử lại sau ${accountLockCheck.retryAfterSeconds} giây.`,
        });
      }
    }

    // 2. Kiểm tra tài khoản tồn tại và so khớp mật khẩu bằng Bcrypt
    let isPasswordValid = false;
    if (user) {
      isPasswordValid = await comparePassword(password, user.password);
    } else {
      await comparePassword(password, DUMMY_HASH);
    }

    const allThrottleKeys = user ? [...baseThrottleKeys, `user:${user.id}`] : baseThrottleKeys;

    if (!user || !isPasswordValid) {
      recordAccountLoginFailure(allThrottleKeys);

      return res.status(401).json({
        success: false,
        data: null,
        message: 'Tên đăng nhập hoặc mật khẩu không chính xác.',
      });
    }

    // Đăng nhập thành công -> Xóa bộ đếm thử sai
    clearAccountLoginFailure(allThrottleKeys);

    // 3. Kiểm tra trạng thái hoạt động (isActive) và phê duyệt tài khoản cư dân (isApproved)
    if (user.isActive === false) {
      return res.status(403).json({
        success: false,
        data: null,
        message: 'Tài khoản đã bị vô hiệu hóa. Vui lòng liên hệ Quản trị viên.',
      });
    }

    if (user.role === Role.RESIDENT && !user.isApproved) {
      return res.status(403).json({
        success: false,
        data: null,
        message: 'Tài khoản cư dân của bạn đang chờ Ban quản lý phê duyệt. Vui lòng liên hệ văn phòng BQL.',
      });
    }

    // 4. Ký và cấp JWT Token thật kèm tokenVersion (tv) để hỗ trợ thu hồi phiên
    const secret = getJwtSecret();
    const tokenVersion = typeof user.tokenVersion === 'number' ? user.tokenVersion : 0;
    const token = jwt.sign(
      {
        id: user.id,
        role: user.role,
        username: user.username,
        fullName: user.fullName,
        roomId: user.roomId,
        tv: tokenVersion,
      },
      secret,
      { expiresIn: '1d', algorithm: 'HS256' }
    );

    // 5. Trả về token và dữ liệu người dùng đã được làm sạch (loại bỏ password hash)
    res.json({
      success: true,
      data: {
        token,
        user: {
          id: user.id,
          username: user.username,
          fullName: user.fullName,
          email: user.email,
          phone: user.phone,
          role: user.role,
          roomId: user.roomId,
          roomNumber: user.room?.roomNumber || null,
          isApproved: user.isApproved,
          isActive: user.isActive ?? true,
        },
      },
      message: 'Đăng nhập thành công.',
    });
  } catch (error: any) {
    console.error('[Auth Controller Error - POST /login]:', sanitizeForLog(String(error?.message || error)));
    res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi xử lý đăng nhập. Vui lòng thử lại sau.',
    });
  }
}

// =========================================================================
// 1B. ĐĂNG KÝ TÀI KHOẢN CƯ DÂN CHỜ BAN QUẢN LÝ PHÊ DUYỆT
// POST /api/auth/register
// =========================================================================
export async function registerResidentHandler(req: Request, res: Response) {
  try {
    const validation = validateRegisterInput(req.body);
    if (!validation.isValid || !validation.parsed) {
      return res.status(400).json({
        success: false,
        data: null,
        message: validation.errors.join('; '),
      });
    }

    const { username, password, fullName, phone, email, roomId, roomNumber } = validation.parsed;

    let resolvedRoom: { id: number; roomNumber: string; status: RoomStatus } | null = null;
    if (roomId !== undefined) {
      resolvedRoom = await prisma.room.findUnique({
        where: { id: roomId },
        select: { id: true, roomNumber: true, status: true },
      });
    } else if (roomNumber !== undefined) {
      resolvedRoom = await prisma.room.findUnique({
        where: { roomNumber },
        select: { id: true, roomNumber: true, status: true },
      });
    }

    if ((roomId !== undefined || roomNumber !== undefined) && !resolvedRoom) {
      return res.status(404).json({
        success: false,
        data: null,
        message: 'Không tìm thấy căn hộ tương ứng trong hệ thống.',
      });
    }

    if (resolvedRoom && resolvedRoom.status === RoomStatus.MAINTENANCE) {
      return res.status(400).json({
        success: false,
        data: null,
        message: 'Căn hộ này đang tạm bảo trì (MAINTENANCE), chưa thể tiếp nhận đăng ký.',
      });
    }

    const hashedPassword = await hashPassword(password);

    const createdUser = await prisma.user.create({
      data: {
        username,
        password: hashedPassword,
        fullName,
        phone,
        email,
        role: Role.RESIDENT,
        roomId: resolvedRoom ? resolvedRoom.id : null,
        isApproved: false,
        isActive: true,
        tokenVersion: 0,
      },
      select: {
        id: true,
        username: true,
        fullName: true,
        phone: true,
        email: true,
        role: true,
        roomId: true,
        isApproved: true,
        createdAt: true,
        room: {
          select: {
            id: true,
            roomNumber: true,
          },
        },
      },
    });

    try {
      emitActivityEvent(
        { staffAll: true },
        {
          id: `user-${createdUser.id}`,
          type: 'USER_CREATED',
          title: `Cư dân đăng ký mới: ${String(createdUser.fullName || '').slice(0, 50)}`,
          description: `${createdUser.username}${createdUser.room?.roomNumber ? ` · Phòng ${createdUser.room.roomNumber}` : ''}`,
          createdAt: createdUser.createdAt ? new Date(createdUser.createdAt).toISOString() : new Date().toISOString(),
          actorUserId: createdUser.id,
          targetPathByRole: {
            ADMIN: '/dashboard',
            BQL: '/residents',
          },
        }
      );
    } catch {
      // Non-blocking activity emission
    }

    return res.status(201).json({
      success: true,
      data: createdUser,
      message: 'Đăng ký tài khoản cư dân thành công. Vui lòng chờ Ban Quản Lý phê duyệt trước khi đăng nhập.',
    });
  } catch (error: any) {
    if (error?.code === 'P2002') {
      const target = error?.meta?.target;
      const isEmailConflict = Array.isArray(target) ? target.includes('email') : String(target || '').includes('email');
      return res.status(409).json({
        success: false,
        data: null,
        message: isEmailConflict ? 'Email này đã được sử dụng trên hệ thống.' : 'Tên đăng nhập (username) đã tồn tại trên hệ thống.',
      });
    }
    console.error('[Auth Controller Error - POST /register]:', sanitizeForLog(String(error?.message || error)));
    return res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi đăng ký tài khoản cư dân. Vui lòng thử lại sau.',
    });
  }
}

// =========================================================================
// 2. ĐĂNG XUẤT & THU HỒI TOÀN BỘ PHIÊN HIỆN TẠI CỦA TÀI KHOẢN
// POST /api/auth/logout
// =========================================================================
export async function logoutHandler(req: Request, res: Response) {
  try {
    const currentUser = req.user!;

    await prisma.user.update({
      where: { id: currentUser.id },
      data: { tokenVersion: { increment: 1 } },
    });

    await disconnectUserSockets(currentUser.id, 'SESSION_REVOKED');

    res.json({
      success: true,
      data: null,
      message: 'Đăng xuất và thu hồi phiên đăng nhập thành công.',
    });
  } catch (error: any) {
    console.error('[Auth Controller Error - POST /logout]:', sanitizeForLog(String(error?.message || error)));
    res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi đăng xuất.',
    });
  }
}

const DEMO_PREFERRED_USERNAMES: Record<Role, string> = {
  [Role.ADMIN]: 'ad111',
  [Role.BQL]: 'bql111',
  [Role.TECHNICIAN]: 'bkt111',
  [Role.RESIDENT]: 'cd111',
};

const DEMO_ROLES: Role[] = [Role.ADMIN, Role.BQL, Role.TECHNICIAN, Role.RESIDENT];

// =========================================================================
// 3. KHỞI TẠO 4 PHIÊN DEMO (JWT THẬT) CHO 4 ACTOR KHÔNG CẦN NHẬP MẬT KHẨU
// POST /api/auth/demo-sessions
// =========================================================================
export async function demoSessionsHandler(_req: Request, res: Response) {
  try {
    if (process.env.NODE_ENV === 'production' && process.env.ENABLE_DEMO_MODE !== 'true') {
      return res.status(403).json({
        success: false,
        data: null,
        message: 'Chế độ DEMO không được bật trên môi trường Production.',
      });
    }

    const secret = getJwtSecret();
    const sessions: Record<string, { token: string; user: Record<string, unknown> }> = {};
    const missingRoles: Role[] = [];

    for (const role of DEMO_ROLES) {
      const preferredUsername = DEMO_PREFERRED_USERNAMES[role];
      let user = await prisma.user.findFirst({
        where: {
          username: preferredUsername,
          role,
          isActive: true,
          ...(role === Role.RESIDENT ? { isApproved: true } : {}),
        },
        include: { room: true },
      });

      if (!user) {
        user = await prisma.user.findFirst({
          where: {
            role,
            isActive: true,
            ...(role === Role.RESIDENT ? { isApproved: true } : {}),
          },
          orderBy: { id: 'asc' },
          include: { room: true },
        });
      }

      if (!user) {
        missingRoles.push(role);
        continue;
      }

      const tokenVersion = typeof user.tokenVersion === 'number' ? user.tokenVersion : 0;
      const token = jwt.sign(
        {
          id: user.id,
          role: user.role,
          username: user.username,
          fullName: user.fullName,
          roomId: user.roomId,
          tv: tokenVersion,
        },
        secret,
        { expiresIn: '1d', algorithm: 'HS256' }
      );

      sessions[role] = {
        token,
        user: {
          id: user.id,
          username: user.username,
          fullName: user.fullName,
          email: user.email,
          phone: user.phone,
          role: user.role,
          roomId: user.roomId,
          roomNumber: user.room?.roomNumber || null,
          isApproved: user.isApproved,
          isActive: user.isActive ?? true,
        },
      };
    }

    if (missingRoles.length > 0) {
      return res.status(503).json({
        success: false,
        data: null,
        message: `Chưa đủ tài khoản hoạt động để vào chế độ DEMO. Thiếu vai trò: ${missingRoles.join(', ')}.`,
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        defaultActor: Role.BQL,
        sessions,
      },
      message: 'Đã khởi tạo phiên DEMO cho cả 4 vai trò.',
    });
  } catch (error: any) {
    console.error('[Auth Controller Error - POST /demo-sessions]:', sanitizeForLog(String(error?.message || error)));
    return res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi khởi tạo chế độ DEMO.',
    });
  }
}
