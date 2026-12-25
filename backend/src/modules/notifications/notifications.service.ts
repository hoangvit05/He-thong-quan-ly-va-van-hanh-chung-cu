// =========================================================================
// DỊCH VỤ QUẢN LÝ THÔNG BÁO TÒA NHÀ (NOTIFICATION SERVICE)
// Phụ trách: Việt Hoàng (Backend Lead)
// Mục tiêu: Đóng gói logic nghiệp vụ thông báo, hỗ trợ gọi nội bộ từ các
//           module khác (Tickets, Invoices) trong tương lai.
// =========================================================================

import { PrismaClient, Role } from '@prisma/client';
import defaultPrisma from '../../database/prisma';
import { AuthUser } from '../../common/types/auth';
import { sanitizeForLog } from '../../common/middleware/error-handler';
import { emitNewNotification, NotificationPayload } from './notifications.socket';

export const TECHNICIAN_NOTIFICATION_TARGET = 'TECHNICIAN';

export interface CreateNotificationParams {
  title: string;
  content: string;
  targetRoom?: string | null;
  authorId: number;
}

export interface GetNotificationsParams {
  user: AuthUser;
  page?: number;
  limit?: number;
  targetRoom?: string;
}

export class NotificationService {
  /**
   * Tạo thông báo mới và phát sự kiện realtime
   */
  static async createNotification(
    params: CreateNotificationParams,
    prisma: PrismaClient = defaultPrisma
  ) {
    const { title, content, targetRoom, authorId } = params;

    // 1. Nếu có chỉ định targetRoom (khác mã đặc biệt TECHNICIAN), kiểm tra tính tồn tại của căn hộ trong CSDL để lấy targetRoomId bất biến
    const isTechnicianTarget = targetRoom === TECHNICIAN_NOTIFICATION_TARGET;
    let resolvedRoomId: number | null = null;
    if (targetRoom && !isTechnicianTarget) {
      const roomExists = await prisma.room.findUnique({
        where: { roomNumber: targetRoom },
        select: { id: true, roomNumber: true },
      });

      if (!roomExists) {
        const error: any = new Error(`Căn hộ đích [${targetRoom}] không tồn tại trong hệ thống tòa nhà.`);
        error.statusCode = 400;
        throw error;
      }
      resolvedRoomId = roomExists.id;
    }

    // 2. Ghi bản ghi vào CSDL qua Prisma
    const notification = await prisma.notification.create({
      data: {
        title,
        content,
        targetRoom: targetRoom || null,
        targetRoomId: resolvedRoomId,
        authorId,
      },
      include: {
        author: {
          select: {
            id: true,
            fullName: true,
            role: true,
            username: true,
          },
        },
      },
    });

    // 3. Phát sự kiện realtime qua Socket.IO (Fail-safe: Không làm hỏng response nếu Socket gặp sự cố)
    try {
      const payload: NotificationPayload = {
        id: notification.id,
        title: notification.title,
        content: notification.content,
        targetRoom: notification.targetRoom,
        targetRoomId: notification.targetRoomId ?? resolvedRoomId,
        authorId: notification.authorId,
        author: notification.author,
        createdAt: notification.createdAt,
      };
      emitNewNotification(payload);
    } catch (socketErr: any) {
      console.warn(
        '[NotificationService Warning]: Phát sự kiện Socket.IO gặp lỗi:',
        sanitizeForLog(String(socketErr?.message || 'Unknown error'))
      );
    }

    return notification;
  }

  /**
   * Lấy danh sách thông báo theo phân quyền và phân trang an toàn
   */
  static async getNotifications(
    params: GetNotificationsParams,
    prisma: PrismaClient = defaultPrisma
  ) {
    const { user, page = 1, limit = 20, targetRoom } = params;
    const skip = (page - 1) * limit;

    // Xây dựng điều kiện lọc (WHERE clause) bảo vệ cấp cơ sở dữ liệu
    const where: any = {};

    if (user.role === Role.ADMIN || user.role === Role.BQL) {
      // Ban quản trị và BQL: Xem toàn bộ thông báo của tòa nhà, có thể lọc theo targetRoom
      if (targetRoom) {
        where.targetRoom = targetRoom;
      }
    } else if (user.role === Role.RESIDENT) {
      // Cư dân: Chỉ xem thông báo chung (targetRoom: null) VÀ thông báo gửi đích danh phòng hiện tại trong CSDL
      const dbUser = await prisma.user.findUnique({
        where: { id: user.id },
        select: { roomId: true, isApproved: true, room: { select: { roomNumber: true } } },
      });

      if (!dbUser || !dbUser.isApproved) {
        const error: any = new Error('Tài khoản cư dân không hợp lệ hoặc chưa được phê duyệt.');
        error.statusCode = 403;
        throw error;
      }

      const userRoomNumber = dbUser.room?.roomNumber ?? null;

      if (dbUser.roomId && userRoomNumber) {
        where.OR = [
          { targetRoom: null, targetRoomId: null },
          { targetRoomId: dbUser.roomId },
          { targetRoomId: null, targetRoom: userRoomNumber },
        ];
      } else if (dbUser.roomId) {
        where.OR = [
          { targetRoom: null, targetRoomId: null },
          { targetRoomId: dbUser.roomId },
        ];
      } else if (userRoomNumber) {
        where.OR = [
          { targetRoom: null, targetRoomId: null },
          { targetRoomId: null, targetRoom: userRoomNumber },
        ];
      } else {
        // Cư dân chưa được gán phòng (hoặc đã bị gỡ khỏi phòng): Chỉ nhận thông báo chung
        where.targetRoom = null;
        where.targetRoomId = null;
      }
    } else if (user.role === Role.TECHNICIAN) {
      // Thợ kỹ thuật: Chỉ xem thông báo do BQL/Admin gửi riêng cho Ban Kỹ Thuật
      where.targetRoom = TECHNICIAN_NOTIFICATION_TARGET;
      where.targetRoomId = null;
    } else {
      const error: any = new Error('Vai trò người dùng không được phép xem thông báo.');
      error.statusCode = 403;
      throw error;
    }

    // Thực hiện đếm tổng số bản ghi và lấy dữ liệu phân trang
    const [total, notifications] = await Promise.all([
      prisma.notification.count({ where }),
      prisma.notification.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], // Sắp xếp ổn định
        include: {
          author: {
            select: {
              id: true,
              fullName: true,
              role: true,
              username: true,
            },
          },
        },
      }),
    ]);

    const totalPages = Math.ceil(total / limit) || 1;

    return {
      notifications,
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }
}
