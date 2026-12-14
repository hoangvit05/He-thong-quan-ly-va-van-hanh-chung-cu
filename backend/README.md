# HƯỚNG DẪN KHỞI CHẠY & KIỂM THỬ BACKEND (CLEAN-ROOM GUIDE)

Tài liệu này cung cấp quy trình chuẩn để một nhà phát triển mới thiết lập môi trường, chạy unit tests và integration tests một cách an toàn và độc lập từ một môi trường sạch hoàn toàn.

---

## 1. Yêu cầu môi trường (Prerequisites)

- **Node.js**: Phiên bản 24.x LTS (khuyến nghị baseline, hỗ trợ đến 04/2028) hoặc 22.x LTS (Maintenance LTS, hỗ trợ đến 04/2027). Tuyệt đối không sử dụng Node.js 20 do đã hết vòng đời hỗ trợ (EOL 30/04/2026).
- **npm**: Đi kèm với Node.js (khuyến nghị npm 10.x trở lên).
- **Docker & Docker Compose**: Docker Desktop (Windows/macOS) hoặc Docker Engine (Linux) đang hoạt động.
- **Git**: Để quản lý mã nguồn.

---

## 2. Cài đặt Dependencies & Sinh Prisma Client

Tại thư mục `backend/`, cài đặt các gói phụ thuộc và sinh Prisma Client:

```bash
cd backend
npm ci
npm run prisma:generate
```

---

## 3. Cấu hình Môi trường (Environment Setup)

Phân biệt 3 phạm vi cấu hình biến môi trường:
- **Backend Server Runtime (`cd backend && npm run dev`):** `src/main.ts` gọi `dotenv.config()` theo thư mục làm việc hiện tại (`backend/`), do đó cấu hình local dev cần đặt trong `backend/.env` (tham khảo [backend/.env.example](.env.example)).
- **Docker Compose Test Container (chạy tại thư mục gốc repository):** đọc từ biến môi trường shell hoặc file `.env` ở gốc repo (tham khảo [.env.example](../.env.example)).
- **Integration Test Runner (`cd backend && npm run test:integration`):** truyền biến `DATABASE_URL` trỏ đúng vào `apartment_test` với user `test_app_user`.

Để chạy Integration Tests trên PostgreSQL thật, cần cấu hình các biến môi trường bắt buộc (không có mật khẩu mặc định):

1. **`POSTGRES_PASSWORD`**: Mật khẩu cho tài khoản quản trị `test_user` (dùng khi khởi động Docker Compose và đồng bộ Prisma schema).
2. **`POSTGRES_APP_PASSWORD`**: Mật khẩu cho tài khoản ứng dụng Least Privilege `test_app_user` (dùng khi khởi động Docker Compose).
3. **`DATABASE_URL`**: Connection string cho tiến trình test runner (phải trỏ vào `apartment_test` với user `test_app_user` trên cổng `5432` và `?schema=public`).
4. **`POSTGRES_PORT`**: Cổng host map vào container (mặc định là `5432`). Safety Guard của bộ kiểm thử tích hợp hiện tại bắt buộc kết nối database phải sử dụng cổng `5432`. Nếu cổng 5432 trên máy đang bị chiếm dụng bởi dịch vụ khác, bạn cần giải phóng hoặc dừng dịch vụ đó để giải quyết xung đột cổng trước khi chạy kiểm thử tích hợp.
5. **`CORS_ALLOWED_ORIGINS`**: Danh sách các browser origin được phép gọi HTTP API và bắt tay Socket.IO (phân tách bằng dấu phẩy, ví dụ `http://localhost:3000,http://127.0.0.1:3000`). Hệ thống từ chối wildcard `*`; môi trường `production` bắt buộc cấu hình tường minh biến này (ứng dụng vẫn cho phép client non-browser không gửi `Origin` như Mobile App hoặc CLI).

