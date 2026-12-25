// =========================================================================
// PORTAL STABILIZATION & AUDIT FIXES TEST SUITE
// Kiểm thử đồng bộ danh mục sự cố, cô lập CSS, tiêu đề Dashboard theo role,
// số tiền còn thiếu trên hóa đơn cư dân, trạng thái phòng và favicon.
// =========================================================================

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webRoot = path.resolve(__dirname, '..');

const {
  TICKET_CATEGORIES,
  TICKET_CATEGORY_FILTER_OPTIONS,
  findTicketCategory,
  formatTicketCategoryLabel,
} = await import('../src/constants/ticketCategories.ts');

const {
  computeResidentRemainingAmount,
  getResidentRoomStatusLabel,
} = await import('../src/utils/residentPortal.ts');

describe('1. Ticket Category Standardization Across Actors & Dataset', () => {
  it('TC-CAT-01: Tất cả giá trị category chuẩn đều khác rỗng và <= 50 ký tự theo API validator', () => {
    assert.ok(TICKET_CATEGORIES.length >= 12);
    assert.strictEqual(
      TICKET_CATEGORIES.some((c) => c.id === 'fire-safety'),
      false,
      'Đã bỏ hạng mục phòng cháy chữa cháy'
    );
    const seenIds = new Set();
    const seenValues = new Set();

    for (const item of TICKET_CATEGORIES) {
      assert.strictEqual(seenIds.has(item.id), false, `Trùng id: ${item.id}`);
      assert.strictEqual(seenValues.has(item.value.toLowerCase()), false, `Trùng value: ${item.value}`);
      seenIds.add(item.id);
      seenValues.add(item.value.toLowerCase());

      assert.ok(item.value.trim().length >= 1 && item.value.trim().length <= 50, `Độ dài value vượt giới hạn 50: ${item.value}`);
      assert.ok(item.shortLabel.trim().length >= 1);
      assert.ok(item.label.trim().length >= 1);
      assert.ok(item.filterValue.trim().length >= 1);
    }
  });

  it('TC-CAT-02: Mỗi filterValue khớp đúng hạng mục chuẩn của nó và không khớp chéo hạng mục khác', () => {
    for (const target of TICKET_CATEGORIES) {
      const needle = target.filterValue.toLowerCase();
      assert.strictEqual(
        target.value.toLowerCase().includes(needle),
        true,
        `filterValue "${target.filterValue}" phải là chuỗi con của "${target.value}"`
      );

      for (const other of TICKET_CATEGORIES) {
        if (other.id === target.id) continue;
        assert.strictEqual(
          other.value.toLowerCase().includes(needle),
          false,
          `filterValue "${target.filterValue}" không được khớp nhầm sang "${other.value}"`
        );
      }
    }
  });

  it('TC-CAT-03: Nhận diện an toàn cả giá trị Dataset lẫn giá trị cũ và không làm crash hoặc biến đổi dữ liệu chưa biết', () => {
    assert.strictEqual(findTicketCategory('Hệ thống điện & chiếu sáng')?.id, 'electrical');
    assert.strictEqual(findTicketCategory('Điện')?.id, 'electrical');
    assert.strictEqual(findTicketCategory('Nước')?.id, 'plumbing');
    assert.strictEqual(findTicketCategory('Internet')?.id, 'internet');
    assert.strictEqual(findTicketCategory('Khóa cửa')?.id, 'doors-locks');
    assert.strictEqual(findTicketCategory('Xây dựng / Cửa')?.id, 'doors-locks');

    // Không tự động đổi chuỗi lưu trữ khi hiển thị giá trị cũ hoặc nhập tự do
    assert.strictEqual(formatTicketCategoryLabel('Nước'), 'Nước');
    assert.strictEqual(formatTicketCategoryLabel('Hỏng công tắc tùy chỉnh'), 'Hỏng công tắc tùy chỉnh');
    assert.strictEqual(formatTicketCategoryLabel(null), 'Chưa phân loại');
    assert.strictEqual(formatTicketCategoryLabel('   '), 'Chưa phân loại');
  });

  it('TC-CAT-04: CreateTicketTab, TicketDispatchPage và TechnicianTasks dùng chung nguồn ticketCategories', () => {
    const createTabSrc = fs.readFileSync(
      path.join(webRoot, 'src/pages/resident-portal/tickets/CreateTicketTab.tsx'),
      'utf8'
    );
    const dispatchSrc = fs.readFileSync(
      path.join(webRoot, 'src/pages/TicketDispatchPage.tsx'),
      'utf8'
    );
    const techTypesSrc = fs.readFileSync(
      path.join(webRoot, 'src/pages/technician-tasks/types.ts'),
      'utf8'
    );

    assert.ok(createTabSrc.includes('TICKET_CATEGORIES'));
    assert.ok(dispatchSrc.includes('TICKET_CATEGORY_FILTER_OPTIONS'));
    assert.ok(techTypesSrc.includes('TICKET_CATEGORY_FILTER_OPTIONS'));
    assert.strictEqual(TICKET_CATEGORY_FILTER_OPTIONS.length, TICKET_CATEGORIES.length);
  });
});

