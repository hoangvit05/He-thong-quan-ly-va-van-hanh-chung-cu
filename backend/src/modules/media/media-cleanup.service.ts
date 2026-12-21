// =========================================================================
// DỊCH VỤ ĐỐI SOÁT & DỌN DẸP TÀI SẢN MEDIA MỒ CÔI (ORPHAN MEDIA RECONCILIATION)
// Thiết kế an toàn (F-08):
// - Mặc định chạy chế độ dryRun = true (chỉ thống kê và ghi audit log, KHÔNG xóa).
// - Tuyệt đối không động vào bất kỳ asset nào đã gắn ticketId (ticketId !== null) hoặc announcements.
// - Chỉ xóa thực tế khi dryRun === false VÀ có ALLOW_MEDIA_CLEANUP_DELETE=true (hoặc destroyFn test).
// =========================================================================

import defaultPrisma from '../../database/prisma';
import { sanitizeForLog } from '../../common/middleware/error-handler';
import { initCloudinaryClient } from './media.config';

export interface OrphanReconcileOptions {
  dryRun?: boolean;
  ttlHours?: number;
  limit?: number;
  now?: Date;
  prismaClient?: any;
  destroyFn?: (
    publicId: string,
    opts: { resource_type: string; type: string }
  ) => Promise<any>;
  logger?: (entry: Record<string, unknown>) => void;
}

export interface OrphanReconcileResult {
  dryRun: boolean;
  cutoffIso: string;
  scannedCount: number;
  eligibleCount: number;
  deletedCloudinaryCount: number;
  deletedDbCount: number;
  skippedCount: number;
  failedCount: number;
  candidates: Array<{
    id: number;
    publicId: string;
    purpose: string;
    resourceType: string;
    deliveryType: string;
    createdAt: string;
  }>;
  errors: Array<{ id: number; publicId: string; error: string }>;
}

