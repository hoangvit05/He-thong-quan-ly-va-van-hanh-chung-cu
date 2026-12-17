// Phụ trách: Hiếu
// Chức năng: Luồng Báo hỏng (/api/tickets), lọc trùng 24h, phân công thợ, đánh giá; re-export technicianTicketsRouter
import { Router, Request, Response } from 'express';
import { TicketStatus, Role } from '@prisma/client';
import prisma from '../../database/prisma';
import { extractUser, requireAuth, requireRoles } from '../../common/middleware/auth';
import { sanitizeForLog } from '../../common/middleware/error-handler';
import { ticketCreateRateLimiter } from '../../common/middleware/rate-limit';
import {
  executeWithIdempotency,
  extractIdempotencyKeyHeader,
  IdempotencyValidationError,
} from '../../common/utils/idempotency';
import {
  isValidMediaUrl,
  parsePaginationParams,
  parsePositiveInt,
} from '../../common/utils/validation';
import {
  isValidTicketStatus,
  validateTicketInput,
  validateRatingInput,
} from './tickets.validator';
import { verifyTicketMediaOwnership } from '../media/media.service';
import {
  listTicketsHandler,
  getTicketDetailHandler,
  updateTicketStatusHandler,
  addTicketMaterialsHandler,
} from './tickets.handlers';
export { technicianTicketsRouter } from './technician-tickets.routes';

const router = Router();

// Bộ nhớ đệm Debounce chống gửi lặp đồng thời (Concurrent Double-Click / Race Condition Prevention)
const recentSubmissions = new Map<string, number>();

export function resetTicketDebounce(): void {
  recentSubmissions.clear();
}

function cleanOldSubmissions(): void {
  const now = Date.now();
  for (const [key, timestamp] of recentSubmissions.entries()) {
    if (now - timestamp > 10000) {
      recentSubmissions.delete(key);
    }
  }
}

// BẮT BUỘC: Toàn bộ các API phân hệ sự cố kỹ thuật đều phải qua xác thực danh tính
router.use(extractUser);
router.use(requireAuth);

