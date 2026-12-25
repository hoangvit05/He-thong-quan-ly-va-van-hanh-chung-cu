// =========================================================================
// QUẢN LÝ SOCKET.IO REALTIME (NOTIFICATIONS & EVENTS REALTIME MANAGER)
// Bảo mật & Cô lập (F-03, F-24):
// - Đồng bộ CSDL (isActive, isApproved, tokenVersion) khi kết nối
// - Định danh phòng bất biến room:id:<roomId> (giữ tương thích room:<roomNumber>)
// - Hỗ trợ disconnectUserSockets khi logout / đổi mật khẩu / vô hiệu hóa tài khoản
// - Giới hạn kích thước payload và số kết nối đồng thời mỗi user + kiểm tra hết hạn JWT
// =========================================================================

import { Server as HttpServer } from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import { getJwtSecret } from '../../common/middleware/auth';
import { createSocketAllowRequest, createSocketCorsOptions } from '../../common/config/cors';
import { sanitizeForLog } from '../../common/middleware/error-handler';
import prisma from '../../database/prisma';

export interface AuthenticatedSocketUser {
  id: number;
  role: Role;
  username: string;
  fullName: string;
  roomId: number | null;
  roomNumber?: string | null;
}

export interface NotificationPayload {
  id: number;
  title: string;
  content: string;
  targetRoom: string | null;
  targetRoomId?: number | null;
  authorId: number | null;
  author?: {
    id: number;
    fullName: string;
    role: Role;
    username: string;
  } | null;
  createdAt: Date | string;
}

export interface ActivityEventPayload {
  id: string;
  type:
    | 'TICKET_CREATED'
    | 'TICKET_ASSIGNED'
    | 'TICKET_UPDATED'
    | 'TICKET_RATED'
    | 'FEEDBACK_CREATED'
    | 'FEEDBACK_REPLIED'
    | 'INVOICE_CREATED'
    | 'PAYMENT_RECORDED'
    | 'NOTIFICATION_POSTED'
    | 'USER_CREATED';
  title: string;
  description: string;
  detail?: string;
  createdAt: string;
  actorUserId?: number | null;
  targetPathByRole?: Partial<Record<Role, string>>;
}

export interface ActivityEventTargets {
  staffAll?: boolean;
  technicianAll?: boolean;
  buildingAll?: boolean;
  userIds?: number[];
  roomId?: number | null;
  roomNumber?: string | null;
}

const MAX_SOCKETS_PER_USER = 10;
let ioInstance: SocketIOServer | null = null;
let expirySweepTimer: NodeJS.Timeout | null = null;
const userSocketIds = new Map<number, Set<string>>();

/**
 * Khởi tạo Socket.IO Server và gắn middleware xác thực JWT
 */
