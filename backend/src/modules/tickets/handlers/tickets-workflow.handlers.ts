import { Request, Response } from 'express';
import { TicketStatus, Role } from '@prisma/client';
import prisma from '../../../database/prisma';
import { sanitizeForLog } from '../../../common/middleware/error-handler';
import { parsePositiveInt } from '../../../common/utils/validation';
import { validateRatingInput } from '../tickets.validator';
import { emitActivityEvent } from '../../notifications/notifications.socket';

// =========================================================================
// 5. BAN QUẢN LÝ GÁN VIỆC CHO THỢ KỸ THUẬT (ACID Transaction + FOR UPDATE)
// PUT /api/tickets/:id/assign
// =========================================================================
export async function assignTicketHandler(req: Request, res: Response) {
  try {
    const ticketId = parsePositiveInt(req.params.id);
    const technicianIdNum = parsePositiveInt(req.body.technicianId);

    if (!ticketId) {
      return res.status(400).json({ success: false, data: null, message: 'ID phiếu không hợp lệ.' });
    }

    if (!technicianIdNum) {
      return res.status(400).json({ success: false, data: null, message: 'Vui lòng chọn Thợ kỹ thuật (technicianId hợp lệ).' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Ticket" WHERE "id" = ${ticketId} FOR UPDATE`;

      // 1. Kiểm tra phiếu có tồn tại và ở trạng thái cho phép phân công
      const ticket = await tx.ticket.findUnique({ where: { id: ticketId } });
      if (!ticket) {
        throw new Error('NOT_FOUND: Không tìm thấy phiếu sự cố.');
      }
      if (ticket.status === TicketStatus.CLOSED) {
        throw new Error('CLOSED_TICKET: Phiếu này đã đóng hoàn tất (CLOSED). Không thể gán việc lại.');
      }
      if (ticket.status === TicketStatus.COMPLETED) {
        throw new Error('INVALID_STATUS: Phiếu đã hoàn thành sửa chữa (COMPLETED). Không thể phân công lùi về ASSIGNED.');
      }

      // 2. Kiểm tra tài khoản thợ có đúng Role TECHNICIAN và đang hoạt động không
      const technician = await tx.user.findUnique({ where: { id: technicianIdNum } });
      if (!technician) {
        throw new Error('NOT_FOUND_TECH: Không tìm thấy tài khoản thợ kỹ thuật.');
      }
      if (technician.role !== Role.TECHNICIAN) {
        throw new Error(`INVALID_ROLE: Tài khoản [${technician.fullName}] có vai trò là [${technician.role}], không phải [TECHNICIAN].`);
      }
      if (technician.isActive === false) {
        throw new Error(`INVALID_ROLE: Tài khoản thợ [${technician.fullName}] hiện đã bị vô hiệu hóa.`);
      }

      return tx.ticket.update({
        where: { id: ticketId },
        data: {
          technicianId: technicianIdNum,
          status: TicketStatus.ASSIGNED,
        },
        include: {
          room: true,
          resident: { select: { id: true, fullName: true, phone: true } },
          technician: { select: { id: true, fullName: true, phone: true } },
        },
      });
    });

    try {
      const roomLabel = updated.room?.roomNumber ? `Phòng ${updated.room.roomNumber}` : 'Khu vực chung';
      const updatedIso = updated.updatedAt ? new Date(updated.updatedAt).toISOString() : new Date().toISOString();
      emitActivityEvent(
        {
          userIds: [
            ...(updated.technicianId ? [updated.technicianId] : []),
            updated.residentId,
          ],
        },
        {
          id: `ticket-${updated.id}-${updatedIso}`,
          type: 'TICKET_ASSIGNED',
          title: `Phân công phiếu #${updated.id}: ${String(updated.title || updated.category || '').slice(0, 55)}`,
          description: `${roomLabel} · Kỹ thuật: ${updated.technician?.fullName || 'Chưa rõ'}`,
          detail: `${roomLabel} · Đã phân công kỹ thuật viên ${updated.technician?.fullName || 'Chưa rõ'}.`,
          createdAt: updatedIso,
          actorUserId: req.user?.id ?? null,
          targetPathByRole: {
            TECHNICIAN: '/technician/tasks',
            RESIDENT: '/resident/tickets',
          },
        }
      );
    } catch {
      // Non-blocking activity emission
    }

    res.json({
      success: true,
      data: updated,
      message: `Đã phân công thành công cho thợ kỹ thuật: ${updated.technician?.fullName}`,
    });
  } catch (error: any) {
    if (error.message?.startsWith('NOT_FOUND')) {
      return res.status(404).json({ success: false, data: null, message: error.message.replace(/^[A-Z0-9_]+:\s*/, '') });
    }
    if (
      error.message?.startsWith('CLOSED_TICKET:') ||
      error.message?.startsWith('INVALID_ROLE:') ||
      error.message?.startsWith('INVALID_STATUS:')
    ) {
      return res.status(400).json({ success: false, data: null, message: error.message.replace(/^[A-Z0-9_]+:\s*/, '') });
    }
    console.error('[Tickets Controller Error - PUT /:id/assign]:', sanitizeForLog(String(error?.message || error)));
    res.status(500).json({ success: false, data: null, message: 'Lỗi máy chủ khi gán việc cho thợ kỹ thuật.' });
  }
}

// =========================================================================
// 8. CƯ DÂN NGHIỆM THU VÀ CHẤM ĐIỂM (1 - 5 Sao) -> ĐÓNG PHIẾU (CLOSED)
// POST /api/tickets/:id/rate
// =========================================================================
export async function rateTicketHandler(req: Request, res: Response) {
  try {
    const ticketId = parsePositiveInt(req.params.id);
    const { rating, ratingComment } = req.body;

    if (!ticketId) {
      return res.status(400).json({ success: false, data: null, message: 'ID phiếu không hợp lệ.' });
    }

    const ratingValidation = validateRatingInput(rating, ratingComment);
    if (!ratingValidation.isValid) {
      return res.status(400).json({ success: false, data: null, message: ratingValidation.error });
    }

    const currentUser = req.user!;
    if (currentUser.role !== Role.RESIDENT) {
      return res.status(403).json({
        success: false,
        data: null,
        message: 'Chỉ cư dân tạo phiếu mới có quyền nghiệm thu và chấm điểm sao.',
      });
    }

    // Bọc trong ACID Transaction với Row-Level Lock FOR UPDATE để chống concurrent double-rating
    const updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Ticket" WHERE "id" = ${ticketId} FOR UPDATE`;

      const ticket = await tx.ticket.findUnique({ where: { id: ticketId } });
      if (!ticket) {
        throw new Error('NOT_FOUND: Không tìm thấy phiếu sự cố.');
      }

      // 1. Kiểm tra chủ sở hữu phiếu sự cố: Chỉ cư dân tạo phiếu mới có quyền nghiệm thu
      if (ticket.residentId !== currentUser.id) {
        throw new Error('FORBIDDEN: Chỉ cư dân gửi phiếu này mới có quyền nghiệm thu và chấm điểm.');
      }

      // 2. Kiểm tra trạng thái: Phải là COMPLETED (thợ sửa xong) mới được nghiệm thu
      if (ticket.status === TicketStatus.CLOSED) {
        throw new Error('ALREADY_CLOSED: Phiếu này đã được nghiệm thu và đóng trước đó rồi.');
      }
      if (ticket.status !== TicketStatus.COMPLETED) {
        throw new Error(`INVALID_STATUS: Chỉ có thể nghiệm thu chấm điểm khi Thợ đã hoàn thành sửa chữa (COMPLETED). Hiện tại: ${ticket.status}.`);
      }

      return tx.ticket.update({
        where: { id: ticketId },
        data: {
          rating: Number(rating),
          ratingComment: ratingComment ? String(ratingComment).trim().slice(0, 500) : null,
          status: TicketStatus.CLOSED,
        },
      });
    });

    try {
      const ratedIso = updated.updatedAt ? new Date(updated.updatedAt).toISOString() : new Date().toISOString();
      emitActivityEvent(
        {
          staffAll: true,
          userIds: updated.technicianId ? [updated.technicianId] : [],
        },
        {
          id: `ticket-${updated.id}-${ratedIso}`,
          type: 'TICKET_RATED',
          title: `Đánh giá nghiệm thu phiếu #${updated.id}: ${Number(rating)}/5 sao`,
          description: ratingComment ? String(ratingComment).trim().slice(0, 80) : 'Cư dân đã nghiệm thu hoàn tất.',
          detail: ratingComment
            ? `Đánh giá ${Number(rating)}/5 sao: ${String(ratingComment).trim()}`
            : `Cư dân đã nghiệm thu hoàn tất với đánh giá ${Number(rating)}/5 sao.`,
          createdAt: ratedIso,
          actorUserId: currentUser.id,
          targetPathByRole: {
            ADMIN: '/dashboard',
            BQL: '/tickets/dispatch',
            TECHNICIAN: '/technician/tasks',
          },
        }
      );
    } catch {
      // Non-blocking activity emission
    }

    res.json({
      success: true,
      data: updated,
      message: 'Nghiệm thu hoàn tất và đã đóng phiếu sự cố. Cảm ơn phản hồi của bạn!',
    });
  } catch (error: any) {
    if (error.message?.startsWith('NOT_FOUND:')) {
      return res.status(404).json({ success: false, data: null, message: error.message.replace(/^[A-Z0-9_]+:\s*/, '') });
    }
    if (error.message?.startsWith('FORBIDDEN:')) {
      return res.status(403).json({ success: false, data: null, message: error.message.replace(/^[A-Z0-9_]+:\s*/, '') });
    }
    if (error.message?.startsWith('ALREADY_CLOSED:') || error.message?.startsWith('INVALID_STATUS:')) {
      return res.status(400).json({ success: false, data: null, message: error.message.replace(/^[A-Z0-9_]+:\s*/, '') });
    }
    console.error('[Tickets Controller Error - POST /:id/rate]:', sanitizeForLog(String(error?.message || error)));
    res.status(500).json({ success: false, data: null, message: 'Lỗi máy chủ khi lưu đánh giá nghiệm thu.' });
  }
}
