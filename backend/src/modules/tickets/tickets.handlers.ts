// =========================================================================
// SHARED TICKET ROUTE HANDLERS (Dùng chung cho /api/tickets & /api/technician/tickets)
// =========================================================================
import { Request, Response } from 'express';
import { TicketStatus, Role } from '@prisma/client';
import prisma from '../../database/prisma';
import { sanitizeForLog } from '../../common/middleware/error-handler';
import {
  isValidMediaUrl,
  parsePaginationParams,
  parsePositiveInt,
  sanitizeMaterials,
} from '../../common/utils/validation';
import {
  TICKET_MEDIA_ASSETS_INCLUDE,
  attachTicketMediaUrls,
  isValidTicketStatus,
  canTransitionTicketStatus,
  expandTicketCategoryFilterTerms,
} from './tickets.validator';
import { verifyTicketMediaOwnership } from '../media/media.service';
import { emitActivityEvent } from '../notifications/notifications.socket';

const TICKET_STATUS_VI: Record<string, string> = {
  PENDING: 'Chờ tiếp nhận',
  ASSIGNED: 'Đã phân công',
  IN_PROGRESS: 'Đang sửa chữa',
  COMPLETED: 'Chờ nghiệm thu',
  CLOSED: 'Đã đóng',
};

// =========================================================================
// 1. LẤY DANH SÁCH PHIẾU BÁO HỎNG (Có phân trang, bộ lọc và phân quyền xem)
// GET /api/tickets hoặc GET /api/technician/tickets
// =========================================================================
export async function listTicketsHandler(req: Request, res: Response) {
  try {
    const {
      status,
      category,
      roomId,
      residentId,
      technicianId,
      isDuplicate,
      search,
      page = '1',
      limit = '20',
    } = req.query;

    const pag = parsePaginationParams(page, limit);
    if (!pag.isValid) {
      return res.status(400).json({ success: false, data: null, message: pag.error });
    }
    const { page: pageNum, limit: limitNum, skip } = pag;

    const where: any = {};
    const currentUser = req.user!; // Đã được bảo vệ bởi requireAuth
    const isTechnicianRoute = req.baseUrl.includes('technician');

    // 1. Phân quyền xem dữ liệu nghiêm ngặt theo vai trò (Record-Level Access Control)
    if (currentUser.role === Role.RESIDENT) {
      // Chặn cư dân truy cập trái phép route alias của Thợ kỹ thuật
      if (isTechnicianRoute) {
        return res.status(403).json({
          success: false,
          data: null,
          message: 'Cư dân không có quyền truy cập danh sách công việc của Thợ kỹ thuật.',
        });
      }
      // Cư dân TUYỆT ĐỐI CHỈ xem phiếu do chính mình tạo (ngăn chặn rò rỉ dữ liệu sự cố phòng khác, bất kể query params)
      where.residentId = currentUser.id;
    } else if (currentUser.role === Role.TECHNICIAN) {
      // Thợ kỹ thuật chỉ xem các phiếu được phân công cho chính mình (không thể tự nâng quyền qua query technicianId)
      where.technicianId = currentUser.id;
    } else if (currentUser.role === Role.ADMIN || currentUser.role === Role.BQL) {
      // BQL & Admin có quyền lọc theo cư dân hoặc thợ cụ thể (kể cả trên /api/tickets và route alias /api/technician/tickets)
      const parsedResidentId = parsePositiveInt(residentId);
      if (parsedResidentId) {
        where.residentId = parsedResidentId;
      }
      const parsedTechnicianId = parsePositiveInt(technicianId);
      if (parsedTechnicianId) {
        where.technicianId = parsedTechnicianId;
      }
    }

    // 2. Áp dụng các bộ lọc truy vấn an toàn
    if (status && isValidTicketStatus(status)) {
      where.status = status;
    }
    const andConditions: any[] = [];
    if (category) {
      const categoryTerms = expandTicketCategoryFilterTerms(String(category));
      if (categoryTerms.length === 1) {
        where.category = { contains: categoryTerms[0], mode: 'insensitive' };
      } else if (categoryTerms.length > 1) {
        andConditions.push({
          OR: categoryTerms.map((term) => ({
            category: { contains: term, mode: 'insensitive' },
          })),
        });
      }
    }
    const parsedRoomId = parsePositiveInt(roomId);
    if (parsedRoomId) {
      where.roomId = parsedRoomId;
    }
    if (isDuplicate !== undefined && isDuplicate !== '') {
      const normalizedDup = String(isDuplicate).trim().toLowerCase();
      if (normalizedDup === 'true') {
        where.isDuplicate = true;
      } else if (normalizedDup === 'false') {
        where.isDuplicate = false;
      } else {
        return res.status(400).json({
          success: false,
          data: null,
          message: 'Tham số isDuplicate chỉ chấp nhận giá trị true hoặc false.',
        });
      }
    }
    if (search && typeof search === 'string' && search.trim().length > 0) {
      const trimmedSearch = search.trim().slice(0, 100);
      const searchOr = [
        { title: { contains: trimmedSearch, mode: 'insensitive' } },
        { description: { contains: trimmedSearch, mode: 'insensitive' } },
        { room: { roomNumber: { contains: trimmedSearch, mode: 'insensitive' } } },
      ];
      if (andConditions.length > 0) {
        andConditions.push({ OR: searchOr });
      } else {
        where.OR = searchOr;
      }
    }
    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    const [total, tickets] = await Promise.all([
      prisma.ticket.count({ where }),
      prisma.ticket.findMany({
        where,
        include: {
          room: true,
          resident: { select: { id: true, fullName: true, phone: true, email: true } },
          technician: { select: { id: true, fullName: true, phone: true } },
          mediaAssets: TICKET_MEDIA_ASSETS_INCLUDE,
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limitNum,
      }),
    ]);

    const totalPages = Math.ceil(total / limitNum);

    res.json({
      success: true,
      data: tickets.map((t) => attachTicketMediaUrls(t)),
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages,
      },
      message: 'Lấy danh sách phiếu sự cố thành công',
    });
  } catch (error: any) {
    console.error('[Tickets Controller Error - GET /]:', sanitizeForLog(String(error?.message || error)));
    res.status(500).json({ success: false, data: null, message: 'Lỗi máy chủ khi lấy danh sách phiếu sự cố.' });
  }
}