export function initSocketServer(httpServer: HttpServer): SocketIOServer {
  if (expirySweepTimer) {
    clearInterval(expirySweepTimer);
    expirySweepTimer = null;
  }
  userSocketIds.clear();

  ioInstance = new SocketIOServer(httpServer, {
    cors: createSocketCorsOptions(),
    allowRequest: createSocketAllowRequest(),
    transports: ['websocket', 'polling'],
    maxHttpBufferSize: 64 * 1024, // 64KB anti-memory exhaustion
  });

  // 1. Socket Authentication Middleware: Xác thực JWT + đồng bộ CSDL (isActive, tokenVersion, isApproved)
  ioInstance.use(async (socket: Socket, next) => {
    try {
      const authHeader = socket.handshake.headers.authorization;
      const authToken =
        typeof socket.handshake.auth?.token === 'string'
          ? socket.handshake.auth.token.trim()
          : null;
      const token =
        authToken ||
        (authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7).trim() : null);

      if (!token) {
        return next(new Error('AUTHENTICATION_ERROR: Authorization Bearer Token không được cung cấp.'));
      }

      const secret = getJwtSecret();
      const decoded = jwt.verify(token, secret, { algorithms: ['HS256'] }) as any;
      const decodedId = Number(decoded?.id);

      if (!decoded || !Number.isInteger(decodedId) || decodedId <= 0 || !decoded.role) {
        return next(new Error('AUTHENTICATION_ERROR: Mã xác thực không hợp lệ hoặc thiếu thông tin danh tính.'));
      }

      const dbUser = await prisma.user.findUnique({
        where: { id: decodedId },
        select: {
          id: true,
          role: true,
          username: true,
          fullName: true,
          roomId: true,
          isApproved: true,
          isActive: true,
          tokenVersion: true,
          room: { select: { roomNumber: true } },
        },
      });

      if (!dbUser) {
        return next(new Error('AUTHENTICATION_ERROR: Tài khoản không tồn tại hoặc đã bị vô hiệu hóa.'));
      }

      if (dbUser.isActive === false) {
        return next(new Error('AUTHENTICATION_ERROR: Tài khoản đã bị vô hiệu hóa.'));
      }

      const decodedTv = typeof decoded.tv === 'number' && Number.isInteger(decoded.tv) ? decoded.tv : 0;
      if (typeof dbUser.tokenVersion === 'number' && decodedTv !== dbUser.tokenVersion) {
        return next(new Error('AUTHENTICATION_ERROR: Phiên đăng nhập đã bị thu hồi.'));
      }

      if (dbUser.role === Role.RESIDENT && !dbUser.isApproved) {
        return next(new Error('AUTHENTICATION_ERROR: Tài khoản cư dân chưa được phê duyệt.'));
      }

      const userPayload: AuthenticatedSocketUser = {
        id: dbUser.id,
        role: dbUser.role,
        username: dbUser.username,
        fullName: dbUser.fullName,
        roomId: dbUser.roomId ?? null,
        roomNumber: dbUser.room?.roomNumber ?? null,
      };

      socket.data.user = userPayload;
      socket.data.exp = typeof decoded.exp === 'number' ? decoded.exp : null;
      next();
    } catch (err: any) {
      if (err?.name === 'TokenExpiredError') {
        return next(new Error('AUTHENTICATION_ERROR: Phiên đăng nhập đã hết hạn (Token Expired).'));
      }
      if (err?.name === 'JsonWebTokenError' || err?.name === 'NotBeforeError') {
        return next(new Error('AUTHENTICATION_ERROR: Mã xác thực không hợp lệ.'));
      }
      console.error(
        '[Socket Auth Error]:',
        sanitizeForLog(String(err?.message || 'Unknown error'))
      );
      return next(new Error('AUTHENTICATION_ERROR: Không thể xác thực kết nối realtime.'));
    }
  });

  // 2. Xử lý kết nối và phân bổ Room logic theo dữ liệu Backend đã đồng bộ từ CSDL
  ioInstance.on('connection', (socket: Socket) => {
    const user = socket.data.user as AuthenticatedSocketUser;
    if (!user || !socket.connected) {
      socket.disconnect(true);
      return;
    }

    // Kiểm soát số socket đồng thời trên mỗi user đồng bộ (tránh race condition khi kết nối song song)
    let activeSet = userSocketIds.get(user.id);
    if (!activeSet) {
      activeSet = new Set<string>();
      userSocketIds.set(user.id, activeSet);
    }
    if (activeSet.size >= MAX_SOCKETS_PER_USER) {
      socket.disconnect(true);
      return;
    }
    activeSet.add(socket.id);

    // A. Mọi người dùng đã xác thực đều tham gia Room cá nhân và Room toàn chung cư
    socket.join(`user:${user.id}`);
    socket.join('building:all');

    // B. Phân bổ Room theo vai trò và căn hộ thực tế từ CSDL (từ chối tự động join từ client):
    if (user.role === Role.ADMIN || user.role === Role.BQL) {
      socket.join('staff:all');
    } else if (user.role === Role.TECHNICIAN) {
      socket.join('technician:all');
    } else if (user.role === Role.RESIDENT) {
      if (user.roomId) {
        socket.join(`room:id:${user.roomId}`);
      }
      if (user.roomNumber) {
        socket.join(`room:${user.roomNumber}`);
      }
    }

    socket.on('disconnect', () => {
      const set = userSocketIds.get(user.id);
      if (set) {
        set.delete(socket.id);
        if (set.size === 0) {
          userSocketIds.delete(user.id);
        }
      }
    });
  });

  // 3. Kiểm tra định kỳ các kết nối giữ lâu nhưng JWT đã hết hạn
  expirySweepTimer = setInterval(() => {
    if (!ioInstance) return;
    const nowSec = Math.floor(Date.now() / 1000);
    for (const [, activeSocket] of ioInstance.sockets.sockets) {
      const exp = activeSocket.data?.exp;
      if (typeof exp === 'number' && exp <= nowSec) {
        activeSocket.emit('auth:revoked', { reason: 'TOKEN_EXPIRED' });
        activeSocket.disconnect(true);
      }
    }
  }, 60_000);
  expirySweepTimer.unref();

  httpServer.once('close', () => {
    if (expirySweepTimer) {
      clearInterval(expirySweepTimer);
      expirySweepTimer = null;
    }
    userSocketIds.clear();
  });

  return ioInstance;
}

