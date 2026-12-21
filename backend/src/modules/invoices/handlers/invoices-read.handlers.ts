import { Request, Response } from 'express';
import { Prisma, Role, InvoiceStatus } from '@prisma/client';
import prisma from '../../../database/prisma';
import { sanitizeForLog } from '../../../common/middleware/error-handler';
import { generateVietQRDetails, VietQRConfigError } from '../../../common/utils/vietqr';
import { parsePaginationParams, parsePositiveInt } from '../../../common/utils/validation';
import { normalizeMonth } from '../invoices.validator';

// =========================================================================
// 1. LẤY DANH SÁCH HÓA ĐƠN (Có phân trang, bộ lọc và phân quyền xem)
// GET /api/invoices
// =========================================================================
export async function listInvoicesHandler(req: Request, res: Response) {
  try {
    const currentUser = req.user!;

    // 1. Phân quyền vai trò: Chỉ Cư dân và Ban Quản Lý được truy cập danh sách hóa đơn/tài chính (IT Admin tách bạch)
    if (currentUser.role !== Role.RESIDENT && currentUser.role !== Role.BQL) {
      return res.status(403).json({
        success: false,
        data: null,
        message: 'Chỉ Ban Quản Lý hoặc Cư dân (xem hóa đơn căn hộ mình) mới có quyền truy cập hóa đơn/tài chính.',
      });
    }

    const { month, status, roomId, page = '1', limit = '20' } = req.query;

    const pag = parsePaginationParams(page, limit);
    if (!pag.isValid) {
      return res.status(400).json({ success: false, data: null, message: pag.error });
    }
    const { page: pageNum, limit: limitNum, skip } = pag;

    const where: any = {};

    // 2. Kiểm soát phạm vi truy cập dữ liệu (Record-Level Access Control)
    if (currentUser.role === Role.RESIDENT) {
      // Cư dân TUYỆT ĐỐI CHỈ xem hóa đơn thuộc căn hộ của chính mình
      if (!currentUser.roomId) {
        return res.json({
          success: true,
          data: [],
          pagination: {
            page: pageNum,
            limit: limitNum,
            total: 0,
            totalPages: 0,
          },
          message: 'Tài khoản của bạn chưa được liên kết với căn hộ nào.',
        });
      }
      where.roomId = currentUser.roomId;
    } else if (currentUser.role === Role.BQL) {
      // Ban Quản Lý có quyền tra cứu và lọc theo căn hộ
      if (roomId !== undefined && roomId !== '') {
        const parsedRoomFilter = parsePositiveInt(roomId);
        if (!parsedRoomFilter) {
          return res.status(400).json({
            success: false,
            data: null,
            message: 'Tham số roomId không hợp lệ.',
          });
        }
        where.roomId = parsedRoomFilter;
      }
    }

    // 3. Bộ lọc tháng (bắt buộc đúng định dạng YYYY-MM hoặc MM/YYYY)
    if (month) {
      try {
        where.month = normalizeMonth(String(month));
      } catch (err: any) {
        return res.status(400).json({
          success: false,
          data: null,
          message: err.message || 'Định dạng tháng không hợp lệ.',
        });
      }
    }

    // 4. Bộ lọc trạng thái thanh toán
    if (status) {
      const statusStr = String(status).toUpperCase();
      if (Object.values(InvoiceStatus).includes(statusStr as InvoiceStatus)) {
        where.status = statusStr as InvoiceStatus;
      } else {
        return res.status(400).json({
          success: false,
          data: null,
          message: `Trạng thái hóa đơn không hợp lệ. Các giá trị hợp lệ: [${Object.values(InvoiceStatus).join(', ')}].`,
        });
      }
    }

    // 5. Truy vấn phân trang
    const [total, invoices] = await Promise.all([
      prisma.invoice.count({ where }),
      prisma.invoice.findMany({
        where,
        include: {
          room: true,
          payments: { orderBy: [{ paidAt: 'desc' }, { id: 'desc' }] },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limitNum,
      }),
    ]);

    const totalPages = Math.ceil(total / limitNum);

    res.json({
      success: true,
      data: invoices,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages,
      },
      message: 'Danh sách hóa đơn phí dịch vụ tòa nhà.',
    });
  } catch (error: any) {
    console.error('[Invoices Controller Error - GET /]:', sanitizeForLog(String(error?.message || error)));
    res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi lấy danh sách hóa đơn. Vui lòng thử lại sau.',
    });
  }
}