> [!IMPORTANT]
> **Kiến trúc bảo mật & giới hạn vận hành đã biết:**
> - **Đồng bộ danh tính & Thu hồi phiên Fail-Closed:** `extractUser` (HTTP) và Socket.IO handshake đều truy vấn `prisma.user.findUnique` để lấy `role`, `roomId`, `isApproved`, `isActive` và `tokenVersion` mới nhất từ PostgreSQL. JWT mang claim `tv` (`tokenVersion`); khi người dùng gọi `POST /api/auth/logout`, `POST /api/auth/change-password` hoặc Admin vô hiệu hóa tài khoản (`PATCH /api/admin/users/:id/status`), `tokenVersion` được tăng nguyên tử trong CSDL và mọi Socket.IO đang mở của user bị ngắt ngay lập tức (token cũ bị từ chối `401`). Nếu CSDL gián đoạn, middleware trả lỗi `503` (fail-closed).
> - **Rate limiter & Proxy:** Bộ đếm chống brute-force đăng nhập lưu trong bộ nhớ tiến trình Node.js (giới hạn dung lượng map để chống cạn RAM) chỉ bảo vệ trên từng instance; khi scale nhiều instance cần bổ sung shared store (như Redis) hoặc rate limit tại Reverse Proxy (hệ thống mặc định tắt `trust proxy`).
> - **Cloudinary & Media Persistence:** `POST /api/media/confirm` yêu cầu ghi nhận bền vững `MediaAsset` vào PostgreSQL trước khi trả thành công (trừ khi chạy unit test bật `NODE_ENV=test` và `MEDIA_ALLOW_IN_MEMORY_FALLBACK=true`), và `POST /api/tickets` từ chối mọi URL ngoài Cloudinary hợp lệ đã xác nhận.

> [!IMPORTANT]
> **Quy tắc bảo mật & Cô lập:**
> - Không sử dụng mật khẩu mặc định hoặc hardcode mật khẩu vào file cấu hình.
> - `docker-compose.test.yml` không cố định `container_name` hoặc `volume name`, bảo đảm mọi tài nguyên được cô lập theo tiền tố project (`-p apartment-test`), hoàn toàn không ảnh hưởng tới container hoặc volume khác trên máy.

---

## 4. Khởi động PostgreSQL Test Container (Isolated Docker Compose)

Khởi động container kiểm thử bằng tệp `docker-compose.test.yml` với tên project riêng (`apartment-test`) để cô lập hoàn toàn container và volume:

### Trên Linux / macOS (Bash):
```bash
# Đứng tại thư mục gốc repository
export POSTGRES_PASSWORD="<YOUR_SECURE_ADMIN_PASSWORD>"
export POSTGRES_APP_PASSWORD="<YOUR_SECURE_APP_PASSWORD>"
# Lưu ý: Safety Guard của test runner yêu cầu cổng 5432; không đổi sang cổng khác khi chạy integration test

# Khởi chạy container với tên project riêng biệt
docker compose -f docker-compose.test.yml -p apartment-test up -d
```

### Trên Windows (PowerShell):
```powershell
# Đứng tại thư mục gốc repository
$env:POSTGRES_PASSWORD = "<YOUR_SECURE_ADMIN_PASSWORD>"
$env:POSTGRES_APP_PASSWORD = "<YOUR_SECURE_APP_PASSWORD>"
# Lưu ý: Safety Guard của test runner yêu cầu cổng 5432; không đổi sang cổng khác khi chạy integration test

# Khởi chạy container với tên project riêng biệt
docker compose -f docker-compose.test.yml -p apartment-test up -d
```

---

## 5. Chờ Database Đạt Trạng Thái Healthy

PostgreSQL container có cấu hình health check (`pg_isready`). Đảm bảo container đã sẵn sàng trước khi chạy các bước tiếp theo:

```bash
docker compose -f docker-compose.test.yml -p apartment-test ps
```
*Trạng thái cột `STATUS` phải hiển thị: `Up ... (healthy)`.*

---

## 6. Hướng dẫn Vận hành Prisma Migration (Migration Operational Playbook)

Hệ thống quản lý phiên bản cơ sở dữ liệu qua thư mục chuẩn `src/database/migrations`:
- `0_init`: Migration đường cơ sở (Baseline) bao gồm 5 Enums, 7 bảng nghiệp vụ (`Room`, `User`, `Ticket`, `Invoice`, `Payment`, `Feedback`, `Notification`), 15 indexes và 9 foreign keys.
- `20261023000000_add_media_asset`: Migration gia tăng bổ sung bảng `MediaAsset`, các indexes và foreign keys.
- `20261209000000_hardening_security_idempotency_constraints`: Migration gia cố bảo mật và toàn vẹn dữ liệu — bổ sung `User.isActive`, `User.tokenVersion`, `Feedback.repliedById`, `Notification.targetRoomId`, bảng `IdempotencyRecord` (nâng tổng cộng lên 9 Prisma models), cùng các `CHECK` constraints tài chính/trạng thái ở tầng PostgreSQL.

