import { Router, Request, Response } from 'express';
import { Role } from '@prisma/client';
import prisma from '../../database/prisma';
import { extractUser, requireRoles } from '../../common/middleware/auth';
import { sanitizeForLog } from '../../common/middleware/error-handler';
import { sensitiveActionRateLimiter } from '../../common/middleware/rate-limit';
import { hashPassword } from '../../common/utils/security';
import {
  validateAdminUsersQuery,
  validateCreateStaffInput,
  validateUserIdParam,
  validateUpdateAdminUserInput,
  validateAdminResetPasswordInput,
} from './users.validator';
import { disconnectUserSockets } from '../notifications/notifications.socket';
import { approveResidentHandler } from './resident-actions.handlers';

// =========================================================================
// ROUTER 1: ADMIN USERS ROUTER (/api/admin/users)
// Quản lý nhân sự nội bộ (Admin, BQL, Thợ kỹ thuật)
// =========================================================================
export const adminUsersRouter = Router();

adminUsersRouter.use(extractUser);

/**
 * GET /api/admin/users/summary
 * Thống kê hệ thống tài khoản & nhân sự cho Dashboard IT Admin
 */
adminUsersRouter.get('/summary', requireRoles(Role.ADMIN), async (_req: Request, res: Response) => {
  try {
    const [totalUsers, activeUsers, inactiveUsers, adminCount, bqlCount, techCount, residentCount, pendingResidents, recentUsers] =
      await Promise.all([
        prisma.user.count(),
        prisma.user.count({ where: { isActive: true } }),
        prisma.user.count({ where: { isActive: false } }),
        prisma.user.count({ where: { role: Role.ADMIN } }),
        prisma.user.count({ where: { role: Role.BQL } }),
        prisma.user.count({ where: { role: Role.TECHNICIAN } }),
        prisma.user.count({ where: { role: Role.RESIDENT } }),
        prisma.user.count({ where: { role: Role.RESIDENT, isApproved: false } }),
        prisma.user.findMany({
          take: 5,
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            username: true,
            fullName: true,
            role: true,
            isActive: true,
            isApproved: true,
            createdAt: true,
          },
        }),
      ]);

    return res.status(200).json({
      success: true,
      data: {
        totalUsers,
        activeUsers,
        inactiveUsers,
        byRole: {
          ADMIN: adminCount,
          BQL: bqlCount,
          TECHNICIAN: techCount,
          RESIDENT: residentCount,
        },
        pendingResidents,
        recentUsers,
      },
      message: 'Lấy thống kê hệ thống tài khoản thành công.',
    });
  } catch (error: any) {
    console.error('[Admin Users Error - GET /summary]:', sanitizeForLog(String(error?.message || 'Unknown error')));
    return res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi tải thống kê hệ thống.',
    });
  }
});

/**
 * GET /api/admin/users
 * Lấy danh sách tài khoản nội bộ (Admin xem được Admin, BQL, Thợ; BQL chỉ xem Thợ kỹ thuật)
 */
adminUsersRouter.get('/', requireRoles(Role.ADMIN, Role.BQL), async (req: Request, res: Response) => {
  try {
    const currentUser = req.user!;
    const validation = validateAdminUsersQuery(req.query);

    if (!validation.isValid || !validation.parsed) {
      return res.status(400).json({
        success: false,
        data: null,
        message: validation.errors.join('; '),
      });
    }

    const { role, page, limit, search } = validation.parsed;

    // Phân quyền theo nguyên tắc Least Privilege:
    // BQL chỉ được phép xem danh sách TECHNICIAN để phân phối việc sửa chữa
    let roleFilter: any;
    if (currentUser.role === Role.BQL) {
      roleFilter = Role.TECHNICIAN;
    } else {
      // ADMIN: Nếu có query role hợp lệ thì lọc theo role đó; nếu không thì mặc định xem các role nội bộ
      if (role) {
        roleFilter = role;
      } else {
        roleFilter = { in: [Role.ADMIN, Role.BQL, Role.TECHNICIAN] };
      }
    }

    const whereCondition: any = {
      role: roleFilter,
    };

    if (search) {
      whereCondition.OR = [
        { fullName: { contains: search, mode: 'insensitive' } },
        { username: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }

    const skip = (page - 1) * limit;

    const [total, users] = await Promise.all([
      prisma.user.count({ where: whereCondition }),
      prisma.user.findMany({
        where: whereCondition,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          username: true,
          fullName: true,
          phone: true,
          email: true,
          role: true,
          roomId: true,
          isApproved: true,
          isActive: true,
          createdAt: true,
          room: {
            select: {
              id: true,
              roomNumber: true,
              floor: true,
            },
          },
        },
      }),
    ]);

    const totalPages = Math.ceil(total / limit) || 1;

    return res.status(200).json({
      success: true,
      data: users,
      message: 'Lấy danh sách tài khoản thành công.',
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    });
  } catch (error: any) {
    console.error(
      '[Admin Users Error - GET /]:',
      sanitizeForLog(String(error?.message || 'Unknown error'))
    );
    return res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi lấy danh sách tài khoản.',
    });
  }
});

/**
 * POST /api/admin/users
 * Admin tạo tài khoản nhân viên BQL hoặc Thợ kỹ thuật mới
 */
adminUsersRouter.post('/', requireRoles(Role.ADMIN), sensitiveActionRateLimiter, async (req: Request, res: Response) => {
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
});

/**
 * PUT /api/admin/users/:id/approve
 * Compatibility Alias cho thao tác duyệt tài khoản cư dân
 */
adminUsersRouter.put('/:id/approve', requireRoles(Role.ADMIN, Role.BQL), approveResidentHandler);

/**
 * PUT /api/admin/users/:id
 * Admin cập nhật thông tin cơ bản (họ tên, SĐT, email) của tài khoản
 */
adminUsersRouter.put('/:id', requireRoles(Role.ADMIN), async (req: Request, res: Response) => {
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
});

/**
 * POST /api/admin/users/:id/reset-password
 * Admin đặt lại mật khẩu tạm cho tài khoản khác và thu hồi phiên đăng nhập cũ
 */
adminUsersRouter.post(
  '/:id/reset-password',
  requireRoles(Role.ADMIN),
  sensitiveActionRateLimiter,
  async (req: Request, res: Response) => {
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
);

/**
 * PATCH /api/admin/users/:id/status
 * Admin vô hiệu hóa hoặc kích hoạt lại tài khoản (thu hồi toàn bộ JWT & socket khi vô hiệu hóa)
 */
adminUsersRouter.patch(
  '/:id/status',
  requireRoles(Role.ADMIN),
  sensitiveActionRateLimiter,
  async (req: Request, res: Response) => {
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
          message: error.message.split(': ')[1],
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
);

