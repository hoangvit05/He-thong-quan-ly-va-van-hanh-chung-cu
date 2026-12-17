import { Request, Response } from 'express';
import { Role, RoomStatus } from '@prisma/client';
import prisma from '../../../database/prisma';
import { sanitizeForLog } from '../../../common/middleware/error-handler';
import { validateUserIdParam } from '../users.validator';
import { disconnectUserSockets } from '../../notifications/notifications.socket';

// =========================================================================
// SERVICE FUNCTION CHUNG CHO THAO TÁC DUYỆT TÀI KHOẢN CƯ DÂN
// Dùng chung cho cả Canonical (/apartments/residents/:id/approve)
// và Compatibility Alias (/admin/users/:id/approve)
// =========================================================================
export async function approveResidentHandler(req: Request, res: Response) {
  try {
    const paramValidation = validateUserIdParam(req.params.id);
    if (!paramValidation.isValid || !paramValidation.userId) {
      return res.status(400).json({
        success: false,
        data: null,
        message: paramValidation.error || 'Mã định danh cư dân không hợp lệ.',
      });
    }

    const userId = paramValidation.userId;

    // 1. Kiểm tra sự tồn tại của người dùng
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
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
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        data: null,
        message: 'Không tìm thấy tài khoản người dùng trên hệ thống.',
      });
    }

    // 2. Kiểm tra vai trò: Chỉ tài khoản RESIDENT mới thuộc quy trình phê duyệt cư dân
    if (user.role !== Role.RESIDENT) {
      return res.status(400).json({
        success: false,
        data: null,
        message: `Chỉ có thể phê duyệt tài khoản cư dân. Tài khoản này có vai trò [${user.role}].`,
      });
    }

    // 3. Kiểm tra điều kiện phòng: Cư dân bắt buộc phải được gán vào căn hộ trước khi duyệt
    if (user.roomId === null || !user.room) {
      return res.status(400).json({
        success: false,
        data: null,
        message: 'Tài khoản cư dân chưa được gán vào căn hộ nào. Vui lòng gán căn hộ trước khi phê duyệt.',
      });
    }

    // 4. Kiểm tra trạng thái phòng: Không thể duyệt vào phòng đang bảo dưỡng (MAINTENANCE)
    if (user.room.status === RoomStatus.MAINTENANCE) {
      return res.status(400).json({
        success: false,
        data: null,
        message: 'Không thể phê duyệt cư dân vào căn hộ đang trong trạng thái bảo trì (MAINTENANCE).',
      });
    }

    // 5. Xử lý trường hợp tài khoản đã được duyệt trước đó (Idempotent response)
    if (user.isApproved) {
      return res.status(200).json({
        success: true,
        data: {
          id: user.id,
          username: user.username,
          fullName: user.fullName,
          phone: user.phone,
          email: user.email,
          role: user.role,
          roomId: user.roomId,
          isApproved: true,
          room: user.room,
        },
        message: 'Tài khoản cư dân đã được phê duyệt trước đó.',
      });
    }

    // Thực hiện toàn bộ kiểm tra và cập nhật trong transaction có khóa FOR UPDATE để bảo đảm tính nguyên tử và chống race condition
    const result = await prisma.$transaction(async (tx) => {
      // 1. Khóa hàng User của cư dân
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;

      const user = await tx.user.findUnique({
        where: { id: userId },
        include: {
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
      });

      if (!user) {
        throw new Error('USER_NOT_FOUND');
      }

      if (user.role !== Role.RESIDENT) {
        throw new Error(`INVALID_ROLE_${user.role}`);
      }

      if (user.roomId === null || !user.room) {
        throw new Error('NO_ROOM_ASSIGNED');
      }

      // 2. Khóa hàng Room tương ứng
      await tx.$queryRaw`SELECT id FROM "Room" WHERE id = ${user.roomId} FOR UPDATE`;

      const currentRoom = await tx.room.findUnique({
        where: { id: user.roomId },
        select: { id: true, status: true },
      });

      if (!currentRoom) {
        throw new Error('ROOM_NOT_FOUND');
      }

      if (currentRoom.status === RoomStatus.MAINTENANCE) {
        throw new Error('ROOM_MAINTENANCE');
      }

      if (user.isApproved) {
        return {
          idempotent: true,
          data: {
            id: user.id,
            username: user.username,
            fullName: user.fullName,
            phone: user.phone,
            email: user.email,
            role: user.role,
            roomId: user.roomId,
            isApproved: true,
            room: user.room,
          },
        };
      }

      // 3. Cập nhật trạng thái duyệt của cư dân
      const updated = await tx.user.update({
        where: { id: userId },
        data: { isApproved: true },
        include: {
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
      });

      // 4. Nếu căn hộ đang là VACANT, cập nhật thành OCCUPIED khi cư dân đầu tiên được duyệt
      if (currentRoom.status === RoomStatus.VACANT) {
        await tx.room.update({
          where: { id: user.roomId },
          data: { status: RoomStatus.OCCUPIED },
        });
        if (updated.room) {
          updated.room.status = RoomStatus.OCCUPIED;
        }
      }

      return {
        idempotent: false,
        data: {
          id: updated.id,
          username: updated.username,
          fullName: updated.fullName,
          phone: updated.phone,
          email: updated.email,
          role: updated.role,
          roomId: updated.roomId,
          isApproved: updated.isApproved,
          room: updated.room,
        },
      };
    });

    if (result.idempotent) {
      return res.status(200).json({
        success: true,
        data: result.data,
        message: 'Tài khoản cư dân đã được phê duyệt trước đó.',
      });
    }

    return res.status(200).json({
      success: true,
      data: result.data,
      message: 'Phê duyệt tài khoản cư dân thành công.',
    });
  } catch (error: any) {
    if (error?.message === 'USER_NOT_FOUND') {
      return res.status(404).json({
        success: false,
        data: null,
        message: 'Không tìm thấy tài khoản người dùng trên hệ thống.',
      });
    }

    if (error?.message?.startsWith('INVALID_ROLE_')) {
      const role = error.message.replace('INVALID_ROLE_', '');
      return res.status(400).json({
        success: false,
        data: null,
        message: `Chỉ có thể phê duyệt tài khoản cư dân. Tài khoản này có vai trò [${role}].`,
      });
    }

    if (error?.message === 'NO_ROOM_ASSIGNED') {
      return res.status(400).json({
        success: false,
        data: null,
        message: 'Tài khoản cư dân chưa được gán vào căn hộ nào. Vui lòng gán căn hộ trước khi phê duyệt.',
      });
    }

    if (error?.message === 'ROOM_NOT_FOUND') {
      return res.status(404).json({
        success: false,
        data: null,
        message: 'Không tìm thấy căn hộ tương ứng với cư dân.',
      });
    }

    if (error?.message === 'ROOM_MAINTENANCE') {
      return res.status(400).json({
        success: false,
        data: null,
        message: 'Không thể phê duyệt cư dân vào căn hộ đang trong trạng thái bảo trì (MAINTENANCE).',
      });
    }

    console.error(
      '[Users Controller Error - approveResidentHandler]:',
      sanitizeForLog(String(error?.message || 'Unknown error'))
    );
    return res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi phê duyệt tài khoản cư dân. Vui lòng thử lại sau.',
    });
  }
}