> [!IMPORTANT]
> **Quy tắc an toàn sống còn:**
> - `npx prisma migrate resolve --applied <migration_name>` **CHỈ** ghi nhận trạng thái vào bảng lịch sử `_prisma_migrations`; lệnh này **KHÔNG** tự tạo bảng, không sửa đổi dữ liệu và không tự chứng minh schema thực tế có khớp hay không.
> - Tuyệt đối **KHÔNG** dùng `prisma db push` trên môi trường Staging/Production để né lỗi migration (`prisma db push` chỉ dùng cho test container tạm thời như trong CI).
> - Luôn thực hiện các lệnh Prisma từ thư mục `backend/` bằng tài khoản quản trị database (`test_user` cho test container hoặc `postgres` cho dev DB).

### Trường hợp A: Database mới, trống hoàn toàn (Clean Database)
Áp dụng khi triển khai môi trường mới hoặc dựng test container từ đầu (chạy tại thư mục `backend/`):
```bash
# 1. Đối với Docker test container (database: apartment_test, user: test_user)
# Linux / macOS:
cd backend
DATABASE_URL="postgresql://test_user:<ADMIN_PASSWORD>@127.0.0.1:5432/apartment_test?schema=public" npx prisma migrate deploy --schema=src/database/schema.prisma

# Windows PowerShell:
cd backend
$env:DATABASE_URL = "postgresql://test_user:<ADMIN_PASSWORD>@127.0.0.1:5432/apartment_test?schema=public"
npx prisma migrate deploy --schema=src/database/schema.prisma
```
*(Nếu áp dụng cho database phát triển cục bộ `apartment_db` đã cấu hình sẵn trong `backend/.env`, chỉ cần chạy `cd backend && npx prisma migrate deploy --schema=src/database/schema.prisma`).*
*Kết quả:* Toàn bộ các migration (`0_init` và `20261023000000_add_media_asset`) sẽ được tuần tự thực thi tự động.

---

### Trường hợp B: Database đã có schema nền phù hợp `0_init`, chưa có bảng `MediaAsset`
Áp dụng cho các database đã chạy trước đây mà chưa có bảng MediaAsset:
1. **Xác minh schema nền:** Kiểm tra các bảng `User`, `Room`, `Ticket`... đã tồn tại và khớp cấu trúc.
2. **Đánh dấu baseline:**
   ```bash
   npx prisma migrate resolve --applied 0_init --schema=src/database/schema.prisma
   ```
3. **Áp dụng migration bổ sung:**
   ```bash
   npx prisma migrate deploy --schema=src/database/schema.prisma
   ```
*Kết quả:* Hệ thống ghi nhận `0_init` đã có sẵn và chỉ chạy câu lệnh tạo bảng `MediaAsset`, không gây lỗi trùng bảng cũ.

---

### Trường hợp C: Database đã có cả schema nền và bảng `MediaAsset` tạo thủ công
Áp dụng cho môi trường kiểm thử hiện tại nơi bảng `MediaAsset` đã được tạo trước đó:
1. **Đối chiếu schema:** Chạy `\d "MediaAsset"` kiểm tra kiểu dữ liệu, nullability, unique constraint và foreign keys đã khớp 100% với `schema.prisma`.
2. **Đánh dấu cả hai migration đã áp dụng:**
   ```bash
   npx prisma migrate resolve --applied 0_init --schema=src/database/schema.prisma
   npx prisma migrate resolve --applied 20261023000000_add_media_asset --schema=src/database/schema.prisma
   ```
3. **Kiểm tra trạng thái:**
   ```bash
   npx prisma migrate status --schema=src/database/schema.prisma
   ```
*Kỳ vọng:* `Database schema is up to date!`. Tuyệt đối không chạy lại lệnh deploy để tránh lỗi `relation already exists`.

---

## 7. Chạy Unit Tests

Unit tests không yêu cầu kết nối cơ sở dữ liệu thật (chạy hoàn toàn qua mock độc lập):

```bash
cd backend
npm test
```
*Kỳ vọng:* Toàn bộ các phân hệ (Tickets, Feedback, Invoices, Auth, Users, Rooms, Notifications, Media Upload), Global Error Handler và Test Harnesses đều đạt PASS 100%.

---

