import { Role, TicketStatus } from '@prisma/client';
import prisma from '../../../database/prisma';
import { sanitizeForLog } from '../../../common/middleware/error-handler';
import { getCloudinaryConfig, MediaPurpose, PURPOSE_ROLE_PERMISSIONS } from '../media.config';
import { extractPublicIdFromCloudinaryUrl, isValidCloudinaryUrl } from '../media.validator';
import { confirmedAssetsStore, isInMemoryMediaFallbackAllowed } from './media-intent.service';

/**
 * Kiểm tra quyền hạn hiện tại theo Purpose, vai trò principal và trạng thái Ticket trong CSDL.
 * Dùng chung cho cả createUploadSignature và confirmUploadedAsset để mọi thay đổi quyền sau
 * thời điểm ký intent có hiệu lực ngay tại bước confirm.
 */
export async function validateMediaPermission(
  currentUser: { id: number; role: Role; roomId?: number | null },
  params: { purpose: MediaPurpose; ticketId?: number },
  options?: { revalidatingConfirm?: boolean }
): Promise<void> {
  const { purpose, ticketId } = params;

  // 1. Kiểm tra quyền hạn theo Purpose (RBAC Whitelist dựa trên vai trò hiện tại của principal)
  const allowedRoles = PURPOSE_ROLE_PERMISSIONS[purpose];
  if (!allowedRoles || !allowedRoles.includes(currentUser.role)) {
    throw new Error(
      `FORBIDDEN_PURPOSE: Vai trò [${currentUser.role}] không có quyền ${
        options?.revalidatingConfirm ? 'xác nhận' : 'yêu cầu'
      } tải lên cho mục đích [${purpose}]. Các vai trò được phép: [${(allowedRoles || []).join(', ')}].`
    );
  }

  // 2. Kiểm tra ràng buộc nghiệp vụ khi gắn với Ticket cụ thể
  if (ticketId) {
    let ticket: {
      id: number;
      residentId: number;
      roomId: number | null;
      technicianId: number | null;
      status: TicketStatus;
      resident?: { roomId: number | null } | null;
    } | null;

    try {
      ticket = await prisma.ticket.findUnique({
        where: { id: ticketId },
        select: {
          id: true,
          residentId: true,
          roomId: true,
          technicianId: true,
          status: true,
          resident: { select: { roomId: true } },
        },
      });
    } catch (dbErr: any) {
      console.error(
        '[Media Permission DB Verification Error]:',
        sanitizeForLog(String(dbErr?.message || 'Database verification failed'))
      );
      throw new Error(
        'MEDIA_PERMISSION_DB_ERROR: Không thể xác minh quyền truy cập phiếu sự cố với cơ sở dữ liệu.'
      );
    }

    if (!ticket) {
      throw new Error(`NOT_FOUND_TICKET: Không tìm thấy phiếu sự cố #${ticketId} trong hệ thống.`);
    }

    if (purpose === 'tickets') {
      if (currentUser.role === Role.RESIDENT) {
        const isCreator = ticket.residentId === currentUser.id;
        const creatorStillInRoom = !ticket.resident || ticket.resident.roomId === ticket.roomId;
        const isSameRoom = !!(
          ticket.roomId &&
          currentUser.roomId &&
          ticket.roomId === currentUser.roomId &&
          creatorStillInRoom
        );
        const roomStillValid =
          ticket.roomId === null
            ? isCreator
            : isSameRoom || (isCreator && currentUser.roomId === undefined);

        if ((!isCreator && !isSameRoom) || !roomStillValid) {
          throw new Error(
            'FORBIDDEN_TICKET_ACCESS: Bạn không có quyền tải ảnh sự cố cho phiếu của căn hộ khác.'
          );
        }

        if (ticket.status === TicketStatus.CLOSED) {
          throw new Error(
            `INVALID_TICKET_STATUS: Không thể tải hoặc xác nhận ảnh sự cố cho phiếu đã đóng (${ticket.status}).`
          );
        }
      } else if (currentUser.role === Role.TECHNICIAN) {
        throw new Error(
          'FORBIDDEN_TECH_PURPOSE: Thợ kỹ thuật không được tải ảnh báo hỏng sự cố. Vui lòng sử dụng mục đích materials.'
        );
      } else if (ticket.status === TicketStatus.CLOSED) {
        throw new Error(
          `INVALID_TICKET_STATUS: Không thể tải hoặc xác nhận ảnh sự cố cho phiếu đã đóng (${ticket.status}).`
        );
      }
    } else if (purpose === 'materials') {
      if (currentUser.role === Role.TECHNICIAN) {
        if (ticket.technicianId !== currentUser.id) {
          throw new Error(
            'FORBIDDEN_TECH_TICKET: Bạn không được chỉ định phụ trách phiếu sự cố này nên không thể tải ảnh vật tư/nghiệm thu.'
          );
        }
        if (ticket.status !== TicketStatus.IN_PROGRESS && ticket.status !== TicketStatus.COMPLETED) {
          throw new Error(
            `INVALID_TICKET_STATUS: Chỉ có thể tải ảnh vật tư/nghiệm thu khi phiếu đang ở trạng thái [IN_PROGRESS] hoặc [COMPLETED] (Hiện tại: ${ticket.status}).`
          );
        }
      } else if (currentUser.role === Role.RESIDENT) {
        throw new Error(
          'FORBIDDEN_RESIDENT_MATERIALS: Cư dân không có quyền tải ảnh kê khai vật tư kỹ thuật.'
        );
      } else if (ticket.status === TicketStatus.CLOSED) {
        throw new Error(
          `INVALID_TICKET_STATUS: Không thể tải ảnh vật tư/nghiệm thu cho phiếu đã đóng (${ticket.status}).`
        );
      }
    }
  } else if (purpose === 'materials') {
    throw new Error(
      'MISSING_TICKET_ID: Ảnh vật tư kỹ thuật (materials) bắt buộc phải chỉ định mã phiếu sự cố (ticketId).'
    );
  }
}

