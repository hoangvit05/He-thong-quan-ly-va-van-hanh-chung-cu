// =========================================================================
// KIỂM THỬ CỔNG CƯ DÂN TRÊN WEB (RESIDENT PORTAL UNIT & CONTRACT TESTS)
// =========================================================================

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webRoot = path.resolve(__dirname, '..');

function createStorageMock() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(String(k), String(v)); },
    removeItem: (k) => { store.delete(k); },
    clear: () => { store.clear(); },
  };
}

globalThis.sessionStorage = createStorageMock();
globalThis.localStorage = createStorageMock();

const {
  normalizeResidentMonth,
  isValidResidentMonth,
  formatResidentMoney,
  isSafeHttpsQrUrl,
  friendlyVietQrError,
  validateResidentPasswordChange,
  validateResidentTicketInput,
  validateResidentFeedbackInput,
  validateResidentRatingInput,
  getResidentTicketStatusLabel,
} = await import('../src/utils/residentPortal.ts');

const {
  getOrCreateTicketIdempotencyKey,
  clearTicketIdempotencyKey,
  clearAllWebIdempotencyKeys,
} = await import('../src/utils/idempotency.ts');

describe('Resident Portal Helpers & Security Contracts', () => {
  beforeEach(() => {
    globalThis.sessionStorage.clear();
    globalThis.localStorage.clear();
  });

  it('RP-01: normalizeResidentMonth chuẩn hóa cả YYYY-MM, MM/YYYY và khoảng trắng', () => {
    assert.strictEqual(normalizeResidentMonth(''), '');
    assert.strictEqual(normalizeResidentMonth('   '), '');
    assert.strictEqual(normalizeResidentMonth(' 2026-11 '), '2026-11');
    assert.strictEqual(normalizeResidentMonth('11/2026'), '2026-11');
    assert.strictEqual(normalizeResidentMonth('2/2026'), '2026-02');
    assert.strictEqual(normalizeResidentMonth('2026 / 9'), '2026-09');
    assert.strictEqual(normalizeResidentMonth('13/2026'), null);
    assert.strictEqual(normalizeResidentMonth('abc'), null);
    assert.strictEqual(isValidResidentMonth('2026-12'), true);
    assert.strictEqual(isValidResidentMonth('2026-13'), false);
  });

  it('RP-02: formatResidentMoney tính toán chính xác bằng chuỗi và chặn số vượt MAX_SAFE_INTEGER', () => {
    assert.strictEqual(formatResidentMoney(null), '—');
    assert.strictEqual(formatResidentMoney('0'), '0 ₫');
    assert.strictEqual(formatResidentMoney('1500000'), '1.500.000 ₫');
    assert.strictEqual(formatResidentMoney('125000.556'), '125.000,56 ₫');
    assert.strictEqual(formatResidentMoney(Number.MAX_SAFE_INTEGER + 100), '—');
    assert.strictEqual(formatResidentMoney(Number.POSITIVE_INFINITY), '—');
  });

  it('RP-03: isSafeHttpsQrUrl chỉ chấp nhận HTTPS và friendlyVietQrError ẩn biến cấu hình backend', () => {
    assert.strictEqual(isSafeHttpsQrUrl('https://img.vietqr.io/image/MB-123.png'), true);
    assert.strictEqual(isSafeHttpsQrUrl('http://img.vietqr.io/a.png'), false);
    assert.strictEqual(isSafeHttpsQrUrl('javascript:alert(1)'), false);
    assert.strictEqual(isSafeHttpsQrUrl(null), false);

    const masked = friendlyVietQrError('Thiếu BQL_BANK_ID hoặc ALLOW_DEMO_VIETQR trên máy chủ');
    assert.ok(!masked.includes('BQL_BANK_ID') && !masked.includes('ALLOW_DEMO_VIETQR'));
  });

  it('RP-04: Validate đổi mật khẩu (72-byte UTF-8, khoảng trắng), báo hỏng, góp ý (chặn Base64) và nghiệm thu', () => {
    assert.ok(validateResidentPasswordChange('', 'abc123', 'abc123'));
    assert.ok(validateResidentPasswordChange('old123', '      ', '      '));
    assert.ok(validateResidentPasswordChange('old123', 'a'.repeat(73), 'a'.repeat(73)));
    assert.ok(validateResidentPasswordChange('old123', 'old123', 'old123'));
    assert.ok(validateResidentPasswordChange('old123', 'new1234', 'mismatch'));
    assert.strictEqual(validateResidentPasswordChange('old123', 'newPass!123', 'newPass!123'), null);

    assert.strictEqual(validateResidentTicketInput('Tiêu đề', 'Điện', 'Mất điện phòng ngủ'), '');
    assert.ok(validateResidentTicketInput('', '', 'Mô tả hợp lệ'));
    assert.ok(validateResidentTicketInput('', 'Điện', 'Ngắn'));

    assert.strictEqual(validateResidentFeedbackInput('Đèn hành lang', 'Cần thay bóng đèn tầng 3'), '');
    assert.ok(validateResidentFeedbackInput('Góp ý', 'Xem ảnh data:image/png;base64,AAA'));

    assert.ok(validateResidentRatingInput('IN_PROGRESS', 5, true, ''));
    assert.ok(validateResidentRatingInput('COMPLETED', 0, true, ''));
    assert.ok(validateResidentRatingInput('COMPLETED', 5, false, ''));
    assert.strictEqual(validateResidentRatingInput('COMPLETED', 5, true, 'Rất tốt'), '');
    assert.strictEqual(getResidentTicketStatusLabel('COMPLETED'), 'Đã sửa xong');
  });

  it('RP-05: Ticket Idempotency-Key giữ nguyên khi retry cùng payload và xoay khóa khi sửa nội dung', () => {
    const k1 = getOrCreateTicketIdempotencyKey(7, {
      title: 'Hỏng vòi nước',
      category: 'Nước',
      description: 'Vòi rửa chén bị rỉ',
    });
    const k2 = getOrCreateTicketIdempotencyKey(7, {
      title: '  Hỏng vòi nước ',
      category: 'Nước',
      description: 'Vòi rửa chén bị rỉ',
    });
    assert.strictEqual(k1, k2);

    const k3 = getOrCreateTicketIdempotencyKey(7, {
      title: 'Hỏng vòi nước',
      category: 'Nước',
      description: 'Vòi rửa chén bị rỉ nhiều hơn',
    });
    assert.notStrictEqual(k3, k1);

    clearTicketIdempotencyKey(7);
    const k4 = getOrCreateTicketIdempotencyKey(7, {
      title: 'Hỏng vòi nước',
      category: 'Nước',
      description: 'Vòi rửa chén bị rỉ nhiều hơn',
    });
    assert.notStrictEqual(k4, k3);

    clearAllWebIdempotencyKeys();
  });

  it('RP-06: Kiểm tra hợp đồng bảo mật nguồn 5 trang Cổng cư dân Web', () => {
    const readPage = (rel) => fs.readFileSync(path.join(webRoot, 'src/pages/resident-portal', rel), 'utf8');

    const profileSrc = readPage('ResidentProfilePage.tsx');
    assert.ok(profileSrc.includes('API_ENDPOINTS.AUTH.ME'));
    assert.ok(profileSrc.includes('API_ENDPOINTS.AUTH.CHANGE_PASSWORD'));
    assert.ok(profileSrc.includes('clearAuthSession'));

    const createTicketSrc = readPage('tickets/CreateTicketTab.tsx');
    assert.ok(createTicketSrc.includes("purpose: 'tickets'"));
    assert.ok(createTicketSrc.includes('executeDirectSignedUpload'));
    assert.ok(createTicketSrc.includes("'Idempotency-Key'"));

    const timelineSrc = readPage('tickets/TicketTimelineTab.tsx');
    assert.ok(timelineSrc.includes('API_ENDPOINTS.TICKETS.MY_TICKETS'));
    assert.ok(timelineSrc.includes('SecureMediaViewer'));

    const ratingSrc = readPage('tickets/TicketRatingTab.tsx');
    assert.ok(ratingSrc.includes('API_ENDPOINTS.TICKETS.RATE'));

    const invoicesSrc = readPage('ResidentInvoicesPage.tsx');
    assert.ok(invoicesSrc.includes('API_ENDPOINTS.INVOICES.MY_INVOICE'));
    assert.ok(invoicesSrc.includes('API_ENDPOINTS.INVOICES.VIETQR'));
    assert.ok(invoicesSrc.includes('qrData.bankId') && invoicesSrc.includes('qrData.transferContent'));

    const feedbackSrc = readPage('ResidentFeedbackPage.tsx');
    assert.ok(feedbackSrc.includes('API_ENDPOINTS.FEEDBACK.MY_FEEDBACK'));
    assert.ok(feedbackSrc.includes('API_ENDPOINTS.FEEDBACK.SUBMIT'));

    const noticesSrc = readPage('ResidentNotificationsPage.tsx');
    assert.ok(noticesSrc.includes('API_ENDPOINTS.NOTIFICATIONS.LIST'));
    assert.ok(noticesSrc.includes('useResidentNotificationSocket'));
  });
});