// =========================================================================
// BQL THU HỒI PHÊ DUYỆT CƯ DÂN (PUT /api/apartments/residents/:id/revoke)
// =========================================================================
export async function revokeResidentApprovalHandler(req: Request, res: Response) {
  try {
    const paramValidation = validateUserIdParam(req.params.id);
    if (!paramValidation.isValid || !paramValidation.userId) {
      return res.status(400).json({
        success: false,
        data: null,
        message: paramValidation.error || 'Mã định danh cư dân không hợp lệ.',
      });
    }

    const userId = paramValidation.userId;

    const result = await prisma.$transaction(async (tx) => {
      if (typeof (tx as any).$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      }

      const user = await tx.user.findUnique({
        where: { id: userId },
        include: {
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
      });

      if (!user) {
        throw new Error('USER_NOT_FOUND');
      }

      if (user.role !== Role.RESIDENT) {
        throw new Error(`INVALID_ROLE_${user.role}`);
      }

      if (!user.isApproved) {
        return {
          idempotent: true,
          data: {
            id: user.id,
            username: user.username,
            fullName: user.fullName,
            phone: user.phone,
            email: user.email,
            role: user.role,
            roomId: user.roomId,
            isApproved: false,
            room: user.room,
          },
        };
      }

      if (user.roomId && typeof (tx as any).$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM "Room" WHERE id = ${user.roomId} FOR UPDATE`;
      }

      const updated = await tx.user.update({
        where: { id: userId },
        data: {
          isApproved: false,
          tokenVersion: { increment: 1 },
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
      });

      if (user.roomId) {
        const remainingApproved = await tx.user.count({
          where: {
            roomId: user.roomId,
            role: Role.RESIDENT,
            isApproved: true,
            id: { not: userId },
          },
        });

        if (remainingApproved === 0) {
          const roomRecord = await tx.room.findUnique({
            where: { id: user.roomId },
            select: { id: true, status: true },
          });
          if (roomRecord && roomRecord.status !== RoomStatus.MAINTENANCE) {
            await tx.room.update({
              where: { id: user.roomId },
              data: { status: RoomStatus.VACANT },
            });
            if (updated.room) {
              updated.room.status = RoomStatus.VACANT;
            }
          }
        }
      }

      return { idempotent: false, data: updated };
    });

    if (!result.idempotent) {
      await disconnectUserSockets(userId, 'APPROVAL_REVOKED');
    }

    return res.status(200).json({
      success: true,
      data: result.data,
      message: result.idempotent
        ? 'Tài khoản cư dân hiện đang ở trạng thái chưa phê duyệt.'
        : 'Đã thu hồi phê duyệt tài khoản cư dân thành công.',
    });
  } catch (error: any) {
    if (error?.message === 'USER_NOT_FOUND') {
      return res.status(404).json({
        success: false,
        data: null,
        message: 'Không tìm thấy tài khoản người dùng trên hệ thống.',
      });
    }
    if (error?.message?.startsWith('INVALID_ROLE_')) {
      const role = error.message.replace('INVALID_ROLE_', '');
      return res.status(400).json({
        success: false,
        data: null,
        message: `Chỉ có thể thu hồi phê duyệt tài khoản cư dân. Tài khoản này có vai trò [${role}].`,
      });
    }
    console.error('[Users Controller Error - revokeResidentApprovalHandler]:', sanitizeForLog(String(error?.message || error)));
    return res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi thu hồi phê duyệt cư dân.',
    });
  }
}