export async function reconcileOrphanedMediaAssets(
  options: OrphanReconcileOptions = {}
): Promise<OrphanReconcileResult> {
  const dryRun = options.dryRun !== false;
  const ttlHours = typeof options.ttlHours === 'number' && options.ttlHours > 0 ? options.ttlHours : 24;
  const limit = typeof options.limit === 'number' && options.limit > 0 ? Math.min(options.limit, 500) : 100;
  const now = options.now ?? new Date();
  const cutoff = new Date(now.getTime() - ttlHours * 60 * 60 * 1000);
  const prisma = options.prismaClient ?? defaultPrisma;
  const log =
    options.logger ??
    ((entry: Record<string, unknown>) => {
      console.info('[MediaOrphanReconcile]', JSON.stringify(entry));
    });

  if (!dryRun && !options.destroyFn && process.env.ALLOW_MEDIA_CLEANUP_DELETE !== 'true') {
    throw new Error(
      'MEDIA_CLEANUP_SAFETY_LOCK: Từ chối xóa tệp thật trên Cloudinary khi chưa bật ALLOW_MEDIA_CLEANUP_DELETE=true.'
    );
  }

  // Chỉ tìm các asset thuộc tickets/materials chưa gắn bất kỳ ticketId nào và đã quá TTL
  const rows = await prisma.mediaAsset.findMany({
    where: {
      ticketId: null,
      purpose: { in: ['tickets', 'materials'] },
      createdAt: { lt: cutoff },
    },
    orderBy: { createdAt: 'asc' },
    take: limit,
    select: {
      id: true,
      publicId: true,
      purpose: true,
      resourceType: true,
      deliveryType: true,
      ticketId: true,
      createdAt: true,
    },
  });

  // Defense-in-depth: Lọc lại trong bộ nhớ để bảo đảm không bao giờ chạm asset đang gắn ticket
  const safeCandidates = rows.filter((row: any) => row.ticketId === null && row.purpose !== 'announcements');

  const candidates = safeCandidates.map((row: any) => ({
    id: row.id,
    publicId: row.publicId,
    purpose: row.purpose,
    resourceType: row.resourceType,
    deliveryType: row.deliveryType,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
  }));

  if (dryRun) {
    log({
      action: 'DRY_RUN_SCAN',
      cutoffIso: cutoff.toISOString(),
      scannedCount: rows.length,
      eligibleCount: candidates.length,
    });

    return {
      dryRun: true,
      cutoffIso: cutoff.toISOString(),
      scannedCount: rows.length,
      eligibleCount: candidates.length,
      deletedCloudinaryCount: 0,
      deletedDbCount: 0,
      skippedCount: 0,
      failedCount: 0,
      candidates,
      errors: [],
    };
  }

  const destroyFn =
    options.destroyFn ??
    ((publicId: string, opts: { resource_type: string; type: string }) => {
      const cloudinary = initCloudinaryClient();
      return cloudinary.uploader.destroy(publicId, opts);
    });

  let deletedCloudinaryCount = 0;
  let deletedDbCount = 0;
  let skippedCount = 0;
  const errors: Array<{ id: number; publicId: string; error: string }> = [];

  for (const item of safeCandidates) {
    try {
      const supportsTwoPhaseClaim = typeof prisma.mediaAsset.updateMany === 'function';
      if (supportsTwoPhaseClaim) {
        // Pha 1: Claim nguyên tử bằng isConfirmed=false (vẫn giữ bản ghi DB để thử lại nếu Cloudinary lỗi)
        const claimRes = await prisma.mediaAsset.updateMany({
          where: {
            id: item.id,
            ticketId: null,
            isConfirmed: true,
          },
          data: { isConfirmed: false },
        });
        if (!claimRes || claimRes.count === 0) {
          skippedCount++;
          log({
            action: 'ORPHAN_ASSET_SKIPPED_CONCURRENT_CLAIM',
            assetId: item.id,
            publicId: item.publicId,
          });
          continue;
        }

        const destroyRes: any = await destroyFn(item.publicId, {
          resource_type: item.resourceType || 'image',
          type: item.deliveryType || 'authenticated',
        });
        if (destroyRes && destroyRes.result && destroyRes.result !== 'ok' && destroyRes.result !== 'not found') {
          throw new Error(`Cloudinary destroy returned unexpected result: ${destroyRes.result}`);
        }
        deletedCloudinaryCount++;

        const delRes = await prisma.mediaAsset.deleteMany({
          where: {
            id: item.id,
            ticketId: null,
          },
        });
        deletedDbCount += delRes?.count || 0;

        log({
          action: 'ORPHAN_ASSET_PURGED',
          assetId: item.id,
          publicId: item.publicId,
          dbDeleted: delRes?.count || 0,
        });
      } else {
        // Fallback tương thích test mock không có updateMany
        const delRes = await prisma.mediaAsset.deleteMany({
          where: {
            id: item.id,
            ticketId: null,
          },
        });
        if (!delRes || delRes.count === 0) {
          skippedCount++;
          log({
            action: 'ORPHAN_ASSET_SKIPPED_CONCURRENT_CLAIM',
            assetId: item.id,
            publicId: item.publicId,
          });
          continue;
        }
        deletedDbCount += delRes.count;

        await destroyFn(item.publicId, {
          resource_type: item.resourceType || 'image',
          type: item.deliveryType || 'authenticated',
        });
        deletedCloudinaryCount++;

        log({
          action: 'ORPHAN_ASSET_PURGED',
          assetId: item.id,
          publicId: item.publicId,
          dbDeleted: delRes.count,
        });
      }
    } catch (err: any) {
      const safeErr = sanitizeForLog(String(err?.message || 'Unknown cleanup error'));
      errors.push({ id: item.id, publicId: item.publicId, error: safeErr });
      log({
        action: 'ORPHAN_ASSET_CLEANUP_ERROR',
        assetId: item.id,
        publicId: item.publicId,
        error: safeErr,
      });
    }
  }

  return {
    dryRun: false,
    cutoffIso: cutoff.toISOString(),
    scannedCount: rows.length,
    eligibleCount: candidates.length,
    deletedCloudinaryCount,
    deletedDbCount,
    skippedCount,
    failedCount: errors.length,
    candidates,
    errors,
  };
}