/**
 * Lấy singleton instance của Socket.IO Server
 */
export function getSocketServer(): SocketIOServer | null {
  return ioInstance;
}

/**
 * Ngắt toàn bộ kết nối Socket.IO đang mở của một user (khi logout / đổi mật khẩu / vô hiệu hóa)
 */
export async function disconnectUserSockets(userId: number, reason = 'SESSION_REVOKED'): Promise<void> {
  if (!ioInstance) return;
  const userRoom = `user:${userId}`;
  try {
    ioInstance.to(userRoom).emit('auth:revoked', { reason });
    if (typeof (ioInstance.in(userRoom) as any).disconnectSockets === 'function') {
      ioInstance.in(userRoom).disconnectSockets(true);
    } else {
      const sockets = await ioInstance.in(userRoom).fetchSockets();
      for (const s of sockets) {
        s.disconnect(true);
      }
    }
  } catch (err: any) {
    console.warn(
      `[Socket Revoke Warning]: User [${userId}] disconnect error:`,
      sanitizeForLog(String(err?.message || 'Unknown error'))
    );
  }
}

export interface SocketRoomUpdateResult {
  success: boolean;
  fallbackDisconnected: boolean;
  error?: string;
}

/**
 * Cập nhật room membership cho các socket đang kết nối của một người dùng khi chuyển phòng hoặc đổi tên phòng
 */
export async function updateUserSocketRoom(
  userId: number,
  oldRoomNumber: string | null | undefined,
  newRoomNumber: string | null | undefined,
  newRoomId?: number | null,
  oldRoomId?: number | null
): Promise<SocketRoomUpdateResult> {
  if (!ioInstance) {
    return { success: true, fallbackDisconnected: false };
  }

  const userRoom = `user:${userId}`;

  try {
    const sockets = await ioInstance.in(userRoom).fetchSockets();
    const detectedOldRoomId =
      oldRoomId ??
      sockets.find((s) => typeof s.data?.user?.roomId === 'number')?.data?.user?.roomId ??
      null;

    if (oldRoomNumber && oldRoomNumber !== newRoomNumber) {
      ioInstance.in(userRoom).socketsLeave(`room:${oldRoomNumber}`);
    }
    if (detectedOldRoomId && detectedOldRoomId !== newRoomId) {
      ioInstance.in(userRoom).socketsLeave(`room:id:${detectedOldRoomId}`);
    }
    if (newRoomNumber) {
      ioInstance.in(userRoom).socketsJoin(`room:${newRoomNumber}`);
    }
    if (newRoomId) {
      ioInstance.in(userRoom).socketsJoin(`room:id:${newRoomId}`);
    }

    for (const socket of sockets) {
      if (socket.data && socket.data.user) {
        if (newRoomId !== undefined) {
          socket.data.user.roomId = newRoomId;
        }
        if (newRoomNumber !== undefined) {
          socket.data.user.roomNumber = newRoomNumber;
        }
      }
    }
    return { success: true, fallbackDisconnected: false };
  } catch (err: any) {
    const errorMsg = sanitizeForLog(err?.message || String(err));
    console.error(
      `[Socket Error - Membership Update Failed]: User [${userId}] chuyển từ [${oldRoomNumber}] sang [${newRoomNumber}]: ${errorMsg}`
    );

    let disconnected = false;
    try {
      await disconnectUserSockets(userId, 'ROOM_MEMBERSHIP_RESYNC');
      disconnected = true;
      console.warn(
        `[Socket Fallback]: Đã ngắt kết nối an toàn các socket của user [${userId}] để buộc re-sync từ CSDL.`
      );
    } catch (disconnectErr: any) {
      console.error(
        `[Socket Critical Error]: Không thể ngắt kết nối fallback cho user [${userId}]:`,
        sanitizeForLog(String(disconnectErr?.message || disconnectErr))
      );
    }

    return {
      success: false,
      fallbackDisconnected: disconnected,
      error: errorMsg,
    };
  }
}

