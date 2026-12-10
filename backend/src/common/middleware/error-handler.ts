import { Request, Response, NextFunction } from 'express';
import { ApiResponse } from '../types/api-response';

/**
 * Hàm khử nhạy cảm thông điệp log:
 * - Chặn CRLF log injection (\r, \n)
 * - Ẩn mật khẩu DB URL, Bearer Token, bare JWT (eyJ...), JSON credentials, API secrets
 */
export function sanitizeForLog(text: string): string {
  if (!text || typeof text !== 'string') return '';
  return text
    .replace(/[\r\n]+/g, ' ')
    .replace(/(postgresql|postgres|mysql|mongodb|redis):\/\/[^:\s]+:[^@\s]+@/gi, '$1://[REDACTED]@')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9._-]+\.[A-Za-z0-9._-]+/g, '[JWT_REDACTED]')
    .replace(
      /("(?:password|currentPassword|newPassword|confirmPassword|token|jwt|secret|apiSecret|api[_-]?key|cloudinaryApiSecret|intentToken)"\s*:\s*)"[^"]*"/gi,
      '$1"[REDACTED]"'
    )
    .replace(/(token|password|secret|api[_-]?key|secret[_-]?key)[=:\s]+[^\s&"'}]+/gi, '$1=[REDACTED]');
}

/**
 * Ánh xạ mã lỗi Prisma Client sang HTTP status và thông điệp an toàn (không lộ chi tiết SQL)
 */
export function mapPrismaError(err: any): { statusCode: number; message: string } | null {
  const code = err?.code;
  if (typeof code !== 'string') return null;

  switch (code) {
    case 'P2002':
      return {
        statusCode: 409,
        message: 'Dữ liệu bị trùng lặp hoặc vi phạm ràng buộc duy nhất.',
      };
    case 'P2003':
      return {
        statusCode: 400,
        message: 'Tham chiếu dữ liệu liên kết không hợp lệ hoặc đang được sử dụng.',
      };
    case 'P2025':
      return {
        statusCode: 404,
        message: 'Không tìm thấy bản ghi dữ liệu được yêu cầu.',
      };
    case 'P2034':
      return {
        statusCode: 409,
        message: 'Xung đột giao dịch đồng thời trên cơ sở dữ liệu. Vui lòng thử lại.',
      };
    default:
      return null;
  }
}

/**
 * Global Express Error Handler Middleware
 */
export function globalErrorHandler(
  err: any,
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (res.headersSent) {
    return next(err);
  }

  let statusCode = 500;
  let clientMessage = 'Đã xảy ra lỗi nội bộ máy chủ. Vui lòng thử lại sau.';

  const isSyntaxError =
    (err instanceof SyntaxError || err?.name === 'SyntaxError') &&
    (err?.status === 400 || err?.statusCode === 400 || 'body' in (err || {}) || err?.type === 'entity.parse.failed');

  const isPayloadTooLarge =
    err?.type === 'entity.too.large' || err?.status === 413 || err?.statusCode === 413;

  const isCorsError =
    err?.name === 'CorsError' || err?.code === 'CORS_NOT_ALLOWED';

  const mappedPrisma = mapPrismaError(err);

  if (isSyntaxError) {
    statusCode = 400;
    clientMessage = 'Dữ liệu JSON trong yêu cầu không hợp lệ (Cú pháp JSON sai).';
  } else if (isPayloadTooLarge) {
    statusCode = 413;
    clientMessage = 'Dung lượng dữ liệu gửi lên vượt quá giới hạn cho phép.';
  } else if (isCorsError) {
    statusCode = 403;
    clientMessage = 'Yêu cầu bị từ chối bởi chính sách CORS.';
  } else if (mappedPrisma) {
    statusCode = mappedPrisma.statusCode;
    clientMessage = mappedPrisma.message;
  }

  const safeRequestId = req.requestId ? `[req:${sanitizeForLog(req.requestId)}] ` : '';
  const safeMethod = sanitizeForLog(String(req.method || 'UNKNOWN'));
  const safeUrl = sanitizeForLog(req.originalUrl || req.url);
  const safeErrName = sanitizeForLog(String(err?.name || 'Error'));
  const safeErrMsg = sanitizeForLog(typeof err?.message === 'string' ? err.message : 'Unknown error');

  console.error(
    `[GlobalErrorHandler] ${safeRequestId}[${safeMethod}] ${safeUrl} -> HTTP ${statusCode} | ${safeErrName}: ${safeErrMsg}`
  );

  const responseBody: ApiResponse<null> = {
    success: false,
    data: null,
    message: clientMessage,
  };

  res.status(statusCode).json(responseBody);
}
