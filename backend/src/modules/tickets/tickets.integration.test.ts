// =========================================================================
// PHÂN HỆ QUẢN LÝ SỰ CỐ & BÁO HỎNG (TICKETS MODULE) — INTEGRATION TESTS
// Phụ trách: Senior Backend Engineer
// Mục tiêu: Kiểm thử tích hợp thực tế phân hệ Tickets trên PostgreSQL 16 thật:
//           CRUD & Validation, Phân quyền RBAC, Cô lập căn hộ (Room Isolation),
//           State Machine vòng đời ticket, Kê khai vật tư, Nghiệm thu đánh giá,
//           Thuật toán lọc trùng lặp 24h và chống bấm đúp (Debounce Gate).
// =========================================================================
import jwt from 'jsonwebtoken';
import express from 'express';
import http from 'http';
import { v2 as cloudinary } from 'cloudinary';
import { Role, TicketStatus } from '@prisma/client';
import ticketsRouter from './tickets.controller';
import mediaRouter from '../media/media.controller';
import { getJwtSecret } from '../../common/middleware/auth';
import { getCloudinaryConfig } from '../media/media.config';
import { ResourceTracker } from '../../test/integration-setup';

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

/**
 * Dispatch HTTP request trực tiếp qua Express Router và chuỗi Middleware thực tế (extractUser, requireAuth, requireRoles)
 */
function invokeTickets(options: {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  url: string;
  baseUrl?: string;
  token?: string;
  headers?: Record<string, string>;
  body?: any;
  query?: Record<string, string>;
}): Promise<{ statusCode: number; body: any; headers: Record<string, string> }> {
  return new Promise((resolve) => {
    let statusCode = 200;
    let responseBody: any = null;
    const responseHeaders: Record<string, string> = {};

    const headers: Record<string, string> = {};
    if (options.headers) {
      for (const [k, v] of Object.entries(options.headers)) {
        headers[k.toLowerCase()] = v;
      }
    }
    if (options.token) {
      headers['authorization'] = `Bearer ${options.token}`;
    }

    const normalizedUrl = options.url ? (options.url.startsWith('/') ? options.url : `/${options.url}`) : '/';
    const baseUrl = options.baseUrl || '/api/tickets';

    const req: any = {
      method: options.method,
      url: normalizedUrl,
      originalUrl: `${baseUrl}${normalizedUrl === '/' ? '' : normalizedUrl}`,
      baseUrl,
      headers,
      body: options.body || {},
      query: options.query || {},
      params: {},
    };

    const res: any = {
      statusCode: 200,
      setHeader(name: string, val: string | number) {
        responseHeaders[name.toLowerCase()] = String(val);
      },
      status(code: number) {
        statusCode = code;
        this.statusCode = code;
        return this;
      },
      json(data: any) {
        responseBody = data;
        resolve({ statusCode, body: responseBody, headers: responseHeaders });
        return this;
      },
      send(data: any) {
        responseBody = data;
        resolve({ statusCode, body: responseBody, headers: responseHeaders });
        return this;
      },
    };

    (ticketsRouter as any).handle(req, res, (err: any) => {
      if (err) {
        resolve({ statusCode: 500, body: { error: err.message }, headers: responseHeaders });
      } else {
        resolve({ statusCode: 404, body: { message: 'Not found' }, headers: responseHeaders });
      }
    });
  });
}

/**
 * Tạo token JWT chuẩn với chữ ký HS256 thật cho người dùng test
 */
function createAuthToken(user: { id: number; role: Role; username: string; fullName: string; roomId?: number | null }): string {
  return jwt.sign(
    {
      id: user.id,
      role: user.role,
      username: user.username,
      fullName: user.fullName,
      roomId: user.roomId || null,
    },
    getJwtSecret(),
    { expiresIn: '1d', algorithm: 'HS256' }
  );
}

/**
 * Hàm thực thi toàn bộ suite Tickets Integration Tests
 */
