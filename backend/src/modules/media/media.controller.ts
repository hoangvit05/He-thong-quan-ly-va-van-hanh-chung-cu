// =========================================================================
// CONTROLLER TẢI LÊN ĐA PHƯƠNG TIỆN (MEDIA UPLOAD CONTROLLER)
// Phụ trách: Việt Hoàng — Backend Lead
// =========================================================================
import { Router, Request, Response } from 'express';
import { Role } from '@prisma/client';
import prisma from '../../database/prisma';
import { extractUser, requireAuth } from '../../common/middleware/auth';
import { sanitizeForLog } from '../../common/middleware/error-handler';
import { mediaSignatureRateLimiter } from '../../common/middleware/rate-limit';
import { validateSignatureRequest, validateConfirmRequest } from './media.validator';
import { createUploadSignature, confirmUploadedAsset, generateSignedAccessUrl } from './media.service';

const router = Router();

// Bắt buộc trích xuất/đồng bộ danh tính từ CSDL và xác thực cho toàn bộ endpoint media
router.use(extractUser);
router.use(requireAuth);

/**
 * 1. CẤP CHỮ KÝ TẢI LÊN CLOUDINARY TRỰC TIẾP (DIRECT SIGNED UPLOAD)
 * POST /api/media/signature
 */
router.post('/signature', mediaSignatureRateLimiter, async (req: Request, res: Response) => {
  try {
    const validation = validateSignatureRequest(req.body);
    if (!validation.isValid || !validation.data) {
      return res.status(400).json({
        success: false,
        data: null,
        message: validation.error || 'Dữ liệu yêu cầu cấp chữ ký không hợp lệ.',
      });
    }

    const currentUser = req.user!;
    const signatureData = await createUploadSignature(currentUser, validation.data);

    res.json({
      success: true,
      data: signatureData,
      message: 'Cấp chữ ký tải lên Cloudinary thành công.',
    });
  } catch (error: any) {
    const errorMsg = error?.message || 'Lỗi xử lý cấp chữ ký tải lên';

    if (errorMsg.startsWith('CLOUDINARY_NOT_CONFIGURED')) {
      return res.status(503).json({
        success: false,
        data: null,
        message: 'Dịch vụ lưu trữ tệp Cloudinary chưa được cấu hình trên máy chủ.',
      });
    }

    if (errorMsg.startsWith('MEDIA_PERMISSION_DB_ERROR')) {
      return res.status(503).json({
        success: false,
        data: null,
        message: 'Không thể xác minh quyền truy cập phiếu sự cố với cơ sở dữ liệu.',
      });
    }

    if (errorMsg.startsWith('FORBIDDEN_')) {
      return res.status(403).json({
        success: false,
        data: null,
        message: errorMsg.replace(/^[A-Z0-9_]+:\s*/, ''),
      });
    }

    if (errorMsg.startsWith('NOT_FOUND_')) {
      return res.status(404).json({
        success: false,
        data: null,
        message: errorMsg.replace(/^[A-Z0-9_]+:\s*/, ''),
      });
    }

    if (
      errorMsg.startsWith('INVALID_') ||
      errorMsg.startsWith('MISSING_')
    ) {
      return res.status(400).json({
        success: false,
        data: null,
        message: errorMsg.replace(/^[A-Z0-9_]+:\s*/, ''),
      });
    }

    console.error('[Media Controller - Signature Error]:', sanitizeForLog(String(errorMsg)));
    res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi nội bộ khi khởi tạo phiên tải lên tệp.',
    });
  }
});

/**
 * 2. XÁC NHẬN TÀI SẢN ĐÃ TẢI LÊN (CONFIRM UPLOADED ASSET)
 * POST /api/media/confirm
 */