// =========================================================================
// 3. XEM CHI TIẾT VÀ TIẾN ĐỘ XỬ LÝ CỦA MỘT PHIẾU
// GET /api/tickets/:id
// =========================================================================
export async function getTicketDetailHandler(req: Request, res: Response) {
  try {
    const ticketId = parsePositiveInt(req.params.id);
    if (!ticketId) {
      return res.status(400).json({ success: false, data: null, message: 'ID phiếu không hợp lệ.' });
    }

    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      include: {
        room: true,
        resident: { select: { id: true, fullName: true, phone: true, email: true, roomId: true } },
        technician: { select: { id: true, fullName: true, phone: true } },
        mediaAssets: TICKET_MEDIA_ASSETS_INCLUDE,
      },
    });

    if (!ticket) {
      return res.status(404).json({ success: false, data: null, message: 'Không tìm thấy phiếu sự cố.' });
    }

    // KIỂM TRA PHÂN QUYỀN TRUY CẬP TỪNG BẢN GHI (Record-Level Access Control):
    const currentUser = req.user!;
    let responseTicket: any = ticket;
    if (currentUser.role === Role.RESIDENT) {
      // Cư dân chỉ được xem nếu chính mình tạo HOẶC là đồng cư dân hiện đang cùng căn hộ với người tạo
      const isOwner = ticket.residentId === currentUser.id;
      const isActiveCoResident = !!(
        ticket.roomId &&
        currentUser.roomId &&
        ticket.roomId === currentUser.roomId &&
        ticket.resident?.roomId === ticket.roomId
      );
      if (!isOwner && !isActiveCoResident) {
        return res.status(403).json({
          success: false,
          data: null,
          message: 'Bạn không có quyền xem thông tin phiếu sự cố của căn hộ khác.',
        });
      }
      if (!isOwner && ticket.resident) {
        responseTicket = {
          ...ticket,
          resident: { id: ticket.resident.id, fullName: ticket.resident.fullName },
        };
      } else if (ticket.resident) {
        const { roomId: _omitRoomId, ...safeResident } = ticket.resident;
        responseTicket = { ...ticket, resident: safeResident };
      }
    } else if (currentUser.role === Role.TECHNICIAN) {
      // Thợ kỹ thuật CHỈ có quyền xem chi tiết phiếu được phân công trực tiếp cho mình
      if (ticket.technicianId !== currentUser.id) {
        return res.status(403).json({
          success: false,
          data: null,
          message: 'Thợ kỹ thuật chỉ có quyền xem chi tiết các phiếu sự cố được phân công trực tiếp cho mình.',
        });
      }
      if (ticket.resident) {
        const { roomId: _omitRoomId, ...safeResident } = ticket.resident;
        responseTicket = { ...ticket, resident: safeResident };
      }
    } else if (ticket.resident) {
      const { roomId: _omitRoomId, ...safeResident } = ticket.resident;
      responseTicket = { ...ticket, resident: safeResident };
    }

    res.json({
      success: true,
      data: attachTicketMediaUrls(responseTicket),
      message: 'Chi tiết phiếu sự cố và tiến độ xử lý',
    });
  } catch (error: any) {
    console.error('[Tickets Controller Error - GET /:id]:', sanitizeForLog(String(error?.message || error)));
    res.status(500).json({ success: false, data: null, message: 'Lỗi máy chủ khi lấy chi tiết phiếu sự cố.' });
  }
}


