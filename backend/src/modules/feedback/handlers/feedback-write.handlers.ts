import { Request, Response } from 'express';
import { Role } from '@prisma/client';
import prisma from '../../../database/prisma';
import { sanitizeForLog } from '../../../common/middleware/error-handler';
import { parsePositiveInt } from '../../../common/utils/validation';
import {
  validateFeedbackInput,
  validateReplyInput,
  validateStatusInput,
} from '../feedback.validator';
import { emitActivityEvent } from '../../notifications/notifications.socket';

// =========================================================================
// 1. CƯ DÂN GỬI PHẢN ÁNH / GÓP Ý MỚI
// POST /api/feedback
// =========================================================================
export async function createFeedbackHandler(req: Request, res: Response) {
  try {
    const currentUser = req.user!;

    if (currentUser.role !== Role.RESIDENT) {
      return res.status(403).json({
        success: false,
        data: null,
        message: 'Chỉ tài khoản Cư dân (RESIDENT) mới có quyền gửi phản ánh, góp ý.',
      });
    }

    const validation = validateFeedbackInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        data: null,
        message: validation.errors.join('; '),
      });
    }

    const effectiveResidentId = currentUser.id;

    let effectiveRoomId: number | null = null;
    if (req.body.roomId === null || req.body.roomId === '') {
      effectiveRoomId = null;
    } else if (req.body.roomId !== undefined) {
      const requestedRoomId = parsePositiveInt(req.body.roomId);
      if (!requestedRoomId) {
        return res.status(400).json({
          success: false,
          data: null,
          message: 'Mã căn hộ (roomId) nếu có phải là số nguyên dương hợp lệ.',
        });
      }

      if (!currentUser.roomId) {
        return res.status(403).json({
          success: false,
          data: null,
          message: 'Tài khoản của bạn chưa được liên kết với căn hộ nào. Bạn chỉ có quyền gửi phản ánh chung cho tòa nhà (bỏ trống roomId).',
        });
      }

      if (requestedRoomId !== currentUser.roomId) {
        return res.status(403).json({
          success: false,
          data: null,
          message: `Bạn chỉ có quyền gửi phản ánh cho căn hộ của mình (Phòng ${currentUser.roomId}) hoặc phản ánh chung cho tòa nhà (roomId = null). Không thể gửi thay cho căn hộ khác.`,
        });
      }
      effectiveRoomId = requestedRoomId;
    } else {
      effectiveRoomId = currentUser.roomId || null;
    }

    const newFeedback = await prisma.feedback.create({
      data: {
        residentId: effectiveResidentId,
        roomId: effectiveRoomId,
        title: req.body.title.trim(),
        content: req.body.content.trim(),
        reply: null,
        isResolved: false,
        repliedAt: null,
      },
      include: {
        room: true,
        resident: { select: { id: true, fullName: true, roomId: true } },
      },
    });

    try {
      const roomLabel = newFeedback.room?.roomNumber ? `Phòng ${newFeedback.room.roomNumber}` : 'Chung';
      emitActivityEvent(
        { staffAll: true },
        {
          id: `feedback-${newFeedback.id}`,
          type: 'FEEDBACK_CREATED',
          title: `Góp ý mới: ${String(newFeedback.title || '').slice(0, 60)}`,
          description: `${roomLabel} · ${newFeedback.resident?.fullName || 'Cư dân'}`,
          createdAt: newFeedback.createdAt ? new Date(newFeedback.createdAt).toISOString() : new Date().toISOString(),
          actorUserId: effectiveResidentId,
          targetPathByRole: {
            ADMIN: '/dashboard',
            BQL: '/feedback',
          },
        }
      );
    } catch {
      // Non-blocking activity emission
    }

    res.status(201).json({
      success: true,
      data: newFeedback,
      message: 'Gửi góp ý, phản ánh thành công.',
    });
  } catch (error: any) {
    console.error('[Feedback Controller Error - POST /]:', sanitizeForLog(String(error?.message || 'Unknown error')));
    res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi gửi phản ánh. Vui lòng thử lại sau.',
    });
  }
}