router.post('/confirm', async (req: Request, res: Response) => {
  try {
    const validation = validateConfirmRequest(req.body);
    if (!validation.isValid || !validation.data) {
      return res.status(400).json({
        success: false,
        data: null,
        message: validation.error || 'Dữ liệu yêu cầu xác nhận không hợp lệ.',
      });
    }

    const currentUser = req.user!;
    const confirmedData = await confirmUploadedAsset(currentUser, validation.data);

    res.json({
      success: true,
      data: confirmedData,
      message: 'Xác nhận tệp tải lên thành công.',
    });
  } catch (error: any) {
    const errorMsg = error?.message || 'Lỗi xử lý xác nhận tải lên';

    if (errorMsg.startsWith('FORBIDDEN_')) {
      return res.status(403).json({
        success: false,
        data: null,
        message: errorMsg.replace(/^[A-Z0-9_]+:\s*/, ''),
      });
    }

    if (errorMsg.startsWith('ASSET_NOT_FOUND') || errorMsg.startsWith('NOT_FOUND_')) {
      return res.status(404).json({
        success: false,
        data: null,
        message: errorMsg.replace(/^[A-Z0-9_]+:\s*/, ''),
      });
    }

    if (
      errorMsg.startsWith('FILE_TOO_LARGE') ||
      errorMsg.startsWith('INVALID_FORMAT') ||
      errorMsg.startsWith('MISMATCHED_') ||
      errorMsg.startsWith('INVALID_INTENT_') ||
      errorMsg.startsWith('EXPIRED_INTENT_') ||
      errorMsg.startsWith('MALFORMED_INTENT_') ||
      errorMsg.startsWith('INVALID_TICKET_STATUS') ||
      errorMsg.startsWith('MISSING_TICKET_ID')
    ) {
      return res.status(400).json({
        success: false,
        data: null,
        message: errorMsg.replace(/^[A-Z0-9_]+:\s*/, ''),
      });
    }

    if (errorMsg.startsWith('CLOUDINARY_NOT_CONFIGURED')) {
      return res.status(503).json({
        success: false,
        data: null,
        message: 'Dịch vụ lưu trữ tệp Cloudinary chưa được cấu hình trên máy chủ.',
      });
    }

    if (errorMsg.startsWith('MEDIA_PERMISSION_DB_ERROR')) {
      return res.status(503).json({
        success: false,
        data: null,
        message: 'Không thể xác minh quyền truy cập phiếu sự cố với cơ sở dữ liệu.',
      });
    }

    if (errorMsg.startsWith('MEDIA_PERSISTENCE_FAILED')) {
      return res.status(503).json({
        success: false,
        data: null,
        message: 'Không thể lưu thông tin tài sản vào cơ sở dữ liệu.',
      });
    }

    if (errorMsg.startsWith('CLOUDINARY_API_ERROR')) {
      return res.status(502).json({
        success: false,
        data: null,
        message: errorMsg.replace(/^[A-Z0-9_]+:\s*/, ''),
      });
    }

    console.error('[Media Controller - Confirm Error]:', sanitizeForLog(String(errorMsg)));
    res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi nội bộ khi xác nhận tệp đã tải lên.',
    });
  }
});

/**
 * 3. LẤY ĐƯỜNG DẪN TRUY CẬP CÓ CHỮ KÝ CÓ THỜI HẠN (SIGNED EXPIRING ACCESS URL)
 * GET /api/media/access/:publicId
 * Áp dụng Record-Level Access Control dựa tuyệt đối trên bản ghi MediaAsset đã xác nhận trong CSDL
 */