// =========================================================================
// 6. CẬP NHẬT TRẠNG THÁI TIẾN ĐỘ XỬ LÝ (Kiểm soát nghiêm ngặt Record-Level Access + State Machine)
// PUT /api/tickets/:id/status hoặc PUT /api/technician/tickets/:id/status
// =========================================================================
export async function updateTicketStatusHandler(req: Request, res: Response) {
  try {
    const ticketId = parsePositiveInt(req.params.id);
    const { status, completedMediaUrl } = req.body;

    if (!ticketId) {
      return res.status(400).json({ success: false, data: null, message: 'ID phiếu không hợp lệ.' });
    }

    if (!status || !isValidTicketStatus(status)) {
      return res.status(400).json({
        success: false,
        data: null,
        message: `Trạng thái mới không hợp lệ. Danh sách hợp lệ: [${Object.values(TicketStatus).join(', ')}]`,
      });
    }

    // Chặn ảnh Base64 nếu có gửi ảnh nghiệm thu
    if (completedMediaUrl && !isValidMediaUrl(completedMediaUrl)) {
      return res.status(400).json({
        success: false,
        data: null,
        message: 'Ảnh nghiệm thu không hợp lệ hoặc chứa mã Base64! Vui lòng tải ảnh lên Cloud trước.',
      });
    }

    const currentUser = req.user!;

    const updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Ticket" WHERE "id" = ${ticketId} FOR UPDATE`;

      const ticket = await tx.ticket.findUnique({ where: { id: ticketId } });
      if (!ticket) {
        throw new Error('NOT_FOUND: Không tìm thấy phiếu sự cố.');
      }

      const isAssignedTech = ticket.technicianId === currentUser.id;
      const isCreator = ticket.residentId === currentUser.id;

      // 1. KIỂM TRA PHÂN QUYỀN & STATE MACHINE TRƯỚC MỌI THAO TÁC KHÁC (P0 F-01)
      const transitionCheck = canTransitionTicketStatus(
        ticket.status,
        status as TicketStatus,
        currentUser.role,
        isAssignedTech,
        isCreator,
        {
          hasTechnician: ticket.technicianId !== null,
          hasCompletedMediaUrl: Boolean(completedMediaUrl),
        }
      );

      if (!transitionCheck.allowed) {
        if (transitionCheck.errorType === 'FORBIDDEN') {
          throw new Error(`FORBIDDEN: ${transitionCheck.reason || 'Bạn không có quyền thao tác trên phiếu sự cố này.'}`);
        }
        throw new Error(`INVALID_TRANSITION: ${transitionCheck.reason || 'Bước chuyển trạng thái không hợp lệ.'}`);
      }

      // 2. Xác minh quyền sở hữu ảnh nghiệm thu sau khi đã qua kiểm tra quyền bản ghi
      let completedMediaAssetId: number | undefined;
      if (completedMediaUrl) {
        const mediaOwnership = await verifyTicketMediaOwnership({
          mediaUrl: completedMediaUrl,
          userId: currentUser.id,
          purpose: 'materials',
          ticketId,
        });
        if (!mediaOwnership.isValid) {
          throw new Error(
            `FORBIDDEN: ${mediaOwnership.error || 'Ảnh nghiệm thu không hợp lệ hoặc không thuộc quyền sở hữu của bạn.'}`
          );
        }
        completedMediaAssetId = mediaOwnership.assetId;
      }

      const updateData: any = { status: status as TicketStatus };

      // Thu hồi phân công về PENDING -> xóa sạch technicianId cũ để không còn quyền truy cập dư thừa
      if (ticket.status === TicketStatus.ASSIGNED && status === TicketStatus.PENDING) {
        updateData.technicianId = null;
      }

      // Mở lại phiếu đã CLOSED -> xóa đánh giá nghiệm thu cũ để bảo toàn bất biến dữ liệu
      if (ticket.status === TicketStatus.CLOSED && status === TicketStatus.IN_PROGRESS) {
        updateData.rating = null;
        updateData.ratingComment = null;
      }

      if (completedMediaUrl) {
        updateData.completedMediaUrl = completedMediaUrl;
      }

      const updatedTicket = await tx.ticket.update({
        where: { id: ticketId },
        data: updateData,
        include: {
          room: true,
          resident: { select: { id: true, fullName: true, phone: true } },
          technician: { select: { id: true, fullName: true, phone: true } },
        },
      });

      // Liên kết bền vững MediaAsset nghiệm thu với Ticket trong cùng transaction
      if (completedMediaAssetId) {
        const claimResult = await tx.mediaAsset.updateMany({
          where: {
            id: completedMediaAssetId,
            uploaderId: currentUser.id,
            purpose: 'materials',
            isConfirmed: true,
            OR: [
              { ticketId: null },
              { ticketId: ticketId },
            ],
          },
          data: { ticketId },
        });

        if (claimResult.count === 0) {
          throw new Error('ASSET_CLAIM_FAILED: Ảnh nghiệm thu đã được sử dụng cho phiếu sự cố khác hoặc không còn khả dụng.');
        }
      }

      return updatedTicket;
    });

    try {
      const roomLabel = updated.room?.roomNumber ? `Phòng ${updated.room.roomNumber}` : 'Khu vực chung';
      const updatedIso = updated.updatedAt ? new Date(updated.updatedAt).toISOString() : new Date().toISOString();
      const statusLabel = TICKET_STATUS_VI[status] || status;
      emitActivityEvent(
        {
          staffAll: true,
          userIds: [updated.residentId, ...(updated.technicianId ? [updated.technicianId] : [])],
        },
        {
          id: `ticket-${updated.id}-${updatedIso}`,
          type: 'TICKET_UPDATED',
          title: `Cập nhật phiếu #${updated.id}: ${String(updated.title || updated.category || '').slice(0, 55)}`,
          description: `${roomLabel} · ${statusLabel}`,
          detail: `${roomLabel} · Trạng thái: ${statusLabel}`,
          createdAt: updatedIso,
          actorUserId: currentUser.id,
          targetPathByRole: {
            ADMIN: '/dashboard',
            BQL: '/tickets/dispatch',
            TECHNICIAN: '/technician/tasks',
            RESIDENT: '/resident/tickets',
          },
        }
      );
    } catch {
      // Non-blocking activity emission
    }

    res.json({ success: true, data: updated, message: `Cập nhật trạng thái thành công: ${status}` });
  } catch (error: any) {
    if (error.message?.startsWith('FORBIDDEN:')) {
      return res.status(403).json({ success: false, data: null, message: error.message.replace(/^[A-Z0-9_]+:\s*/, '') });
    }
    if (error.message?.startsWith('ASSET_CLAIM_FAILED:')) {
      return res.status(409).json({ success: false, data: null, message: error.message.replace(/^[A-Z0-9_]+:\s*/, '') });
    }
    if (error.message?.startsWith('NOT_FOUND:')) {
      return res.status(404).json({ success: false, data: null, message: error.message.replace(/^[A-Z0-9_]+:\s*/, '') });
    }
    if (error.message?.startsWith('INVALID_TRANSITION:')) {
      return res.status(400).json({ success: false, data: null, message: error.message.replace(/^[A-Z0-9_]+:\s*/, '') });
    }
    console.error('[Tickets Controller Error - PUT /:id/status]:', sanitizeForLog(String(error?.message || error)));
    res.status(500).json({ success: false, data: null, message: 'Lỗi máy chủ khi cập nhật trạng thái phiếu.' });
  }
}


