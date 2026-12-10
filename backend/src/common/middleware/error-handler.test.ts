// =========================================================================
// KIỂM THỬ ĐƠN VỊ & BẢO ĐẢM TÍNH TOÀN VẸN GLOBAL ERROR HANDLER
// Phụ trách: Senior Backend Engineer
// Mục tiêu:
// 1. JSON request sai cú pháp trả về JSON HTTP 400, tuyệt đối không trả HTML
// 2. Payload vượt giới hạn trả về JSON HTTP 413
// 3. Lỗi 500 không để lộ thông tin nội bộ (SQL query, stack trace, credentials)
// 4. Không hồi quy các lỗi validation và HTTP status hiện tại
// =========================================================================
process.env.NODE_ENV = 'test';
import express, { Request, Response, NextFunction } from 'express';
import http from 'http';
import { globalErrorHandler, sanitizeForLog } from './error-handler';
import { ApiResponse } from '../types/api-response';
import { createExpressApp } from '../../main';

let passCount = 0;
let failCount = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  if (condition) {
    console.log(`  ✅ [PASS] ${testName}`);
    passCount++;
  } else {
    console.error(`  ❌ [FAIL] ${testName}${detail ? ` -> ${detail}` : ''}`);
    failCount++;
  }
}

console.log('\n======================================================');
console.log('🧪 BẮT ĐẦU CHẠY KIỂM THỬ CHO GLOBAL ERROR HANDLER');
console.log('======================================================\n');

