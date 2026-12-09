// =========================================================================
// CẤU HÌNH CORS DÙNG CHUNG CHO EXPRESS HTTP VÀ SOCKET.IO REALTIME
// Nguồn sự thật duy nhất (Single Source of Truth) cho Origin Allowlist
// =========================================================================

import { IncomingMessage } from 'http';
import { CorsOptions } from 'cors';

/**
 * Origin phát triển thực tế của Web Portal (web/vite.config.ts -> port 3000)
 */
export const DEFAULT_DEV_CORS_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
] as const;

export interface ParsedCorsConfig {
  isProduction: boolean;
  allowedOrigins: Set<string>;
  rejectedEntries: string[];
  hadWildcard: boolean;
  explicitlyConfigured: boolean;
}

export interface OriginEvaluationResult {
  allowed: boolean;
  reason: 'NO_ORIGIN' | 'ALLOWED' | 'WILDCARD_REJECTED' | 'INVALID_ORIGIN' | 'ORIGIN_NOT_ALLOWED';
  normalizedOrigin?: string;
}

/**
 * Chuẩn hóa một origin hợp lệ theo giao thức http/https (loại bỏ path/query/hash)
 */
export function normalizeStrictOrigin(rawOrigin: unknown): string | null {
  if (typeof rawOrigin !== 'string') return null;
  const trimmed = rawOrigin.trim();
  if (!trimmed || trimmed === '*' || trimmed.toLowerCase() === 'null') {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    // Bắt buộc không chứa đường dẫn phụ, query hoặc hash ngoài origin gốc
    if (parsed.origin !== trimmed.replace(/\/+$/, '')) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Phân tích biến môi trường CORS_ALLOWED_ORIGINS theo môi trường thực thi
 */
export function getCorsConfig(): ParsedCorsConfig {
  const isProduction = process.env.NODE_ENV === 'production';
  const rawEnv = process.env.CORS_ALLOWED_ORIGINS;
  const hasExplicitEnv = typeof rawEnv === 'string' && rawEnv.trim().length > 0;

  const allowedOrigins = new Set<string>();
  const rejectedEntries: string[] = [];
  let hadWildcard = false;

  if (hasExplicitEnv) {
    const tokens = rawEnv
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);

    for (const token of tokens) {
      if (token === '*') {
        hadWildcard = true;
        rejectedEntries.push(token);
        continue;
      }

      const normalized = normalizeStrictOrigin(token);
      if (normalized) {
        allowedOrigins.add(normalized);
      } else {
        rejectedEntries.push(token);
      }
    }
  } else if (!isProduction) {
    for (const devOrigin of DEFAULT_DEV_CORS_ORIGINS) {
      allowedOrigins.add(devOrigin);
    }
  }

  return {
    isProduction,
    allowedOrigins,
    rejectedEntries,
    hadWildcard,
    explicitlyConfigured: hasExplicitEnv,
  };
}

/**
 * Kiểm tra cấu hình CORS khi khởi động server (ghi cảnh báo rõ ràng nếu fail-closed)
 */
export function validateCorsConfigAtStartup(): void {
  const config = getCorsConfig();

  if (config.hadWildcard) {
    console.error(
      "[CORS Security Error] Wildcard '*' trong CORS_ALLOWED_ORIGINS không được phép và đã bị từ chối."
    );
  }

  if (config.rejectedEntries.length > 0) {
    console.warn(
      `[CORS Config Warning] Đã bỏ qua ${config.rejectedEntries.length} origin không hợp lệ trong CORS_ALLOWED_ORIGINS.`
    );
  }

  if (config.isProduction && config.allowedOrigins.size === 0) {
    console.warn(
      '[CORS Config Warning] Môi trường Production chưa cấu hình CORS_ALLOWED_ORIGINS hợp lệ. Toàn bộ request trình duyệt có Origin header sẽ bị từ chối (fail-closed); native mobile/CLI không có Origin vẫn hoạt động.'
    );
  }
}

/**
 * Đánh giá một header Origin đến từ HTTP hoặc Socket.IO handshake
 * - Request không có Origin (mobile app, CLI, server-to-server): được phép đi tiếp (không cấp ACAO).
 * - Request có Origin (browser): chỉ cho phép khi khớp chính xác với origin trong allowlist.
 */
export function evaluateCorsOrigin(
  requestOrigin: string | undefined,
  config: ParsedCorsConfig = getCorsConfig()
): OriginEvaluationResult {
  if (requestOrigin === undefined) {
    return { allowed: true, reason: 'NO_ORIGIN' };
  }

  const trimmed = typeof requestOrigin === 'string' ? requestOrigin.trim() : '';
  if (trimmed === '*') {
    return { allowed: false, reason: 'WILDCARD_REJECTED' };
  }

  const normalized = normalizeStrictOrigin(trimmed);
  if (!normalized || normalized !== trimmed) {
    return { allowed: false, reason: 'INVALID_ORIGIN' };
  }

  if (config.allowedOrigins.has(normalized)) {
    return { allowed: true, reason: 'ALLOWED', normalizedOrigin: normalized };
  }

  return { allowed: false, reason: 'ORIGIN_NOT_ALLOWED', normalizedOrigin: normalized };
}

/**
 * Tạo đối tượng Error chuẩn để GlobalErrorHandler ánh xạ sang HTTP 403 JSON
 */
export function createCorsForbiddenError(reason: string): Error {
  const err = new Error(`Yêu cầu bị từ chối bởi chính sách CORS (${reason}).`);
  err.name = 'CorsError';
  return err;
}

/**
 * Cấu hình CORS cho Express HTTP middleware
 * - Không bật credentials: true vì hệ thống dùng Bearer Token (không dùng Cookie).
 */
export function createHttpCorsOptions(): CorsOptions {
  return {
    origin: (requestOrigin, callback) => {
      const decision = evaluateCorsOrigin(requestOrigin);
      if (decision.allowed) {
        return callback(null, true);
      }
      return callback(createCorsForbiddenError(decision.reason));
    },
    credentials: false,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id', 'Idempotency-Replayed', 'Retry-After'],
  };
}

/**
 * Cấu hình CORS dùng chung cho Socket.IO Server
 */
export function createSocketCorsOptions(): {
  origin: (requestOrigin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => void;
  methods: string[];
  credentials: boolean;
} {
  return {
    origin: (requestOrigin, callback) => {
      const decision = evaluateCorsOrigin(requestOrigin);
      if (decision.allowed) {
        return callback(null, true);
      }
      return callback(createCorsForbiddenError(decision.reason), false);
    },
    methods: ['GET', 'POST'],
    credentials: false,
  };
}

/**
 * Kiểm tra Origin trực tiếp tại Engine.IO allowRequest cho cả WebSocket upgrade và HTTP polling
 */
export function createSocketAllowRequest() {
  return (req: IncomingMessage, callback: (err: string | null | undefined, success: boolean) => void) => {
    const rawOriginHeader = req.headers.origin;
    const requestOrigin = Array.isArray(rawOriginHeader) ? rawOriginHeader[0] : rawOriginHeader;
    const decision = evaluateCorsOrigin(requestOrigin);

    if (decision.allowed) {
      return callback(null, true);
    }
    return callback(`CORS_ORIGIN_DENIED: ${decision.reason}`, false);
  };
}
