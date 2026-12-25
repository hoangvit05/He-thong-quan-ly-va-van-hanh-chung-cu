import { Request, Response } from 'express';
import { Role } from '@prisma/client';
import prisma from '../../../database/prisma';
import { sanitizeForLog } from '../../../common/middleware/error-handler';
import { validateAdminUsersQuery } from '../users.validator';

/**
 * GET /api/admin/users/summary
 * Thống kê hệ thống tài khoản & nhân sự cho Dashboard IT Admin
 */
export async function getAdminUsersSummaryHandler(_req: Request, res: Response) {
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
}

/**
 * GET /api/admin/users
 * Lấy danh sách tài khoản nội bộ (Admin xem được Admin, BQL, Thợ; BQL chỉ xem Thợ kỹ thuật)
 */
export async function listAdminUsersHandler(req: Request, res: Response) {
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

    const { role, isActive, page, limit, search } = validation.parsed;

    // Phân quyền theo nguyên tắc Least Privilege:
    // BQL chỉ được phép xem danh sách TECHNICIAN để phân phối việc sửa chữa
    const whereCondition: any = {};
    if (currentUser.role === Role.BQL) {
      whereCondition.role = Role.TECHNICIAN;
    } else {
      if (isActive !== undefined) {
        whereCondition.isActive = isActive;
      }
      // ADMIN: Nếu có query role hợp lệ thì lọc theo role đó; nếu chỉ lọc isActive=false thì xem mọi role bị vô hiệu hóa
      if (role) {
        whereCondition.role = role;
      } else if (isActive !== false) {
        whereCondition.role = { in: [Role.ADMIN, Role.BQL, Role.TECHNICIAN] };
      }
    }

    if (search) {
      const normalizedSearch = search
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/gi, 'd')
        .toLowerCase()
        .trim();

      const orConditions: any[] = [
        { fullName: { contains: search, mode: 'insensitive' } },
        { username: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search } },
        { email: { contains: search, mode: 'insensitive' } },
        { room: { is: { roomNumber: { contains: search, mode: 'insensitive' } } } },
      ];

      const roomMatch = normalizedSearch.match(/^(?:phong|p\.?)\s*([a-z0-9-]+)$/);
      if (roomMatch) {
        orConditions.push({ room: { is: { roomNumber: { contains: roomMatch[1], mode: 'insensitive' } } } });
      }

      const floorMatch = normalizedSearch.match(/^(?:tang|floor|f|t)\s*(\d{1,3})$/);
      if (floorMatch) {
        const parsedFloor = parseInt(floorMatch[1], 10);
        if (Number.isInteger(parsedFloor) && parsedFloor >= 0 && parsedFloor <= 999) {
          orConditions.push({ room: { is: { floor: parsedFloor } } });
        }
      } else if (/^\d{1,2}$/.test(normalizedSearch)) {
        const parsedFloor = parseInt(normalizedSearch, 10);
        if (Number.isInteger(parsedFloor) && parsedFloor >= 0 && parsedFloor <= 99) {
          orConditions.push({ room: { is: { floor: parsedFloor } } });
        }
      }

      whereCondition.OR = orConditions;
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
}
