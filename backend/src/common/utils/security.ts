// =========================================================================
// TIỆN ÍCH BẢO MẬT MẬT KHẨU & CHUẨN HÓA ĐỊNH DANH (SECURITY HELPERS)
// =========================================================================

import bcrypt from 'bcryptjs';

const SALT_ROUNDS = 10;
export const MIN_PASSWORD_CHARS = 6;
export const MAX_BCRYPT_PASSWORD_BYTES = 72;

export interface PasswordValidationResult {
  isValid: boolean;
  error?: string;
}

/**
 * Kiểm tra chính sách mật khẩu rõ ràng và bảo vệ giới hạn 72-byte UTF-8 của bcrypt
 * để tránh bcrypt cắt ngầm (silent truncation).
 */
export function validatePasswordStrength(
  rawPassword: unknown,
  fieldLabel = 'Mật khẩu'
): PasswordValidationResult {
  if (typeof rawPassword !== 'string' || rawPassword.length === 0) {
    return { isValid: false, error: `${fieldLabel} là bắt buộc.` };
  }

  if (rawPassword.trim().length === 0) {
    return { isValid: false, error: `${fieldLabel} không được chỉ chứa toàn khoảng trắng.` };
  }

  if (rawPassword.length < MIN_PASSWORD_CHARS) {
    return {
      isValid: false,
      error: `${fieldLabel} phải có độ dài tối thiểu ${MIN_PASSWORD_CHARS} ký tự.`,
    };
  }

  const byteLength = Buffer.byteLength(rawPassword, 'utf8');
  if (byteLength > MAX_BCRYPT_PASSWORD_BYTES) {
    return {
      isValid: false,
      error: `${fieldLabel} vượt quá giới hạn tối đa ${MAX_BCRYPT_PASSWORD_BYTES} byte UTF-8 của thuật toán băm Bcrypt.`,
    };
  }

  return { isValid: true };
}

/**
 * Chuẩn hóa số điện thoại nhất quán cho lưu trữ và tra cứu đăng nhập:
 * - Loại bỏ khoảng trắng, dấu gạch ngang, dấu chấm
 * - Chuyển đầu số +84 / 0084 về dạng nội địa 0... nếu theo sau bởi chữ số
 */
export function normalizePhone(rawPhone: string): string {
  const compact = rawPhone.trim().replace(/[\s.-]+/g, '');
  if (compact.startsWith('+84') && compact.length > 3) {
    return '0' + compact.slice(3);
  }
  if (compact.startsWith('0084') && compact.length > 4) {
    return '0' + compact.slice(4);
  }
  return compact;
}

/**
 * Băm mật khẩu dạng rõ thành chuỗi mã hóa an toàn trước khi lưu vào Database
 */
export async function hashPassword(plainText: string): Promise<string> {
  const check = validatePasswordStrength(plainText, 'Mật khẩu');
  if (!check.isValid) {
    throw new Error(check.error || 'Mật khẩu không hợp lệ.');
  }
  return bcrypt.hash(plainText, SALT_ROUNDS);
}

/**
 * So sánh mật khẩu người dùng nhập vào với chuỗi hash trong Database
 */
export async function comparePassword(plainText: string, hash: string): Promise<boolean> {
  if (!plainText || typeof plainText !== 'string' || !hash) return false;
  if (Buffer.byteLength(plainText, 'utf8') > MAX_BCRYPT_PASSWORD_BYTES) {
    return false;
  }
  return bcrypt.compare(plainText, hash);
}
