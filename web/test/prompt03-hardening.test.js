import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

class MemoryStorage {
  constructor() {
    this.map = new Map();
  }
  getItem(k) {
    return this.map.has(k) ? this.map.get(k) : null;
  }
  setItem(k, v) {
    this.map.set(k, String(v));
  }
  removeItem(k) {
    this.map.delete(k);
  }
  clear() {
    this.map.clear();
  }
}

globalThis.localStorage = new MemoryStorage();
globalThis.sessionStorage = new MemoryStorage();

import {
  clearAuthSession,
  consumeAuthRedirectNotice,
  formatAxiosError,
  getStoredToken,
  logoutSession,
  setAuthSession,
  validateWebPassword,
} from '../src/utils/auth.ts';
import {
  clearAllWebIdempotencyKeys,
  clearPaymentIdempotencyKey,
  generateIdempotencyKey,
  getOrCreatePaymentIdempotencyKey,
} from '../src/utils/idempotency.ts';
import { validateAdminUsersResponse } from '../src/utils/adminPagination.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webRoot = path.resolve(__dirname, '..');

function compareSemver(a, b) {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

describe('Prompt 03 Web Hardening & Contract Verification', () => {
  beforeEach(() => {
    globalThis.localStorage.clear();
    globalThis.sessionStorage.clear();
  });

  it('W01: React Router v7 patched against GHSA-x8j4-g9rr-8j87 (>= 7.18.3) and AppRoutes preserves routes', () => {
    const lock = JSON.parse(fs.readFileSync(path.join(webRoot, 'package-lock.json'), 'utf8'));
    const rr = lock.packages?.['node_modules/react-router']?.version;
    const rrd = lock.packages?.['node_modules/react-router-dom']?.version;
    assert.ok(rr && compareSemver(rr, '7.18.3') >= 0, `react-router must be >= 7.18.3, got ${rr}`);
    assert.ok(rrd && compareSemver(rrd, '7.18.3') >= 0, `react-router-dom must be >= 7.18.3, got ${rrd}`);

    const appRoutes = fs.readFileSync(path.join(webRoot, 'src/routes/AppRoutes.tsx'), 'utf8');
    for (const routePath of [
      '/login',
      '/unauthorized',
      '/dashboard',
      '/admin/accounts',
      '/residents',
      '/tickets/dispatch',
      '/billing',
      '/feedback',
      '/announcements',
      '/technician/tasks',
      '/resident/profile',
      '/resident/tickets',
      '/resident/invoices',
      '/resident/feedback',
      '/resident/notifications',
    ]) {
      assert.ok(appRoutes.includes(routePath), `AppRoutes.tsx must keep route ${routePath}`);
    }
  });

  it('W02: Persistent Idempotency-Key reuses on identical retry, rotates on payload change, isolates users, and clears on logout', () => {
    const k1 = getOrCreatePaymentIdempotencyKey(10, {
      invoiceId: 42,
      paidAmount: 150000,
      paymentMethod: 'VIETQR',
      transactionCode: 'ft_abc_01',
      note: 'Thanh toán kỳ 1',
    });
    assert.match(k1, /^[A-Za-z0-9._:-]{1,128}$/);

    // Identical retry (with case/whitespace variation on transactionCode matching backend normalization) reuses k1
    const k1Retry = getOrCreatePaymentIdempotencyKey(10, {
      invoiceId: 42,
      paidAmount: 150000,
      paymentMethod: 'VIETQR',
      transactionCode: ' FT_ABC_01 ',
      note: 'Thanh toán kỳ 1',
    });
    assert.strictEqual(k1Retry, k1);

    // Materially changed amount generates new key
    const k2 = getOrCreatePaymentIdempotencyKey(10, {
      invoiceId: 42,
      paidAmount: 200000,
      paymentMethod: 'VIETQR',
      transactionCode: 'FT_ABC_01',
      note: 'Thanh toán kỳ 1',
    });
    assert.notStrictEqual(k2, k1);

    // Different user does not reuse user 10 key
    const kOtherUser = getOrCreatePaymentIdempotencyKey(11, {
      invoiceId: 42,
      paidAmount: 200000,
      paymentMethod: 'VIETQR',
      transactionCode: 'FT_ABC_01',
      note: 'Thanh toán kỳ 1',
    });
    assert.notStrictEqual(kOtherUser, k2);

    // Clearing invoice key clears user 10 key only
    clearPaymentIdempotencyKey(10, 42);
    const kAfterClear = getOrCreatePaymentIdempotencyKey(10, {
      invoiceId: 42,
      paidAmount: 200000,
      paymentMethod: 'VIETQR',
      transactionCode: 'FT_ABC_01',
      note: 'Thanh toán kỳ 1',
    });
    assert.notStrictEqual(kAfterClear, k2);

    clearAllWebIdempotencyKeys();
    assert.match(generateIdempotencyKey('pay-99'), /^[A-Za-z0-9._:-]{1,128}$/);
  });

  it('W03: 403 ACCOUNT_DEACTIVATED clears session and redirects; normal 403 preserves session; 429 parses Retry-After & X-Request-Id', () => {
    setAuthSession('jwt-active', { id: 2, role: 'BQL', username: 'bql1' });
    let redirectedTo = '';

    // Normal 403 must keep session (consistent with RBAC tests)
    const normal403 = formatAxiosError(
      {
        config: { url: '/api/admin/users' },
        response: { status: 403, data: { message: 'Bạn không có quyền thực hiện thao tác này.' }, headers: { 'x-request-id': 'req-403-a' } },
      },
      clearAuthSession,
      '/admin/accounts',
      (p) => { redirectedTo = p; }
    );
    assert.strictEqual(getStoredToken(), 'jwt-active');
    assert.strictEqual(redirectedTo, '');
    assert.strictEqual(normal403.requestId, 'req-403-a');

    // 403 deactivated account must clear session + store notice + redirect
    formatAxiosError(
      {
        config: { url: '/api/tickets' },
        response: {
          status: 403,
          data: { message: 'Tài khoản đã bị vô hiệu hóa. Vui lòng liên hệ Quản trị viên.' },
          headers: {},
        },
      },
      clearAuthSession,
      '/tickets/dispatch',
      (p) => { redirectedTo = p; }
    );
    assert.strictEqual(getStoredToken(), null);
    assert.strictEqual(redirectedTo, '/login');
    assert.match(consumeAuthRedirectNotice(), /vô hiệu hóa/);

    // 429 Retry-After header parsing
    const rateErr = formatAxiosError({
      config: { url: '/api/auth/login' },
      response: { status: 429, data: {}, headers: { 'retry-after': '45', 'x-request-id': 'req-429-b' } },
    });
    assert.strictEqual(rateErr.retryAfter, 45);
    assert.strictEqual(rateErr.requestId, 'req-429-b');
    assert.match(rateErr.message, /45 giây/);
  });

  it('W04: logoutSession calls server POST /api/auth/logout before clearing local session, and cleans up even offline', async () => {
    setAuthSession('jwt-to-revoke', { id: 1, role: 'ADMIN', username: 'admin1' });
    getOrCreatePaymentIdempotencyKey(1, { invoiceId: 5, paidAmount: 1000, paymentMethod: 'CASH' });

    const steps = [];
    await logoutSession(async () => {
      steps.push(`server-token:${getStoredToken()}`);
    });
    assert.deepStrictEqual(steps, ['server-token:jwt-to-revoke']);
    assert.strictEqual(getStoredToken(), null);

    // Offline server failure still wipes local session
    setAuthSession('jwt-offline', { id: 1, role: 'ADMIN', username: 'admin1' });
    await logoutSession(async () => {
      throw new Error('Network Error');
    });
    assert.strictEqual(getStoredToken(), null);
  });

  it('W05: validateWebPassword enforces non-whitespace and UTF-8 72-byte bcrypt limit', () => {
    assert.ok(validateWebPassword('      '));
    assert.ok(validateWebPassword('12345'));
    assert.ok(validateWebPassword('ề'.repeat(25))); // 25 chars = 75 bytes UTF-8 > 72
    assert.strictEqual(validateWebPassword('ề'.repeat(24)), null); // 72 bytes UTF-8
    assert.strictEqual(validateWebPassword('Admin@2026!'), null);
  });

  it('W06: AdminAccounts preserves isActive, Announcements uses pageLimit: 50, TicketDispatch excludes COMPLETED/CLOSED, Billing uses Idempotency-Key & B01 VietQR', () => {
    const adminRes = validateAdminUsersResponse({
      success: true,
      data: [{ id: 5, username: 'tech2', fullName: 'Tech 2', role: 'TECHNICIAN', isApproved: true, isActive: false }],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
    assert.strictEqual(adminRes.isValid, true);
    assert.strictEqual(adminRes.users[0].isActive, false);

    const readFeature = (pageFile, subFolder) => {
      const parts = [fs.readFileSync(path.join(webRoot, 'src/pages', pageFile), 'utf8')];
      const subDir = path.join(webRoot, 'src/pages', subFolder);
      if (fs.existsSync(subDir)) {
        for (const f of fs.readdirSync(subDir).sort()) {
          if (/\.(ts|tsx)$/.test(f)) {
            parts.push(fs.readFileSync(path.join(subDir, f), 'utf8'));
          }
        }
      }
      return parts.join('\n');
    };

    const announcementsSrc = readFeature('AnnouncementsPage.tsx', 'announcements');
    assert.ok(announcementsSrc.includes('pageLimit: 50'), 'AnnouncementsPage must use pageLimit: 50 for /api/notifications');

    const dispatchSrc = readFeature('TicketDispatchPage.tsx', 'ticket-dispatch');
    assert.ok(dispatchSrc.includes("ticket.status === 'COMPLETED' || ticket.status === 'CLOSED'"));
    assert.ok(dispatchSrc.includes('tech.isActive !== false'));

    const billingSrc = readFeature('BillingManagerPage.tsx', 'billing');
    assert.ok(billingSrc.includes("'Idempotency-Key'"));
    assert.ok(billingSrc.includes('totalNewInvoiceCents <= 0'));
    assert.ok(billingSrc.includes('qrData.bankId') && billingSrc.includes('qrData.accountNo') && billingSrc.includes('qrData.transferContent'));
  });
});