// =========================================================================
// 3. CƯ DÂN XEM HÓA ĐƠN CỦA CĂN HỘ MÌNH
// GET /api/invoices/my-invoice
// =========================================================================
export async function getMyInvoiceHandler(req: Request, res: Response) {
  try {
    const currentUser = req.user!;

    if (currentUser.role !== Role.RESIDENT && currentUser.role !== Role.BQL) {
      return res.status(403).json({
        success: false,
        data: null,
        message: 'Chỉ Cư dân hoặc Ban Quản Lý mới có quyền tra cứu hóa đơn căn hộ.',
      });
    }

    let effectiveRoomId: number;

    // BẢO MẬT CHỐNG IDOR: Cư dân BẮT BUỘC lấy roomId từ token đã xác thực
    if (currentUser.role === Role.RESIDENT) {
      if (!currentUser.roomId) {
        return res.status(400).json({
          success: false,
          data: null,
          message: 'Tài khoản của bạn chưa được liên kết với căn hộ nào để tra cứu hóa đơn.',
        });
      }
      effectiveRoomId = currentUser.roomId;
    } else {
      const parsedRoomId = parsePositiveInt(req.query.roomId);
      if (!parsedRoomId) {
        return res.status(400).json({
          success: false,
          data: null,
          message: 'Vui lòng cung cấp tham số roomId hợp lệ của căn hộ cần tra cứu.',
        });
      }
      effectiveRoomId = parsedRoomId;
    }

    const pag = parsePaginationParams(req.query.page, req.query.limit);
    if (!pag.isValid) {
      return res.status(400).json({
        success: false,
        data: null,
        message: pag.error,
      });
    }

    const where: any = { roomId: effectiveRoomId };

    if (req.query.month) {
      try {
        where.month = normalizeMonth(String(req.query.month));
      } catch (err: any) {
        return res.status(400).json({
          success: false,
          data: null,
          message: err.message || 'Định dạng tháng không hợp lệ.',
        });
      }
    }

    const [total, invoices] = await Promise.all([
      prisma.invoice.count({ where }),
      prisma.invoice.findMany({
        where,
        include: { room: true, payments: { orderBy: [{ paidAt: 'desc' }, { id: 'desc' }] } },
        orderBy: { createdAt: 'desc' },
        skip: pag.skip,
        take: pag.limit,
      }),
    ]);

    res.json({
      success: true,
      data: invoices,
      pagination: {
        page: pag.page,
        limit: pag.limit,
        total,
        totalPages: Math.ceil(total / pag.limit),
      },
      message: 'Chi tiết hóa đơn căn hộ.',
    });
  } catch (error: any) {
    console.error('[Invoices Controller Error - GET /my-invoice]:', sanitizeForLog(String(error?.message || error)));
    res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi tra cứu hóa đơn căn hộ.',
    });
  }
}

// =========================================================================
// 4. SINH MÃ VIETQR CHUYỂN KHOẢN NGÂN HÀNG ĐỘNG (BẢO VỆ CHỐNG IDOR + B01 CONTRACT)
// GET /api/invoices/:id/vietqr
// =========================================================================
export async function getInvoiceVietQrHandler(req: Request, res: Response) {
  try {
    const currentUser = req.user!;

    if (currentUser.role !== Role.RESIDENT && currentUser.role !== Role.BQL) {
      return res.status(403).json({
        success: false,
        data: null,
        message: 'Chỉ Cư dân hoặc Ban Quản Lý mới có quyền tạo mã thanh toán VietQR.',
      });
    }

    const invoiceId = parsePositiveInt(req.params.id);
    if (!invoiceId) {
      return res.status(400).json({
        success: false,
        data: null,
        message: 'Mã hóa đơn (id) không hợp lệ.',
      });
    }

    const invoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: { room: true },
    });

    // BẢO MẬT CHỐNG DÒ QUÉT IDOR (ANTI-ENUMERATION):
    if (!invoice || (currentUser.role === Role.RESIDENT && invoice.roomId !== currentUser.roomId)) {
      return res.status(404).json({
        success: false,
        data: null,
        message: 'Không tìm thấy hóa đơn hoặc bạn không có quyền truy cập hóa đơn này.',
      });
    }

    // Tính toán số tiền còn lại bằng Decimal chính xác
    const totalDec = new Prisma.Decimal(invoice.totalAmount);
    const paidDec = new Prisma.Decimal(invoice.paidAmount);
    const remainingDec = Prisma.Decimal.max(new Prisma.Decimal(0), totalDec.minus(paidDec));

    // Nếu hóa đơn đã được thanh toán 100%
    if (remainingDec.isZero() || invoice.status === InvoiceStatus.PAID) {
      return res.json({
        success: true,
        data: {
          invoiceId: invoice.id,
          roomNumber: invoice.room.roomNumber,
          totalAmount: invoice.totalAmount,
          paidAmount: invoice.paidAmount,
          remainingAmount: new Prisma.Decimal(0),
          isFullyPaid: true,
          bankId: null,
          accountNo: null,
          accountName: null,
          transferContent: null,
          vietQrUrl: null,
        },
        message: 'Hóa đơn này đã được thanh toán đầy đủ 100%. Không cần sinh mã VietQR.',
      });
    }

    // Chuyển đổi an toàn sang VND số nguyên cho cổng VietQR (làm tròn lên để tránh 0 VND hoặc trả thiếu phần lẻ)
    const remainingVnd = remainingDec.ceil().toNumber();

    // Sinh đầy đủ thông tin chuyển khoản ngân hàng & link VietQR động (fail-closed ở Prod nếu thiếu env)
    const qrDetails = generateVietQRDetails({
      amount: remainingVnd,
      description: `HOA DON PHONG ${invoice.room.roomNumber} T${invoice.month}`,
    });

    res.json({
      success: true,
      data: {
        invoiceId: invoice.id,
        roomNumber: invoice.room.roomNumber,
        totalAmount: invoice.totalAmount,
        paidAmount: invoice.paidAmount,
        remainingAmount: remainingDec,
        isFullyPaid: false,
        bankId: qrDetails.bankId,
        accountNo: qrDetails.accountNo,
        accountName: qrDetails.accountName,
        transferContent: qrDetails.transferContent,
        vietQrUrl: qrDetails.vietQrUrl,
      },
      message: 'Sinh mã VietQR thanh toán thành công.',
    });
  } catch (error: any) {
    if (error instanceof VietQRConfigError) {
      const status = error.code === 'VIETQR_INVALID_INPUT' ? 400 : 503;
      return res.status(status).json({
        success: false,
        data: null,
        message: error.message,
      });
    }
    console.error('[Invoices Controller Error - GET /:id/vietqr]:', sanitizeForLog(String(error?.message || error)));
    res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi sinh mã VietQR thanh toán.',
    });
  }
}