async function runAllTests() {
  // -------------------------------------------------------------------------
  // 1. KIỂM THỬ KHỬ NHẠY CẢM THÔNG ĐIỆP LOG (LOG SANITIZATION)
  // -------------------------------------------------------------------------
  console.log('1. Kiểm thử Khử Nhạy Cảm Thông Điệp Log (sanitizeForLog):');
  {
    const sanitizedBearer = sanitizeForLog('Request header: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.xyz.abc');
    assert(
      !sanitizedBearer.includes('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9') && sanitizedBearer.includes('Bearer [REDACTED]'),
      'Khử nhạy cảm Bearer token thành công'
    );

    const sanitizedPassword = sanitizeForLog('Error in login: password=MySecretPass123!&user=admin');
    assert(
      !sanitizedPassword.includes('MySecretPass123!') && sanitizedPassword.includes('password=[REDACTED]'),
      'Khử nhạy cảm password thành công'
    );

    const sanitizedSecret = sanitizeForLog('Connection secret: secret=super_secret_api_key_456');
    assert(
      !sanitizedSecret.includes('super_secret_api_key_456') && sanitizedSecret.includes('secret=[REDACTED]'),
      'Khử nhạy cảm secret thành công'
    );

    const sanitizedApiKey = sanitizeForLog('Cloudinary config error: apiKey=9876543210');
    assert(
      !sanitizedApiKey.includes('9876543210') && sanitizedApiKey.includes('apiKey=[REDACTED]'),
      'Khử nhạy cảm apiKey thành công'
    );

    const sanitizedDbUrl = sanitizeForLog('Prisma error connecting postgresql://test_user:SuperSecretDbPass@localhost:5432/apartment_test');
    assert(
      !sanitizedDbUrl.includes('SuperSecretDbPass') && sanitizedDbUrl.includes('postgresql://[REDACTED]@localhost:5432'),
      'Khử nhạy cảm thông tin đăng nhập trong Database URL thành công'
    );

    const sanitizedCrlf = sanitizeForLog("GET /api/tickets\r\nFAKE_LOG_LINE eyJhbGciOiJIUzI1NiJ9.abcdef123.sig456");
    assert(
      !sanitizedCrlf.includes('\r') &&
        !sanitizedCrlf.includes('\n') &&
        !sanitizedCrlf.includes('abcdef123') &&
        sanitizedCrlf.includes('[JWT_REDACTED]'),
      'F-23: Chặn CRLF log injection và ẩn bare JWT (eyJ...)'
    );

    const sanitizedJsonPass = sanitizeForLog('Payload error: {"username":"a","password":"MyJsonPassword1"}');
    assert(
      !sanitizedJsonPass.includes('MyJsonPassword1') && sanitizedJsonPass.includes('"[REDACTED]"'),
      'F-23: Ẩn trường password trong chuỗi JSON log'
    );

    const { mapPrismaError } = await import('./error-handler');
    assert(mapPrismaError({ code: 'P2002' })?.statusCode === 409, 'F-07: Map Prisma P2002 -> 409');
    assert(mapPrismaError({ code: 'P2003' })?.statusCode === 400, 'F-07: Map Prisma P2003 -> 400');
    assert(mapPrismaError({ code: 'P2025' })?.statusCode === 404, 'F-07: Map Prisma P2025 -> 404');
  }

  // -------------------------------------------------------------------------
  // 2. KIỂM THỬ TRỰC TIẾP GLOBAL ERROR HANDLER VỚI CÁC LOẠI LỖI (UNIT)
  // -------------------------------------------------------------------------
  console.log('\n2. Kiểm thử Trực Tiếp Hàm globalErrorHandler (Unit Handler):');
  {
    // Test 2A: SyntaxError (JSON parse failed)
    let capturedStatus = 0;
    let capturedBody: any = null;
    let nextCalled = false;

    const mockReq: any = { method: 'POST', url: '/api/tickets', originalUrl: '/api/tickets' };
    const mockRes: any = {
      headersSent: false,
      status(code: number) {
        capturedStatus = code;
        return this;
      },
      json(data: any) {
        capturedBody = data;
        return this;
      },
    };
    const mockNext: NextFunction = () => {
      nextCalled = true;
    };

    const syntaxErr: any = new SyntaxError('Unexpected token in JSON at position 5');
    syntaxErr.status = 400;
    syntaxErr.type = 'entity.parse.failed';

    globalErrorHandler(syntaxErr, mockReq, mockRes, mockNext);

    assert(capturedStatus === 400, 'SyntaxError trả về HTTP Status 400');
    assert(capturedBody && capturedBody.success === false, 'Response có success: false');
    assert(capturedBody && capturedBody.data === null, 'Response có data: null');
    assert(
      capturedBody && capturedBody.message.includes('Cú pháp JSON sai'),
      'Thông điệp lỗi cú pháp JSON chuẩn tiếng Việt'
    );
    assert(!nextCalled, 'Không gọi next(err) khi headers chưa gửi');

    // Test 2B: Payload Too Large (HTTP 413)
    capturedStatus = 0;
    capturedBody = null;
    const largeErr: any = new Error('request entity too large');
    largeErr.type = 'entity.too.large';
    largeErr.status = 413;

    globalErrorHandler(largeErr, mockReq, mockRes, mockNext);

    assert(capturedStatus === 413, 'Payload vượt giới hạn trả về HTTP Status 413');
    assert(capturedBody && capturedBody.success === false, 'Payload 413 có success: false');
    assert(
      capturedBody && capturedBody.message.includes('vượt quá giới hạn'),
      'Thông báo vượt giới hạn dung lượng chuẩn'
    );

    // Test 2C: Lỗi không dự kiến 500 (Ngăn chặn rò rỉ dữ liệu nhạy cảm)
    capturedStatus = 0;
    capturedBody = null;
    const internalErr: any = new Error(
      'SELECT * FROM "User" WHERE "password" = \'secret123\' AND internal_path = \'/var/app/db.ts\''
    );
    internalErr.stack = 'Error at DatabaseEngine.execute (/var/app/internal.ts:123:45)';

    globalErrorHandler(internalErr, mockReq, mockRes, mockNext);

    assert(capturedStatus === 500, 'Lỗi không dự kiến trả về HTTP Status 500');
    assert(capturedBody && capturedBody.success === false, 'Lỗi 500 có success: false');
    assert(capturedBody && capturedBody.data === null, 'Lỗi 500 có data: null');
    assert(
      capturedBody && capturedBody.message === 'Đã xảy ra lỗi nội bộ máy chủ. Vui lòng thử lại sau.',
      'Thông điệp lỗi 500 chung, an toàn tuyệt đối'
    );
    assert(
      !JSON.stringify(capturedBody).includes('SELECT') &&
        !JSON.stringify(capturedBody).includes('secret123') &&
        !JSON.stringify(capturedBody).includes('/var/app'),
      'BẢO MẬT: Tuyệt đối không để lộ câu lệnh SQL, stack trace, hoặc file path ra client'
    );

    // Test 2D: Không tin tưởng tùy tiện err.status lạ
    capturedStatus = 0;
    capturedBody = null;
    const rogueErr: any = new Error('Random error with untrusted status');
    rogueErr.status = 418; // I'm a teapot
    globalErrorHandler(rogueErr, mockReq, mockRes, mockNext);
    assert(capturedStatus === 500, 'Không tin tưởng tùy tiện err.status lạ; fallback về HTTP 500');

    // Test 2E: Đã gửi headers (res.headersSent === true)
    let nextErrReceived: any = null;
    const mockResHeadersSent: any = {
      headersSent: true,
      status() {
        throw new Error('Should not call status when headersSent');
      },
      json() {
        throw new Error('Should not call json when headersSent');
      },
    };
    const mockNextForHeaders: NextFunction = (err?: any) => {
      nextErrReceived = err;
    };
    globalErrorHandler(internalErr, mockReq, mockResHeadersSent, mockNextForHeaders);
    assert(
      nextErrReceived === internalErr,
      'Khi headers đã gửi, ủy thác cho Express next(err) đúng chuẩn'
    );
  }

  // -------------------------------------------------------------------------
  // 3. KIỂM THỬ TÍCH HỢP HTTP QUA PIPELINE EXPRESS (EXACT 100KB APP LIMIT)
  // -------------------------------------------------------------------------
  console.log('\n3. Kiểm thử Tích Hợp HTTP qua Pipeline Express (Giới hạn 100KB Thực Tế):');
  {
    // Cấu hình Express App kiểm thử với giới hạn 100kb khớp chính xác cấu hình sản xuất của main.ts
    const testApp = express();
    testApp.use(express.json({ limit: '100kb' }));

    testApp.post('/test/echo', (req, res) => {
      res.json({ success: true, data: req.body, message: 'Echo success' });
    });

    testApp.get('/test/crash', (req, res, next) => {
      next(new Error('CRITICAL_FAIL: SELECT secret FROM credentials;'));
    });

    testApp.use(globalErrorHandler);

    // Khởi chạy server trên cổng ngẫu nhiên (ephemeral port)
    const testServer = http.createServer(testApp);
    await new Promise<void>((resolve) => testServer.listen(0, resolve));
    const address = testServer.address() as any;
    const testPort = address.port;

    // Helper gửi raw HTTP request
    function sendRawRequest(options: {
      port?: number;
      method: string;
      path: string;
      contentType?: string;
      body?: string;
    }): Promise<{ statusCode: number; headers: http.IncomingHttpHeaders; bodyText: string }> {
      return new Promise((resolve, reject) => {
        const req = http.request(
          {
            hostname: '127.0.0.1',
            port: options.port || testPort,
            path: options.path,
            method: options.method,
            headers: {
              ...(options.contentType ? { 'Content-Type': options.contentType } : {}),
              ...(options.body ? { 'Content-Length': Buffer.byteLength(options.body) } : {}),
            },
          },
          (res) => {
            let bodyText = '';
            res.on('data', (chunk) => {
              bodyText += chunk;
            });
            res.on('end', () => {
              resolve({ statusCode: res.statusCode || 0, headers: res.headers, bodyText });
            });
          }
        );
        req.on('error', reject);
        if (options.body) {
          req.write(options.body);
        }
        req.end();
      });
    }

    try {
      // Test 3A: Request hợp lệ dưới ngưỡng 100KB (50KB payload)
      const valid50kString = 'A'.repeat(50 * 1024); // 50 KB <= 100 KB
      const validRes = await sendRawRequest({
        method: 'POST',
        path: '/test/echo',
        contentType: 'application/json',
        body: JSON.stringify({ data: valid50kString }),
      });
      assert(validRes.statusCode === 200, 'POST hợp lệ (50 KB payload dưới trần 100 KB) nhận HTTP 200');
      const validJson = JSON.parse(validRes.bodyText);
      assert(
        validJson.success === true && validJson.data.data.length === 50 * 1024,
        'POST hợp lệ trả về dữ liệu đúng toàn vẹn'
      );

      // Test 3B: Request JSON sai cú pháp (Malformed JSON body)
      const malformedRes = await sendRawRequest({
        method: 'POST',
        path: '/test/echo',
        contentType: 'application/json',
        body: '{"invalid_json": true, ', // Thiếu dấu ngoặc nhọn kết thúc
      });

      assert(malformedRes.statusCode === 400, 'JSON sai cú pháp trả về HTTP 400 (không sập máy chủ)');
      const contentType = malformedRes.headers['content-type'] || '';
      assert(
        contentType.includes('application/json'),
        'JSON sai cú pháp trả về Content-Type application/json (KHÔNG phải HTML)'
      );
      assert(!malformedRes.bodyText.includes('<!DOCTYPE html>'), 'BẢO MẬT: Tuyệt đối không trả về trang lỗi HTML');

      let parsedMalformedBody: any = null;
      try {
        parsedMalformedBody = JSON.parse(malformedRes.bodyText);
      } catch {}
      assert(parsedMalformedBody !== null, 'Phản hồi cú pháp sai là một JSON object hợp lệ');
      assert(parsedMalformedBody?.success === false, 'Phản hồi cú pháp sai có success: false');
      assert(parsedMalformedBody?.data === null, 'Phản hồi cú pháp sai có data: null');
      assert(
        parsedMalformedBody?.message === 'Dữ liệu JSON trong yêu cầu không hợp lệ (Cú pháp JSON sai).',
        'Thông báo lỗi cú pháp đúng chuẩn ApiResponse'
      );

      // Test 3C: Payload vượt quá giới hạn 100KB thực tế của ứng dụng (Entity Too Large)
      // 100 KB = 102,400 bytes. Gửi payload 105 KB = 107,520 bytes
      const hugeString = 'A'.repeat(105 * 1024); // 105 KB > 100 KB limit
      const hugeRes = await sendRawRequest({
        method: 'POST',
        path: '/test/echo',
        contentType: 'application/json',
        body: JSON.stringify({ huge: hugeString }),
      });

      assert(
        hugeRes.statusCode === 413,
        'Payload 105 KB vượt trần sản xuất 100 KB trả về đúng HTTP 413 Payload Too Large'
      );
      const hugeContentType = hugeRes.headers['content-type'] || '';
      assert(
        hugeContentType.includes('application/json'),
        'Payload 413 trả về Content-Type application/json'
      );
      let parsedHugeBody: any = null;
      try {
        parsedHugeBody = JSON.parse(hugeRes.bodyText);
      } catch {}
      assert(parsedHugeBody?.success === false, 'Payload 413 có success: false');
      assert(
        parsedHugeBody?.message === 'Dung lượng dữ liệu gửi lên vượt quá giới hạn cho phép.',
        'Thông điệp vượt giới hạn chuẩn xác'
      );

      // Test 3D: Unhandled Runtime Crash / 500 Route
      const crashRes = await sendRawRequest({
        method: 'GET',
        path: '/test/crash',
      });

      assert(crashRes.statusCode === 500, 'Lỗi runtime không xử lý trả về HTTP 500');
      const crashContentType = crashRes.headers['content-type'] || '';
      assert(
        crashContentType.includes('application/json'),
        'Lỗi 500 trả về Content-Type application/json'
      );
      let parsedCrashBody: any = null;
      try {
        parsedCrashBody = JSON.parse(crashRes.bodyText);
      } catch {}
      assert(parsedCrashBody?.success === false, 'Lỗi 500 có success: false');
      assert(
        parsedCrashBody?.message === 'Đã xảy ra lỗi nội bộ máy chủ. Vui lòng thử lại sau.',
        'Lỗi 500 trả thông báo chung, che giấu chi tiết nội bộ'
      );
      assert(
        !crashRes.bodyText.includes('CRITICAL_FAIL') && !crashRes.bodyText.includes('SELECT secret'),
        'BẢO MẬT: Client nhận được phản hồi không chứa chuỗi lỗi nội bộ CRITICAL_FAIL hay SQL'
      );
    } finally {
      await new Promise<void>((resolve) => testServer.close(() => resolve()));
    }

    // -------------------------------------------------------------------------
    // 3E. KIỂM THỬ TRỰC TIẾP TRÊN INSTANCE ỨNG DỤNG SẢN XUẤT (createExpressApp)
    // -------------------------------------------------------------------------
    console.log('\n3E. Kiểm thử Trực Tiếp Instance Ứng Dụng Chính (createExpressApp()):');
    const prodApp = createExpressApp();
    const prodServer = http.createServer(prodApp);
    await new Promise<void>((resolve) => prodServer.listen(0, resolve));
    const prodPort = (prodServer.address() as any).port;

    try {
      // 1. Kiểm tra GET /health trên instance sản xuất (Helmet headers + no X-Powered-By + X-Request-Id)
      const healthRes = await sendRawRequest({
        port: prodPort,
        method: 'GET',
        path: '/health',
      });
      assert(healthRes.statusCode === 200, 'createExpressApp(): GET /health nhận HTTP 200');
      assert(!healthRes.headers['x-powered-by'], 'F-04: Tắt header X-Powered-By trên Express app');
      assert(
        healthRes.headers['x-content-type-options'] === 'nosniff' &&
          Boolean(healthRes.headers['x-request-id']),
        'F-04/F-23: Helmet X-Content-Type-Options: nosniff và X-Request-Id được gắn đầy đủ'
      );

      // 1B. Kiểm tra 404 JSON fallback cho đường dẫn không tồn tại
      const notFoundRes = await sendRawRequest({
        port: prodPort,
        method: 'GET',
        path: '/non-existent-route-xyz',
      });
      assert(
        notFoundRes.statusCode === 404 &&
          (notFoundRes.headers['content-type'] || '').includes('application/json') &&
          JSON.parse(notFoundRes.bodyText).success === false,
        'F-30: Route không tồn tại trả về JSON 404 chuẩn API'
      );

      // 2. Kiểm tra JSON sai cú pháp gửi tới route API thực tế (POST /api/auth/login)
      const prodMalformedRes = await sendRawRequest({
        port: prodPort,
        method: 'POST',
        path: '/api/auth/login',
        contentType: 'application/json',
        body: '{"username": "test_user", ', // Cú pháp hỏng
      });
      assert(
        prodMalformedRes.statusCode === 400,
        'createExpressApp(): POST /api/auth/login với JSON sai cú pháp nhận HTTP 400'
      );
      assert(
        (prodMalformedRes.headers['content-type'] || '').includes('application/json'),
        'createExpressApp(): Trả về Content-Type application/json (không HTML)'
      );
      const parsedProdMalformed = JSON.parse(prodMalformedRes.bodyText);
      assert(
        parsedProdMalformed.message === 'Dữ liệu JSON trong yêu cầu không hợp lệ (Cú pháp JSON sai).',
        'createExpressApp(): Thông báo lỗi cú pháp đúng chuẩn ApiResponse'
      );

      // 3. Kiểm tra payload 105 KB vượt trần 100 KB gửi tới POST /api/auth/login trên instance sản xuất
      const prodHugeRes = await sendRawRequest({
        port: prodPort,
        method: 'POST',
        path: '/api/auth/login',
        contentType: 'application/json',
        body: JSON.stringify({ padding: 'Z'.repeat(105 * 1024) }),
      });
      assert(
        prodHugeRes.statusCode === 413,
        'createExpressApp(): Payload 105 KB vượt trần 100 KB nhận đúng HTTP 413 Payload Too Large'
      );
      assert(
        (prodHugeRes.headers['content-type'] || '').includes('application/json'),
        'createExpressApp(): Trả về Content-Type application/json'
      );
      const parsedProdHuge = JSON.parse(prodHugeRes.bodyText);
      assert(
        parsedProdHuge.message === 'Dung lượng dữ liệu gửi lên vượt quá giới hạn cho phép.',
        'createExpressApp(): Thông điệp vượt giới hạn chuẩn xác'
      );

      // 4. Kiểm tra request JSON hợp lệ dưới 100KB vào route thực tế POST /api/auth/login (Bảo toàn validation hiện hữu)
      const prodValidationRes = await sendRawRequest({
        port: prodPort,
        method: 'POST',
        path: '/api/auth/login',
        contentType: 'application/json',
        body: JSON.stringify({}), // Gửi body rỗng để kiểm chứng controller validation chạy độc lập không phụ thuộc DB
      });
      assert(
        prodValidationRes.statusCode === 400,
        'createExpressApp(): Request JSON hợp lệ kích hoạt đúng validation controller (HTTP 400)'
      );
      const parsedProdValidation = JSON.parse(prodValidationRes.bodyText);
      assert(parsedProdValidation.success === false, 'Phản hồi validation có success: false');
      assert(
        parsedProdValidation.message.includes('tên đăng nhập, email hoặc số điện thoại'),
        'createExpressApp(): Lỗi validation của controller được trả về nguyên vẹn, không bị global handler che khuất'
      );
    } finally {
      await new Promise<void>((resolve) => prodServer.close(() => resolve()));
    }
  }

  // -------------------------------------------------------------------------
  // 4. KIỂM THỬ KHÔNG HỒI QUY CÁC STATUS & VALIDATION ERRORS HIỆN CÓ
  // -------------------------------------------------------------------------
  console.log('\n4. Kiểm thử Bảo Toàn Validation Errors & Status Hiện Có:');
  {
    // Kiểm tra cấu trúc ApiResponse đồng nhất
    const sampleErrorResponse: ApiResponse<null> = {
      success: false,
      data: null,
      message: 'Thông báo lỗi validation',
    };
    assert(sampleErrorResponse.success === false, 'ApiResponse typecheck cho error hợp lệ');
    assert(sampleErrorResponse.data === null, 'ApiResponse data: null hợp lệ');
  }

  // -------------------------------------------------------------------------
  // 5. KIỂM THỬ CHÍNH SÁCH CORS CHO HTTP EXPRESS VÀ SOCKET.IO
  // -------------------------------------------------------------------------
  console.log('\n5. Kiểm thử Chính sách CORS (HTTP & Socket Config):');
  {
    const {
      getCorsConfig,
      evaluateCorsOrigin,
    } = await import('../config/cors');

    const prevCors = process.env.CORS_ALLOWED_ORIGINS;
    const prevEnv = process.env.NODE_ENV;

    try {
      // A. Dev/Test default origins (localhost:3000 & 127.0.0.1:3000)
      delete process.env.CORS_ALLOWED_ORIGINS;
      process.env.NODE_ENV = 'test';
      const defaultCfg = getCorsConfig();
      assert(defaultCfg.allowedOrigins.has('http://localhost:3000'), 'Dev/Test mặc định cho phép http://localhost:3000');
      assert(evaluateCorsOrigin('http://localhost:3000', defaultCfg).allowed === true, 'Cho phép Origin nằm trong danh sách');
      assert(evaluateCorsOrigin('https://evil.example', defaultCfg).allowed === false, 'Từ chối Origin ngoài danh sách');
      assert(evaluateCorsOrigin('http://localhost:3000.evil.com', defaultCfg).allowed === false, 'Chống giả mạo tiền tố miền (prefix spoofing)');

      // B. Từ chối wildcard '*' ở mọi môi trường
      process.env.CORS_ALLOWED_ORIGINS = '*';
      const wildcardCfg = getCorsConfig();
      assert(wildcardCfg.hadWildcard === true && wildcardCfg.allowedOrigins.size === 0, "Chặn cấu hình CORS wildcard '*'");

      // C. Production fail-closed nếu không cấu hình CORS_ALLOWED_ORIGINS
      delete process.env.CORS_ALLOWED_ORIGINS;
      process.env.NODE_ENV = 'production';
      const prodEmptyCfg = getCorsConfig();
      assert(
        prodEmptyCfg.isProduction &&
        prodEmptyCfg.allowedOrigins.size === 0 &&
        evaluateCorsOrigin('https://any-browser.example', prodEmptyCfg).allowed === false &&
        evaluateCorsOrigin(undefined, prodEmptyCfg).allowed === true,
        'Production Fail-Closed: Từ chối mọi browser Origin khi thiếu CORS_ALLOWED_ORIGINS (Mobile không Origin vẫn được phép)'
      );

      // D. Kiểm thử HTTP thực tế trên createExpressApp() với cổng động
      process.env.NODE_ENV = 'test';
      process.env.CORS_ALLOWED_ORIGINS = 'https://portal.example.com,http://localhost:3000';
      const corsApp = createExpressApp();
      const corsServer = http.createServer(corsApp);
      await new Promise<void>((resolve) => corsServer.listen(0, () => resolve()));
      const corsPort = (corsServer.address() as any).port;

      try {
        // Request từ Origin được phép
        const allowedRes = await new Promise<{ statusCode: number; headers: http.IncomingHttpHeaders; body: string }>((resolve, reject) => {
          const req = http.request(
            {
              hostname: '127.0.0.1',
              port: corsPort,
              path: '/health',
              method: 'GET',
              headers: { Origin: 'http://localhost:3000' },
            },
            (res) => {
              let data = '';
              res.on('data', (c) => (data += c));
              res.on('end', () => resolve({ statusCode: res.statusCode || 0, headers: res.headers, body: data }));
            }
          );
          req.on('error', reject);
          req.end();
        });
        assert(allowedRes.statusCode === 200, 'HTTP CORS: Origin trong allowlist nhận HTTP 200');
        assert(allowedRes.headers['access-control-allow-origin'] === 'http://localhost:3000', 'HTTP CORS: Trả đúng header Access-Control-Allow-Origin');
        assert(allowedRes.headers['access-control-allow-credentials'] === undefined, 'HTTP CORS: Không bật Access-Control-Allow-Credentials với Bearer JWT');

        // Request từ Origin không được phép -> 403 JSON
        const blockedRes = await new Promise<{ statusCode: number; headers: http.IncomingHttpHeaders; body: string }>((resolve, reject) => {
          const req = http.request(
            {
              hostname: '127.0.0.1',
              port: corsPort,
              path: '/health',
              method: 'GET',
              headers: { Origin: 'https://evil-cors.example' },
            },
            (res) => {
              let data = '';
              res.on('data', (c) => (data += c));
              res.on('end', () => resolve({ statusCode: res.statusCode || 0, headers: res.headers, body: data }));
            }
          );
          req.on('error', reject);
          req.end();
        });
        assert(blockedRes.statusCode === 403, 'HTTP CORS: Từ chối Origin lạ với HTTP 403');
        assert(!blockedRes.headers['access-control-allow-origin'], 'HTTP CORS: Không cấp header Access-Control-Allow-Origin cho miền lạ');
        assert(JSON.parse(blockedRes.body).success === false, 'HTTP CORS: Phản hồi 403 đúng chuẩn JSON API');

        // Request không có Origin (Mobile App / CLI) -> Cho phép
        const noOriginRes = await new Promise<{ statusCode: number }>((resolve, reject) => {
          const req = http.request(
            { hostname: '127.0.0.1', port: corsPort, path: '/health', method: 'GET' },
            (res) => {
              res.resume();
              res.on('end', () => resolve({ statusCode: res.statusCode || 0 }));
            }
          );
          req.on('error', reject);
          req.end();
        });
        assert(noOriginRes.statusCode === 200, 'HTTP CORS: Cho phép client không gửi Origin (Mobile/CLI)');
      } finally {
        await new Promise<void>((resolve) => corsServer.close(() => resolve()));
      }
    } finally {
      if (prevCors !== undefined) process.env.CORS_ALLOWED_ORIGINS = prevCors;
      else delete process.env.CORS_ALLOWED_ORIGINS;
      if (prevEnv !== undefined) process.env.NODE_ENV = prevEnv;
      else delete process.env.NODE_ENV;
    }
  }

  // -------------------------------------------------------------------------
  // TỔNG KẾT
  // -------------------------------------------------------------------------
  console.log('\n======================================================');
  console.log(`📊 TỔNG KẾT KIỂM THỬ GLOBAL ERROR HANDLER: ${passCount} ĐẠT (PASS) | ${failCount} THẤT BẠI (FAIL)`);
  console.log('======================================================\n');

  if (failCount > 0) {
    process.exit(1);
  }
}

runAllTests().catch((err) => {
  console.error('Lỗi không xử lý được trong bộ kiểm thử error handler:', err);
  process.exit(1);
});