## 8. Chạy Integration Tests (Least-Privilege Runner)

Integration tests **bắt buộc** phải chạy bằng tài khoản `test_app_user`. Safety Guard sẽ từ chối nếu phát hiện tài khoản superuser hoặc sai database:

### Trên Linux / macOS (Bash):
```bash
cd backend
export DATABASE_URL="postgresql://test_app_user:<YOUR_SECURE_TEST_PASSWORD>@127.0.0.1:5432/apartment_test?schema=public"
npm run test:integration
```

### Trên Windows (PowerShell):
```powershell
cd backend
$env:DATABASE_URL = "postgresql://test_app_user:<YOUR_SECURE_TEST_PASSWORD>@127.0.0.1:5432/apartment_test?schema=public"
npm run test:integration
```

*Kỳ vọng:* Toàn bộ các kiểm thử thuộc 8 phân hệ (Auth, Invoices, Tickets, Feedback, Users, Rooms, Notifications, Media Upload) đều đạt PASS 100% trên PostgreSQL 16 thật và ResourceTracker tự động dọn dẹp sạch toàn bộ fixture theo đúng thứ tự phân cấp khóa ngoại (Payments, Invoices, MediaAssets, Tickets, Feedbacks, Notifications, Users, Rooms).

---

## 9. Dọn dẹp Tài nguyên An toàn (Safe Cleanup)

Phân biệt rõ giữa việc dừng container tạm thời và xóa sạch volume dữ liệu:

### A. Dừng container tạm thời (Giữ nguyên dữ liệu cho lần test sau):
```bash
docker compose -f docker-compose.test.yml -p apartment-test stop
```
*Khi muốn chạy lại:* `docker compose -f docker-compose.test.yml -p apartment-test start`.

### B. Hủy hoàn toàn container và volume kiểm thử (Clean Slate):
> [!CAUTION]
> Lệnh này chỉ chạy khi bạn muốn xóa sạch môi trường test để bắt đầu lại từ đầu. Không chạy trên môi trường có dữ liệu phát triển chưa sao lưu.

```bash
docker compose -f docker-compose.test.yml -p apartment-test down -v
```

---

## 10. Xử lý Lỗi Thường Gặp (Troubleshooting)

| Lỗi gặp phải | Nguyên nhân khả dĩ | Cách khắc phục |
| :--- | :--- | :--- |
| `[SAFETY GUARD FAILED]: DATABASE_URL chưa được thiết lập` | Chưa export biến `DATABASE_URL` trong terminal hiện tại. | Chạy lệnh export `DATABASE_URL` trước khi thực hiện `npm run test:integration`. |
| `[SAFETY GUARD FAILED]: Username hợp lệ (test_app_user): false` | Đang dùng tài khoản `test_user` hoặc `postgres` để chạy integration test. | Đổi username trong `DATABASE_URL` thành `test_app_user`. Safety Guard cố tình chặn superuser để đảm bảo Least Privilege. |
| `[SAFETY GUARD FAILED]: Hostname / Port / Database không hợp lệ` | Chuỗi kết nối trỏ sai cổng (không phải 5432) hoặc sai database (không phải `/apartment_test`). Safety Guard hiện tại yêu cầu cổng 5432. | Kiểm tra lại URL, đảm bảo đúng định dạng: `postgresql://test_app_user:<PASS>@127.0.0.1:5432/apartment_test?schema=public`. Nếu cổng 5432 bị chiếm, cần giải phóng xung đột cổng trên máy trước khi chạy test. |
| `ERROR: permission denied for table ...` | `prisma db push` được chạy bằng một role khác không phải `test_user`, hoặc init script chưa chạy xong trước khi push schema. | Khởi tạo lại container sạch và đảm bảo bước `prisma db push` sử dụng tài khoản `test_user` để default privileges có hiệu lực cho `test_app_user`. |
| `pg_isready` báo container chưa sẵn sàng | Docker daemon đang quá tải hoặc container đang trong quá trình init ban đầu. | Đợi 5–10 giây và kiểm tra log: `docker compose -f docker-compose.test.yml -p apartment-test logs`. |
| `[SAFETY CLEANUP FAILURE]` | Có lỗi ràng buộc khóa ngoại khi xóa fixture sau test. | Kiểm tra log chi tiết mã lỗi Prisma trong console; kiểm tra xem có bản ghi con nào chưa được đăng ký qua `ResourceTracker`. |
