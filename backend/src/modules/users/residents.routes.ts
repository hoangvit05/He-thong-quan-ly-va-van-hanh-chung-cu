import { Router, Request, Response } from 'express';
import { Role } from '@prisma/client';
import prisma from '../../database/prisma';
import { extractUser, requireRoles } from '../../common/middleware/auth';
import { sanitizeForLog } from '../../common/middleware/error-handler';
import { validateResidentsQuery } from './users.validator';
import {
  approveResidentHandler,
  assignResidentRoomHandler,
  createResidentHandler,
  revokeResidentApprovalHandler,
} from './resident-actions.handlers';

// =========================================================================
// ROUTER 2: RESIDENTS ROUTER (/api/apartments/residents)
// Quản lý danh sách cư dân theo căn hộ & duyệt cư dân mới
// =========================================================================
export const residentsRouter = Router();

residentsRouter.use(extractUser);

/**
 * GET /api/apartments/residents
 * Lấy danh sách cư dân phục vụ trang Quản lý Căn hộ & Cư dân (ResidentsPage.tsx)
 */
residentsRouter.get('/', requireRoles(Role.ADMIN, Role.BQL), async (req: Request, res: Response) => {
  try {
    const validation = validateResidentsQuery(req.query);

    if (!validation.isValid || !validation.parsed) {
      return res.status(400).json({
        success: false,
        data: null,
        message: validation.errors.join('; '),
      });
    }

    const { roomId, isApproved, page, limit, search } = validation.parsed;

    // Nếu có truyền roomId, kiểm tra phòng có tồn tại trên hệ thống không
    if (roomId !== undefined) {
      const room = await prisma.room.findUnique({
        where: { id: roomId },
      });
      if (!room) {
        return res.status(404).json({
          success: false,
          data: null,
          message: `Không tìm thấy căn hộ với mã định danh [${roomId}].`,
        });
      }
    }

    // ÉP BUỘC CHẶT CHẼ: Endpoint này CHỈ trả về tài khoản RESIDENT
    const whereCondition: any = {
      role: Role.RESIDENT,
    };

    if (roomId !== undefined) {
      whereCondition.roomId = roomId;
    }

    if (isApproved !== undefined) {
      whereCondition.isApproved = isApproved;
    }

    if (search) {
      whereCondition.OR = [
        { fullName: { contains: search, mode: 'insensitive' } },
        { username: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }

    const skip = (page - 1) * limit;

    const [total, residents] = await Promise.all([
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
              area: true,
              status: true,
            },
          },
        },
      }),
    ]);

    const totalPages = Math.ceil(total / limit) || 1;

    return res.status(200).json({
      success: true,
      data: residents,
      message: 'Lấy danh sách cư dân thành công.',
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    });
  } catch (error: any) {
    console.error(
      '[Residents Router Error - GET /]:',
      sanitizeForLog(String(error?.message || 'Unknown error'))
    );
    return res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi lấy danh sách cư dân.',
    });
  }
});

/**
 * POST /api/apartments/residents
 * Ban Quản Lý tạo tài khoản cư dân mới
 */
residentsRouter.post('/', requireRoles(Role.BQL), createResidentHandler);

/**
 * PUT /api/apartments/residents/:id/approve
 * Canonical Endpoint cho thao tác duyệt tài khoản cư dân
 */
residentsRouter.put('/:id/approve', requireRoles(Role.ADMIN, Role.BQL), approveResidentHandler);

/**
 * PUT /api/apartments/residents/:id/revoke
 * Ban Quản Lý thu hồi phê duyệt tài khoản cư dân
 */
residentsRouter.put('/:id/revoke', requireRoles(Role.BQL), revokeResidentApprovalHandler);

/**
 * PUT /api/apartments/residents/:id/room
 * Endpoint riêng gán và chuyển căn hộ cho cư dân
 */
residentsRouter.put('/:id/room', requireRoles(Role.BQL), assignResidentRoomHandler);

