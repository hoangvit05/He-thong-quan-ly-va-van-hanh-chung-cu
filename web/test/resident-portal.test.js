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
  getResidentInvoiceDueInfo,
} = await import('../src/utils/residentPortal.ts');

const {
  getOrCreateTicketIdempotencyKey,
  clearTicketIdempotencyKey,
  clearAllWebIdempotencyKeys,
} = await import('../src/utils/idempotency.ts');

const {
  MAX_RESIDENT_TICKET_IMAGES,
  getTicketIncidentMediaUrls,
} = await import('../src/utils/mediaUpload.ts');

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

    const settingsSrc = readPage('ResidentSettingsModal.tsx');
    assert.ok(settingsSrc.includes('API_ENDPOINTS.AUTH.ME'));
    assert.ok(settingsSrc.includes('Thông tin căn hộ'));
    assert.ok(settingsSrc.includes('Số phòng'));
    assert.ok(!settingsSrc.includes('Trạng thái phòng'));
    assert.ok(settingsSrc.includes('API_ENDPOINTS.AUTH.CHANGE_PASSWORD'));
    assert.ok(settingsSrc.includes('clearAuthSession'));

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
    assert.ok(invoicesSrc.includes('qrData.bankId') && invoicesSrc.includes('qrData.accountName') && invoicesSrc.includes('/vietqr-bql.png'));

    const feedbackSrc = readPage('ResidentFeedbackPage.tsx');
    assert.ok(feedbackSrc.includes('API_ENDPOINTS.FEEDBACK.MY_FEEDBACK'));
    assert.ok(feedbackSrc.includes('API_ENDPOINTS.FEEDBACK.SUBMIT'));

    const noticesSrc = readPage('ResidentNotificationsPage.tsx');
    assert.ok(noticesSrc.includes('API_ENDPOINTS.NOTIFICATIONS.LIST'));
    assert.ok(noticesSrc.includes('useResidentNotificationSocket'));
    assert.ok(noticesSrc.includes('setSelectedNotice(notice)'));
    assert.ok(!noticesSrc.includes('Đọc thông báo'));
  });

  it('RP-07: getResidentInvoiceDueInfo cảnh báo khung đỏ khi quá hạn hoặc cách tối đa 1 ngày kết toán', () => {
    const now = new Date(2026, 11, 25, 14, 0, 0); // 25/12/2026

    const paidOverdue = getResidentInvoiceDueInfo(
      { status: 'PAID', dueDate: new Date(2026, 9, 15, 23, 59, 59).toISOString() },
      now
    );
    assert.strictEqual(paidOverdue.state, 'paid');
    assert.strictEqual(paidOverdue.isAlert, false);

    const overdue = getResidentInvoiceDueInfo(
      { status: 'UNPAID', dueDate: new Date(2026, 11, 20, 23, 59, 59).toISOString() },
      now
    );
    assert.strictEqual(overdue.state, 'overdue');
    assert.strictEqual(overdue.daysDiff, -5);
    assert.strictEqual(overdue.isAlert, true);

    const dueToday = getResidentInvoiceDueInfo(
      { status: 'UNPAID', dueDate: new Date(2026, 11, 25, 23, 59, 59).toISOString() },
      now
    );
    assert.strictEqual(dueToday.state, 'due_soon');
    assert.strictEqual(dueToday.daysDiff, 0);
    assert.strictEqual(dueToday.isAlert, true);

    const dueTomorrow = getResidentInvoiceDueInfo(
      { status: 'PARTIALLY_PAID', dueDate: new Date(2026, 11, 26, 8, 0, 0).toISOString() },
      now
    );
    assert.strictEqual(dueTomorrow.state, 'due_soon');
    assert.strictEqual(dueTomorrow.daysDiff, 1);
    assert.strictEqual(dueTomorrow.isAlert, true);

    const dueLater = getResidentInvoiceDueInfo(
      { status: 'UNPAID', dueDate: new Date(2026, 11, 27, 8, 0, 0).toISOString() },
      now
    );
    assert.strictEqual(dueLater.state, 'normal');
    assert.strictEqual(dueLater.daysDiff, 2);
    assert.strictEqual(dueLater.isAlert, false);

    const noDue = getResidentInvoiceDueInfo({ status: 'UNPAID', dueDate: null }, now);
    assert.strictEqual(noDue.state, 'none');
    assert.strictEqual(noDue.isAlert, false);
  });

  it('RP-08: Cư dân chỉ được upload tối đa 5 ảnh (không video, chú thích Giới hạn 5 ảnh.) và BQL/Kỹ thuật xem đủ nhiều ảnh', () => {
    assert.strictEqual(MAX_RESIDENT_TICKET_IMAGES, 5);

    const createTicketSrc = fs.readFileSync(
      path.join(webRoot, 'src/pages/resident-portal/tickets/CreateTicketTab.tsx'),
      'utf8'
    );
    assert.ok(createTicketSrc.includes('Giới hạn 5 ảnh.'), 'Thiếu chú thích "Giới hạn 5 ảnh."');
    assert.ok(createTicketSrc.includes('multiple'), 'Input file phải bật multiple để chọn nhiều ảnh');
    assert.ok(createTicketSrc.includes('accept="image/jpeg,image/png,image/webp"'), 'Chỉ cho phép ảnh JPG/PNG/WebP');
    assert.ok(!createTicketSrc.includes('video/mp4'), 'Không được chấp nhận video/mp4 ở form cư dân');
    assert.ok(!createTicketSrc.includes('video/quicktime'), 'Không được chấp nhận video/quicktime ở form cư dân');
    assert.ok(!createTicketSrc.includes('5 MB'), 'Phải bỏ dòng chú thích dung lượng 5 MB');
    assert.ok(!createTicketSrc.includes('20 MB'), 'Phải bỏ dòng chú thích dung lượng 20 MB');
    assert.ok(!createTicketSrc.includes('10 MB'), 'Phải bỏ dòng chú thích dung lượng 10 MB');

    const img1 = 'https://res.cloudinary.com/demo/image/authenticated/v1/apartment/tickets/a.jpg';
    const img2 = 'https://res.cloudinary.com/demo/image/authenticated/v1/apartment/tickets/b.png';
    const img3 = 'https://res.cloudinary.com/demo/image/authenticated/v1/apartment/tickets/c.webp';
    const mat1 = 'https://res.cloudinary.com/demo/image/authenticated/v1/apartment/materials/m.jpg';

    const merged = getTicketIncidentMediaUrls({
      mediaUrl: img1,
      mediaUrls: [img1, img2],
      mediaAssets: [
        { url: img2, purpose: 'tickets' },
        { url: img3, purpose: 'tickets' },
        { url: mat1, purpose: 'materials' },
      ],
    });
    assert.deepStrictEqual(merged, [img1, img2, img3]);

    const keyA = getOrCreateTicketIdempotencyKey(99, {
      title: 'Sự cố nước',
      category: 'Nước',
      description: 'Rò rỉ ống nước nhà vệ sinh',
      mediaUrl: img1,
      mediaUrls: [img1],
    });
    const keyB = getOrCreateTicketIdempotencyKey(99, {
      title: 'Sự cố nước',
      category: 'Nước',
      description: 'Rò rỉ ống nước nhà vệ sinh',
      mediaUrl: img1,
      mediaUrls: [img1, img2],
    });
    assert.notStrictEqual(keyA, keyB, 'Thay đổi danh sách ảnh phải tạo Idempotency-Key mới');
    clearTicketIdempotencyKey(99);

    for (const rel of [
      'src/pages/ticket-dispatch/TicketDispatchModals.tsx',
      'src/pages/technician-tasks/TechnicianTaskModals.tsx',
      'src/pages/resident-portal/tickets/TicketTimelineTab.tsx',
    ]) {
      const src = fs.readFileSync(path.join(webRoot, rel), 'utf8');
      assert.ok(src.includes('getTicketIncidentMediaUrls'), `${rel} phải dùng getTicketIncidentMediaUrls`);
      assert.ok(src.includes('SecureMediaViewer'), `${rel} phải dùng SecureMediaViewer`);
    }
  });
});