// =========================================================================
// 2. CƯ DÂN XEM DANH SÁCH PHIẾU CỦA CHÍNH MÌNH
// GET /api/tickets/my-tickets
// =========================================================================
router.get('/my-tickets', async (req: Request, res: Response) => {
  try {
    const currentUser = req.user!;

    if (currentUser.role === Role.TECHNICIAN) {
      return res.status(403).json({
        success: false,
        data: null,
        message: 'API này chỉ dành cho Cư dân. Thợ kỹ thuật vui lòng truy cập danh sách công việc được phân công (/api/technician/tickets).',
      });
    }

    let targetResidentId: number;

    // BẢO MẬT: Cư dân chỉ được xem phiếu của mình, không được dùng query residentId để xem của người khác
    if (currentUser.role === Role.RESIDENT) {
      targetResidentId = currentUser.id;
    } else {
      // BQL hoặc Admin có thể tra cứu theo residentId nếu truyền
      if (req.query.residentId !== undefined && req.query.residentId !== '') {
        const parsedQueryResident = parsePositiveInt(req.query.residentId);
        if (!parsedQueryResident) {
          return res.status(400).json({ success: false, data: null, message: 'Mã cư dân (residentId) không hợp lệ.' });
        }
        targetResidentId = parsedQueryResident;
      } else {
        targetResidentId = currentUser.id;
      }
    }

    const { status, page = '1', limit = '20' } = req.query;
    const pag = parsePaginationParams(page, limit);
    if (!pag.isValid) {
      return res.status(400).json({ success: false, data: null, message: pag.error });
    }
    const { page: pageNum, limit: limitNum, skip } = pag;

    const where: any = { residentId: targetResidentId };
    if (status && isValidTicketStatus(status)) {
      where.status = status;
    }

    const [total, tickets] = await Promise.all([
      prisma.ticket.count({ where }),
      prisma.ticket.findMany({
        where,
        include: {
          room: true,
          technician: { select: { id: true, fullName: true, phone: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limitNum,
      }),
    ]);

    res.json({
      success: true,
      data: tickets,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum),
      },
      message: 'Danh sách phiếu sự cố của căn hộ',
    });
  } catch (error: any) {
    console.error('[Tickets Controller Error - GET /my-tickets]:', sanitizeForLog(String(error?.message || error)));
    res.status(500).json({ success: false, data: null, message: 'Lỗi máy chủ khi tra cứu phiếu sự cố cá nhân.' });
  }
});

router.get('/', listTicketsHandler);
router.get('/:id', getTicketDetailHandler);

// =========================================================================
// 4. CƯ DÂN TẠO PHIẾU BÁO HỎNG MỚI (Lọc trùng 24h, Idempotency bền vững & Chống giả mạo phòng)
// POST /api/tickets
// =========================================================================
router.post('/', ticketCreateRateLimiter, async (req: Request, res: Response) => {
  let idempotencyKey: string | null = null;
  let debounceKey: string | null = null;
  let registeredDebounce = false;

  try {
    idempotencyKey = extractIdempotencyKeyHeader(req.headers['idempotency-key']);

    const validation = validateTicketInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        data: null,
        message: validation.errors.join('; '),
      });
    }

    const { title, category, description, mediaUrl, roomId } = req.body;
    const currentUser = req.user!;

    if (currentUser.role === Role.TECHNICIAN) {
      return res.status(403).json({
        success: false,
        data: null,
        message: 'Tài khoản Thợ kỹ thuật không có quyền tạo phiếu báo hỏng. Vui lòng sử dụng tài khoản Cư dân hoặc Ban quản lý.',
      });
    }

    let effectiveResidentId: number;
    let effectiveRoomId: number | null = null;
    const actingUserId = currentUser.id; // Người thực hiện request (tách biệt với resident được đại diện)

    if (currentUser.role === Role.RESIDENT) {
      // 1. Cư dân BẮT BUỘC dùng ID của chính mình (chống giả mạo danh tính)
      effectiveResidentId = currentUser.id;

      // 2. BẢO MẬT PHÒNG: Cư dân chỉ có thể báo hỏng cho phòng của chính mình, hoặc khu vực chung (roomId = null)
      if (roomId !== undefined && roomId !== null && roomId !== '') {
        const reqRoomId = parsePositiveInt(roomId);
        if (!reqRoomId) {
          return res.status(400).json({
            success: false,
            data: null,
            message: 'Mã căn hộ không hợp lệ.',
          });
        }
        if (!currentUser.roomId) {
          return res.status(403).json({
            success: false,
            data: null,
            message: 'Bạn chưa được gán căn hộ nên không thể báo sự cố cho căn hộ cụ thể. Vui lòng chỉ báo sự cố cho khu vực chung hoặc liên hệ Ban quản lý.',
          });
        }
        if (reqRoomId !== currentUser.roomId) {
          return res.status(403).json({
            success: false,
            data: null,
            message: `Bạn chỉ có quyền báo sự cố cho căn hộ của mình (Phòng ${currentUser.roomId}) hoặc khu vực chung. Không thể báo thay cho căn hộ khác.`,
          });
        }
        effectiveRoomId = currentUser.roomId;
      } else if (roomId === null || roomId === '') {
        effectiveRoomId = null;
      } else {
        effectiveRoomId = currentUser.roomId || null;
      }
    } else {
      // BQL hoặc Admin tạo phiếu thay cư dân
      const parsedResidentId = parsePositiveInt(req.body.residentId);
      if (!parsedResidentId) {
        return res.status(400).json({
          success: false,
          data: null,
          message: 'Ban quản lý cần cung cấp mã cư dân (residentId) hợp lệ khi lập phiếu báo hỏng hộ.',
        });
      }
      effectiveResidentId = parsedResidentId;

      if (roomId !== undefined && roomId !== null && roomId !== '') {
        const parsedRoom = parsePositiveInt(roomId);
        if (!parsedRoom) {
          return res.status(400).json({
            success: false,
            data: null,
            message: 'Mã căn hộ (roomId) không hợp lệ.',
          });
        }
        effectiveRoomId = parsedRoom;
      } else {
        effectiveRoomId = null;
      }
    }

    const normalizedCategory = category.trim().toLowerCase();

    // Khi không có Idempotency-Key, giữ debounce 5 giây để chống double-click tương thích ngược.
    // Khi có Idempotency-Key, cho phép retry ngay để replay kết quả đã commit an toàn sau mất phản hồi HTTP.
    if (!idempotencyKey) {
      cleanOldSubmissions();
      debounceKey = `${effectiveResidentId}:${effectiveRoomId || 'common'}:${normalizedCategory}`;
      const lastSubmitTime = recentSubmissions.get(debounceKey);
      const now = Date.now();
      if (lastSubmitTime && now - lastSubmitTime < 5000) {
        return res.status(409).json({
          success: false,
          data: null,
          message: 'Yêu cầu báo hỏng cùng hạng mục vừa được gửi cách đây ít giây. Vui lòng không gửi liên tục!',
        });
      }
      recentSubmissions.set(debounceKey, now);
      registeredDebounce = true;
    }

    const idempotentOutcome = await executeWithIdempotency({
      userId: actingUserId,
      endpoint: 'POST /api/tickets',
      idempotencyKey,
      requestPayload: {
        residentId: effectiveResidentId,
        roomId: effectiveRoomId,
        title: title ? String(title).trim() : null,
        category: category.trim(),
        description: description.trim(),
        mediaUrl: mediaUrl || null,
      },
      runInTransaction: async (tx) => {
        // 3. XÁC MINH QUYỀN SỞ HỮU TỆP ĐÍNH KÈM (nằm trong nhánh thực thi chính để replay không bị chặn sai)
        let mediaAssetId: number | undefined;
        if (mediaUrl) {
          const mediaOwnership = await verifyTicketMediaOwnership({
            mediaUrl,
            userId: actingUserId,
            purpose: 'tickets',
          });
          if (!mediaOwnership.isValid) {
            return {
              statusCode: 403,
              persistIdempotency: false,
              body: {
                success: false,
                data: null,
                message: mediaOwnership.error || 'Tệp đính kèm không hợp lệ hoặc không thuộc quyền sở hữu của bạn.',
              },
            };
          }
          mediaAssetId = mediaOwnership.assetId;
        }

        // Acquire Advisory Lock trên PostgreSQL với category chuẩn hóa nhất quán
        try {
          const lockStr = `ticket_dup:${effectiveRoomId || effectiveResidentId}:${normalizedCategory}`;
          let hash = 0;
          for (let i = 0; i < lockStr.length; i++) {
            hash = (hash << 5) - hash + lockStr.charCodeAt(i);
            hash |= 0;
          }
          const lockKey = BigInt(Math.abs(hash));
          await tx.$queryRaw<Array<{ locked: number }>>`
            SELECT 1 AS locked
            FROM (
              SELECT pg_advisory_xact_lock(${lockKey}::bigint)
            ) AS advisory_lock
          `;
        } catch (lockError: any) {
          console.error('[Tickets Controller - Concurrency Advisory Lock Error]:', sanitizeForLog(String(lockError?.message || lockError)));
          throw new Error('LOCK_FAILED: Không thể thiết lập khóa an toàn cho sự cố. Vui lòng thử lại.');
        }

        // Xác minh resident tồn tại và bắt buộc mang vai trò RESIDENT
        const resident = await tx.user.findUnique({ where: { id: effectiveResidentId } });
        if (!resident) {
          throw new Error('NOT_FOUND_RESIDENT: Tài khoản cư dân không tồn tại trên hệ thống.');
        }
        if (resident.role !== Role.RESIDENT) {
          throw new Error(
            `INVALID_RESIDENT_ROLE: Tài khoản được chọn mang vai trò [${resident.role}], không phải RESIDENT.`
          );
        }

        // Xác minh căn hộ tồn tại và khớp với căn hộ của cư dân nếu báo sự cố căn hộ
        if (effectiveRoomId !== null) {
          const room = await tx.room.findUnique({ where: { id: effectiveRoomId } });
          if (!room) {
            throw new Error('NOT_FOUND_ROOM: Căn hộ chỉ định không tồn tại trên hệ thống.');
          }
          if (resident.roomId === null) {
            throw new Error(
              'ROOM_MISMATCH: Cư dân được chọn chưa được gán căn hộ nên chỉ có thể báo sự cố khu vực chung (roomId = null).'
            );
          }
          if (resident.roomId !== effectiveRoomId) {
            throw new Error(
              `ROOM_MISMATCH: Căn hộ chỉ định (#${effectiveRoomId}) không khớp với căn hộ thực tế của cư dân (#${resident.roomId}).`
            );
          }
        }

        // THUẬT TOÁN LỌC PHIẾU TRÙNG LẶP TRONG 24 GIỜ (không phân biệt hoa/thường category):
        const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const duplicateCondition: any = {
          category: { equals: category.trim(), mode: 'insensitive' },
          status: { in: [TicketStatus.PENDING, TicketStatus.ASSIGNED, TicketStatus.IN_PROGRESS] },
          createdAt: { gte: oneDayAgo },
        };

        if (effectiveRoomId) {
          duplicateCondition.roomId = effectiveRoomId;
        } else {
          duplicateCondition.residentId = effectiveResidentId;
          duplicateCondition.roomId = null;
        }

        const existingSimilarTicket = await tx.ticket.findFirst({
          where: duplicateCondition,
          orderBy: { createdAt: 'desc' },
        });

        const isDuplicate = !!existingSimilarTicket;

        const createdTicket = await tx.ticket.create({
          data: {
            title: title ? String(title).trim() : `${category.trim()} - ${effectiveRoomId ? `Phòng ${effectiveRoomId}` : 'Khu vực chung'}`,
            category: category.trim(),
            description: description.trim(),
            mediaUrl: mediaUrl || null,
            roomId: effectiveRoomId,
            residentId: effectiveResidentId,
            isDuplicate,
            status: TicketStatus.PENDING,
          },
          include: {
            room: true,
            resident: { select: { id: true, fullName: true, phone: true } },
          },
        });

        // Liên kết bền vững MediaAsset với Ticket vừa tạo trong cùng transaction (Atomic Conditional Claim)
        if (mediaAssetId) {
          const claimResult = await tx.mediaAsset.updateMany({
            where: {
              id: mediaAssetId,
              uploaderId: actingUserId,
              purpose: 'tickets',
              isConfirmed: true,
              ticketId: null,
            },
            data: { ticketId: createdTicket.id },
          });

          if (claimResult.count === 0) {
            throw new Error('ASSET_CLAIM_FAILED: Tệp đính kèm đã được liên kết với một phiếu sự cố khác hoặc không còn khả dụng.');
          }
        }

        return {
          statusCode: 201,
          body: {
            success: true,
            data: createdTicket,
            message: createdTicket.isDuplicate
              ? 'Phiếu đã được tiếp nhận (Hệ thống ghi nhận có sự cố tương tự cùng căn hộ đang được xử lý trong 24h qua).'
              : 'Gửi phiếu báo hỏng thành công.',
          },
        };
      },
    });

    if (idempotentOutcome.replayed) {
      res.setHeader?.('Idempotency-Replayed', 'true');
    } else if (idempotentOutcome.retryAfterSeconds) {
      res.setHeader?.('Retry-After', String(idempotentOutcome.retryAfterSeconds));
    }
    if (registeredDebounce && idempotentOutcome.statusCode >= 400 && debounceKey) {
      recentSubmissions.delete(debounceKey);
    }

    return res.status(idempotentOutcome.statusCode).json(idempotentOutcome.body);
  } catch (error: any) {
    if (registeredDebounce && debounceKey) {
      recentSubmissions.delete(debounceKey);
    }
    if (error instanceof IdempotencyValidationError) {
      return res.status(error.statusCode).json({ success: false, data: null, message: error.message });
    }
    if (error.message?.startsWith('INVALID_RESIDENT_ROLE:') || error.message?.startsWith('ROOM_MISMATCH:')) {
      return res.status(400).json({ success: false, data: null, message: error.message.split(': ')[1] });
    }
    if (error.message?.startsWith('ASSET_CLAIM_FAILED:')) {
      return res.status(409).json({ success: false, data: null, message: error.message.split(': ')[1] });
    }
    if (error.message?.startsWith('NOT_FOUND_')) {
      return res.status(404).json({ success: false, data: null, message: error.message.split(': ')[1] });
    }
    if (error.message?.startsWith('LOCK_FAILED:')) {
      return res.status(409).json({
        success: false,
        data: null,
        message: 'Hệ thống đang xử lý yêu cầu báo sự cố tương tự. Vui lòng thử lại sau ít giây.',
      });
    }
    console.error('[Tickets Controller Error - POST /]:', sanitizeForLog(String(error?.message || error)));
    res.status(500).json({ success: false, data: null, message: 'Lỗi máy chủ khi gửi phiếu sự cố.' });
  }
});