router.get('/access/:publicId(*)', async (req: Request, res: Response) => {
  try {
    const rawPublicId = req.params.publicId;
    if (!rawPublicId || typeof rawPublicId !== 'string' || !rawPublicId.trim()) {
      return res.status(400).json({ success: false, data: null, message: 'Thiếu định danh publicId.' });
    }

    const trimmedPublicId = rawPublicId.trim();
    if (
      trimmedPublicId.length > 300 ||
      trimmedPublicId.includes('..') ||
      trimmedPublicId.startsWith('/') ||
      trimmedPublicId.includes('\\')
    ) {
      return res.status(400).json({
        success: false,
        data: null,
        message: 'Định danh tài sản (publicId) không hợp lệ.',
      });
    }

    const asset = await prisma.mediaAsset.findUnique({
      where: { publicId: trimmedPublicId },
      include: {
        ticket: {
          select: {
            id: true,
            residentId: true,
            roomId: true,
            technicianId: true,
            resident: { select: { roomId: true } },
          },
        },
      },
    });

    if (!asset) {
      return res.status(404).json({
        success: false,
        data: null,
        message: 'Không tìm thấy tài sản đa phương tiện yêu cầu.',
      });
    }

    if (!asset.isConfirmed) {
      return res.status(403).json({
        success: false,
        data: null,
        message: 'Tài sản đa phương tiện chưa được xác nhận hợp lệ.',
      });
    }

    const currentUser = req.user!;

    // Phân quyền đọc tài sản dựa trên dữ liệu đáng tin cậy từ CSDL
    if (currentUser.role !== Role.ADMIN && currentUser.role !== Role.BQL) {
      if (asset.purpose === 'announcements') {
        // Tài sản thông báo tòa nhà hợp lệ trong CSDL: mọi người dùng đã xác thực đều được xem
      } else if (asset.purpose === 'tickets' || asset.purpose === 'materials') {
        if (asset.ticketId !== null) {
          if (!asset.ticket) {
            return res.status(404).json({
              success: false,
              data: null,
              message: 'Không tìm thấy phiếu sự cố liên quan.',
            });
          }

          if (currentUser.role === Role.RESIDENT) {
            const isOwner = asset.ticket.residentId === currentUser.id;
            const creatorStillInRoom = !asset.ticket.resident || asset.ticket.resident.roomId === asset.ticket.roomId;
            const isActiveCoResident = !!(
              asset.ticket.roomId &&
              currentUser.roomId &&
              asset.ticket.roomId === currentUser.roomId &&
              creatorStillInRoom
            );
            if (!isOwner && !isActiveCoResident) {
              return res.status(403).json({
                success: false,
                data: null,
                message: 'Bạn không có quyền truy cập hình ảnh sự cố của căn hộ khác.',
              });
            }
          } else if (currentUser.role === Role.TECHNICIAN) {
            if (asset.ticket.technicianId !== currentUser.id) {
              return res.status(403).json({
                success: false,
                data: null,
                message: 'Thợ kỹ thuật chỉ có quyền xem ảnh của phiếu sự cố được phân công trực tiếp cho mình.',
              });
            }
          } else {
            return res.status(403).json({
              success: false,
              data: null,
              message: 'Bạn không có quyền truy cập tài sản này.',
            });
          }
        } else if (asset.uploaderId !== currentUser.id) {
          return res.status(403).json({
            success: false,
            data: null,
            message: 'Bạn không có quyền truy cập tệp tải lên của người dùng khác.',
          });
        }
      } else {
        return res.status(403).json({
          success: false,
          data: null,
          message: 'Mục đích tài sản không hợp lệ để truy cập.',
        });
      }
    }

    const resourceType = asset.resourceType === 'video' ? 'video' : 'image';
    const deliveryType =
      asset.deliveryType === 'authenticated' || asset.deliveryType === 'private'
        ? asset.deliveryType
        : 'upload';
    const signedUrl = generateSignedAccessUrl(
      asset.publicId,
      resourceType,
      3600,
      asset.format,
      deliveryType
    );

    res.json({
      success: true,
      data: { publicId: asset.publicId, accessUrl: signedUrl },
      message: 'Tạo đường dẫn truy cập có chữ ký thành công.',
    });
  } catch (error: any) {
    const errorMsg = String(error?.message || '');
    if (errorMsg.startsWith('CLOUDINARY_NOT_CONFIGURED')) {
      return res.status(503).json({
        success: false,
        data: null,
        message: 'Dịch vụ lưu trữ tệp Cloudinary chưa được cấu hình trên máy chủ.',
      });
    }

    console.error('[Media Controller - Access Error]:', sanitizeForLog(errorMsg || 'Unknown error'));
    res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi tạo đường dẫn truy cập tệp.',
    });
  }
});

export default router;