/**
 * Đồng bộ Socket.IO room membership cho tất cả cư dân đang kết nối vào một căn hộ khi số phòng (roomNumber) bị đổi tên.
 */
export async function renameSocketRoom(
  roomId: number,
  oldRoomNumber: string | null | undefined,
  newRoomNumber: string | null | undefined
): Promise<SocketRoomUpdateResult> {
  if (!ioInstance || !oldRoomNumber || !newRoomNumber || oldRoomNumber === newRoomNumber) {
    return { success: true, fallbackDisconnected: false };
  }

  const roomByIdKey = `room:id:${roomId}`;
  const oldRoomNumberKey = `room:${oldRoomNumber}`;
  const newRoomNumberKey = `room:${newRoomNumber}`;

  try {
    const [socketsById, socketsByNumber] = await Promise.all([
      ioInstance.in(roomByIdKey).fetchSockets(),
      ioInstance.in(oldRoomNumberKey).fetchSockets(),
    ]);

    const seenSocketIds = new Set<string>();
    const uniqueSockets = [...socketsById, ...socketsByNumber].filter((s) => {
      if (seenSocketIds.has(s.id)) return false;
      seenSocketIds.add(s.id);
      return true;
    });

    ioInstance.in(roomByIdKey).socketsLeave(oldRoomNumberKey);
    ioInstance.in(oldRoomNumberKey).socketsLeave(oldRoomNumberKey);
    ioInstance.in(roomByIdKey).socketsJoin(newRoomNumberKey);

    for (const socket of uniqueSockets) {
      if (socket.data?.user?.roomId === roomId) {
        socket.data.user.roomNumber = newRoomNumber;
      }
      if (socket.data?.user?.roomId === roomId && typeof socket.join === 'function') {
        socket.join(newRoomNumberKey);
      }
    }

    return { success: true, fallbackDisconnected: false };
  } catch (err: any) {
    const errorMsg = sanitizeForLog(err?.message || String(err));
    console.error(
      `[Socket Error - Room Rename Resync Failed]: Room [${roomId}] từ [${oldRoomNumber}] sang [${newRoomNumber}]: ${errorMsg}`
    );

    let disconnected = false;
    try {
      ioInstance.to(roomByIdKey).to(oldRoomNumberKey).emit('auth:revoked', { reason: 'ROOM_MEMBERSHIP_RESYNC' });
      if (typeof (ioInstance.in(roomByIdKey) as any).disconnectSockets === 'function') {
        ioInstance.in(roomByIdKey).disconnectSockets(true);
      }
      if (typeof (ioInstance.in(oldRoomNumberKey) as any).disconnectSockets === 'function') {
        ioInstance.in(oldRoomNumberKey).disconnectSockets(true);
      }
      disconnected = true;
    } catch (disconnectErr: any) {
      console.error(
        `[Socket Critical Error]: Không thể ngắt kết nối fallback khi đổi tên phòng [${roomId}]:`,
        sanitizeForLog(String(disconnectErr?.message || disconnectErr))
      );
    }

    return {
      success: false,
      fallbackDisconnected: disconnected,
      error: errorMsg,
    };
  }
}