// =========================================================================
// 5. BAN QUẢN LÝ GÁN VIỆC CHO THỢ KỸ THUẬT (ACID Transaction + FOR UPDATE)
// PUT /api/tickets/:id/assign
// =========================================================================
router.put('/:id/assign', requireRoles(Role.ADMIN, Role.BQL), async (req: Request, res: Response) => {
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

    res.json({
      success: true,
      data: updated,
      message: `Đã phân công thành công cho thợ kỹ thuật: ${updated.technician?.fullName}`,
    });
  } catch (error: any) {
    if (error.message?.startsWith('NOT_FOUND')) {
      return res.status(404).json({ success: false, data: null, message: error.message.split(': ')[1] || error.message });
    }
    if (
      error.message?.startsWith('CLOSED_TICKET:') ||
      error.message?.startsWith('INVALID_ROLE:') ||
      error.message?.startsWith('INVALID_STATUS:')
    ) {
      return res.status(400).json({ success: false, data: null, message: error.message.split(': ')[1] || error.message });
    }
    console.error('[Tickets Controller Error - PUT /:id/assign]:', sanitizeForLog(String(error?.message || error)));
    res.status(500).json({ success: false, data: null, message: 'Lỗi máy chủ khi gán việc cho thợ kỹ thuật.' });
  }
});