/**
 * 4. XÁC MINH QUYỀN SỞ HỮU VÀ MỤC ĐÍCH MEDIA KHI GẮN VÀO TICKET
 * Ngăn chặn việc gắn ảnh giả mạo, ảnh chưa qua /api/media/confirm, hoặc tệp của người khác
 */
export async function verifyTicketMediaOwnership(options: {
  mediaUrl?: string | null;
  userId: number;
  purpose: 'tickets' | 'materials';
  ticketId?: number;
}): Promise<{ isValid: boolean; error?: string; assetId?: number }> {
  const { mediaUrl, userId, purpose, ticketId } = options;
  if (!mediaUrl || typeof mediaUrl !== 'string') {
    return { isValid: true };
  }

  // 1. Bắt buộc URL thuộc Cloudinary hợp lệ (và khớp cloud_name nếu máy chủ đã cấu hình)
  const configuredCloudName = getCloudinaryConfig()?.cloudName;
  if (!isValidCloudinaryUrl(mediaUrl, configuredCloudName)) {
    return {
      isValid: false,
      error: 'Đường dẫn tệp đính kèm không hợp lệ hoặc không thuộc máy chủ Cloudinary của hệ thống.',
    };
  }

  // 2. Tra cứu trong cơ sở dữ liệu bền vững (MediaAsset model trong PostgreSQL)
  let dbQuerySucceeded = false;
  try {
    const asset = await prisma.mediaAsset.findFirst({
      where: {
        url: mediaUrl,
        isConfirmed: true,
      },
    });
    dbQuerySucceeded = true;

    if (asset) {
      if (asset.uploaderId !== userId) {
        return {
          isValid: false,
          error: 'Tệp đính kèm thuộc quyền sở hữu của người dùng khác. Không được phép gắn chéo tài sản.',
        };
      }

      if (asset.purpose !== purpose) {
        return {
          isValid: false,
          error: `Tệp đính kèm không đúng mục đích (${purpose}). Không được phép tráo đổi tệp giữa các phân hệ.`,
        };
      }

      if (!ticketId && asset.ticketId) {
        return {
          isValid: false,
          error: `Tệp đính kèm đã được liên kết với phiếu sự cố #${asset.ticketId}. Không được phép tái sử dụng cùng một tệp cho phiếu mới.`,
        };
      }
      if (ticketId && asset.ticketId && asset.ticketId !== ticketId) {
        return {
          isValid: false,
          error: `Tệp đính kèm được cấp cho phiếu sự cố #${asset.ticketId}, không khớp với phiếu #${ticketId}.`,
        };
      }

      return { isValid: true, assetId: asset.id };
    }
  } catch (err: any) {
    console.warn('[verifyTicketMediaOwnership DB Error]:', sanitizeForLog(String(err?.message || 'Unknown error')));
    if (!isInMemoryMediaFallbackAllowed()) {
      return {
        isValid: false,
        error: 'Không thể xác minh quyền sở hữu tệp đính kèm với cơ sở dữ liệu.',
      };
    }
  }

  // 3. Fallback bộ nhớ cache in-memory CHỈ khi bật tường minh trong unit test
  if (isInMemoryMediaFallbackAllowed() || (!dbQuerySucceeded && isInMemoryMediaFallbackAllowed())) {
    const publicId = extractPublicIdFromCloudinaryUrl(mediaUrl);
    if (publicId && confirmedAssetsStore.has(publicId)) {
      const memoryAsset = confirmedAssetsStore.get(publicId)!;
      if (memoryAsset.uploaderId !== userId) {
        return {
          isValid: false,
          error: 'Tệp đính kèm thuộc quyền sở hữu của người dùng khác. Không được phép gắn chéo tài sản.',
        };
      }
      if (memoryAsset.purpose !== purpose) {
        return {
          isValid: false,
          error: `Tệp đính kèm không đúng mục đích (${purpose}). Không được phép tráo đổi tệp giữa các phân hệ.`,
        };
      }
      if (!ticketId && memoryAsset.ticketId) {
        return {
          isValid: false,
          error: `Tệp đính kèm đã được liên kết với phiếu sự cố #${memoryAsset.ticketId}. Không được phép tái sử dụng cùng một tệp cho phiếu mới.`,
        };
      }
      if (ticketId && memoryAsset.ticketId && memoryAsset.ticketId !== ticketId) {
        return {
          isValid: false,
          error: `Tệp đính kèm được cấp cho phiếu sự cố #${memoryAsset.ticketId}, không khớp với phiếu #${ticketId}.`,
        };
      }
      return { isValid: true };
    }
  }

  // 4. BẢO MẬT: Bất kỳ tệp Cloudinary nào chưa qua /api/media/confirm hoặc không tồn tại trong DB đều bị từ chối
  return {
    isValid: false,
    error: 'Tệp đính kèm Cloudinary chưa được xác minh qua hệ thống (/api/media/confirm) hoặc không tồn tại.',
  };
}
