import { Request, Response } from 'express';
import { TicketStatus, Role } from '@prisma/client';
import { sanitizeForLog } from '../../../common/middleware/error-handler';
import {
  executeWithIdempotency,
  extractIdempotencyKeyHeader,
  IdempotencyValidationError,
} from '../../../common/utils/idempotency';
import { parsePositiveInt } from '../../../common/utils/validation';
import {
  extractNormalizedTicketMediaUrls,
  validateTicketInput,
} from '../tickets.validator';
import { verifyTicketMediaOwnership } from '../../media/media.service';
import { emitActivityEvent } from '../../notifications/notifications.socket';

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

// =========================================================================
// 4. CƯ DÂN TẠO PHIẾU BÁO HỎNG MỚI (Lọc trùng 24h, Idempotency bền vững & Chống giả mạo phòng)
// POST /api/tickets
// =========================================================================
export async function createTicketHandler(req: Request, res: Response) {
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

    const { title, category, description, mediaUrl, mediaUrls, roomId } = req.body;
    const normalizedMediaUrls = extractNormalizedTicketMediaUrls({ mediaUrl, mediaUrls });
    const primaryMediaUrl = normalizedMediaUrls[0] || null;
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
        mediaUrl: primaryMediaUrl,
        mediaUrls: normalizedMediaUrls,
      },
      runInTransaction: async (tx) => {
        // 3. XÁC MINH QUYỀN SỞ HỮU TẤT CẢ TỆP ĐÍNH KÈM (nằm trong nhánh thực thi chính để replay không bị chặn sai)
        const claimedAssetIds: number[] = [];
        for (const url of normalizedMediaUrls) {
          const mediaOwnership = await verifyTicketMediaOwnership({
            mediaUrl: url,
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
          if (mediaOwnership.assetId !== undefined) {
            claimedAssetIds.push(mediaOwnership.assetId);
          }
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
        let roomNumberForTitle: string | null = null;
        if (effectiveRoomId !== null) {
          const room = await tx.room.findUnique({ where: { id: effectiveRoomId } });
          if (!room) {
            throw new Error('NOT_FOUND_ROOM: Căn hộ chỉ định không tồn tại trên hệ thống.');
          }
          roomNumberForTitle = room.roomNumber || null;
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

        const trimmedTitle = typeof title === 'string' ? title.trim() : '';
        const createdTicket = await tx.ticket.create({
          data: {
            title:
              trimmedTitle ||
              `${category.trim()} - ${roomNumberForTitle ? `Phòng ${roomNumberForTitle}` : effectiveRoomId ? `Phòng ${effectiveRoomId}` : 'Khu vực chung'}`,
            category: category.trim(),
            description: description.trim(),
            mediaUrl: primaryMediaUrl,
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

        // Liên kết bền vững toàn bộ MediaAsset với Ticket vừa tạo trong cùng transaction (Atomic Conditional Claim)
        for (const assetId of claimedAssetIds) {
          const claimResult = await tx.mediaAsset.updateMany({
            where: {
              id: assetId,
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
            data: {
              ...createdTicket,
              mediaUrls: normalizedMediaUrls,
            },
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

    if (!idempotentOutcome.replayed && idempotentOutcome.statusCode === 201) {
      try {
        const created = (idempotentOutcome.body as any)?.data;
        if (created?.id) {
          const roomLabel = created.room?.roomNumber ? `Phòng ${created.room.roomNumber}` : 'Khu vực chung';
          const createdIso = created.createdAt ? new Date(created.createdAt).toISOString() : new Date().toISOString();
          emitActivityEvent(
            { staffAll: true },
            {
              id: `ticket-${created.id}-${createdIso}`,
              type: 'TICKET_CREATED',
              title: `Phiếu sự cố #${created.id}: ${String(created.title || created.category || '').slice(0, 60)}`,
              description: `${roomLabel} · ${created.resident?.fullName || 'Cư dân'}`,
              detail: String(created.description || '').trim() || `${roomLabel} · Chờ tiếp nhận`,
              createdAt: createdIso,
              actorUserId: actingUserId,
              targetPathByRole: {
                ADMIN: '/dashboard',
                BQL: '/tickets/dispatch',
              },
            }
          );
        }
      } catch {
        // Non-blocking activity emission
      }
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
      return res.status(400).json({ success: false, data: null, message: error.message.replace(/^[A-Z0-9_]+:\s*/, '') });
    }
    if (error.message?.startsWith('ASSET_CLAIM_FAILED:')) {
      return res.status(409).json({ success: false, data: null, message: error.message.replace(/^[A-Z0-9_]+:\s*/, '') });
    }
    if (error.message?.startsWith('NOT_FOUND_')) {
      return res.status(404).json({ success: false, data: null, message: error.message.replace(/^[A-Z0-9_]+:\s*/, '') });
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
}
