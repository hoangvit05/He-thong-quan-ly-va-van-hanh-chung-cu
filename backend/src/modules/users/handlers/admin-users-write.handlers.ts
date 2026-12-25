import { Request, Response } from 'express';
import { Role } from '@prisma/client';
import prisma from '../../../database/prisma';
import { sanitizeForLog } from '../../../common/middleware/error-handler';
import { hashPassword } from '../../../common/utils/security';
import {
  validateCreateStaffInput,
  validateUserIdParam,
  validateUpdateAdminUserInput,
  validateAdminResetPasswordInput,
} from '../users.validator';
import { disconnectUserSockets, emitActivityEvent } from '../../notifications/notifications.socket';

/**
 * POST /api/admin/users
 * Admin tạo tài khoản nhân viên BQL hoặc Thợ kỹ thuật mới
 */
export async function createStaffUserHandler(req: Request, res: Response) {
  try {
    const validation = validateCreateStaffInput(req.body);

    if (!validation.isValid || !validation.parsed) {
      return res.status(400).json({
        success: false,
        data: null,
        message: validation.errors.join('; '),
      });
    }

    const { username, password, fullName, role, phone, email } = validation.parsed;

    // Băm mật khẩu bằng Bcrypt 10 rounds qua tiện ích bảo mật dùng chung
    const hashedPassword = await hashPassword(password);

    const newUser = await prisma.user.create({
      data: {
        username,
        password: hashedPassword,
        fullName,
        role,
        phone,
        email,
        isApproved: true, // Nhân viên nội bộ do Admin tạo được kích hoạt ngay
        isActive: true,
        roomId: null,
      },
      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
        phone: true,
        email: true,
        isApproved: true,
        isActive: true,
        createdAt: true,
      },
    });

    try {
      emitActivityEvent(
        { staffAll: true },
        {
          id: `user-${newUser.id}`,
          type: 'USER_CREATED',
          title: `Tài khoản mới: ${String(newUser.fullName || '').slice(0, 50)}`,
          description: `${newUser.username} · Vai trò: ${newUser.role}`,
          createdAt: newUser.createdAt ? new Date(newUser.createdAt).toISOString() : new Date().toISOString(),
          actorUserId: req.user?.id ?? null,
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
      data: newUser,
      message: 'Tạo tài khoản nhân viên thành công.',
    });
  } catch (error: any) {
    // Bắt lỗi vi phạm ràng buộc duy nhất trong Prisma (P2002)
    if (error?.code === 'P2002') {
      const target = error?.meta?.target;
      if (Array.isArray(target) && target.includes('email')) {
        return res.status(409).json({
          success: false,
          data: null,
          message: 'Địa chỉ email đã được sử dụng bởi tài khoản khác.',
        });
      }
      if (Array.isArray(target) && target.includes('username')) {
        return res.status(409).json({
          success: false,
          data: null,
          message: 'Tên đăng nhập đã tồn tại trong hệ thống.',
        });
      }
      return res.status(409).json({
        success: false,
        data: null,
        message: 'Tên đăng nhập hoặc email đã tồn tại trong hệ thống.',
      });
    }

    console.error(
      '[Admin Users Error - POST /]:',
      sanitizeForLog(String(error?.message || 'Unknown error'))
    );
    return res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi tạo tài khoản nhân viên.',
    });
  }
}

/**
 * PUT /api/admin/users/:id
 * Admin cập nhật thông tin cơ bản (họ tên, SĐT, email) của tài khoản
 */
export async function updateAdminUserHandler(req: Request, res: Response) {
  try {
    const paramValidation = validateUserIdParam(req.params.id);
    if (!paramValidation.isValid || !paramValidation.userId) {
      return res.status(400).json({
        success: false,
        data: null,
        message: paramValidation.error || 'Mã định danh người dùng không hợp lệ.',
      });
    }

    const bodyValidation = validateUpdateAdminUserInput(req.body);
    if (!bodyValidation.isValid || !bodyValidation.parsed) {
      return res.status(400).json({
        success: false,
        data: null,
        message: bodyValidation.errors.join('; '),
      });
    }

    const updateData: { fullName?: string; phone?: string | null; email?: string | null } = {};
    if (bodyValidation.parsed.fullName !== undefined) updateData.fullName = bodyValidation.parsed.fullName;
    if (bodyValidation.parsed.phone !== undefined) updateData.phone = bodyValidation.parsed.phone;
    if (bodyValidation.parsed.email !== undefined) updateData.email = bodyValidation.parsed.email;

    const updated = await prisma.user.update({
      where: { id: paramValidation.userId },
      data: updateData,
      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
        phone: true,
        email: true,
        roomId: true,
        isApproved: true,
        isActive: true,
        updatedAt: true,
      },
    });

    return res.status(200).json({
      success: true,
      data: updated,
      message: 'Cập nhật thông tin tài khoản thành công.',
    });
  } catch (error: any) {
    if (error?.code === 'P2025') {
      return res.status(404).json({
        success: false,
        data: null,
        message: 'Không tìm thấy tài khoản người dùng trên hệ thống.',
      });
    }
    if (error?.code === 'P2002') {
      return res.status(409).json({
        success: false,
        data: null,
        message: 'Địa chỉ email đã được sử dụng bởi tài khoản khác.',
      });
    }
    console.error('[Admin Users Error - PUT /:id]:', sanitizeForLog(String(error?.message || 'Unknown error')));
    return res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi cập nhật thông tin tài khoản.',
    });
  }
}

/**
 * POST /api/admin/users/:id/reset-password
 * Admin đặt lại mật khẩu tạm cho tài khoản khác và thu hồi phiên đăng nhập cũ
 */
