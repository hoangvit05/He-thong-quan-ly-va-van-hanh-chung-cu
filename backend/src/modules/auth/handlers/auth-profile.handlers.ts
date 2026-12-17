import { Request, Response } from 'express';
import prisma from '../../../database/prisma';
import { sanitizeForLog } from '../../../common/middleware/error-handler';
import { comparePassword, hashPassword } from '../../../common/utils/security';
import { disconnectUserSockets } from '../../notifications/notifications.socket';
import { validateChangePasswordInput, validateUpdateOwnProfileInput } from '../auth.validator';

// =========================================================================
// 3. ĐỔI MẬT KHẨU TÀI KHOẢN (Tăng tokenVersion & ngắt kết nối Socket cũ)
// POST /api/auth/change-password
// =========================================================================
export async function changePasswordHandler(req: Request, res: Response) {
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
}

// =========================================================================
// 4. XEM THÔNG TIN TÀI KHOẢN & HỒ SƠ CÁ NHÂN
// GET /api/auth/me
// =========================================================================
export async function getMeHandler(req: Request, res: Response) {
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
}

// =========================================================================
// 5. TỰ CẬP NHẬT THÔNG TIN LIÊN HỆ CÁ NHÂN (SĐT & EMAIL)
// PUT /api/auth/me
// =========================================================================
export async function updateMeHandler(req: Request, res: Response) {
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
}