describe('2. CSS Stylesheet Isolation (Zero Unscoped Shared Collisions)', () => {
  const sheets = [
    { file: 'src/styles/technician-tasks.css', root: '.tech-tasks-page' },
    { file: 'src/styles/feedback-management.css', root: '.feedback-page' },
    { file: 'src/styles/announcements.css', root: '.announcements-page' },
  ];

  for (const { file, root } of sheets) {
    it(`CSS-ISO: ${file} cô lập toàn bộ selector bên trong ${root}`, () => {
      const content = fs.readFileSync(path.join(webRoot, file), 'utf8');
      const lines = content.split(/\r?\n/);
      const unscoped = [];

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('/*') || trimmed.startsWith('*') || trimmed.startsWith('@')) {
          continue;
        }
        const openIdx = line.indexOf('{');
        if (openIdx === -1) continue;
        const selectorPart = line.slice(0, openIdx).trim();
        if (!selectorPart || selectorPart === root) continue;
        for (const sel of selectorPart.split(',').map((s) => s.trim()).filter(Boolean)) {
          if (!sel.startsWith(`${root} `)) {
            unscoped.push(`L${i + 1}: ${sel}`);
          }
        }
      }

      assert.deepStrictEqual(unscoped, [], `Phát hiện selector chưa cô lập trong ${file}: ${unscoped.join('; ')}`);
    });
  }
});