/**
 * Phát sự kiện thay đổi hoạt động mới (activity:new) tới đúng phòng Socket.IO (không trùng lặp).
 */
export function emitActivityEvent(
  targets: ActivityEventTargets,
  payload: ActivityEventPayload
): void {
  if (!ioInstance) {
    return;
  }

  const rooms = new Set<string>();
  if (targets.buildingAll) rooms.add('building:all');
  if (targets.staffAll) rooms.add('staff:all');
  if (targets.technicianAll) rooms.add('technician:all');
  if (targets.roomId) rooms.add(`room:id:${targets.roomId}`);
  if (targets.roomNumber) rooms.add(`room:${targets.roomNumber}`);
  if (Array.isArray(targets.userIds)) {
    for (const uid of targets.userIds) {
      if (Number.isInteger(uid) && uid > 0) {
        rooms.add(`user:${uid}`);
      }
    }
  }

  if (rooms.size === 0) return;

  let broadcaster: any = ioInstance;
  for (const room of rooms) {
    broadcaster = broadcaster.to(room);
  }
  broadcaster.emit('activity:new', payload);
}

/**
 * Phát sự kiện thông báo mới (notification:new) tới đúng phạm vi được phép.
 * Ưu tiên room:id:<targetRoomId> (bất biến theo ID phòng), giữ tương thích room:<targetRoom> khi không có targetRoomId.
 */
export function emitNewNotification(notification: NotificationPayload): void {
  if (!ioInstance) {
    return;
  }

  const eventName = 'notification:new';
  const isTechTarget = notification.targetRoom === 'TECHNICIAN' && !notification.targetRoomId;

  if (isTechTarget) {
    ioInstance
      .to('technician:all')
      .to('staff:all')
      .emit(eventName, notification);
  } else if (notification.targetRoomId) {
    ioInstance
      .to(`room:id:${notification.targetRoomId}`)
      .to('staff:all')
      .emit(eventName, notification);
  } else if (notification.targetRoom) {
    ioInstance
      .to(`room:${notification.targetRoom}`)
      .to('staff:all')
      .emit(eventName, notification);
  } else {
    ioInstance.to('building:all').emit(eventName, notification);
  }

  const createdIso =
    notification.createdAt instanceof Date
      ? notification.createdAt.toISOString()
      : String(notification.createdAt || new Date().toISOString());

  emitActivityEvent(
    isTechTarget
      ? { technicianAll: true, staffAll: true }
      : notification.targetRoomId
      ? { roomId: notification.targetRoomId, staffAll: true }
      : notification.targetRoom
      ? { roomNumber: notification.targetRoom, staffAll: true }
      : { buildingAll: true },
    {
      id: `notif-${notification.id}`,
      type: 'NOTIFICATION_POSTED',
      title: `Thông báo: ${String(notification.title || '').slice(0, 60)}`,
      description: isTechTarget
        ? `Gửi Ban Kỹ Thuật · ${String(notification.content || '').replace(/\s+/g, ' ').trim().slice(0, 60)}`
        : notification.targetRoom
        ? `Gửi phòng ${notification.targetRoom} · ${String(notification.content || '').replace(/\s+/g, ' ').trim().slice(0, 60)}`
        : String(notification.content || '').replace(/\s+/g, ' ').trim().slice(0, 80),
      detail: String(notification.content || '').trim(),
      createdAt: createdIso,
      actorUserId: notification.authorId ?? null,
      targetPathByRole: {
        ADMIN: '/dashboard',
        BQL: '/announcements',
        TECHNICIAN: '/technician/notifications',
        RESIDENT: '/resident/notifications',
      },
    }
  );
}
