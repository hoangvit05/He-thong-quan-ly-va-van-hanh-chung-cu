import crypto from 'crypto';
import { Role } from '@prisma/client';
import { getJwtSecret } from '../../../common/middleware/auth';
import { getCloudinaryConfig, MediaPurpose } from '../media.config';

export interface UploadIntentPayload {
  userId: number;
  userRole: Role;
  purpose: MediaPurpose;
  ticketId?: number;
  publicId: string;
  folder: string;
  resourceType: 'image' | 'video';
  deliveryType: 'upload' | 'authenticated';
  allowedFormats: string[];
  maxBytes: number;
  timestamp: number;
  exp: number; // Unix timestamp hết hạn (15 phút)
}

export interface SignatureResponseData {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  publicId: string;
  resourceType: 'image' | 'video';
  deliveryType: 'upload' | 'authenticated';
  uploadUrl: string;
  allowedFormats: string[];
  maxFileSize: number;
  tags: string;
  context: string;
  intentToken: string;
}

export interface ConfirmedAssetData {
  publicId: string;
  secureUrl: string;
  resourceType: 'image' | 'video';
  format: string;
  bytes: number;
  purpose: MediaPurpose;
  ticketId?: number;
  uploaderId?: number;
  width?: number;
  height?: number;
  duration?: number;
  confirmedAt: string;
}

// Bộ lưu trữ tài sản tạm thời chỉ dùng làm cache / unit test fallback khi được bật tường minh
export const confirmedAssetsStore = new Map<string, ConfirmedAssetData>();

export function isInMemoryMediaFallbackAllowed(): boolean {
  return (
    process.env.NODE_ENV === 'test' &&
    process.env.MEDIA_ALLOW_IN_MEMORY_FALLBACK === 'true'
  );
}

/**
 * Lấy khóa bí mật dùng để ký và xác minh Intent Token nội bộ máy chủ
 */
function getIntentSigningSecret(): string {
  const cloudConfig = getCloudinaryConfig();
  if (cloudConfig?.apiSecret) {
    return cloudConfig.apiSecret;
  }
  return getJwtSecret();
}

/**
 * Tạo mã xác thực phiên tải lên (Upload Intent Token) có chữ ký HMAC-SHA256
 */
export function generateIntentToken(payload: UploadIntentPayload): string {
  const secret = getIntentSigningSecret();
  const jsonPayload = JSON.stringify(payload);
  const base64Payload = Buffer.from(jsonPayload).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(base64Payload).digest('base64url');
  return `${base64Payload}.${signature}`;
}

/**
 * Giải mã và xác thực tính toàn vẹn của Upload Intent Token
 */
export function verifyIntentToken(token: string): UploadIntentPayload {
  const parts = token.split('.');
  if (parts.length !== 2) {
    throw new Error('INVALID_INTENT_TOKEN: Định dạng Intent Token không hợp lệ.');
  }

  const [base64Payload, providedSignature] = parts;
  const secret = getIntentSigningSecret();
  const expectedSignature = crypto.createHmac('sha256', secret).update(base64Payload).digest('base64url');

  const providedBuf = Buffer.from(providedSignature);
  const expectedBuf = Buffer.from(expectedSignature);

  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    throw new Error('INVALID_INTENT_SIGNATURE: Chữ ký Intent Token bị sai hoặc đã bị chỉnh sửa trái phép.');
  }

  let payload: UploadIntentPayload;
  try {
    const jsonStr = Buffer.from(base64Payload, 'base64url').toString('utf8');
    payload = JSON.parse(jsonStr);
  } catch {
    throw new Error('MALFORMED_INTENT_PAYLOAD: Dữ liệu Intent Token bị biến dạng.');
  }

  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp < now) {
    throw new Error('EXPIRED_INTENT_TOKEN: Phiên cấp phép tải lên đã hết hạn (quá 15 phút). Vui lòng yêu cầu cấp chữ ký mới.');
  }

  return payload;
}
