// =========================================================================
// DB-BACKED PERSISTENT IDEMPOTENCY UTILITY (CHỐNG GỬI LẶP & LOST RESPONSE RETRY)
// Bảo vệ các thao tác thay đổi trạng thái quan trọng (POST /api/tickets, PUT /api/invoices/:id/status).
// =========================================================================

import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import defaultPrisma from '../../database/prisma';

const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9._:-]{1,128}$/;
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;

export class IdempotencyValidationError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'IdempotencyValidationError';
    this.statusCode = statusCode;
  }
}

/**
 * Chuẩn hóa đệ quy JSON để sinh SHA-256 fingerprint ổn định không phụ thuộc thứ tự key
 */
function canonicalizeValue(val: unknown): unknown {
  if (val === undefined) return null;
  if (val === null || typeof val !== 'object') return val;
  if (val instanceof Date) return val.toISOString();
  if (val instanceof Prisma.Decimal) return val.toString();
  if (Array.isArray(val)) return val.map(canonicalizeValue);

  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(val as Record<string, unknown>).sort()) {
    const v = (val as Record<string, unknown>)[key];
    if (v !== undefined) {
      sorted[key] = canonicalizeValue(v);
    }
  }
  return sorted;
}

export function computeRequestFingerprint(payload: unknown): string {
  const normalized = JSON.stringify(canonicalizeValue(payload));
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export function extractIdempotencyKeyHeader(rawHeader: string | string[] | undefined): string | null {
  if (rawHeader === undefined) return null;
  if (Array.isArray(rawHeader)) {
    throw new IdempotencyValidationError('Header Idempotency-Key chỉ được phép xuất hiện một lần.');
  }
  const trimmed = rawHeader.trim();
  if (!trimmed) {
    throw new IdempotencyValidationError('Header Idempotency-Key không được để trống.');
  }
  if (!IDEMPOTENCY_KEY_REGEX.test(trimmed)) {
    throw new IdempotencyValidationError(
      'Header Idempotency-Key không hợp lệ (1-128 ký tự ASCII [A-Za-z0-9._:-]).'
    );
  }
  return trimmed;
}

export interface IdempotentExecutionResult<T = any> {
  statusCode: number;
  body: T;
  replayed: boolean;
  retryAfterSeconds?: number;
}

export interface ExecuteWithIdempotencyParams<T = any> {
  userId: number;
  endpoint: string;
  idempotencyKey: string | null;
  requestPayload: unknown;
  ttlMs?: number;
  prismaClient?: any;
  runInTransaction: (tx: any) => Promise<{ statusCode: number; body: T; persistIdempotency?: boolean }>;
}

/**
 * Thực thi nghiệp vụ bên trong prisma.$transaction kèm khóa Idempotency bền vững trong PostgreSQL.
 * - Khi không có Idempotency-Key: chạy prisma.$transaction bình thường (tương thích ngược 100%).
 * - Khi có Idempotency-Key:
 *   + Key mới -> tạo record IN_PROGRESS, chạy transaction nghiệp vụ và lưu response trong cùng transaction (atomic).
 *   + Key đã COMPLETED cùng payload -> replay nguyên vẹn statusCode & responseBody đã commit (kể cả sau restart).
 *   + Key đang IN_PROGRESS (concurrent duplicate) -> trả HTTP 409 với Retry-After: 1.
 *   + Key tái sử dụng với payload khác -> trả HTTP 409 Conflict.
 */
export async function executeWithIdempotency<T = any>(
  params: ExecuteWithIdempotencyParams<T>
): Promise<IdempotentExecutionResult<T>> {
  const prisma = params.prismaClient ?? defaultPrisma;

  if (!params.idempotencyKey || typeof prisma.idempotencyRecord?.create !== 'function') {
    const outcome = await prisma.$transaction(async (tx: any) => params.runInTransaction(tx));
    return {
      statusCode: outcome.statusCode,
      body: outcome.body,
      replayed: false,
    };
  }

  const now = new Date();
  const IN_PROGRESS_LEASE_MS = 60_000;
  const leaseExpiresAt = new Date(now.getTime() + IN_PROGRESS_LEASE_MS);
  const completedExpiresAt = new Date(now.getTime() + (params.ttlMs ?? DEFAULT_TTL_MS));
  const requestHash = computeRequestFingerprint(params.requestPayload);
  const keyWhere = {
    userId_endpoint_idempotencyKey: {
      userId: params.userId,
      endpoint: params.endpoint,
      idempotencyKey: params.idempotencyKey,
    },
  };

  // Dọn record đã hết hạn nếu tồn tại trước đó
  try {
    await prisma.idempotencyRecord.deleteMany({
      where: {
        userId: params.userId,
        endpoint: params.endpoint,
        idempotencyKey: params.idempotencyKey,
        expiresAt: { lte: now },
      },
    });
  } catch {
    // Best-effort cleanup
  }

  let lockRecordId: number;
  try {
    const created = await prisma.idempotencyRecord.create({
      data: {
        userId: params.userId,
        endpoint: params.endpoint,
        idempotencyKey: params.idempotencyKey,
        requestHash,
        state: 'IN_PROGRESS',
        expiresAt: leaseExpiresAt,
      },
    });
    lockRecordId = created.id;
  } catch (err: any) {
    if (err?.code === 'P2002') {
      const existing = await prisma.idempotencyRecord.findUnique({ where: keyWhere });
      if (existing) {
        if (existing.requestHash !== requestHash) {
          return {
            statusCode: 409,
            body: {
              success: false,
              data: null,
              message: 'Idempotency-Key đã được sử dụng cho một yêu cầu khác (payload không khớp).',
            } as unknown as T,
            replayed: false,
          };
        }

        if (existing.state === 'COMPLETED' && existing.statusCode && existing.responseBody !== null) {
          return {
            statusCode: existing.statusCode,
            body: existing.responseBody as T,
            replayed: true,
          };
        }

        return {
          statusCode: 409,
          body: {
            success: false,
            data: null,
            message: 'Yêu cầu với Idempotency-Key này đang được xử lý. Vui lòng thử lại sau ít giây.',
          } as unknown as T,
          replayed: false,
          retryAfterSeconds: 1,
        };
      }
    }
    throw err;
  }

  try {
    const outcome = await prisma.$transaction(async (tx: any) => {
      const resOutcome = await params.runInTransaction(tx);
      const shouldPersist = resOutcome.persistIdempotency !== false && resOutcome.statusCode < 500;
      if (shouldPersist) {
        await tx.idempotencyRecord.update({
          where: { id: lockRecordId },
          data: {
            state: 'COMPLETED',
            statusCode: resOutcome.statusCode,
            responseBody: JSON.parse(JSON.stringify(resOutcome.body)),
            expiresAt: completedExpiresAt,
          },
        });
      }
      return resOutcome;
    });

    // Nếu nghiệp vụ trả kết quả không lưu idempotency hoặc lỗi máy chủ 5xx, giải phóng lock record ngay
    if (outcome.persistIdempotency === false || outcome.statusCode >= 500) {
      await prisma.idempotencyRecord.deleteMany({ where: { id: lockRecordId } }).catch(() => {});
    }

    return {
      statusCode: outcome.statusCode,
      body: outcome.body,
      replayed: false,
    };
  } catch (txError) {
    await prisma.idempotencyRecord.deleteMany({ where: { id: lockRecordId } }).catch(() => {});
    throw txError;
  }
}