// =========================================================================
// 5. BAN QUẢN LÝ TRẢ LỜI PHẢN ÁNH
// POST /api/feedback/:id/reply hoặc PUT /api/feedback/:id/reply
// =========================================================================
export async function replyFeedbackHandler(req: Request, res: Response) {
  try {
    const feedbackId = parsePositiveInt(req.params.id);
    if (!feedbackId) {
      return res.status(400).json({
        success: false,
        data: null,
        message: 'Mã phản ánh (id) không hợp lệ.',
      });
    }

    const validation = validateReplyInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        data: null,
        message: validation.errors.join('; '),
      });
    }

    const resolvedValue = req.body.isResolved !== undefined ? Boolean(req.body.isResolved) : true;

    const updatedFeedback = await prisma.$transaction(async (tx) => {
      const existing = await tx.feedback.findUnique({
        where: { id: feedbackId },
      });

      if (!existing) {
        return null;
      }

      return tx.feedback.update({
        where: { id: feedbackId },
        data: {
          reply: String(req.body.reply).trim(),
          repliedById: req.user!.id,
          isResolved: resolvedValue,
          repliedAt: new Date(),
        },
        include: {
          room: true,
          resident: { select: { id: true, fullName: true, roomId: true } },
          repliedBy: { select: { id: true, fullName: true, role: true } },
        },
      });
    });

    if (!updatedFeedback) {
      return res.status(404).json({
        success: false,
        data: null,
        message: 'Không tìm thấy phản ánh cần phản hồi.',
      });
    }

    try {
      const repliedIso = updatedFeedback.repliedAt
        ? new Date(updatedFeedback.repliedAt).toISOString()
        : new Date().toISOString();
      emitActivityEvent(
        { userIds: [updatedFeedback.residentId] },
        {
          id: `feedback-reply-${updatedFeedback.id}-${repliedIso}`,
          type: 'FEEDBACK_REPLIED',
          title: `Phản hồi góp ý: ${String(updatedFeedback.title || '').slice(0, 60)}`,
          description: String(updatedFeedback.reply || '').slice(0, 80),
          detail: String(updatedFeedback.reply || '').trim(),
          createdAt: repliedIso,
          actorUserId: req.user!.id,
          targetPathByRole: {
            RESIDENT: '/resident/feedback',
          },
        }
      );
    } catch {
      // Non-blocking activity emission
    }

    res.json({
      success: true,
      data: updatedFeedback,
      message: 'Gửi phản hồi cho cư dân thành công.',
    });
  } catch (error: any) {
    console.error('[Feedback Controller Error - handleReply]:', sanitizeForLog(String(error?.message || 'Unknown error')));
    res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi gửi phản hồi.',
    });
  }
}

// =========================================================================
// 6. BAN QUẢN LÝ CẬP NHẬT TRẠNG THÁI GIẢI QUYẾT ĐỘC LẬP
// PATCH /api/feedback/:id/status
// =========================================================================
export async function updateFeedbackStatusHandler(req: Request, res: Response) {
  try {
    const feedbackId = parsePositiveInt(req.params.id);
    if (!feedbackId) {
      return res.status(400).json({
        success: false,
        data: null,
        message: 'Mã phản ánh (id) không hợp lệ.',
      });
    }

    const validation = validateStatusInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        data: null,
        message: validation.errors.join('; '),
      });
    }

    const updatedFeedback = await prisma.$transaction(async (tx) => {
      const existing = await tx.feedback.findUnique({
        where: { id: feedbackId },
      });

      if (!existing) {
        return null;
      }

      return tx.feedback.update({
        where: { id: feedbackId },
        data: {
          isResolved: Boolean(req.body.isResolved),
        },
        include: {
          room: true,
          resident: { select: { id: true, fullName: true, roomId: true } },
        },
      });
    });

    if (!updatedFeedback) {
      return res.status(404).json({
        success: false,
        data: null,
        message: 'Không tìm thấy phản ánh cần cập nhật trạng thái.',
      });
    }

    res.json({
      success: true,
      data: updatedFeedback,
      message: `Cập nhật trạng thái phản ánh thành công (${updatedFeedback.isResolved ? 'Đã giải quyết' : 'Chưa giải quyết'}).`,
    });
  } catch (error: any) {
    console.error('[Feedback Controller Error - PATCH /:id/status]:', sanitizeForLog(String(error?.message || 'Unknown error')));
    res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi cập nhật trạng thái phản ánh.',
    });
  }
}
