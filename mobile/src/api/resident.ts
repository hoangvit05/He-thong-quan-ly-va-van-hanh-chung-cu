import axios from 'axios';

export interface Envelope<T> {
  success: boolean;
  data: T;
  message?: string;
  pagination?: { page: number; limit: number; total: number; totalPages: number };
}
export interface Resident {
  id: number; username: string; fullName: string; email: string | null; phone: string | null;
  role: string; isApproved: boolean; isActive?: boolean; roomId: number | null;
  room?: { id: number; roomNumber: string; floor: number; area: string | number; status: string } | null;
}
export interface Invoice {
  id: number; month: string; managementFee: string | number; parkingFee: string | number;
  waterFee: string | number; otherFee: string | number; totalAmount: string | number;
  paidAmount: string | number; status: 'UNPAID' | 'PARTIALLY_PAID' | 'PAID'; dueDate: string | null;
  payments: { id: number; amount: string | number; paidAt: string; paymentMethod: string }[];
}
export interface VietQr {
  invoiceId: number;
  roomNumber?: string;
  totalAmount?: string | number;
  paidAmount: string | number;
  remainingAmount: string | number;
  isFullyPaid: boolean;
  bankId?: string | null;
  accountNo?: string | null;
  accountName?: string | null;
  transferContent?: string | null;
  vietQrUrl: string | null;
}
export interface Notice {
  id: number; title: string; content: string; targetRoom: string | null; createdAt: string;
  author?: { fullName: string } | null;
}
export function unwrap<T>(body: Envelope<T>): T {
  if (!body || body.success !== true) throw new Error(body?.message || 'Máy chủ trả về dữ liệu không hợp lệ.');
  return body.data;
}
export function assertResident(user: Resident) {
  if (!user || user.role !== 'RESIDENT') throw new Error('Ứng dụng này dành cho tài khoản cư dân.');
  if (user.isActive === false) throw new Error('Tài khoản đã bị vô hiệu hóa. Vui lòng liên hệ Quản trị viên.');
  if (!user.isApproved) throw new Error('Tài khoản đang chờ Ban quản lý phê duyệt.');
}
export function extractRetryAfterSeconds(error: unknown): number | undefined {
  if (!axios.isAxiosError(error)) return undefined;
  const headers = error.response?.headers as Record<string, unknown> | undefined;
  const raw = headers?.['retry-after'] ?? headers?.['Retry-After'];
  if (raw === undefined || raw === null) return undefined;
  const parsed = Number.parseInt(String(raw).trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}
export function isAccountRevoked403(error: unknown): boolean {
  if (!axios.isAxiosError(error) || error.response?.status !== 403) return false;
  const data = error.response.data as { code?: unknown; message?: unknown } | undefined;
  const code = typeof data?.code === 'string' ? data.code : '';
  if (code === 'ACCOUNT_DEACTIVATED' || code === 'ACCOUNT_NOT_APPROVED') return true;
  const msg = typeof data?.message === 'string' ? data.message.toLowerCase() : '';
  return msg.includes('vô hiệu hóa') || msg.includes('chưa được phê duyệt') || msg.includes('thu hồi quyền truy cập');
}
export function errorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const message = error.response?.data?.message;
    if (typeof message === 'string' && message) return message;
    if (axios.isCancel(error) || error.code === 'ERR_CANCELED') return 'Đã hủy yêu cầu.';
    if (error.code === 'ECONNABORTED') return 'Kết nối quá thời gian chờ. Vui lòng thử lại.';
    if (!error.response) return 'Không kết nối được máy chủ. Kiểm tra mạng và thử lại.';
    const status = error.response.status;
    if (status === 400) return 'Thông tin gửi lên chưa hợp lệ. Vui lòng kiểm tra lại.';
    if (status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
    if (status === 403) return 'Bạn không có quyền thực hiện thao tác này.';
    if (status === 404) return 'Không tìm thấy dữ liệu yêu cầu.';
    if (status === 409) return 'Dữ liệu vừa thay đổi trên hệ thống. Vui lòng tải lại và kiểm tra.';
    if (status === 429) {
      const retryAfter = extractRetryAfterSeconds(error);
      return retryAfter
        ? `Quá nhiều yêu cầu. Vui lòng thử lại sau ${retryAfter} giây.`
        : 'Quá nhiều yêu cầu. Vui lòng thử lại sau giây lát.';
    }
    if (status === 503) return 'Dịch vụ tạm thời gián đoạn. Vui lòng thử lại sau.';
    return 'Không thực hiện được yêu cầu. Vui lòng thử lại.';
  }
  return error instanceof Error ? error.message : 'Có lỗi xảy ra. Vui lòng thử lại.';
}
export const MAX_BCRYPT_PASSWORD_BYTES = 72;
export function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x7f) bytes += 1;
    else if (code <= 0x7ff) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) { bytes += 4; i++; }
    else bytes += 3;
  }
  return bytes;
}
export function validatePassword(current: string, next: string, confirm: string): string | null {
  if (!current) return 'Nhập mật khẩu hiện tại.';
  if (!next.trim()) return 'Mật khẩu mới không được chỉ gồm khoảng trắng.';
  if (next.length < 6) return 'Mật khẩu mới phải có ít nhất 6 ký tự.';
  if (utf8ByteLength(next) > MAX_BCRYPT_PASSWORD_BYTES) {
    return `Mật khẩu mới vượt quá giới hạn tối đa ${MAX_BCRYPT_PASSWORD_BYTES} byte UTF-8.`;
  }
  if (next === current) return 'Mật khẩu mới phải khác mật khẩu hiện tại.';
  if (next !== confirm) return 'Xác nhận mật khẩu không khớp.';
  return null;
}
export function validMonth(value: string) { return value === '' || /^\d{4}-(0[1-9]|1[0-2])$/.test(value); }
// Accept month-first/year-first input and whitespace without changing text while the IME is composing.
export function normalizeMonth(value: string): string | null {
  const text = value.trim();
  if (!text) return '';
  const yearFirst = /^(\d{4})(?:\s*[-/]\s*|\s+)(\d{1,2})$/.exec(text);
  const monthFirst = /^(\d{1,2})(?:\s*[-/]\s*|\s+)(\d{4})$/.exec(text);
  if (!yearFirst && !monthFirst) return null;
  const year = yearFirst ? yearFirst[1] : monthFirst![2];
  const month = yearFirst ? yearFirst[2] : monthFirst![1];
  const result = year + '-' + month.padStart(2, '0');
  return validMonth(result) ? result : null;
}
export function money(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  let raw: string;
  if (typeof value === 'number') {
    // Reject non-finite values and unsafe magnitudes where JS number loses integer precision.
    if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) return '—';
    if (value === 0 || Object.is(value, -0) || Math.abs(value) < 0.001) return '0 ₫';
    raw = String(value);
  } else if (typeof value === 'string') {
    raw = value.trim();
    if (!raw) return '—';
  } else {
    return '—';
  }
  const match = /^([+-])?(\d+)(?:\.(\d+))?$/.exec(raw);
  if (!match) return '—';
  const sign = match[1] === '-' ? '-' : '';
  const intDigits = match[2].replace(/^0+(?=\d)/, '');
  const fracRaw = match[3] || '';
  const frac2 = fracRaw.slice(0, 2).padEnd(2, '0');
  let combined = (intDigits + frac2).split('').map(Number);
  if (fracRaw.length > 2 && fracRaw[2] >= '5') {
    let carry = 1;
    for (let i = combined.length - 1; i >= 0 && carry; i--) {
      const next = combined[i] + carry;
      combined[i] = next % 10;
      carry = next >= 10 ? 1 : 0;
    }
    if (carry) combined = [1, ...combined];
  }
  const roundedInt = combined.slice(0, combined.length - 2).join('') || '0';
  const roundedFrac = combined.slice(combined.length - 2).join('').replace(/0+$/, '');
  const isZero = roundedInt === '0' && roundedFrac === '';
  const grouped = roundedInt.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${isZero ? '' : sign}${grouped}${roundedFrac ? ',' + roundedFrac : ''} ₫`;
}
export function dateLabel(value: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('vi-VN');
}
export function safeQrUrl(value: string | null) {
  // Only render the HTTPS image URL; never execute/open a server-supplied scheme.
  return typeof value === 'string' && /^https:\/\/[^\s]+$/i.test(value) ? value : null;
}
export const invoiceStatus = { UNPAID: 'Chưa thanh toán', PARTIALLY_PAID: 'Thanh toán một phần', PAID: 'Đã thanh toán' };
