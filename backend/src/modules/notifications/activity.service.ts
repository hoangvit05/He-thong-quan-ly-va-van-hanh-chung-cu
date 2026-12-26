import { Role } from '@prisma/client';
import prisma from '../../database/prisma';

export type ActivityEventType =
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

export interface ActivityNotificationItem {
  id: string;
  type: ActivityEventType;
  title: string;
  description: string;
  detail?: string;
  createdAt: string;
  actorUserId: number | null;
  targetPath: string;
}

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

const TICKET_STATUS_VI: Record<string, string> = {
  PENDING: 'Chờ tiếp nhận',
  ASSIGNED: 'Đã phân công',
  IN_PROGRESS: 'Đang sửa chữa',
  COMPLETED: 'Đã sửa xong',
  CLOSED: 'Đã đóng',
};

const INVOICE_STATUS_VI: Record<string, string> = {
  UNPAID: 'Chưa thanh toán',
  PARTIALLY_PAID: 'Thanh toán một phần',
  PAID: 'Đã hoàn thành thanh toán',
};

function safeIso(value: Date | string | null | undefined): string {
  if (!value) return new Date(0).toISOString();
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? new Date(0).toISOString() : d.toISOString();
}

function truncateText(text: string | null | undefined, maxLen = 100): string {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

export async function getRecentActivityForUser(
  user: { id: number; role: Role; roomId?: number | null },
  rawLimit = DEFAULT_LIMIT
): Promise<ActivityNotificationItem[]> {
  const limit = Math.max(1, Math.min(MAX_LIMIT, Math.floor(Number(rawLimit) || DEFAULT_LIMIT)));
  const perSource = Math.min(15, limit);
  const items: ActivityNotificationItem[] = [];

  if (user.role === Role.BQL) {
    const [tickets, feedbacks, payments, notifications] = await Promise.all([
      prisma.ticket.findMany({
        take: perSource,
        orderBy: { updatedAt: 'desc' },
        include: {
          room: { select: { roomNumber: true } },
          resident: { select: { id: true, fullName: true } },
        },
      }),
      prisma.feedback.findMany({
        take: perSource,
        orderBy: { createdAt: 'desc' },
        include: {
          room: { select: { roomNumber: true } },
          resident: { select: { id: true, fullName: true } },
        },
      }),
      prisma.payment.findMany({
        take: perSource,
        orderBy: { paidAt: 'desc' },
        include: {
          invoice: {
            select: {
              id: true,
              month: true,
              room: { select: { roomNumber: true } },
            },
          },
        },
      }),
      prisma.notification.findMany({
        take: perSource,
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    for (const t of tickets) {
      const roomLabel = t.room?.roomNumber ? `Phòng ${t.room.roomNumber}` : 'Khu vực chung';
      const statusLabel = TICKET_STATUS_VI[t.status] || t.status;
      const ticketActorUserId =
        t.status === 'PENDING'
          ? t.residentId
          : t.status === 'ASSIGNED'
          ? user.id
          : t.status === 'IN_PROGRESS' || t.status === 'COMPLETED'
          ? t.technicianId ?? null
          : t.status === 'CLOSED'
          ? t.residentId
          : null;
      items.push({
        id: `ticket-${t.id}-${safeIso(t.updatedAt)}`,
        type: t.status === 'PENDING' ? 'TICKET_CREATED' : 'TICKET_UPDATED',
        title: `Phiếu sự cố #${t.id}: ${truncateText(t.title || t.category, 60)}`,
        description: `${roomLabel} · ${statusLabel} · ${t.resident?.fullName || 'Cư dân'}`,
        detail: String(t.description || '').trim() || `${roomLabel} · ${statusLabel}`,
        createdAt: safeIso(t.updatedAt),
        actorUserId: ticketActorUserId,
        targetPath: '/tickets/dispatch',
      });
    }

    for (const fb of feedbacks) {
      const roomLabel = fb.room?.roomNumber ? `Phòng ${fb.room.roomNumber}` : 'Chung';
      items.push({
        id: `feedback-${fb.id}`,
        type: 'FEEDBACK_CREATED',
        title: `Góp ý mới: ${truncateText(fb.title, 60)}`,
        description: `${roomLabel} · ${fb.resident?.fullName || 'Cư dân'}`,
        detail: String(fb.content || '').trim() || `${roomLabel} · ${fb.resident?.fullName || 'Cư dân'}`,
        createdAt: safeIso(fb.createdAt),
        actorUserId: fb.residentId,
        targetPath: '/feedback',
      });
    }

    for (const pay of payments) {
      const roomLabel = pay.invoice?.room?.roomNumber ? `Phòng ${pay.invoice.room.roomNumber}` : 'Căn hộ';
      const monthLabel = pay.invoice?.month ? ` kỳ ${pay.invoice.month}` : '';
      const formattedAmount = Number(pay.amount).toLocaleString('vi-VN');
      items.push({
        id: `payment-${pay.id}`,
        type: 'PAYMENT_RECORDED',
        title: `Ghi nhận thanh toán ${roomLabel}${monthLabel}`,
        description: `Số tiền: ${formattedAmount} ₫`,
        detail: `Đã ghi nhận thanh toán ${formattedAmount} ₫ cho ${roomLabel}${monthLabel}.`,
        createdAt: safeIso(pay.paidAt),
        actorUserId: user.id,
        targetPath: '/billing',
      });
    }

    for (const n of notifications) {
      items.push({
        id: `notif-${n.id}`,
        type: 'NOTIFICATION_POSTED',
        title: `Thông báo: ${truncateText(n.title, 60)}`,
        description: n.targetRoom === 'TECHNICIAN'
          ? 'Gửi Ban Kỹ Thuật'
          : n.targetRoom
          ? `Gửi phòng ${n.targetRoom}`
          : 'Gửi toàn tòa nhà',
        detail: String(n.content || '').trim(),
        createdAt: safeIso(n.createdAt),
        actorUserId: n.authorId ?? null,
        targetPath: '/announcements',
      });
    }
  } else if (user.role === Role.TECHNICIAN) {
    const [tickets, notifications] = await Promise.all([
      prisma.ticket.findMany({
        where: { technicianId: user.id },
        take: perSource,
        orderBy: { updatedAt: 'desc' },
        include: {
          room: { select: { roomNumber: true } },
        },
      }),
      prisma.notification.findMany({
        where: {
          OR: [{ targetRoom: null }, { targetRoom: 'TECHNICIAN' }],
        },
        take: perSource,
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    for (const t of tickets) {
      const roomLabel = t.room?.roomNumber ? `Phòng ${t.room.roomNumber}` : 'Khu vực chung';
      const statusLabel = TICKET_STATUS_VI[t.status] || t.status;
      items.push({
        id: `ticket-${t.id}-${safeIso(t.updatedAt)}`,
        type: t.status === 'ASSIGNED' ? 'TICKET_ASSIGNED' : 'TICKET_UPDATED',
        title: `Công việc #${t.id}: ${truncateText(t.title || t.category, 60)}`,
        description: `${roomLabel} · ${statusLabel}`,
        detail: String(t.description || '').trim() || `${roomLabel} · ${statusLabel}`,
        createdAt: safeIso(t.updatedAt),
        actorUserId: null,
        targetPath: '/technician/tasks',
      });
    }

    for (const n of notifications) {
      items.push({
        id: `notif-${n.id}`,
        type: 'NOTIFICATION_POSTED',
        title: `Thông báo: ${truncateText(n.title, 60)}`,
        description: truncateText(n.content, 80),
        detail: String(n.content || '').trim(),
        createdAt: safeIso(n.createdAt),
        actorUserId: n.authorId ?? null,
        targetPath: '/technician/notifications',
      });
    }
  } else if (user.role === Role.RESIDENT) {
    let roomNumber: string | null = null;
    if (user.roomId) {
      const room = await prisma.room.findUnique({
        where: { id: user.roomId },
        select: { roomNumber: true },
      });
      roomNumber = room?.roomNumber || null;
    }

    const notifOr: Array<{ targetRoom: string | null }> = [{ targetRoom: null }];
    if (roomNumber) {
      notifOr.push({ targetRoom: roomNumber });
    }

    const [notifications, tickets, invoices, repliedFeedbacks] = await Promise.all([
      prisma.notification.findMany({
        where: { OR: notifOr },
        take: perSource,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.ticket.findMany({
        where: { residentId: user.id },
        take: perSource,
        orderBy: { updatedAt: 'desc' },
      }),
      user.roomId
        ? prisma.invoice.findMany({
            where: { roomId: user.roomId },
            take: perSource,
            orderBy: { createdAt: 'desc' },
          })
        : Promise.resolve([]),
      prisma.feedback.findMany({
        where: { residentId: user.id, reply: { not: null } },
        take: perSource,
        orderBy: { updatedAt: 'desc' },
      }),
    ]);

    for (const n of notifications) {
      items.push({
        id: `notif-${n.id}`,
        type: 'NOTIFICATION_POSTED',
        title: `Thông báo: ${truncateText(n.title, 60)}`,
        description: truncateText(n.content, 80),
        detail: String(n.content || '').trim(),
        createdAt: safeIso(n.createdAt),
        actorUserId: n.authorId ?? null,
        targetPath: '/resident/notifications',
      });
    }

    for (const t of tickets) {
      const statusLabel = TICKET_STATUS_VI[t.status] || t.status;
      items.push({
        id: `ticket-${t.id}-${safeIso(t.updatedAt)}`,
        type: 'TICKET_UPDATED',
        title: `Phiếu #${t.id}: ${truncateText(t.title || t.category, 60)}`,
        description: `Trạng thái: ${statusLabel}`,
        detail: String(t.description || '').trim() || `Trạng thái: ${statusLabel}`,
        createdAt: safeIso(t.updatedAt),
        actorUserId: t.status === 'PENDING' ? t.residentId : null,
        targetPath: '/resident/tickets',
      });
    }

    for (const inv of invoices) {
      const formattedTotal = Number(inv.totalAmount).toLocaleString('vi-VN');
      const statusLabel = INVOICE_STATUS_VI[inv.status] || inv.status;
      items.push({
        id: `invoice-${inv.id}`,
        type: 'INVOICE_CREATED',
        title: `Hóa đơn tháng ${inv.month}`,
        description: `Tổng tiền: ${formattedTotal} ₫`,
        detail: `Hóa đơn kỳ ${inv.month} — Tổng tiền: ${formattedTotal} ₫ — Trạng thái: ${statusLabel}`,
        createdAt: safeIso(inv.createdAt),
        actorUserId: null,
        targetPath: '/resident/invoices',
      });
    }

    for (const fb of repliedFeedbacks) {
      const repliedIso = safeIso(fb.repliedAt || fb.updatedAt);
      items.push({
        id: `feedback-reply-${fb.id}-${repliedIso}`,
        type: 'FEEDBACK_REPLIED',
        title: `Phản hồi góp ý: ${truncateText(fb.title, 60)}`,
        description: truncateText(fb.reply, 80),
        detail: String(fb.reply || '').trim(),
        createdAt: repliedIso,
        actorUserId: fb.repliedById ?? null,
        targetPath: '/resident/feedback',
      });
    }
  } else if (user.role === Role.ADMIN) {
    const [users, tickets, notifications] = await Promise.all([
      prisma.user.findMany({
        take: perSource,
        orderBy: { createdAt: 'desc' },
        select: { id: true, fullName: true, username: true, role: true, createdAt: true },
      }),
      prisma.ticket.findMany({
        take: perSource,
        orderBy: { createdAt: 'desc' },
        include: { room: { select: { roomNumber: true } } },
      }),
      prisma.notification.findMany({
        take: perSource,
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    for (const u of users) {
      items.push({
        id: `user-${u.id}`,
        type: 'USER_CREATED',
        title: `Tài khoản mới: ${truncateText(u.fullName, 50)}`,
        description: `${u.username} · Vai trò: ${u.role}`,
        detail: `Tài khoản ${u.fullName} (${u.username}) với vai trò ${u.role} đã được tạo trong hệ thống.`,
        createdAt: safeIso(u.createdAt),
        actorUserId: u.id,
        targetPath: '/dashboard',
      });
    }

    for (const t of tickets) {
      const roomLabel = t.room?.roomNumber ? `Phòng ${t.room.roomNumber}` : 'Khu vực chung';
      const createdIso = safeIso(t.createdAt);
      items.push({
        id: `ticket-${t.id}-${createdIso}`,
        type: 'TICKET_CREATED',
        title: `Phiếu sự cố #${t.id}: ${truncateText(t.title || t.category, 60)}`,
        description: `${roomLabel} · ${TICKET_STATUS_VI[t.status] || t.status}`,
        detail: String(t.description || '').trim() || `${roomLabel} · ${TICKET_STATUS_VI[t.status] || t.status}`,
        createdAt: createdIso,
        actorUserId: t.residentId,
        targetPath: '/dashboard',
      });
    }

    for (const n of notifications) {
      items.push({
        id: `notif-${n.id}`,
        type: 'NOTIFICATION_POSTED',
        title: `Thông báo: ${truncateText(n.title, 60)}`,
        description: truncateText(n.content, 80),
        detail: String(n.content || '').trim(),
        createdAt: safeIso(n.createdAt),
        actorUserId: n.authorId ?? null,
        targetPath: '/dashboard',
      });
    }
  }

  // Loại trùng và sắp xếp mới nhất lên đầu
  const uniqueMap = new Map<string, ActivityNotificationItem>();
  for (const item of items) {
    if (!uniqueMap.has(item.id)) {
      uniqueMap.set(item.id, item);
    }
  }

  return Array.from(uniqueMap.values())
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, limit);
}