router.put('/:id/status', updateTicketStatusHandler);
router.post('/:id/materials', addTicketMaterialsHandler);

// =========================================================================
// 8. CƯ DÂN NGHIỆM THU VÀ CHẤM ĐIỂM (1 - 5 Sao) -> ĐÓNG PHIẾU (CLOSED)
// POST /api/tickets/:id/rate
// =========================================================================
router.post('/:id/rate', async (req: Request, res: Response) => {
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

    res.json({
      success: true,
      data: updated,
      message: 'Nghiệm thu hoàn tất và đã đóng phiếu sự cố. Cảm ơn phản hồi của bạn!',
    });
  } catch (error: any) {
    if (error.message?.startsWith('NOT_FOUND:')) {
      return res.status(404).json({ success: false, data: null, message: error.message.split(': ')[1] });
    }
    if (error.message?.startsWith('FORBIDDEN:')) {
      return res.status(403).json({ success: false, data: null, message: error.message.split(': ')[1] });
    }
    if (error.message?.startsWith('ALREADY_CLOSED:') || error.message?.startsWith('INVALID_STATUS:')) {
      return res.status(400).json({ success: false, data: null, message: error.message.split(': ')[1] });
    }
    console.error('[Tickets Controller Error - POST /:id/rate]:', sanitizeForLog(String(error?.message || error)));
    res.status(500).json({ success: false, data: null, message: 'Lỗi máy chủ khi lưu đánh giá nghiệm thu.' });
  }
});

export default router;
