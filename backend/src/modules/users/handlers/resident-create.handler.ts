import { Request, Response } from 'express';
import { Role, RoomStatus } from '@prisma/client';
import prisma from '../../../database/prisma';
import { sanitizeForLog } from '../../../common/middleware/error-handler';
import { hashPassword } from '../../../common/utils/security';
import { validateCreateResidentInput } from '../users.validator';

// =========================================================================
// BQL TẠO TÀI KHOẢN CƯ DÂN MỚI (POST /api/apartments/residents)
// =========================================================================
export async function createResidentHandler(req: Request, res: Response) {
  try {
    const validation = validateCreateResidentInput(req.body);
    if (!validation.isValid || !validation.parsed) {
      return res.status(400).json({
        success: false,
        data: null,
        message: validation.errors.join('; '),
      });
    }

    const { username, password, fullName, phone, email, roomId, isApproved } = validation.parsed;
    const hashedPassword = await hashPassword(password);

    const createdResident = await prisma.$transaction(async (tx) => {
      let targetRoom: { id: number; roomNumber: string; floor: number; area: number; status: RoomStatus } | null = null;
      if (roomId !== null) {
        if (typeof (tx as any).$queryRaw === 'function') {
          await tx.$queryRaw`SELECT id FROM "Room" WHERE id = ${roomId} FOR UPDATE`;
        }
        targetRoom = await tx.room.findUnique({
          where: { id: roomId },
          select: { id: true, roomNumber: true, floor: true, area: true, status: true },
        });
        if (!targetRoom) {
          throw new Error('TARGET_ROOM_NOT_FOUND');
        }
        if (targetRoom.status === RoomStatus.MAINTENANCE) {
          throw new Error('TARGET_ROOM_MAINTENANCE');
        }
      }

      const newUser = await tx.user.create({
        data: {
          username,
          password: hashedPassword,
          fullName,
          phone: phone ?? null,
          email: email ?? null,
          role: Role.RESIDENT,
          roomId,
          isApproved,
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
      });

      if (isApproved && targetRoom && roomId !== null && targetRoom.status === RoomStatus.VACANT) {
        await tx.room.update({
          where: { id: roomId },
          data: { status: RoomStatus.OCCUPIED },
        });
        if (newUser.room) {
          newUser.room.status = RoomStatus.OCCUPIED;
        }
      }

      return newUser;
    });

    return res.status(201).json({
      success: true,
      data: createdResident,
      message: isApproved
        ? 'Tạo và phê duyệt tài khoản cư dân thành công.'
        : 'Tạo tài khoản cư dân thành công (đang chờ phê duyệt).',
    });
  } catch (error: any) {
    if (error?.message === 'TARGET_ROOM_NOT_FOUND') {
      return res.status(404).json({
        success: false,
        data: null,
        message: 'Không tìm thấy căn hộ được chọn trên hệ thống.',
      });
    }
    if (error?.message === 'TARGET_ROOM_MAINTENANCE') {
      return res.status(400).json({
        success: false,
        data: null,
        message: 'Không thể gán cư dân vào căn hộ đang trong trạng thái bảo trì (MAINTENANCE).',
      });
    }
    if (error?.code === 'P2002') {
      const target = error?.meta?.target;
      const isEmailConflict = Array.isArray(target) ? target.includes('email') : String(target || '').includes('email');
      return res.status(409).json({
        success: false,
        data: null,
        message: isEmailConflict ? 'Email này đã tồn tại trên hệ thống.' : 'Tên đăng nhập (username) đã tồn tại trên hệ thống.',
      });
    }
    console.error('[Users Controller Error - createResidentHandler]:', sanitizeForLog(String(error?.message || error)));
    return res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi tạo tài khoản cư dân.',
    });
  }
}