// =========================================================================
// 7. THỢ KỸ THUẬT KÊ KHAI VẬT TƯ THAY THẾ (Chặn Base64, Khóa khi đã CLOSED)
// POST /api/tickets/:id/materials hoặc POST /api/technician/tickets/:id/materials
// =========================================================================
export async function addTicketMaterialsHandler(req: Request, res: Response) {
  try {
    const ticketId = parsePositiveInt(req.params.id);
    const { materials } = req.body;

    if (!ticketId) {
      return res.status(400).json({ success: false, data: null, message: 'ID phiếu không hợp lệ.' });
    }

    if (materials === undefined || materials === null || (typeof materials === 'string' && !materials.trim())) {
      return res.status(400).json({ success: false, data: null, message: 'Vui lòng nhập nội dung vật tư thay thế (materials).' });
    }

    const validation = sanitizeMaterials(materials);
    if (!validation.isValid) {
      return res.status(400).json({ success: false, data: null, message: validation.error });
    }

    const currentUser = req.user!;

    const updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Ticket" WHERE "id" = ${ticketId} FOR UPDATE`;

      const ticket = await tx.ticket.findUnique({ where: { id: ticketId } });
      if (!ticket) {
        throw new Error('NOT_FOUND: Không tìm thấy phiếu sự cố.');
      }

      // 1. Phân quyền: Chỉ thợ được chỉ định hoặc Ban quản lý mới được kê khai vật tư
      if (currentUser.role === Role.TECHNICIAN && ticket.technicianId !== currentUser.id) {
        throw new Error('FORBIDDEN: Bạn không được chỉ định phụ trách phiếu này nên không thể kê khai vật tư.');
      }
      if (currentUser.role === Role.RESIDENT) {
        throw new Error('FORBIDDEN: Cư dân không có quyền kê khai vật tư kỹ thuật.');
      }

      // 2. Trạng thái: Chỉ được kê khai khi đang sửa hoặc mới xong chưa đóng
      if (ticket.status === TicketStatus.CLOSED) {
        throw new Error('LOCKED: Phiếu đã nghiệm thu đóng hoàn tất (CLOSED). Danh mục vật tư đã bị khóa và không thể chỉnh sửa.');
      }
      if (ticket.status !== TicketStatus.IN_PROGRESS && ticket.status !== TicketStatus.COMPLETED) {
        throw new Error(`INVALID_STATUS: Chỉ có thể kê khai vật tư khi phiếu đang ở trạng thái [IN_PROGRESS] hoặc [COMPLETED] (Hiện tại: ${ticket.status}).`);
      }

      return tx.ticket.update({
        where: { id: ticketId },
        data: { materials: validation.sanitized },
      });
    });

    res.json({ success: true, data: updated, message: 'Kê khai vật tư thay thế thành công' });
  } catch (error: any) {
    if (error.message?.startsWith('NOT_FOUND:')) {
      return res.status(404).json({ success: false, data: null, message: error.message.replace(/^[A-Z0-9_]+:\s*/, '') });
    }
    if (error.message?.startsWith('FORBIDDEN:')) {
      return res.status(403).json({ success: false, data: null, message: error.message.replace(/^[A-Z0-9_]+:\s*/, '') });
    }
    if (error.message?.startsWith('LOCKED:') || error.message?.startsWith('INVALID_STATUS:')) {
      return res.status(400).json({ success: false, data: null, message: error.message.replace(/^[A-Z0-9_]+:\s*/, '') });
    }
    console.error('[Tickets Controller Error - POST /:id/materials]:', sanitizeForLog(String(error?.message || error)));
    res.status(500).json({ success: false, data: null, message: 'Lỗi máy chủ khi kê khai vật tư thay thế.' });
  }
}