export async function resetAdminUserPasswordHandler(req: Request, res: Response) {
  try {
    const paramValidation = validateUserIdParam(req.params.id);
    if (!paramValidation.isValid || !paramValidation.userId) {
      return res.status(400).json({
        success: false,
        data: null,
        message: paramValidation.error || 'Mã định danh người dùng không hợp lệ.',
      });
    }

    const targetUserId = paramValidation.userId;
    if (targetUserId === req.user!.id) {
      return res.status(400).json({
        success: false,
        data: null,
        message: 'Vui lòng sử dụng chức năng Đổi mật khẩu cá nhân cho tài khoản đang đăng nhập.',
      });
    }

    const bodyValidation = validateAdminResetPasswordInput(req.body);
    if (!bodyValidation.isValid || !bodyValidation.parsed) {
      return res.status(400).json({
        success: false,
        data: null,
        message: bodyValidation.errors.join('; '),
      });
    }

    const hashedPassword = await hashPassword(bodyValidation.parsed.newPassword);
    const updated = await prisma.user.update({
      where: { id: targetUserId },
      data: {
        password: hashedPassword,
        tokenVersion: { increment: 1 },
      },
      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
      },
    });

    await disconnectUserSockets(targetUserId, 'PASSWORD_RESET_BY_ADMIN');

    return res.status(200).json({
      success: true,
      data: updated,
      message: 'Đã đặt lại mật khẩu và thu hồi toàn bộ phiên đăng nhập cũ của tài khoản.',
    });
  } catch (error: any) {
    if (error?.code === 'P2025') {
      return res.status(404).json({
        success: false,
        data: null,
        message: 'Không tìm thấy tài khoản người dùng trên hệ thống.',
      });
    }
    console.error('[Admin Users Error - POST /:id/reset-password]:', sanitizeForLog(String(error?.message || 'Unknown error')));
    return res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi đặt lại mật khẩu tài khoản.',
    });
  }
}

/**
 * PATCH /api/admin/users/:id/status
 * Admin vô hiệu hóa hoặc kích hoạt lại tài khoản (thu hồi toàn bộ JWT & socket khi vô hiệu hóa)
 */
export async function updateAdminUserStatusHandler(req: Request, res: Response) {
  try {
    const paramValidation = validateUserIdParam(req.params.id);
    if (!paramValidation.isValid || !paramValidation.userId) {
      return res.status(400).json({
        success: false,
        data: null,
        message: paramValidation.error || 'Mã định danh người dùng không hợp lệ.',
      });
    }

    if (!req.body || typeof req.body !== 'object' || typeof req.body.isActive !== 'boolean') {
      return res.status(400).json({
        success: false,
        data: null,
        message: 'Trường isActive phải là giá trị boolean (true hoặc false).',
      });
    }

    const targetUserId = paramValidation.userId;
    const targetIsActive = req.body.isActive;
    const actingAdminId = req.user!.id;

    if (!targetIsActive && targetUserId === actingAdminId) {
      return res.status(400).json({
        success: false,
        data: null,
        message: 'Quản trị viên không thể tự vô hiệu hóa chính tài khoản đang đăng nhập.',
      });
    }

    const updatedUser = await prisma.$transaction(async (tx) => {
      if (!targetIsActive && typeof (tx as any).$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM "User" WHERE role = 'ADMIN' AND "isActive" = true ORDER BY id ASC FOR UPDATE`;
      }

      const existing = await tx.user.findUnique({
        where: { id: targetUserId },
        select: { id: true, role: true, isActive: true },
      });

      if (!existing) {
        return null;
      }

      if (!targetIsActive && existing.role === Role.ADMIN && existing.isActive !== false) {
        const remainingActiveAdmins = await tx.user.count({
          where: {
            role: Role.ADMIN,
            isActive: true,
            id: { not: targetUserId },
          },
        });
        if (remainingActiveAdmins === 0) {
          throw new Error('LAST_ACTIVE_ADMIN: Không thể vô hiệu hóa tài khoản Quản trị viên hoạt động cuối cùng.');
        }
      }

      return tx.user.update({
        where: { id: targetUserId },
        data: {
          isActive: targetIsActive,
          ...(targetIsActive ? {} : { tokenVersion: { increment: 1 } }),
        },
        select: {
          id: true,
          username: true,
          fullName: true,
          role: true,
          phone: true,
          email: true,
          roomId: true,
          isApproved: true,
          isActive: true,
          updatedAt: true,
        },
      });
    });

    if (!updatedUser) {
      return res.status(404).json({
        success: false,
        data: null,
        message: 'Không tìm thấy tài khoản người dùng trên hệ thống.',
      });
    }

    if (!targetIsActive) {
      await disconnectUserSockets(targetUserId, 'ACCOUNT_DEACTIVATED');
    }

    return res.status(200).json({
      success: true,
      data: updatedUser,
      message: targetIsActive
        ? 'Kích hoạt lại tài khoản thành công.'
        : 'Vô hiệu hóa tài khoản thành công và đã thu hồi toàn bộ phiên đăng nhập.',
    });
  } catch (error: any) {
    if (error?.message?.startsWith('LAST_ACTIVE_ADMIN:')) {
      return res.status(400).json({
        success: false,
        data: null,
        message: error.message.replace(/^[A-Z0-9_]+:\s*/, ''),
      });
    }
    console.error(
      '[Admin Users Error - PATCH /:id/status]:',
      sanitizeForLog(String(error?.message || 'Unknown error'))
    );
    return res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi cập nhật trạng thái hoạt động tài khoản.',
    });
  }
}
