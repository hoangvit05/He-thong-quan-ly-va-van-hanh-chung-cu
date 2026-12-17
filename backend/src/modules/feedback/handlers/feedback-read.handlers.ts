import { Request, Response } from 'express';
import { Role } from '@prisma/client';
import prisma from '../../../database/prisma';
import { sanitizeForLog } from '../../../common/middleware/error-handler';
import { parsePaginationParams, parsePositiveInt } from '../../../common/utils/validation';

// =========================================================================
// 2. CƯ DÂN TRA CỨU DANH SÁCH GÓP Ý CỦA CHÍNH MÌNH
// GET /api/feedback/my-feedback
// =========================================================================
export async function listMyFeedbackHandler(req: Request, res: Response) {
  try {
    const currentUser = req.user!;

    if (currentUser.role !== Role.RESIDENT) {
      return res.status(403).json({
        success: false,
        data: null,
        message: 'Endpoint này chỉ dành riêng cho Cư dân tra cứu danh sách góp ý của chính mình.',
      });
    }

    const { isResolved, page = '1', limit = '20' } = req.query;
    const pag = parsePaginationParams(page, limit);
    if (!pag.isValid) {
      return res.status(400).json({ success: false, data: null, message: pag.error });
    }
    const { page: pageNum, limit: limitNum, skip } = pag;

    const where: any = { residentId: currentUser.id };
    if (isResolved !== undefined) {
      if (isResolved === 'true') where.isResolved = true;
      if (isResolved === 'false') where.isResolved = false;
    }

    const [total, feedbacks] = await Promise.all([
      prisma.feedback.count({ where }),
      prisma.feedback.findMany({
        where,
        include: {
          room: true,
          resident: { select: { id: true, fullName: true, roomId: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limitNum,
      }),
    ]);

    const totalPages = Math.ceil(total / limitNum);

    res.json({
      success: true,
      data: feedbacks,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages,
      },
      message: 'Lấy danh sách phản ánh cá nhân thành công.',
    });
  } catch (error: any) {
    console.error('[Feedback Controller Error - GET /my-feedback]:', sanitizeForLog(String(error?.message || 'Unknown error')));
    res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi lấy danh sách phản ánh cá nhân.',
    });
  }
}

// =========================================================================
// 3. LẤY DANH SÁCH GÓP Ý CÓ PHÂN TRANG VÀ BỘ LỌC
// GET /api/feedback
// =========================================================================
export async function listFeedbackHandler(req: Request, res: Response) {
  try {
    const currentUser = req.user!;

    if (
      currentUser.role !== Role.RESIDENT &&
      currentUser.role !== Role.BQL &&
      currentUser.role !== Role.ADMIN
    ) {
      return res.status(403).json({
        success: false,
        data: null,
        message: 'Tài khoản Thợ kỹ thuật không có quyền truy cập hòm thư góp ý/phản ánh.',
      });
    }

    const {
      roomId,
      residentId,
      isResolved,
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

    const parsedRoomFilter = parsePositiveInt(roomId);
    const parsedResidentFilter = parsePositiveInt(residentId);

    if (currentUser.role === Role.RESIDENT) {
      where.residentId = currentUser.id;
      if (parsedRoomFilter !== null) {
        if (currentUser.roomId && parsedRoomFilter === currentUser.roomId) {
          where.roomId = parsedRoomFilter;
        }
      }
    } else if (currentUser.role === Role.ADMIN || currentUser.role === Role.BQL) {
      if (parsedResidentFilter !== null) {
        where.residentId = parsedResidentFilter;
      }
      if (parsedRoomFilter !== null) {
        where.roomId = parsedRoomFilter;
      }
    }

    if (isResolved !== undefined) {
      if (isResolved === 'true') where.isResolved = true;
      if (isResolved === 'false') where.isResolved = false;
    }

    if (search && typeof search === 'string' && search.trim().length > 0) {
      const trimmedSearch = search.trim().slice(0, 100);
      where.AND = where.AND || [];
      where.AND.push({
        OR: [
          { title: { contains: trimmedSearch, mode: 'insensitive' } },
          { content: { contains: trimmedSearch, mode: 'insensitive' } },
        ],
      });
    }

    const [total, feedbacks] = await Promise.all([
      prisma.feedback.count({ where }),
      prisma.feedback.findMany({
        where,
        include: {
          room: true,
          resident: { select: { id: true, fullName: true, roomId: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limitNum,
      }),
    ]);

    const totalPages = Math.ceil(total / limitNum);

    res.json({
      success: true,
      data: feedbacks,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages,
      },
      message: 'Lấy danh sách góp ý/phản ánh thành công.',
    });
  } catch (error: any) {
    console.error('[Feedback Controller Error - GET /]:', sanitizeForLog(String(error?.message || 'Unknown error')));
    res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi lấy danh sách phản ánh.',
    });
  }
}

// =========================================================================
// 4. XEM CHI TIẾT MỘT PHẢN ÁNH
// GET /api/feedback/:id
// =========================================================================
export async function getFeedbackDetailHandler(req: Request, res: Response) {
  try {
    const currentUser = req.user!;

    if (
      currentUser.role !== Role.RESIDENT &&
      currentUser.role !== Role.BQL &&
      currentUser.role !== Role.ADMIN
    ) {
      return res.status(403).json({
        success: false,
        data: null,
        message: 'Tài khoản Thợ kỹ thuật không có quyền truy cập hòm thư góp ý/phản ánh.',
      });
    }

    const feedbackId = parsePositiveInt(req.params.id);
    if (!feedbackId) {
      return res.status(400).json({
        success: false,
        data: null,
        message: 'Mã phản ánh (id) không hợp lệ.',
      });
    }

    const feedback = await prisma.feedback.findUnique({
      where: { id: feedbackId },
      include: {
        room: true,
        resident: { select: { id: true, fullName: true, roomId: true } },
      },
    });

    if (!feedback || (currentUser.role === Role.RESIDENT && feedback.residentId !== currentUser.id)) {
      return res.status(404).json({
        success: false,
        data: null,
        message: 'Không tìm thấy phản ánh hoặc bạn không có quyền truy cập phản ánh này.',
      });
    }

    res.json({
      success: true,
      data: feedback,
      message: 'Chi tiết phản ánh của cư dân.',
    });
  } catch (error: any) {
    console.error('[Feedback Controller Error - GET /:id]:', sanitizeForLog(String(error?.message || 'Unknown error')));
    res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi lấy chi tiết phản ánh.',
    });
  }
}
