// =========================================================================
// PHÂN HỆ XÁC THỰC & QUẢN LÝ PHIÊN ĐĂNG NHẬP (AUTHENTICATION MODULE)
// Chức năng: Đăng nhập (username/email/phone), cấp JWT Token kèm tokenVersion,
//             đăng xuất (/logout), đổi mật khẩu thu hồi token cũ, xem hồ sơ cá nhân.
// =========================================================================

import { Router, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { Role, RoomStatus } from '@prisma/client';
import prisma from '../../database/prisma';
import { extractUser, requireAuth, getJwtSecret } from '../../common/middleware/auth';
import { sanitizeForLog } from '../../common/middleware/error-handler';
import {
  changePasswordRateLimiter,
  checkAccountLoginLockout,
  clearAccountLoginFailure,
  getActiveLockoutStoreSize,
  getClientIp,
  getFailureCounterStoreSize,
  loginIpRateLimiter,
  recordAccountLoginFailure,
  resetAllRateLimiters,
} from '../../common/middleware/rate-limit';
import { comparePassword, hashPassword, normalizePhone } from '../../common/utils/security';
import { disconnectUserSockets } from '../notifications/notifications.socket';
import {
  validateLoginInput,
  validateChangePasswordInput,
  validateRegisterInput,
  validateUpdateOwnProfileInput,
} from './auth.validator';

// Precomputed dummy bcrypt hash để triệt tiêu chênh lệch thời gian xử lý (Anti-Timing Attack)
const DUMMY_HASH = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

export function resetLoginAttempts(): void {
  resetAllRateLimiters();
}

export function getLoginAttemptStoreSize(): number {
  return getFailureCounterStoreSize() + getActiveLockoutStoreSize();
}

const router = Router();

// Trích xuất thông tin người dùng từ JWT Token nếu có gửi kèm Header Authorization
router.use(extractUser);

// =========================================================================
// 1. ĐĂNG NHẬP HỆ THỐNG & CẤP JWT TOKEN
// POST /api/auth/login
// =========================================================================
router.post('/login', loginIpRateLimiter, async (req: Request, res: Response) => {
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

    // 1. Tra cứu tài khoản an toàn qua Prisma Parameterization (username, email hoặc phone chuẩn hóa)
    const orConditions: any[] = [
      { username: identifier },
      { email: identifier.toLowerCase() },
      { phone: identifier },
    ];
    if (normalizedPhone && normalizedPhone !== identifier) {
      orConditions.push({ phone: normalizedPhone });
    }

    const user = await prisma.user.findFirst({
      where: { OR: orConditions },
      include: { room: true },
    });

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
});

// =========================================================================
// 1B. ĐĂNG KÝ TÀI KHOẢN CƯ DÂN CHỜ BAN QUẢN LÝ PHÊ DUYỆT
// POST /api/auth/register
// =========================================================================
router.post('/register', loginIpRateLimiter, async (req: Request, res: Response) => {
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
});

// =========================================================================
// 2. ĐĂNG XUẤT & THU HỒI TOÀN BỘ PHIÊN HIỆN TẠI CỦA TÀI KHOẢN
// POST /api/auth/logout
// =========================================================================
router.post('/logout', requireAuth, async (req: Request, res: Response) => {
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
});

// =========================================================================
// 3. ĐỔI MẬT KHẨU TÀI KHOẢN (Tăng tokenVersion & ngắt kết nối Socket cũ)
// POST /api/auth/change-password
// =========================================================================
router.post('/change-password', requireAuth, changePasswordRateLimiter, async (req: Request, res: Response) => {
  try {
    const currentUser = req.user!;

    const validation = validateChangePasswordInput(req.body);
    if (!validation.isValid || !validation.parsed) {
      return res.status(400).json({
        success: false,
        data: null,
        message: validation.errors.join('; '),
      });
    }

    const { currentPassword, newPassword } = validation.parsed;

    // 1. Lấy thông tin user hiện tại từ Database
    const user = await prisma.user.findUnique({
      where: { id: currentUser.id },
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        data: null,
        message: 'Không tìm thấy tài khoản người dùng trên hệ thống.',
      });
    }

    // 2. Kiểm tra mật khẩu hiện tại
    const isCurrentPasswordValid = await comparePassword(currentPassword, user.password);
    if (!isCurrentPasswordValid) {
      return res.status(400).json({
        success: false,
        data: null,
        message: 'Mật khẩu hiện tại không chính xác.',
      });
    }

    // 3. Băm mật khẩu mới bằng Bcrypt, cập nhật DB và tăng tokenVersion để vô hiệu hóa toàn bộ JWT cũ
    const newHashedPassword = await hashPassword(newPassword);
    await prisma.user.update({
      where: { id: currentUser.id },
      data: {
        password: newHashedPassword,
        tokenVersion: { increment: 1 },
      },
    });

    await disconnectUserSockets(currentUser.id, 'PASSWORD_CHANGED');

    res.json({
      success: true,
      data: null,
      message: 'Đổi mật khẩu thành công. Mật khẩu mới đã được cập nhật và các phiên đăng nhập cũ đã bị thu hồi.',
    });
  } catch (error: any) {
    console.error('[Auth Controller Error - POST /change-password]:', sanitizeForLog(String(error?.message || error)));
    res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi đổi mật khẩu. Vui lòng thử lại sau.',
    });
  }
});