export async function runTicketsIntegrationTests(
  prisma: any,
  tracker: ResourceTracker
): Promise<{ passed: number; failed: number }> {
  console.log('------------------------------------------------------');
  console.log('🧪 BẮT ĐẦU CHẠY TICKETS INTEGRATION TESTS TRÊN POSTGRESQL THẬT');
  console.log('------------------------------------------------------\n');

  const results: TestResult[] = [];

  function assert(condition: boolean, testName: string, detail?: string): void {
    if (condition) {
      console.log(`  ✅ [PASS] ${testName}`);
      results.push({ name: testName, passed: true });
    } else {
      const msg = detail ? ` -> ${detail}` : '';
      console.error(`  ❌ [FAIL] ${testName}${msg}`);
      results.push({ name: testName, passed: false, error: detail });
    }
  }

  // Khởi tạo RUN_KEY duy nhất chống xung đột
  const RUN_KEY = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);

  try {
    // -----------------------------------------------------------------------
    // BƯỚC 0: TẠO DỮ LIỆU FIXTURE CĂN HỘ & NGƯỜI DÙNG
    // -----------------------------------------------------------------------
    console.log('1. Khởi tạo Fixtures Căn hộ, Cư dân, BQL và Thợ kỹ thuật:');

    // Phòng 1 (Căn hộ A-101)
    const room1 = await prisma.room.create({
      data: {
        roomNumber: `TCK_${RUN_KEY}_101`,
        floor: 1,
        area: 72.0,
        status: 'OCCUPIED',
      },
    });
    tracker.trackRoom(room1.id);

    // Phòng 2 (Căn hộ B-202 - Dùng cho kiểm thử cách ly Room Isolation)
    const room2 = await prisma.room.create({
      data: {
        roomNumber: `TCK_${RUN_KEY}_202`,
        floor: 2,
        area: 85.0,
        status: 'OCCUPIED',
      },
    });
    tracker.trackRoom(room2.id);

    // Ban Quản Lý (BQL)
    const bqlUser = await prisma.user.create({
      data: {
        username: `bql_tck_${RUN_KEY}`,
        password: '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
        fullName: 'Trưởng Ban Quản Lý Test',
        email: `bql_tck_${RUN_KEY}@building.test`,
        role: Role.BQL,
        isApproved: true,
      },
    });
    tracker.trackUser(bqlUser.id);
    const bqlToken = createAuthToken(bqlUser);

    // Quản trị viên (ADMIN)
    const adminUser = await prisma.user.create({
      data: {
        username: `admin_tck_${RUN_KEY}`,
        password: '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
        fullName: 'Quản Trị Viên Test',
        email: `admin_tck_${RUN_KEY}@building.test`,
        role: Role.ADMIN,
        isApproved: true,
      },
    });
    tracker.trackUser(adminUser.id);
    const adminToken = createAuthToken(adminUser);

    // Thợ kỹ thuật 1 (Được phân công)
    const techUser1 = await prisma.user.create({
      data: {
        username: `tech1_tck_${RUN_KEY}`,
        password: '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
        fullName: 'Nguyễn Văn Thợ 1',
        email: `tech1_tck_${RUN_KEY}@building.test`,
        role: Role.TECHNICIAN,
        isApproved: true,
      },
    });
    tracker.trackUser(techUser1.id);
    const techToken1 = createAuthToken(techUser1);

    // Thợ kỹ thuật 2 (Không được phân công - Dùng để kiểm thử phân quyền thợ)
    const techUser2 = await prisma.user.create({
      data: {
        username: `tech2_tck_${RUN_KEY}`,
        password: '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
        fullName: 'Trần Văn Thợ 2',
        email: `tech2_tck_${RUN_KEY}@building.test`,
        role: Role.TECHNICIAN,
        isApproved: true,
      },
    });
    tracker.trackUser(techUser2.id);
    const techToken2 = createAuthToken(techUser2);

    // Cư dân 1 (Thuộc Phòng 1)
    const residentUser1 = await prisma.user.create({
      data: {
        username: `res1_tck_${RUN_KEY}`,
        password: '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
        fullName: 'Cư Dân Phòng 101',
        email: `res1_tck_${RUN_KEY}@building.test`,
        role: Role.RESIDENT,
        roomId: room1.id,
        isApproved: true,
      },
    });
    tracker.trackUser(residentUser1.id);
    const residentToken1 = createAuthToken(residentUser1);

    // Cư dân 2 (Cùng Phòng 1 - Dùng cho kiểm thử lọc trùng lặp 24h giữa 2 người cùng phòng)
    const residentUser2InRoom1 = await prisma.user.create({
      data: {
        username: `res2_in_r1_${RUN_KEY}`,
        password: '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
        fullName: 'Cư Dân Thứ 2 Phòng 101',
        email: `res2_in_r1_${RUN_KEY}@building.test`,
        role: Role.RESIDENT,
        roomId: room1.id,
        isApproved: true,
      },
    });
    tracker.trackUser(residentUser2InRoom1.id);
    const residentToken2InRoom1 = createAuthToken(residentUser2InRoom1);

    // Cư dân 3 (Thuộc Phòng 2 - Căn hộ khác)
    const residentUser3InRoom2 = await prisma.user.create({
      data: {
        username: `res3_in_r2_${RUN_KEY}`,
        password: '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
        fullName: 'Cư Dân Phòng 202',
        email: `res3_in_r2_${RUN_KEY}@building.test`,
        role: Role.RESIDENT,
        roomId: room2.id,
        isApproved: true,
      },
    });
    tracker.trackUser(residentUser3InRoom2.id);
    const residentToken3InRoom2 = createAuthToken(residentUser3InRoom2);

    // Cư dân 4 (Chưa được gán phòng - Dùng để kiểm thử HIEU-001 phân quyền căn hộ)
    const residentUserUnassigned = await prisma.user.create({
      data: {
        username: `res_unassigned_${RUN_KEY}`,
        password: '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy',
        fullName: 'Cư Dân Chưa Gán Phòng',
        email: `res_unassigned_${RUN_KEY}@building.test`,
        role: Role.RESIDENT,
        roomId: null,
        isApproved: true,
      },
    });
    tracker.trackUser(residentUserUnassigned.id);
    const residentTokenUnassigned = createAuthToken(residentUserUnassigned);

    console.log(`  -> Đã tạo 2 Phòng, 1 BQL, 2 Thợ kỹ thuật, và 4 Cư dân test thành công.\n`);

    const activeCloudName = getCloudinaryConfig()?.cloudName || 'demo';
    const sampleTicketMediaUrl = `https://res.cloudinary.com/${activeCloudName}/image/upload/sample.jpg`;
    const sampleFixedMediaUrl = `https://res.cloudinary.com/${activeCloudName}/image/upload/fixed.jpg`;

    // Fixtures MediaAsset đã xác minh (phục vụ kiểm thử liên kết Media có kiểm soát)
    const mediaAssetResident1 = await prisma.mediaAsset.create({
      data: {
        publicId: `tickets_u${residentUser1.id}_sample_${RUN_KEY}`,
        url: sampleTicketMediaUrl,
        purpose: 'tickets',
        bytes: 1024,
        format: 'jpg',
        uploaderId: residentUser1.id,
        isConfirmed: true,
      },
    });
    tracker.trackMediaAsset(mediaAssetResident1.id);

    const mediaAssetTech1 = await prisma.mediaAsset.create({
      data: {
        publicId: `materials_u${techUser1.id}_fixed_${RUN_KEY}`,
        url: sampleFixedMediaUrl,
        purpose: 'materials',
        bytes: 2048,
        format: 'jpg',
        uploaderId: techUser1.id,
        isConfirmed: true,
      },
    });
    tracker.trackMediaAsset(mediaAssetTech1.id);

    // -----------------------------------------------------------------------
    // NHÓM A: CRUD VÀ VALIDATION
    // -----------------------------------------------------------------------
    console.log('2. Nhóm A: Kiểm thử CRUD & Xác thực dữ liệu đầu vào:');

    // TC-TCK-01: Tạo phiếu hợp lệ
    const createRes1 = await invokeTickets({
      method: 'POST',
      url: '/',
      token: residentToken1,
      body: {
        title: 'Bóng đèn phòng khách chập chờn',
        category: 'Điện',
        description: 'Bóng đèn trần phòng khách bị nhấp nháy liên tục từ tối qua.',
        mediaUrl: sampleTicketMediaUrl,
      },
    });

    assert(createRes1.statusCode === 201, 'TC-TCK-01: Cư dân tạo phiếu báo hỏng thành công (HTTP 201 Created)');
    assert(Boolean(createRes1.body?.data?.id), 'TC-TCK-01: Phản hồi trả về ID của phiếu mới');
    assert(createRes1.body?.data?.status === TicketStatus.PENDING, 'TC-TCK-01: Trạng thái khởi tạo mặc định là PENDING');
    assert(createRes1.body?.data?.isDuplicate === false, 'TC-TCK-01: Cờ isDuplicate mặc định là false');

    const ticket1Id = createRes1.body?.data?.id;
    if (ticket1Id) {
      tracker.trackTicket(ticket1Id);
    }

    // Truy vấn trực tiếp PostgreSQL để xác nhận tính toàn vẹn dữ liệu
    const dbTicket1 = await prisma.ticket.findUnique({
      where: { id: ticket1Id },
      include: { room: true, resident: true },
    });

    assert(Boolean(dbTicket1), 'TC-TCK-01: Tìm thấy bản ghi Ticket trong PostgreSQL thật');
    assert(dbTicket1?.title === 'Bóng đèn phòng khách chập chờn', 'TC-TCK-01: Tiêu đề lưu chính xác trong CSDL');
    assert(dbTicket1?.category === 'Điện', 'TC-TCK-01: Danh mục lưu chính xác: Điện');
    assert(dbTicket1?.roomId === room1.id, 'TC-TCK-01: Tự động gán đúng roomId của cư dân tạo phiếu');
    assert(dbTicket1?.residentId === residentUser1.id, 'TC-TCK-01: Tự động gán đúng residentId của người dùng');

    // TC-TCK-02: Từ chối dữ liệu thiếu hoặc không hợp lệ
    const invalidCategoryRes = await invokeTickets({
      method: 'POST',
      url: '/',
      token: residentToken1,
      body: {
        category: '', // Danh mục rỗng
        description: 'Mô tả hợp lệ nhưng thiếu danh mục',
      },
    });
    assert(invalidCategoryRes.statusCode === 400, 'TC-TCK-02: Từ chối yêu cầu thiếu category (HTTP 400 Bad Request)');

    const shortDescRes = await invokeTickets({
      method: 'POST',
      url: '/',
      token: residentToken1,
      body: {
        category: 'Nước',
        description: 'hỏng', // Dưới 5 ký tự
      },
    });
    assert(shortDescRes.statusCode === 400, 'TC-TCK-02: Từ chối mô tả sự cố quá ngắn < 5 ký tự (HTTP 400 Bad Request)');

    const base64MediaRes = await invokeTickets({
      method: 'POST',
      url: '/',
      token: residentToken1,
      body: {
        category: 'Nước',
        description: 'Vòi nước bị rò rỉ tại bồn rửa chén',
        mediaUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      },
    });
    assert(base64MediaRes.statusCode === 400, 'TC-TCK-02: Chặn mã Base64 trong mediaUrl chống phình to CSDL (HTTP 400)');

    // TC-TCK-03: Kiểm tra tra cứu ID không tồn tại
    const nonExistentRes = await invokeTickets({
      method: 'GET',
      url: '/999999',
      token: bqlToken,
    });
    assert(nonExistentRes.statusCode === 404, 'TC-TCK-03: Tra cứu phiếu không tồn tại trả về HTTP 404 Not Found');

    const invalidIdRes = await invokeTickets({
      method: 'GET',
      url: '/abc_not_an_id',
      token: bqlToken,
    });
    assert(invalidIdRes.statusCode === 400, 'TC-TCK-03: ID không phải số nguyên trả về HTTP 400 Bad Request');

    // -----------------------------------------------------------------------
    // NHÓM B: AUTHENTICATION VÀ AUTHORIZATION (RBAC)
    // -----------------------------------------------------------------------
    console.log('\n3. Nhóm B: Authentication & Phân quyền vai trò (RBAC):');

    // TC-TCK-04: Từ chối request không có token
    const noTokenRes = await invokeTickets({
      method: 'GET',
      url: '/',
    });
    assert(noTokenRes.statusCode === 401, 'TC-TCK-04: Từ chối request không có Bearer token (HTTP 401 Unauthorized)');

    // TC-TCK-05: Thợ kỹ thuật không được phép tạo phiếu báo hỏng
    const techCreateRes = await invokeTickets({
      method: 'POST',
      url: '/',
      token: techToken1,
      body: {
        category: 'Điện',
        description: 'Thợ cố tình tự tạo phiếu',
      },
    });
    assert(techCreateRes.statusCode === 403, 'TC-TCK-05: Thợ kỹ thuật bị chặn tạo phiếu sự cố (HTTP 403 Forbidden)');

    // TC-TCK-06: Cư dân không có quyền gán việc cho thợ
    const residentAssignRes = await invokeTickets({
      method: 'PUT',
      url: `/${ticket1Id}/assign`,
      token: residentToken1,
      body: { technicianId: techUser1.id },
    });
    assert(residentAssignRes.statusCode === 403, 'TC-TCK-06: Cư dân bị chặn gán việc cho thợ (HTTP 403 Forbidden)');

    // TC-TCK-07: BQL gán việc nhưng chọn nhầm tài khoản Cư dân (không phải TECHNICIAN)
    const invalidTechRoleRes = await invokeTickets({
      method: 'PUT',
      url: `/${ticket1Id}/assign`,
      token: bqlToken,
      body: { technicianId: residentUser1.id },
    });
    assert(
      invalidTechRoleRes.statusCode === 400,
      'TC-TCK-07: Từ chối gán việc nếu tài khoản được chọn không có vai trò TECHNICIAN (HTTP 400 Bad Request)'
    );

    // -----------------------------------------------------------------------
    // NHÓM C: ROOM ISOLATION VÀ CHỐNG TẤN CÔNG IDOR
    // -----------------------------------------------------------------------
    console.log('\n4. Nhóm C: Cô lập căn hộ (Room Isolation) & Chống IDOR:');

    // TC-TCK-08: Cư dân phòng 1 cố tình báo sự cố thay cho phòng 2
    const fakeRoomRes = await invokeTickets({
      method: 'POST',
      url: '/',
      token: residentToken1,
      body: {
        category: 'Nước-FakeRoom',
        description: 'Báo hỏng thay phòng 202',
        roomId: room2.id, // Phòng của người khác
      },
    });
    assert(
      fakeRoomRes.statusCode === 403,
      'TC-TCK-08: Cư dân bị chặn báo hỏng thay cho căn hộ khác (HTTP 403 Forbidden - Anti Spoofing)'
    );

    // TC-TCK-08B (HIEU-001): Cư dân chưa gán phòng cố chỉ định roomId của phòng 1
    const unassignedFakeRoomRes = await invokeTickets({
      method: 'POST',
      url: '/',
      token: residentTokenUnassigned,
      body: {
        category: 'Điện-UnassignedFake',
        description: 'Cư dân chưa có phòng cố báo hộ phòng 101',
        roomId: room1.id,
      },
    });
    assert(
      unassignedFakeRoomRes.statusCode === 403,
      'TC-TCK-08B: Cư dân chưa gán phòng cố chỉ định roomId phòng khác bị từ chối (HTTP 403 Forbidden)'
    );

    // TC-TCK-08C (HIEU-001): Cư dân có phòng chủ động báo khu vực chung (roomId: null)
    const commonAreaRoomRes = await invokeTickets({
      method: 'POST',
      url: '/',
      token: residentToken1,
      body: {
        category: 'ThangMáy-Common1',
        description: 'Thang máy sảnh tầng 1 bị kẹt cửa',
        roomId: null,
      },
    });
    assert(
      commonAreaRoomRes.statusCode === 201 && commonAreaRoomRes.body?.data?.roomId === null,
      'TC-TCK-08C: Cư dân có phòng báo sự cố khu vực chung thành công với roomId: null (HTTP 201)'
    );
    if (commonAreaRoomRes.body?.data?.id) {
      tracker.trackTicket(commonAreaRoomRes.body.data.id);
    }

    // TC-TCK-08D (HIEU-001): Cư dân chưa gán phòng báo khu vực chung (roomId: null)
    const unassignedCommonRes = await invokeTickets({
      method: 'POST',
      url: '/',
      token: residentTokenUnassigned,
      body: {
        category: 'ĐènSảnh-Common2',
        description: 'Đèn sảnh chung cư bị cháy',
        roomId: null,
      },
    });
    assert(
      unassignedCommonRes.statusCode === 201 && unassignedCommonRes.body?.data?.roomId === null,
      'TC-TCK-08D: Cư dân chưa gán phòng báo sự cố khu vực chung thành công (HTTP 201)'
    );
    if (unassignedCommonRes.body?.data?.id) {
      tracker.trackTicket(unassignedCommonRes.body.data.id);
    }

    // TC-TCK-09: Cư dân phòng 2 cố tình xem chi tiết phiếu của phòng 1
    const spyTicketRes = await invokeTickets({
      method: 'GET',
      url: `/${ticket1Id}`,
      token: residentToken3InRoom2,
    });
    assert(
      spyTicketRes.statusCode === 403,
      'TC-TCK-09: Cư dân căn hộ khác bị chặn xem chi tiết phiếu (HTTP 403 Forbidden - Record-Level Isolation)'
    );

    // TC-TCK-10: Thợ kỹ thuật chưa được phân công cố xem chi tiết phiếu
    const unassignedTechViewRes = await invokeTickets({
      method: 'GET',
      url: `/${ticket1Id}`,
      token: techToken2,
    });
    assert(
      unassignedTechViewRes.statusCode === 403,
      'TC-TCK-10: Thợ kỹ thuật chưa được gán việc bị chặn xem chi tiết phiếu (HTTP 403 Forbidden)'
    );

    // TC-TCK-11: Cư dân tra cứu danh sách phiếu GET /: chỉ nhận đúng danh sách phiếu của mình
    const listRes = await invokeTickets({
      method: 'GET',
      url: '/',
      token: residentToken1,
    });
    assert(listRes.statusCode === 200, 'TC-TCK-11: Lấy danh sách phiếu thành công (HTTP 200)');
    const allBelongToResident1 = listRes.body?.data?.every((t: any) => t.residentId === residentUser1.id);
    assert(allBelongToResident1, 'TC-TCK-11: Danh sách phiếu trả về TUYỆT ĐỐI chỉ chứa phiếu của chính cư dân đó');

    // TC-TCK-11B (HIEU-002): Cư dân truy cập route alias /api/technician/tickets bị từ chối 403
    const residentAliasRes = await invokeTickets({
      method: 'GET',
      url: '/',
      baseUrl: '/api/technician/tickets',
      token: residentToken1,
    });
    assert(
      residentAliasRes.statusCode === 403,
      'TC-TCK-11B: Cư dân bị từ chối truy cập route alias /api/technician/tickets (HTTP 403 Forbidden)'
    );

    // TC-TCK-11C (HIEU-002): BQL truy vấn route alias /api/technician/tickets?technicianId lọc đúng thợ
    const bqlAliasFilterRes = await invokeTickets({
      method: 'GET',
      url: '/',
      baseUrl: '/api/technician/tickets',
      token: bqlToken,
      query: { technicianId: String(techUser1.id) },
    });
    assert(
      bqlAliasFilterRes.statusCode === 200,
      'TC-TCK-11C: BQL truy vấn /api/technician/tickets?technicianId thành công (HTTP 200)'
    );

    // -----------------------------------------------------------------------
    // NHÓM D: VÒNG ĐỜI TICKET (STATE MACHINE), KÊ KHAI VẬT TƯ & NGHIỆM THU
    // -----------------------------------------------------------------------
    console.log('\n5. Nhóm D: Vòng đời State Machine, Kê khai vật tư & Nghiệm thu:');

    // TC-TCK-12: BQL gán thợ hợp lệ (PENDING -> ASSIGNED)
    const assignSuccessRes = await invokeTickets({
      method: 'PUT',
      url: `/${ticket1Id}/assign`,
      token: bqlToken,
      body: { technicianId: techUser1.id },
    });
    assert(assignSuccessRes.statusCode === 200, 'TC-TCK-12: BQL gán việc cho Thợ 1 thành công (HTTP 200)');
    assert(assignSuccessRes.body?.data?.status === TicketStatus.ASSIGNED, 'TC-TCK-12: Trạng thái chuyển thành ASSIGNED');
    assert(assignSuccessRes.body?.data?.technicianId === techUser1.id, 'TC-TCK-12: Đã lưu technicianId trong CSDL');

    // TC-TCK-13: Thợ khác (Thợ 2) cố chuyển trạng thái IN_PROGRESS -> Bị chặn 403 Forbidden
    const tech2StartRes = await invokeTickets({
      method: 'PUT',
      url: `/${ticket1Id}/status`,
      token: techToken2,
      body: { status: TicketStatus.IN_PROGRESS },
    });
    assert(tech2StartRes.statusCode === 403, 'TC-TCK-13: Thợ không được phân công bị chặn nhận việc (HTTP 403 Forbidden)');

    // TC-TCK-14: Thợ 1 nhận việc hợp lệ (ASSIGNED -> IN_PROGRESS)
    const tech1StartRes = await invokeTickets({
      method: 'PUT',
      url: `/${ticket1Id}/status`,
      token: techToken1,
      body: { status: TicketStatus.IN_PROGRESS },
    });
    assert(tech1StartRes.statusCode === 200, 'TC-TCK-14: Thợ 1 bắt đầu sửa chữa thành công (HTTP 200)');
    assert(tech1StartRes.body?.data?.status === TicketStatus.IN_PROGRESS, 'TC-TCK-14: Trạng thái chuyển thành IN_PROGRESS');

    // TC-TCK-15: Kê khai vật tư thay thế
    // Cư dân cố kê khai vật tư -> Bị chặn
    const residentMaterialRes = await invokeTickets({
      method: 'POST',
      url: `/${ticket1Id}/materials`,
      token: residentToken1,
      body: { materials: 'Dây điện 5m' },
    });
    assert(residentMaterialRes.statusCode === 403, 'TC-TCK-15: Cư dân bị chặn kê khai vật tư kỹ thuật (HTTP 403 Forbidden)');

    // Thợ 1 kê khai vật tư hợp lệ
    const techMaterialsRes = await invokeTickets({
      method: 'POST',
      url: `/${ticket1Id}/materials`,
      token: techToken1,
      body: {
        materials: 'Dây điện Cadivi 2.5mm: 3m; Công tắc đôi Panasonic: 1 cái',
      },
    });
    assert(techMaterialsRes.statusCode === 200, 'TC-TCK-15: Thợ 1 kê khai vật tư thành công (HTTP 200)');

    const dbTicketAfterMaterials = await prisma.ticket.findUnique({ where: { id: ticket1Id } });
    assert(
      dbTicketAfterMaterials?.materials?.includes('Cadivi 2.5mm'),
      'TC-TCK-15: Danh mục vật tư được lưu chính xác trong CSDL PostgreSQL'
    );

    // TC-TCK-16: Thợ sửa xong báo hoàn thành (IN_PROGRESS -> COMPLETED)
    const techCompleteRes = await invokeTickets({
      method: 'PUT',
      url: `/${ticket1Id}/status`,
      token: techToken1,
      body: {
        status: TicketStatus.COMPLETED,
        completedMediaUrl: sampleFixedMediaUrl,
      },
    });
    assert(techCompleteRes.statusCode === 200, 'TC-TCK-16: Thợ báo hoàn thành sửa chữa thành công (HTTP 200)');
    assert(techCompleteRes.body?.data?.status === TicketStatus.COMPLETED, 'TC-TCK-16: Trạng thái chuyển thành COMPLETED');

    // TC-TCK-17: Cư dân khác (phòng 2) cố nghiệm thu chấm điểm -> Bị chặn
    const spyRateRes = await invokeTickets({
      method: 'POST',
      url: `/${ticket1Id}/rate`,
      token: residentToken3InRoom2,
      body: { rating: 5, ratingComment: 'Đánh giá trộm' },
    });
    assert(spyRateRes.statusCode === 403, 'TC-TCK-17: Cư dân phòng khác bị chặn nghiệm thu đánh giá (HTTP 403 Forbidden)');

    // TC-TCK-18: Thợ kỹ thuật tự chấm điểm công việc của chính mình -> Bị chặn
    const techSelfRateRes = await invokeTickets({
      method: 'POST',
      url: `/${ticket1Id}/rate`,
      token: techToken1,
      body: { rating: 5, ratingComment: 'Tự khen mình' },
    });
    assert(techSelfRateRes.statusCode === 403, 'TC-TCK-18: Thợ kỹ thuật bị chặn tự nghiệm thu chấm điểm (HTTP 403 Forbidden)');

    // TC-TCK-19: Cư dân tạo phiếu nghiệm thu và chấm điểm hợp lệ (COMPLETED -> CLOSED)
    const residentRateRes = await invokeTickets({
      method: 'POST',
      url: `/${ticket1Id}/rate`,
      token: residentToken1,
      body: {
        rating: 5,
        ratingComment: 'Thợ sửa nhanh, lịch sự và dọn dẹp sạch sẽ.',
      },
    });
    assert(residentRateRes.statusCode === 200, 'TC-TCK-19: Cư dân nghiệm thu và chấm điểm thành công (HTTP 200)');
    assert(residentRateRes.body?.data?.status === TicketStatus.CLOSED, 'TC-TCK-19: Phiếu tự động chuyển sang CLOSED');

    const dbTicketClosed = await prisma.ticket.findUnique({ where: { id: ticket1Id } });
    assert(dbTicketClosed?.status === TicketStatus.CLOSED, 'TC-TCK-19: Trạng thái trong CSDL chốt là CLOSED');
    assert(dbTicketClosed?.rating === 5, 'TC-TCK-19: Điểm đánh giá lưu đúng 5 sao trong PostgreSQL');
    assert(
      dbTicketClosed?.ratingComment === 'Thợ sửa nhanh, lịch sự và dọn dẹp sạch sẽ.',
      'TC-TCK-19: Nhận xét đánh giá lưu chuẩn xác'
    );

    // TC-TCK-20: Khóa khi đã CLOSED (Terminal State Locks)
    const assignClosedRes = await invokeTickets({
      method: 'PUT',
      url: `/${ticket1Id}/assign`,
      token: bqlToken,
      body: { technicianId: techUser1.id },
    });
    assert(assignClosedRes.statusCode === 400, 'TC-TCK-20: Từ chối phân công lại khi phiếu đã CLOSED (HTTP 400 Bad Request)');

    const rateAgainRes = await invokeTickets({
      method: 'POST',
      url: `/${ticket1Id}/rate`,
      token: residentToken1,
      body: { rating: 4 },
    });
    assert(rateAgainRes.statusCode === 400, 'TC-TCK-20: Từ chối nghiệm thu chấm điểm lần 2 khi đã CLOSED (HTTP 400 Bad Request)');

    const materialsClosedRes = await invokeTickets({
      method: 'POST',
      url: `/${ticket1Id}/materials`,
      token: techToken1,
      body: { materials: 'Thêm vật tư sau khi đóng' },
    });
    assert(materialsClosedRes.statusCode === 400, 'TC-TCK-20: Khóa danh mục vật tư không cho sửa khi đã CLOSED (HTTP 400 Bad Request)');

    // -----------------------------------------------------------------------
    // NHÓM E: TÍNH TOÀN VẸN DỮ LIỆU, THUẬT TOÁN LỌC TRÙNG 24H & CHỐNG DOUBLE-CLICK
    // -----------------------------------------------------------------------
    console.log('\n6. Nhóm E: Tính toàn vẹn dữ liệu, Thuật toán lọc trùng 24h & Debounce:');

    // TC-TCK-21: Tạo phiếu ban đầu hạng mục "Nước" cho Phòng 1
    const ticketWater1Res = await invokeTickets({
      method: 'POST',
      url: '/',
      token: residentToken1,
      body: {
        category: 'Nước',
        description: 'Vòi sen tắm phòng tắm chính bị rỉ nước',
      },
    });
    assert(ticketWater1Res.statusCode === 201, 'TC-TCK-21: Tạo phiếu ban đầu hạng mục Nước thành công (HTTP 201)');
    const ticketWater1Id = ticketWater1Res.body?.data?.id;
    if (ticketWater1Id) {
      tracker.trackTicket(ticketWater1Id);
    }
    assert(ticketWater1Res.body?.data?.isDuplicate === false, 'TC-TCK-21: Phiếu đầu tiên có isDuplicate = false');

    // TC-TCK-22: Chống Double-click (Debounce Gate 5 giây)
    // Cùng cư dân 1 gửi lại ngay lập tức cùng hạng mục Nước
    const doubleClickRes = await invokeTickets({
      method: 'POST',
      url: '/',
      token: residentToken1,
      body: {
        category: 'Nước',
        description: 'Bấm gửi liên tục lần 2',
      },
    });
    assert(
      doubleClickRes.statusCode === 409,
      'TC-TCK-22: Debounce gate 5s chặn gửi đúp liên tục cùng hạng mục (HTTP 409 Conflict)'
    );

    // TC-TCK-23: Thuật toán lọc trùng lặp 24h trên PostgreSQL
    // Cư dân THỨ HAI (cùng ở Phòng 1) gửi báo hỏng hạng mục Nước trong 24h:
    // Vì residentId khác nên vượt qua Debounce gate của người 1,
    // nhưng Transaction kiểm tra DB phát hiện cùng phòng + cùng category đang PENDING trong 24h qua!
    const duplicateWaterRes = await invokeTickets({
      method: 'POST',
      url: '/',
      token: residentToken2InRoom1,
      body: {
        category: 'Nước',
        description: 'Vòi sen bị rỉ nước (Cư dân thứ 2 trong phòng bấm báo tiếp)',
      },
    });

    assert(duplicateWaterRes.statusCode === 201, 'TC-TCK-23: Tiếp nhận phiếu từ cư dân thứ 2 (HTTP 201 Created)');
    assert(
      duplicateWaterRes.body?.data?.isDuplicate === true,
      'TC-TCK-23: Thuật toán 24h tự động gắn cờ isDuplicate = true cho sự cố trùng lặp cùng phòng'
    );
    assert(
      duplicateWaterRes.body?.message?.includes('sự cố tương tự cùng căn hộ đang được xử lý trong 24h qua'),
      'TC-TCK-23: Thông báo rõ ràng hệ thống đã phát hiện sự cố tương tự đang được xử lý'
    );

    const ticketWater2Id = duplicateWaterRes.body?.data?.id;
    if (ticketWater2Id) {
      tracker.trackTicket(ticketWater2Id);
    }

    const dbTicketWater2 = await prisma.ticket.findUnique({ where: { id: ticketWater2Id } });
    assert(dbTicketWater2?.isDuplicate === true, 'TC-TCK-23: Cờ isDuplicate được lưu bền vững = true trong CSDL');

    // TC-TCK-24: Xác nhận không có bản ghi Notification ma nào được tạo ngoài ý muốn
    const notificationCount = await prisma.notification.count();
    assert(
      notificationCount === 0,
      'TC-TCK-24: Xác minh CSDL: Không phát sinh Notification ma ngoài ý muốn (COUNT = 0)'
    );

    // TC-TCK-25 (HIEU-004): Xác minh truy vấn Advisory Lock thực tế không gặp lỗi deserialize void
    // Thực thi trực tiếp truy vấn advisory lock thông qua Prisma trong transaction trên PostgreSQL thật
    const testLockKey = BigInt(123456789);
    const advisoryLockResult = await prisma.$transaction(async (tx: any) => {
      return tx.$queryRaw<Array<{ locked: number }>>`
        SELECT 1 AS locked
        FROM (
          SELECT pg_advisory_xact_lock(${testLockKey}::bigint)
        ) AS advisory_lock
      `;
    });
    assert(
      Array.isArray(advisoryLockResult) && advisoryLockResult.length === 1 && advisoryLockResult[0].locked === 1,
      'TC-TCK-25: Truy vấn pg_advisory_xact_lock bọc ngoài SELECT 1 AS locked trả về integer hợp lệ, không lỗi void'
    );

    // TC-TCK-26 (HIEU-004): Xác minh hành vi tranh chấp đồng thời (Contention) của PostgreSQL Advisory Lock
    // Sử dụng hai transaction độc lập trên PostgreSQL thật:
    // 1. Transaction 1 lấy advisory lock và duy trì transaction mở.
    // 2. Transaction 2 thử lấy cùng khóa và bị từ chối (pg_try_advisory_xact_lock trả về false).
    // 3. Transaction 1 kết thúc (commit), khóa được giải phóng.
    // 4. Transaction tiếp theo có thể sở hữu khóa thành công.
    const lockStrContention = `ticket_dup:test_contention_room_999:Điện`;
    let hashContention = 0;
    for (let i = 0; i < lockStrContention.length; i++) {
      hashContention = (hashContention << 5) - hashContention + lockStrContention.charCodeAt(i);
      hashContention |= 0;
    }
    const testContentionKey = BigInt(Math.abs(hashContention));

    let resolveTx1Acquired!: () => void;
    let rejectTx1Acquired!: (err: any) => void;
    const tx1AcquiredPromise = new Promise<void>((res, rej) => {
      resolveTx1Acquired = res;
      rejectTx1Acquired = rej;
    });

    let resolveTx1Release!: () => void;
    const tx1ReleasePromise = new Promise<void>((res) => {
      resolveTx1Release = res;
    });

    let tx1Error: any = null;
    const tx1Promise = prisma.$transaction(async (tx1: any) => {
      try {
        await tx1.$queryRaw<Array<{ locked: number }>>`
          SELECT 1 AS locked
          FROM (
            SELECT pg_advisory_xact_lock(${testContentionKey}::bigint)
          ) AS advisory_lock
        `;
        resolveTx1Acquired();
        await tx1ReleasePromise;
      } catch (err) {
        rejectTx1Acquired(err);
        throw err;
      }
    }).catch((err: any) => {
      tx1Error = err;
    });

    try {
      await tx1AcquiredPromise;

      // Transaction 2: Kiểm tra khi Transaction 1 đang giữ khóa thì không thể sở hữu cùng khóa
      let acquiredWhileLocked: boolean | null = null;
      await prisma.$transaction(async (tx2: any) => {
        const tryLock = await tx2.$queryRaw<Array<{ acquired: boolean }>>`
          SELECT pg_try_advisory_xact_lock(${testContentionKey}::bigint) AS acquired
        `;
        acquiredWhileLocked = tryLock[0]?.acquired ?? true;
      });

      assert(
        acquiredWhileLocked === false,
        'TC-TCK-26: Tranh chấp đồng thời: Transaction 2 không thể sở hữu cùng advisory lock khi Transaction 1 đang giữ (acquired = false)'
      );
    } finally {
      // Đảm bảo Transaction 1 luôn được giải phóng kể cả khi assertion thất bại
      resolveTx1Release();
      await tx1Promise;
    }

    assert(!tx1Error, 'TC-TCK-26: Transaction 1 kết thúc và commit thành công');

    // Transaction 3: Sau khi Transaction 1 commit, transaction tiếp theo có thể lấy khóa
    const postReleaseResult = await prisma.$transaction(async (tx3: any) => {
      const tryAfter = await tx3.$queryRaw<Array<{ acquired: boolean }>>`
        SELECT pg_try_advisory_xact_lock(${testContentionKey}::bigint) AS acquired
      `;
      const lockAfter = await tx3.$queryRaw<Array<{ locked: number }>>`
        SELECT 1 AS locked
        FROM (
          SELECT pg_advisory_xact_lock(${testContentionKey}::bigint)
        ) AS advisory_lock
      `;
      return { acquired: tryAfter[0]?.acquired, locked: lockAfter[0]?.locked };
    });

    assert(
      postReleaseResult.acquired === true && postReleaseResult.locked === 1,
      'TC-TCK-26: Sau khi Transaction 1 giải phóng, transaction mới sở hữu khóa thành công và trả về locked = 1'
    );

    // TC-TCK-27: BQL/ADMIN lập phiếu thay mặt cư dân — kiểm soát resident role, room match, cross-actor media & tách biệt uploaderId MediaAsset
    const badTechResidentRoleRes = await invokeTickets({
      method: 'POST',
      url: '/',
      token: bqlToken,
      body: {
        category: 'Điện-INT-27A',
        description: 'Thử gán residentId là tài khoản Thợ kỹ thuật',
        residentId: techUser1.id,
        roomId: room1.id,
      },
    });
    assert(
      badTechResidentRoleRes.statusCode === 400,
      'TC-TCK-27A: Chặn BQL lập phiếu với residentId vai trò TECHNICIAN (400 Bad Request)'
    );

    const badBqlResidentRoleRes = await invokeTickets({
      method: 'POST',
      url: '/',
      token: adminToken,
      body: {
        category: 'Điện-INT-27A2',
        description: 'Thử gán residentId là tài khoản BQL',
        residentId: bqlUser.id,
      },
    });
    assert(
      badBqlResidentRoleRes.statusCode === 400,
      'TC-TCK-27A: Chặn ADMIN lập phiếu với residentId vai trò BQL (400 Bad Request)'
    );

    const badAdminResidentRoleRes = await invokeTickets({
      method: 'POST',
      url: '/',
      token: bqlToken,
      body: {
        category: 'Điện-INT-27A3',
        description: 'Thử gán residentId là tài khoản ADMIN',
        residentId: adminUser.id,
      },
    });
    assert(
      badAdminResidentRoleRes.statusCode === 400,
      'TC-TCK-27A: Chặn BQL lập phiếu với residentId vai trò ADMIN (400 Bad Request)'
    );

    const missingResidentRes = await invokeTickets({
      method: 'POST',
      url: '/',
      token: adminToken,
      body: {
        category: 'Điện-INT-27A4',
        description: 'Thử gán residentId không tồn tại',
        residentId: 99999999,
      },
    });
    assert(
      missingResidentRes.statusCode === 404,
      'TC-TCK-27A: Chặn ADMIN lập phiếu với residentId không tồn tại (404 Not Found)'
    );

    const mismatchedRoomRes = await invokeTickets({
      method: 'POST',
      url: '/',
      token: bqlToken,
      body: {
        category: 'Điện-INT-27B',
        description: 'Cư dân room1 nhưng BQL truyền room2 của cư dân khác',
        residentId: residentUser1.id,
        roomId: room2.id,
      },
    });
    assert(
      mismatchedRoomRes.statusCode === 400,
      'TC-TCK-27B: Chặn BQL lập phiếu khi roomId thuộc resident khác không khớp residentId (400 Bad Request)'
    );

    const bqlOwnedUrl = `https://res.cloudinary.com/${activeCloudName}/image/upload/bql_staff_${RUN_KEY}.jpg`;
    const bqlMediaAsset = await prisma.mediaAsset.create({
      data: {
        publicId: `tickets_bql_${bqlUser.id}_${RUN_KEY}`,
        url: bqlOwnedUrl,
        purpose: 'tickets',
        bytes: 4096,
        format: 'jpg',
        uploaderId: bqlUser.id,
        isConfirmed: true,
      },
    });
    tracker.trackMediaAsset(bqlMediaAsset.id);

    // Chặn ADMIN dùng media đã xác nhận của BQL (actor khác) khi tạo ticket hộ cư dân
    const adminUseBqlMediaRes = await invokeTickets({
      method: 'POST',
      url: '/',
      token: adminToken,
      body: {
        category: 'ThangMáy-INT-27C-Cross',
        description: 'ADMIN cố gắn ảnh do BQL upload',
        residentId: residentUser1.id,
        roomId: room1.id,
        mediaUrl: bqlOwnedUrl,
      },
    });
    assert(
      adminUseBqlMediaRes.statusCode === 403,
      'TC-TCK-27C: Từ chối ADMIN gắn MediaAsset thuộc actor khác (BQL) khi lập phiếu hộ cư dân (403 Forbidden)'
    );

    // Chặn BQL dùng media đã xác nhận của Resident khi lập phiếu hộ Resident
    const resOwnedUrl = `https://res.cloudinary.com/${activeCloudName}/image/upload/res_owned_${RUN_KEY}.jpg`;
    const resMediaAsset = await prisma.mediaAsset.create({
      data: {
        publicId: `tickets_res_${residentUser1.id}_${RUN_KEY}`,
        url: resOwnedUrl,
        purpose: 'tickets',
        bytes: 4096,
        format: 'jpg',
        uploaderId: residentUser1.id,
        isConfirmed: true,
      },
    });
    tracker.trackMediaAsset(resMediaAsset.id);

    const bqlUseResMediaRes = await invokeTickets({
      method: 'POST',
      url: '/',
      token: bqlToken,
      body: {
        category: 'ThangMáy-INT-27C-Cross2',
        description: 'BQL cố gắn ảnh của resident khác actor',
        residentId: residentUser1.id,
        roomId: room1.id,
        mediaUrl: resOwnedUrl,
      },
    });
    assert(
      bqlUseResMediaRes.statusCode === 403,
      'TC-TCK-27C: Từ chối BQL gắn MediaAsset thuộc actor khác (Resident) (403 Forbidden)'
    );

    const bqlBehalfRes = await invokeTickets({
      method: 'POST',
      url: '/',
      token: bqlToken,
      body: {
        category: 'ThangMáy-INT-27D',
        description: 'BQL lập phiếu hộ residentUser1 kèm ảnh do BQL chụp',
        residentId: residentUser1.id,
        roomId: room1.id,
        mediaUrl: bqlOwnedUrl,
      },
    });
    if (bqlBehalfRes.body?.data?.id) {
      tracker.trackTicket(bqlBehalfRes.body.data.id);
    }
    const linkedBqlAsset = await prisma.mediaAsset.findUnique({ where: { id: bqlMediaAsset.id } });
    assert(
      bqlBehalfRes.statusCode === 201 &&
      bqlBehalfRes.body?.data?.residentId === residentUser1.id &&
      linkedBqlAsset?.ticketId === bqlBehalfRes.body?.data?.id &&
      linkedBqlAsset?.uploaderId === bqlUser.id,
      'TC-TCK-27D: BQL tạo phiếu hộ dùng ảnh BQL tách biệt đúng uploaderId (BQL) và ticket.residentId (Resident)'
    );

    // TC-TCK-27E: Luồng đầy đủ ADMIN gọi /api/media/signature + /api/media/confirm rồi tạo ticket hộ Resident trên PostgreSQL
    const origCloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const origCloudKey = process.env.CLOUDINARY_API_KEY;
    const origCloudSecret = process.env.CLOUDINARY_API_SECRET;
    const origApiResource = cloudinary.api.resource;
    const origPrivateUrl = cloudinary.utils.private_download_url;

    if (!getCloudinaryConfig()) {
      process.env.CLOUDINARY_CLOUD_NAME = activeCloudName;
      process.env.CLOUDINARY_API_KEY = '123456789012345';
      process.env.CLOUDINARY_API_SECRET = 'integration_test_dummy_secret_32bytes';
    }

    const mediaTestApp = express();
    mediaTestApp.use(express.json());
    mediaTestApp.use('/api/media', mediaRouter);
    const mediaHttpServer = http.createServer(mediaTestApp);
    await new Promise<void>((resolve) => mediaHttpServer.listen(0, '127.0.0.1', () => resolve()));
    const mediaPort = (mediaHttpServer.address() as any).port;

    const invokeMediaHttp = (method: string, path: string, token: string, body?: any) =>
      new Promise<{ statusCode: number; body: any }>((resolve, reject) => {
        const payloadStr = body ? JSON.stringify(body) : '';
        const req = http.request(
          {
            hostname: '127.0.0.1',
            port: mediaPort,
            path: `/api/media${path}`,
            method,
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
              ...(payloadStr ? { 'Content-Length': Buffer.byteLength(payloadStr) } : {}),
            },
          },
          (res) => {
            let data = '';
            res.on('data', (chunk) => (data += chunk));
            res.on('end', () => {
              try {
                resolve({ statusCode: res.statusCode || 0, body: JSON.parse(data) });
              } catch {
                resolve({ statusCode: res.statusCode || 0, body: data });
              }
            });
          }
        );
        req.on('error', reject);
        if (payloadStr) req.write(payloadStr);
        req.end();
      });

    try {
      const sigRes = await invokeMediaHttp('POST', '/signature', adminToken, {
        purpose: 'tickets',
        resourceType: 'image',
      });
      assert(
        sigRes.statusCode === 200 && sigRes.body?.data?.intentToken && sigRes.body?.data?.publicId,
        'TC-TCK-27E: ADMIN xin chữ ký /api/media/signature cho tickets thành công'
      );

      const sigData = sigRes.body.data;
      const expectedFullPublicId = `${sigData.folder}/${sigData.publicId}`;
      const expectedAdminSecureUrl = `https://res.cloudinary.com/${sigData.cloudName}/image/authenticated/v1729600000/${expectedFullPublicId}.jpg`;

      (cloudinary.api as any).resource = async (pid: string) => ({
        public_id: pid,
        secure_url: expectedAdminSecureUrl,
        bytes: 8192,
        format: 'jpg',
        width: 1024,
        height: 768,
      });
      (cloudinary.utils as any).private_download_url = (pid: string, fmt: string) =>
        `https://res.cloudinary.com/${sigData.cloudName}/image/authenticated/signed/${pid}.${fmt}`;

      const confirmRes = await invokeMediaHttp('POST', '/confirm', adminToken, {
        publicId: expectedFullPublicId,
        intentToken: sigData.intentToken,
        resourceType: 'image',
      });
      assert(
        confirmRes.statusCode === 200 && confirmRes.body?.data?.secureUrl === expectedAdminSecureUrl,
        'TC-TCK-27E: ADMIN xác nhận /api/media/confirm và lưu MediaAsset vào PostgreSQL thành công'
      );

      const confirmedAsset = await prisma.mediaAsset.findUnique({
        where: { publicId: expectedFullPublicId },
      });
      if (confirmedAsset) {
        tracker.trackMediaAsset(confirmedAsset.id);
      }
      assert(
        !!confirmedAsset &&
          confirmedAsset.uploaderId === adminUser.id &&
          confirmedAsset.uploaderId !== residentUser1.id &&
          confirmedAsset.ticketId === null &&
          confirmedAsset.isConfirmed === true,
        'TC-TCK-27E: MediaAsset sau /confirm giữ uploaderId = actingUserId (ADMIN), không gán thành Resident trước khi lập phiếu'
      );

      const adminBehalfRes = await invokeTickets({
        method: 'POST',
        url: '/',
        token: adminToken,
        body: {
          category: 'AnNinh-INT-27E',
          description: 'ADMIN lập phiếu thay mặt cư dân kèm ảnh ADMIN xác nhận qua /confirm',
          residentId: residentUser1.id,
          roomId: room1.id,
          mediaUrl: expectedAdminSecureUrl,
        },
      });
      if (adminBehalfRes.body?.data?.id) {
        tracker.trackTicket(adminBehalfRes.body.data.id);
      }
      const claimedAsset = await prisma.mediaAsset.findUnique({
        where: { publicId: expectedFullPublicId },
      });
      assert(
        adminBehalfRes.statusCode === 201 &&
          adminBehalfRes.body?.data?.residentId === residentUser1.id &&
          claimedAsset?.ticketId === adminBehalfRes.body?.data?.id &&
          claimedAsset?.uploaderId === adminUser.id &&
          claimedAsset?.uploaderId !== residentUser1.id,
        'TC-TCK-27E: ADMIN tạo phiếu hộ lưu đúng ticket.residentId (Resident), claim đúng ticketId và giữ nguyên MediaAsset.uploaderId (ADMIN)'
      );

      const residentAccessRes = await invokeMediaHttp('GET', `/access/${expectedFullPublicId}`, residentToken1);
      const otherResidentAccessRes = await invokeMediaHttp('GET', `/access/${expectedFullPublicId}`, residentToken3InRoom2);
      assert(
        residentAccessRes.statusCode === 200 && otherResidentAccessRes.statusCode === 403,
        'TC-TCK-27E: Resident được đại diện xem được ảnh qua /api/media/access (200), Resident phòng khác bị chặn (403)'
      );
    } finally {
      await new Promise<void>((resolve) => mediaHttpServer.close(() => resolve()));
      cloudinary.api.resource = origApiResource;
      cloudinary.utils.private_download_url = origPrivateUrl;
      if (origCloudName !== undefined) process.env.CLOUDINARY_CLOUD_NAME = origCloudName;
      else delete process.env.CLOUDINARY_CLOUD_NAME;
      if (origCloudKey !== undefined) process.env.CLOUDINARY_API_KEY = origCloudKey;
      else delete process.env.CLOUDINARY_API_KEY;
      if (origCloudSecret !== undefined) process.env.CLOUDINARY_API_SECRET = origCloudSecret;
      else delete process.env.CLOUDINARY_API_SECRET;
    }

    // -----------------------------------------------------------------------
    // TC-TCK-28 (P0 F-01): MA TRẬN CHỐNG IDOR CÙNG TRẠNG THÁI & KHÓA CLOSED TICKET
    // -----------------------------------------------------------------------
    console.log('\n12. Kiểm thử P0 F-01: Chống IDOR cùng trạng thái trên cả 5 TicketStatus & bảo vệ CLOSED ticket:');
    for (const targetStatus of Object.values(TicketStatus)) {
      const f01Ticket = await prisma.ticket.create({
        data: {
          title: `F01 Matrix ${targetStatus}`,
          category: `F01-${targetStatus}`,
          description: `Kiểm tra phân quyền cho trạng thái ${targetStatus}`,
          roomId: room1.id,
          residentId: residentUser1.id,
          technicianId: targetStatus === TicketStatus.PENDING ? null : techUser1.id,
          status: targetStatus,
        },
      });
      tracker.trackTicket(f01Ticket.id);

      const spyResSame = await invokeTickets({
        method: 'PUT',
        url: `/${f01Ticket.id}/status`,
        token: residentToken3InRoom2,
        body: { status: targetStatus },
      });
      assert(
        spyResSame.statusCode === 403 && spyResSame.body?.data === null && !JSON.stringify(spyResSame.body).includes(residentUser1.fullName),
        `TC-TCK-28A (${targetStatus}): Cư dân khác gửi status=${targetStatus} (trùng trạng thái) bị 403 và không rò rỉ PII`
      );

      const spyTechSame = await invokeTickets({
        method: 'PUT',
        url: `/${f01Ticket.id}/status`,
        token: techToken2,
        body: { status: targetStatus },
      });
      assert(
        spyTechSame.statusCode === 403 && spyTechSame.body?.data === null,
        `TC-TCK-28B (${targetStatus}): Thợ chưa được gán gửi status=${targetStatus} bị 403 và không rò rỉ PII`
      );

      if (targetStatus === TicketStatus.CLOSED) {
        const closedTamperAsset = await prisma.mediaAsset.create({
          data: {
            publicId: `materials_u${techUser1.id}_closed_tamper_${RUN_KEY}`,
            url: `https://res.cloudinary.com/${activeCloudName}/image/authenticated/materials_u${techUser1.id}_closed_tamper_${RUN_KEY}.jpg`,
            purpose: 'materials',
            deliveryType: 'authenticated',
            bytes: 1024,
            format: 'jpg',
            uploaderId: techUser1.id,
            isConfirmed: true,
          },
        });
        tracker.trackMediaAsset(closedTamperAsset.id);

        const bqlTamperClosed = await invokeTickets({
          method: 'PUT',
          url: `/${f01Ticket.id}/status`,
          token: bqlToken,
          body: { status: TicketStatus.CLOSED, completedMediaUrl: closedTamperAsset.url },
        });
        assert(
          bqlTamperClosed.statusCode === 400,
          'TC-TCK-28C: Chặn thay đổi completedMediaUrl trên phiếu đã CLOSED (400)'
        );
      }
    }

    // -----------------------------------------------------------------------
    // TC-TCK-29 (F-06): IDEMPOTENCY BỀN VỮNG CHO TẠO PHIẾU + CLAIM MEDIA + LOST RESPONSE
    // -----------------------------------------------------------------------
    console.log('\n13. Kiểm thử F-06: Idempotency bền vững khi tạo Ticket (Retry, Concurrent & Mismatch Payload):');
    const idemAsset = await prisma.mediaAsset.create({
      data: {
        publicId: `tickets_u${residentUser1.id}_idem_${RUN_KEY}`,
        url: `https://res.cloudinary.com/${activeCloudName}/image/authenticated/tickets_u${residentUser1.id}_idem_${RUN_KEY}.jpg`,
        purpose: 'tickets',
        deliveryType: 'authenticated',
        bytes: 2048,
        format: 'jpg',
        uploaderId: residentUser1.id,
        isConfirmed: true,
      },
    });
    tracker.trackMediaAsset(idemAsset.id);

    const idemKey1 = `tck-idem-1-${RUN_KEY}`;
    const idemPayload1 = {
      category: `IdemCat-${RUN_KEY}`,
      description: 'Sự cố đèn hành lang dùng Idempotency-Key kèm ảnh',
      roomId: room1.id,
      mediaUrl: idemAsset.url,
    };

    const firstIdemRes = await invokeTickets({
      method: 'POST',
      url: '/',
      token: residentToken1,
      headers: { 'Idempotency-Key': idemKey1 },
      body: idemPayload1,
    });
    if (firstIdemRes.body?.data?.id) {
      tracker.trackTicket(firstIdemRes.body.data.id);
    }
    assert(
      firstIdemRes.statusCode === 201 && firstIdemRes.body?.data?.id > 0,
      'TC-TCK-29A: Tạo Ticket kèm Idempotency-Key & MediaAsset thành công (201 Created)'
    );

    // Retry ngay lập tức với cùng Idempotency-Key & payload (giả lập rớt mạng sau commit DB)
    const replayIdemRes = await invokeTickets({
      method: 'POST',
      url: '/',
      token: residentToken1,
      headers: { 'Idempotency-Key': idemKey1 },
      body: idemPayload1,
    });
    const dbCountAfterReplay = await prisma.ticket.count({
      where: { category: idemPayload1.category, residentId: residentUser1.id },
    });
    assert(
      replayIdemRes.statusCode === 201 &&
        replayIdemRes.headers['idempotency-replayed'] === 'true' &&
        replayIdemRes.body?.data?.id === firstIdemRes.body?.data?.id &&
        dbCountAfterReplay === 1,
      'TC-TCK-29B: Retry sau khi mất HTTP response trả lại đúng Ticket đã commit (201), không lỗi MediaAsset claim và không tạo trùng DB'
    );

    // Tái sử dụng Idempotency-Key với payload khác -> 409 Conflict
    const mismatchIdemRes = await invokeTickets({
      method: 'POST',
      url: '/',
      token: residentToken1,
      headers: { 'Idempotency-Key': idemKey1 },
      body: { ...idemPayload1, description: 'Mô tả khác khi dùng lại key' },
    });
    assert(
      mismatchIdemRes.statusCode === 409,
      'TC-TCK-29C: Từ chối 409 Conflict khi tái sử dụng Idempotency-Key cho payload khác'
    );

    // Concurrent identical requests với cùng Idempotency-Key mới
    const idemKeyConc = `tck-idem-conc-${RUN_KEY}`;
    const idemPayloadConc = {
      category: `IdemConc-${RUN_KEY}`,
      description: 'Sự cố gửi đồng thời hai request cùng Idempotency-Key',
      roomId: room1.id,
    };
    const [concIdemA, concIdemB] = await Promise.all([
      invokeTickets({ method: 'POST', url: '/', token: residentToken1, headers: { 'Idempotency-Key': idemKeyConc }, body: idemPayloadConc }),
      invokeTickets({ method: 'POST', url: '/', token: residentToken1, headers: { 'Idempotency-Key': idemKeyConc }, body: idemPayloadConc }),
    ]);
    if (concIdemA.body?.data?.id) tracker.trackTicket(concIdemA.body.data.id);
    if (concIdemB.body?.data?.id) tracker.trackTicket(concIdemB.body.data.id);
    const dbCountConc = await prisma.ticket.count({
      where: { category: idemPayloadConc.category, residentId: residentUser1.id },
    });
    assert(
      dbCountConc === 1 &&
        [concIdemA.statusCode, concIdemB.statusCode].includes(201) &&
        [concIdemA.statusCode, concIdemB.statusCode].every((c) => c === 201 || c === 409),
      `TC-TCK-29D: Concurrent duplicate với cùng Idempotency-Key chỉ tạo đúng 1 Ticket trong PostgreSQL (DB count=${dbCountConc})`
    );

    // -----------------------------------------------------------------------
    // TC-TCK-30 (F-18): CONCURRENT POST /:id/rate CHỈ CHO PHÉP 1 LẦN NGHIỆM THU THÀNH CÔNG
    // -----------------------------------------------------------------------
    console.log('\n14. Kiểm thử F-18: Concurrency Row Lock (FOR UPDATE) trên POST /:id/rate:');
    const concRateTicket = await prisma.ticket.create({
      data: {
        title: `ConcRate ${RUN_KEY}`,
        category: `ConcRate-${RUN_KEY}`,
        description: 'Kiểm thử khóa dòng khi nghiệm thu đồng thời',
        roomId: room1.id,
        residentId: residentUser1.id,
        technicianId: techUser1.id,
        status: TicketStatus.COMPLETED,
      },
    });
    tracker.trackTicket(concRateTicket.id);

    const bqlRateBlocked = await invokeTickets({
      method: 'POST',
      url: `/${concRateTicket.id}/rate`,
      token: bqlToken,
      body: { rating: 4, ratingComment: 'BQL không được đánh giá thay cư dân' },
    });
    assert(bqlRateBlocked.statusCode === 403, 'TC-TCK-30A: BQL bị chặn đánh giá sự cố thay cư dân (HTTP 403 Forbidden)');

    const adminRateBlocked = await invokeTickets({
      method: 'POST',
      url: `/${concRateTicket.id}/rate`,
      token: adminToken,
      body: { rating: 5, ratingComment: 'ADMIN không được đánh giá sự cố' },
    });
    assert(adminRateBlocked.statusCode === 403, 'TC-TCK-30B: ADMIN bị chặn đánh giá sự cố (HTTP 403 Forbidden)');

    const [rateRes1, rateRes2] = await Promise.all([
      invokeTickets({
        method: 'POST',
        url: `/${concRateTicket.id}/rate`,
        token: residentToken1,
        body: { rating: 5, ratingComment: 'Rất tốt' },
      }),
      invokeTickets({
        method: 'POST',
        url: `/${concRateTicket.id}/rate`,
        token: residentToken1,
        body: { rating: 4, ratingComment: 'Đánh giá đồng thời' },
      }),
    ]);
    const rateStatuses = [rateRes1.statusCode, rateRes2.statusCode].sort((a, b) => a - b);
    assert(
      rateStatuses[0] === 200 && rateStatuses[1] === 400,
      `TC-TCK-30: Chính xác 1 request nghiệm thu thành công (200) và 1 request bị chặn ALREADY_CLOSED (400) [Thực tế: ${rateStatuses.join(', ')}]`
    );
  } finally {
    // Không cleanup ở đây; cleanup được Runner quản lý tập trung trong khối finally của tiến trình
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;

  console.log('\n------------------------------------------------------');
  console.log(`📊 KẾT QUẢ TICKETS INTEGRATION: ${passed} ĐẠT (PASS) | ${failed} THẤT BẠI (FAIL)`);
  console.log('------------------------------------------------------\n');

  return { passed, failed };
}