describe('3. Dashboard Role Heading, Favicon & Resident UI Polish', () => {
  it('DASH-ROLE: DashboardPage phân biệt tiêu đề ADMIN và BQL mà vẫn giữ nguyên phân quyền', () => {
    const dashSrc = fs.readFileSync(path.join(webRoot, 'src/pages/DashboardPage.tsx'), 'utf8');
    const detailsSrc = fs.readFileSync(path.join(webRoot, 'src/pages/dashboard/BqlDashboardDetailsSection.tsx'), 'utf8');
    assert.ok(dashSrc.includes('Bảng Điều Khiển Quản Trị Hệ Thống'));
    assert.ok(dashSrc.includes('Bàn Làm Việc Ban Quản Lý'));
    assert.ok(dashSrc.includes('const isAdmin ='));
    assert.ok(dashSrc.includes('isBql={isBql}'));
    assert.ok(detailsSrc.includes('{isBql &&'));
  });

  it('FAVICON: Tồn tại web/public/favicon.ico, favicon.svg và được khai báo trong index.html', () => {
    const icoPath = path.join(webRoot, 'public/favicon.ico');
    const svgPath = path.join(webRoot, 'public/favicon.svg');
    const htmlSrc = fs.readFileSync(path.join(webRoot, 'index.html'), 'utf8');

    assert.strictEqual(fs.existsSync(icoPath), true, 'Thiếu web/public/favicon.ico');
    assert.ok(fs.statSync(icoPath).size > 50, 'favicon.ico không hợp lệ');
    assert.strictEqual(fs.existsSync(svgPath), true, 'Thiếu web/public/favicon.svg');
    assert.ok(htmlSrc.includes('href="/favicon.ico"'));
  });

  it('RES-FIN: computeResidentRemainingAmount tính chính xác số tiền còn thiếu và xử lý an toàn biên lỗi', () => {
    assert.strictEqual(computeResidentRemainingAmount('1500000', '500000'), '1000000');
    assert.strictEqual(computeResidentRemainingAmount('1000.50', '250.25'), '750.25');
    assert.strictEqual(computeResidentRemainingAmount('1000', '1000'), '0');
    assert.strictEqual(computeResidentRemainingAmount('1000', '1500'), '0');
    assert.strictEqual(computeResidentRemainingAmount(null, '0'), null);
    assert.strictEqual(computeResidentRemainingAmount('abc', '0'), null);

    assert.strictEqual(getResidentRoomStatusLabel('OCCUPIED'), 'Đang có cư dân ở');
    assert.strictEqual(getResidentRoomStatusLabel('VACANT'), 'Phòng trống');
    assert.strictEqual(getResidentRoomStatusLabel('MAINTENANCE'), 'Đang bảo trì');
  });

  it('IT Admin P0 & P1: tách dashboard, đăng ký cư dân, vòng đời cư trú, hủy/sửa lại phiếu, tài khoản & thông báo kỹ thuật', () => {
    const dashSrc = fs.readFileSync(path.join(webRoot, 'src/pages/DashboardPage.tsx'), 'utf8');
    assert.ok(
      dashSrc.includes('API_ENDPOINTS.AUTH.ADMIN_USERS_SUMMARY') && dashSrc.includes('const isAdmin ='),
      'DashboardPage phải tách luồng ADMIN gọi ADMIN_USERS_SUMMARY'
    );

    const loginSrc = fs.readFileSync(path.join(webRoot, 'src/pages/LoginPage.tsx'), 'utf8');
    assert.ok(
      loginSrc.includes('API_ENDPOINTS.AUTH.REGISTER'),
      'LoginPage phải hỗ trợ form đăng ký cư dân mới qua API_ENDPOINTS.AUTH.REGISTER'
    );

    const residentsSrc = fs.readFileSync(path.join(webRoot, 'src/pages/ResidentsPage.tsx'), 'utf8');
    assert.ok(
      !residentsSrc.includes('CreateResidentModal') && residentsSrc.includes('roomId: null'),
      'ResidentsPage phải bỏ chức năng thêm cư dân mới và vẫn hỗ trợ gỡ phòng move-out (roomId: null)'
    );

    const timelineSrc = fs.readFileSync(
      path.join(webRoot, 'src/pages/resident-portal/tickets/TicketTimelineTab.tsx'),
      'utf8'
    );
    assert.ok(timelineSrc.includes('Hủy phiếu'), 'TicketTimelineTab phải có nút Hủy phiếu ở trạng thái PENDING');

    const ratingSrc = fs.readFileSync(
      path.join(webRoot, 'src/pages/resident-portal/tickets/TicketRatingTab.tsx'),
      'utf8'
    );
    assert.ok(ratingSrc.includes('Yêu cầu sửa lại'), 'TicketRatingTab phải có nút Yêu cầu sửa lại ở trạng thái COMPLETED');

    const routesSrc = fs.readFileSync(path.join(webRoot, 'src/routes/AppRoutes.tsx'), 'utf8');
    assert.ok(
      fs.existsSync(path.join(webRoot, 'src/pages/AccountSecurityPage.tsx')) &&
        fs.existsSync(path.join(webRoot, 'src/pages/TechnicianNotificationsPage.tsx')) &&
        routesSrc.includes('/account') &&
        routesSrc.includes('/technician/notifications'),
      'Phải có trang AccountSecurityPage (/account) và TechnicianNotificationsPage (/technician/notifications) trong AppRoutes'
    );
  });
});