// =========================================================================
// 4. XEM THÔNG TIN TÀI KHOẢN & HỒ SƠ CÁ NHÂN
// GET /api/auth/me
// =========================================================================
router.get('/me', requireAuth, async (req: Request, res: Response) => {
  try {
    const currentUser = req.user!;

    // Truy vấn dữ liệu mới nhất từ cơ sở dữ liệu thay vì chỉ dựa vào claims cũ trong token
    const user = await prisma.user.findUnique({
      where: { id: currentUser.id },
      include: {
        room: true,
      },
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        data: null,
        message: 'Không tìm thấy thông tin tài khoản người dùng.',
      });
    }

    // Trả về thông tin hồ sơ và phòng (ẩn tuyệt đối trường mật khẩu hash)
    res.json({
      success: true,
      data: {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role,
        roomId: user.roomId,
        room: user.room
          ? {
              id: user.room.id,
              roomNumber: user.room.roomNumber,
              floor: user.room.floor,
              area: user.room.area,
              status: user.room.status,
            }
          : null,
        isApproved: user.isApproved,
        isActive: user.isActive ?? true,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
      message: 'Lấy thông tin tài khoản cá nhân thành công.',
    });
  } catch (error: any) {
    console.error('[Auth Controller Error - GET /me]:', sanitizeForLog(String(error?.message || error)));
    res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi lấy thông tin tài khoản.',
    });
  }
});

// =========================================================================
// 5. TỰ CẬP NHẬT THÔNG TIN LIÊN HỆ CÁ NHÂN (SĐT & EMAIL)
// PUT /api/auth/me
// =========================================================================
router.put('/me', requireAuth, async (req: Request, res: Response) => {
  try {
    const currentUser = req.user!;
    const validation = validateUpdateOwnProfileInput(req.body);
    if (!validation.isValid || !validation.parsed) {
      return res.status(400).json({
        success: false,
        data: null,
        message: validation.errors.join('; '),
      });
    }

    const updateData: { phone?: string | null; email?: string | null } = {};
    if (validation.parsed.phone !== undefined) updateData.phone = validation.parsed.phone;
    if (validation.parsed.email !== undefined) updateData.email = validation.parsed.email;

    const updatedUser = await prisma.user.update({
      where: { id: currentUser.id },
      data: updateData,
      include: {
        room: true,
      },
    });

    return res.status(200).json({
      success: true,
      data: {
        id: updatedUser.id,
        username: updatedUser.username,
        fullName: updatedUser.fullName,
        email: updatedUser.email,
        phone: updatedUser.phone,
        role: updatedUser.role,
        roomId: updatedUser.roomId,
        room: updatedUser.room
          ? {
              id: updatedUser.room.id,
              roomNumber: updatedUser.room.roomNumber,
              floor: updatedUser.room.floor,
              area: updatedUser.room.area,
              status: updatedUser.room.status,
            }
          : null,
        isApproved: updatedUser.isApproved,
        isActive: updatedUser.isActive ?? true,
        createdAt: updatedUser.createdAt,
        updatedAt: updatedUser.updatedAt,
      },
      message: 'Cập nhật thông tin liên hệ thành công.',
    });
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return res.status(409).json({
        success: false,
        data: null,
        message: 'Địa chỉ email này đã được sử dụng bởi tài khoản khác.',
      });
    }
    if (error?.code === 'P2025') {
      return res.status(404).json({
        success: false,
        data: null,
        message: 'Không tìm thấy tài khoản người dùng.',
      });
    }
    console.error('[Auth Controller Error - PUT /me]:', sanitizeForLog(String(error?.message || error)));
    return res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi cập nhật thông tin liên hệ.',
    });
  }
});

export default router;
