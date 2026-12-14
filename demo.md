# Hướng Dẫn Khởi Chạy & Demo Hệ Thống Quản Lý và Vận Hành Chung Cư

Tài liệu này hướng dẫn từng bước cách cài đặt, cấu hình môi trường **TEST MODE** cô lập, chạy **Unified Web Portal**, đăng nhập và kiểm thử nghiệp vụ liên thông của cả 4 actor (`ADMIN`, `BQL`, `TECHNICIAN`, `RESIDENT`), cũng như cách phân biệt với **REAL MODE**.

> Quay lại tài liệu tổng quan kiến trúc: [README.md](README.md)

---

## Phần A — Giới thiệu

### 1. Dự án làm gì?
**Hệ Thống Quản Lý và Vận Hành Chung Cư** hợp nhất toàn bộ nghiệp vụ quản trị tài khoản, vận hành tòa nhà, bảo trì kỹ thuật và cổng tiện ích cư dân vào **một ứng dụng Web Portal duy nhất**:
- Không cần mở 4 website tách biệt.
- Dùng chung `Header` (có thanh 4 nút chuyển actor ở phía trên), `Sidebar` thay đổi theo quyền của actor đang chọn, `RouteGuard` và hệ thống phân quyền RBAC trên cả Frontend lẫn Backend.

### 2. Bốn Actor chính
| Actor | Vai trò | Phạm vi nghiệp vụ chính |
| :--- | :--- | :--- |
| **`ADMIN`** | Quản trị viên | Xem Dashboard tổng quan (chỉ đọc), tạo/khóa/mở tài khoản nhân sự `BQL` và `TECHNICIAN`. |
| **`BQL`** | Ban Quản Lý | Quản lý căn hộ, duyệt & gán phòng cư dân, điều phối sự cố & phát hiện trùng 24h, lập hóa đơn & đối soát thanh toán VietQR, trả lời góp ý, phát thông báo. |
| **`TECHNICIAN`** | Kỹ thuật viên | Xem phiếu sự cố được gán cho mình, nhận việc, kê khai vật tư thay thế, báo hoàn thành công việc. |
| **`RESIDENT`** | Cư dân | Xem hồ sơ & thông tin căn hộ, đổi mật khẩu, gửi phiếu báo hỏng, theo dõi tiến độ, nghiệm thu 1–5 sao, xem hóa đơn/VietQR/lịch sử thanh toán, gửi góp ý, nhận thông báo realtime. |

### 3. Công nghệ sử dụng
- **Backend (`backend/`):** Node.js, Express `^4.19.2`, TypeScript `^5.4.5`, Prisma ORM (`^5.14.0`), PostgreSQL 16, JWT (`jsonwebtoken` `^9.0.2`), Bcrypt (`bcryptjs`), Socket.IO (`^4.7.5`), Helmet, CORS.
- **Web Frontend (`web/`):** React `^18.3.1`, TypeScript `^5.4.5`, Vite `^6.4.6`, React Router DOM `^7.18.7`, Tailwind CSS `^3.4.19`, Axios `^1.7.2`, `socket.io-client` `^4.8.4`.
- **Hạ tầng kiểm thử:** `docker-compose.test.yml` (`postgres:16-alpine`) với role ít quyền `test_app_user`.

### 4. Sự khác nhau giữa TEST MODE và REAL MODE

| Tiêu chí | `TEST MODE` | `REAL MODE` |
| :--- | :--- | :--- |
| **Mục đích** | Kiểm thử, demo nghiệp vụ liên thông 4 actor | Vận hành thực tế & mọi bản `npm run build` Production |
| **Cổng mặc định** | Web Test `3001` ↔ Backend Test `5001` | Web Real `3000` (dev) ↔ Backend Real `5000` |
| **Database** | PostgreSQL `apartment_test` (cô lập hoàn toàn) | Database vận hành độc lập |
| **Lưu trữ phiên** | **Session Vault 4 slot** trong `sessionStorage` | **1 phiên duy nhất** theo role trong `localStorage` |
| **Chuyển actor trên Header** | Chuyển qua lại giữa 4 khe đã đăng nhập bằng JWT thật | Khóa nút các actor khác; tuyệt đối không chuyển role |
| **Fail-Closed Production** | Không bao giờ kích hoạt được ở Production Build | Luôn khóa cứng khi `import.meta.env.PROD === true` |

---

## Phần B — Yêu cầu trước khi chạy

Đối chiếu trực tiếp từ [backend/package.json](backend/package.json), [web/package.json](web/package.json), [docker-compose.test.yml](docker-compose.test.yml) và CI [.github/workflows/ci.yml](.github/workflows/ci.yml):

- **Node.js:** `22.x LTS` hoặc **Node.js `24.x LTS`** (CI đang chạy Node `24`; khuyến nghị dùng v24 LTS để tương thích hoàn toàn Node test runner với tệp `.ts`).
- **npm:** đi kèm Node.js (`>= 10.x` / `11.x`).
- **Docker & Docker Compose v2:** dùng cho container PostgreSQL 16 kiểm thử (`docker-compose.test.yml`).
- **PostgreSQL 16** (tùy chọn nếu cài trực tiếp thay cho Docker; hoặc dùng luôn PostgreSQL client / `docker exec` để kiểm tra DB).
- **Trình duyệt hiện đại:** Google Chrome / Microsoft Edge / Firefox phiên bản mới.

---

## Phần C — Lấy source code

### 1. Clone repository & mở thư mục dự án
```bash
git clone https://github.com/hoangvit05/He-thong-quan-ly-va-van-hanh-chung-cu.git
cd He-thong-quan-ly-va-van-hanh-chung-cu
```

### 2. Cài đặt dependencies & sinh Prisma Client
```bash
# 1. Cài đặt Backend & Prisma Client
cd backend
npm ci
npm run prisma:generate

# 2. Cài đặt Web Frontend
cd ../web
npm ci
cd ..
```

### 3. Kiểm tra cấu trúc thư mục chính
- `backend/` — Mã nguồn Express API, Prisma Schema (`src/database/schema.prisma`), Migrations và `dataset/`.
- `web/` — Mã nguồn Unified Web Portal (`src/pages/`, `src/contexts/`, `src/routes/`, `src/constants/`, `src/utils/`).
- `docker/test-init/` — Script khởi tạo role ít quyền `test_app_user` cho `apartment_test`.
- `docker-compose.test.yml` — Khởi tạo PostgreSQL 16 Test Database trên `127.0.0.1:5432`.
- `docs/` — Tài liệu kiến trúc ([docs/PROJECT_MAP.md](docs/PROJECT_MAP.md)) và đặc tả API Media/Notifications.

---

## Phần D — Cấu hình môi trường

Các tệp mẫu hiện có trong repository:
- Gốc: [.env.example](.env.example)
- Backend: [backend/.env.example](backend/.env.example)
- Web Real: [web/.env.example](web/.env.example)
- Web Test: [web/.env.test.example](web/.env.test.example)

> **Cảnh báo an toàn:** Toàn bộ tệp `.env*` cục bộ (ngoại trừ `*.example`) đều đã nằm trong `.gitignore`. Không commit `.env`, `.env.test` hay đặt thông tin Database Production vào cấu hình Test.

### Phân tách cấu hình giữa Real và Test

| Thành phần | Biến môi trường cốt lõi (giá trị placeholder an toàn) | Lưu ý bảo mật |
| :--- | :--- | :--- |
| **Backend Real** (`backend/.env`) | `PORT=5000`<br/>`NODE_ENV=production` *(hoặc `development` khi dev)*<br/>`DATABASE_URL="postgresql://<REAL_USER>:<REAL_PASSWORD>@<REAL_HOST>:5432/<REAL_DB>?schema=public"`<br/>`JWT_SECRET="<STRONG_REAL_SECRET_MIN_32_CHARS>"`<br/>`CORS_ALLOWED_ORIGINS="https://portal.example.com"` *(hoặc `http://localhost:3000` khi dev)*<br/>`ALLOW_DEV_AUTH_HEADERS="false"`<br/>`ALLOW_DEMO_VIETQR="false"` | Production bắt buộc khai báo `BQL_BANK_ID`, `BQL_ACCOUNT_NO`, `BQL_ACCOUNT_NAME`, `CORS_ALLOWED_ORIGINS`. Không dùng `JWT_SECRET` giống bản Test. |
| **Backend Test** *(nạp cục bộ / `backend/.env.test` không commit)* | `PORT=5001`<br/>**`NODE_ENV=development`** *(bắt buộc để server lắng nghe cổng)*<br/>`DATABASE_URL="postgresql://test_app_user:<YOUR_TEST_APP_PASSWORD>@127.0.0.1:5432/apartment_test?schema=public"`<br/>`JWT_SECRET="<STRONG_TEST_SECRET_MIN_32_CHARS>"`<br/>`CORS_ALLOWED_ORIGINS="http://localhost:3001,http://127.0.0.1:3001"`<br/>`ALLOW_DEV_AUTH_HEADERS="false"`<br/>`ALLOW_DEMO_VIETQR="true"` | Chỉ trỏ về `127.0.0.1:5432/apartment_test` với role ít quyền `test_app_user`. Không bao giờ trỏ vào Real/Production DB. |
| **Web Real** (`web/.env`) | `VITE_PORTAL_MODE=real`<br/>`VITE_API_URL=http://localhost:5000` *(hoặc để trống ở bản Production same-origin)* | Chạy dev cổng `3000` (`npm run dev:real`). |
| **Web Test** (`web/.env.test`) | `VITE_PORTAL_MODE=test`<br/>`VITE_API_URL=http://localhost:5001` | Chạy dev cổng `3001` (`npm run dev:test`). Tuyệt đối không chứa `DATABASE_URL` hay `JWT_SECRET`. |

*(Tùy chọn Media Cloudinary)*: Nếu muốn kiểm thử upload ảnh/video trực tiếp lên Cloudinary, bổ sung `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` phía Backend; **không** đưa `CLOUDINARY_API_SECRET` vào biến `VITE_*` ở Web.

---

## Phần E — Khởi chạy TEST MODE

Thực hiện đúng theo thứ tự dưới đây để mở môi trường demo/kiểm thử hoàn chỉnh:

### Bước 1 — Chuẩn bị environment cho Web Test
Sao chép tệp mẫu thành tệp cục bộ `web/.env.test`:
```bash
# Linux / macOS
cp web/.env.test.example web/.env.test
```
```powershell
# Windows PowerShell
Copy-Item web/.env.test.example web/.env.test
```
Kiểm tra `web/.env.test` có đúng `VITE_PORTAL_MODE=test` và `VITE_API_URL=http://localhost:5001`.

### Bước 2 — Khởi chạy PostgreSQL Test Container (`docker-compose.test.yml`)
Tại thư mục gốc repository, đặt mật khẩu mạnh cho 2 biến bắt buộc của Docker Compose (chỉ tồn tại trong phiên terminal) rồi khởi động container:

**Linux / macOS (Bash):**
```bash
export POSTGRES_PASSWORD="<YOUR_TEST_ADMIN_PASSWORD>"
export POSTGRES_APP_PASSWORD="<YOUR_TEST_APP_PASSWORD>"
docker compose -f docker-compose.test.yml -p apartment-test up -d
```

**Windows (PowerShell):**
```powershell
$env:POSTGRES_PASSWORD = "<YOUR_TEST_ADMIN_PASSWORD>"
$env:POSTGRES_APP_PASSWORD = "<YOUR_TEST_APP_PASSWORD>"
docker compose -f docker-compose.test.yml -p apartment-test up -d
```

### Bước 3 — Kiểm tra `apartment_test` đã sẵn sàng
```bash
docker compose -f docker-compose.test.yml -p apartment-test ps
docker exec -i apartment-test-postgres-test-1 psql -U test_app_user -d apartment_test -c "SELECT current_database(), current_user;"
```
Khi thấy trạng thái `healthy` và trả về `apartment_test | test_app_user` là sẵn sàng.

### Bước 4 — Áp dụng các Prisma Migration hiện có (chỉ dùng cho DB mới/chưa migrate)
Dùng tài khoản quản trị `test_user` (chỉ bước migrate mới dùng `test_user`, không dùng `prisma migrate reset` và không dùng trên DB đã có dữ liệu cần giữ nếu không chắc trạng thái):
```bash
cd backend
DATABASE_URL="postgresql://test_user:<YOUR_TEST_ADMIN_PASSWORD>@127.0.0.1:5432/apartment_test?schema=public" \
  npx prisma migrate status --schema=src/database/schema.prisma

DATABASE_URL="postgresql://test_user:<YOUR_TEST_ADMIN_PASSWORD>@127.0.0.1:5432/apartment_test?schema=public" \
  npx prisma migrate deploy --schema=src/database/schema.prisma
```
*(Nếu chạy PowerShell, gán `$env:DATABASE_URL="postgresql://test_user:<YOUR_TEST_ADMIN_PASSWORD>@127.0.0.1:5432/apartment_test?schema=public"` trước khi gọi lệnh `npx prisma migrate deploy ...`.)*

### Bước 5 — (Tùy chọn) Nạp Dataset ban đầu vào Test Database rỗng
**Dataset là công cụ tùy chọn, KHÔNG phải điều kiện bắt buộc để ứng dụng chạy.**
- Nếu bạn chỉ muốn chạy **database rỗng** hoặc tự tạo tài khoản/căn hộ thủ công: **Bỏ qua bước này** *(lưu ý cần có ít nhất 1 tài khoản `ADMIN` hợp lệ trong DB để đăng nhập tạo nhân sự; có thể tạo bằng quy trình quản trị nội bộ của môi trường Test)*.
- **CHỈ chạy Seed khi đáp ứng đồng thời mọi điều kiện:**
  1. Đã xác nhận `DATABASE_URL` trỏ đúng vào `127.0.0.1:5432/apartment_test`.
  2. Toàn bộ bảng trong `apartment_test` **rỗng hoàn toàn (0 bản ghi)**.
  3. **TUYỆT ĐỐI KHÔNG** chạy lại `seed` trên DB đã có dữ liệu và **KHÔNG** dùng `prisma migrate reset` / `TRUNCATE`.

```bash
# Chỉ chạy khi apartment_test đang RỖNG HOÀN TOÀN (0 bản ghi)
cd backend
NODE_ENV=development \
DATABASE_URL="postgresql://test_app_user:<YOUR_TEST_APP_PASSWORD>@127.0.0.1:5432/apartment_test?schema=public" \
ALLOW_DATASET_SEED=true \
DATASET_DB_ALLOWLIST="127.0.0.1:5432/apartment_test" \
npx ts-node dataset/seed/index.ts
```

### Bước 6 — Cấu hình & Khởi chạy Backend Test (cổng `5001`)
> **Lưu ý bắt buộc về `NODE_ENV`:** Theo mã nguồn [backend/src/main.ts](backend/src/main.ts), server chỉ gọi `server.listen(...)` khi `NODE_ENV !== 'test'`. Vì vậy **Backend Test phục vụ Web bắt buộc dùng `NODE_ENV=development`** kết hợp với `DATABASE_URL` trỏ `apartment_test`!

**Linux / macOS (Bash):**
```bash
cd backend
PORT=5001 \
NODE_ENV=development \
DATABASE_URL="postgresql://test_app_user:<YOUR_TEST_APP_PASSWORD>@127.0.0.1:5432/apartment_test?schema=public" \
JWT_SECRET="<STRONG_TEST_SECRET_MIN_32_CHARS>" \
CORS_ALLOWED_ORIGINS="http://localhost:3001,http://127.0.0.1:3001" \
ALLOW_DEV_AUTH_HEADERS=false \
ALLOW_DEMO_VIETQR=true \
npx ts-node src/main.ts
```

**Windows (PowerShell):**
```powershell
cd backend
$env:PORT = '5001'
$env:NODE_ENV = 'development'
$env:DATABASE_URL = 'postgresql://test_app_user:<YOUR_TEST_APP_PASSWORD>@127.0.0.1:5432/apartment_test?schema=public'
$env:JWT_SECRET = '<STRONG_TEST_SECRET_MIN_32_CHARS>'
$env:CORS_ALLOWED_ORIGINS = 'http://localhost:3001,http://127.0.0.1:3001'
$env:ALLOW_DEV_AUTH_HEADERS = 'false'
$env:ALLOW_DEMO_VIETQR = 'true'
npx ts-node src/main.ts
```
Xác minh Backend Test hoạt động bằng trình duyệt hoặc terminal:
- `http://localhost:5001/health` → HTTP `200`
- `http://localhost:5001/ready` → HTTP `200` (xác nhận kết nối PostgreSQL thành công)

### Bước 7 — Khởi chạy Web Test (cổng `3001`)
Mở một terminal mới:
```bash
cd web
npm run dev:test
```
Terminal hiển thị `VITE ... test ready` tại `http://localhost:3001/`.

### Bước 8 — Kiểm tra trên trình duyệt
1. Mở trình duyệt và truy cập: **`http://localhost:3001`**
2. Trang tự động điều hướng về `/login`.
3. Xác nhận ở góc trên `Header` xuất hiện nhãn **`TEST MODE`** màu vàng hổ phách và thanh **4 nút actor** (`ADMIN`, `BQL`, `TECHNICIAN`, `RESIDENT`) kèm hộp **`Khe đăng nhập (TEST MODE)`**.

---

## Phần F — Cách truy cập từng actor

### 1. Bảng tuyến đường thực tế của 4 Actor (`web/src/routes/AppRoutes.tsx` & `web/src/constants/menu.ts`)

| Actor | Trang chính mặc định | Tất cả giao diện & route cần xem |
| :--- | :--- | :--- |
| **`ADMIN`** | `/admin/accounts` | • `/dashboard` — Dashboard tổng quan hệ thống (chỉ đọc)<br/>• `/admin/accounts` — Danh sách, tạo mới & khóa/mở tài khoản `BQL`, `TECHNICIAN` |
| **`BQL`** | `/dashboard` | • `/dashboard` — Bàn làm việc Ban Quản Lý (KPI & lối tắt)<br/>• `/residents` — Quản lý căn hộ, phê duyệt & gán phòng cư dân<br/>• `/tickets/dispatch` *(alias `/ticket-dispatch`)* — Điều phối sự cố & lọc trùng 24h<br/>• `/billing` — Quản lý hóa đơn, sinh mã VietQR & đối soát thanh toán<br/>• `/feedback` — Tiếp nhận & trả lời góp ý cư dân<br/>• `/announcements` — Soạn & phát thông báo toàn tòa / riêng phòng |
| **`TECHNICIAN`** | `/technician/tasks` | • `/technician/tasks` *(alias `/technician-tasks`)* — Danh sách nhiệm vụ được phân công, nhận việc, kê khai vật tư, hoàn thành |
| **`RESIDENT`** | `/resident/profile` | • `/resident/profile` — Hồ sơ cá nhân, thông tin căn hộ, đổi mật khẩu<br/>• `/resident/tickets` — Báo sự cố mới, theo dõi tiến độ 5 bước, nghiệm thu & đánh giá 1–5 sao<br/>• `/resident/invoices` — Hóa đơn căn hộ, số tiền còn thiếu, mã VietQR & lịch sử thanh toán<br/>• `/resident/feedback` — Gửi góp ý mới & xem trả lời từ BQL<br/>• `/resident/notifications` — Bảng tin tòa nhà & cập nhật realtime Socket.IO |

### 2. Cơ chế đăng nhập & Session Vault trong `TEST MODE`
- **Tài khoản đăng nhập:** Lấy username và mật khẩu kiểm thử do người quản trị môi trường Test cấp (ví dụ nếu DB đã nạp Dataset, quy ước username mẫu gồm `<admin_username>`, `<bql_username>` như `bql_01`, `<technician_username>` như `technician_01`, `<resident_username>` như `cudan_102_1`; liên hệ người quản trị môi trường Test để nhận mật khẩu thử nghiệm hợp lệ). **Tuyệt đối không dùng chung một tài khoản cho nhiều slot.**
- **Đăng nhập từng khe:**
  1. Nhấn nút `ADMIN` trên `Header` → nhập tài khoản `ADMIN` → bấm `Đăng Nhập Slot ADMIN`.
  2. Nhấn nút `BQL` → nhập tài khoản `BQL` → bấm `Đăng Nhập Slot BQL`.
  3. Nhấn nút `TECHNICIAN` → nhập tài khoản `TECHNICIAN` → bấm `Đăng Nhập Slot TECHNICIAN`.
  4. Nhấn nút `RESIDENT` → nhập tài khoản `RESIDENT` *(đã được duyệt `isApproved = true`)* → bấm `Đăng Nhập Slot RESIDENT`.
- **Chuyển đổi & cô lập phiên:**
  - Mỗi slot giữ **JWT thật** riêng trong `sessionStorage` (`unified_test_session_vault_v1`).
  - Nhấn nút actor trên `Header` chỉ chuyển token đang active và làm mới giao diện tương ứng; không gọi API `/logout` và không làm mất phiên 3 khe còn lại (F5 tải lại trang vẫn giữ cả 4 slot trong cùng tab).
  - Bấm `Thoát <ROLE>` chỉ gọi `POST /api/auth/logout` với JWT của slot đó (tăng `tokenVersion` trong DB) và xóa đúng slot đó; 3 slot còn lại vẫn hoạt động bình thường.
  - **Nút actor KHÔNG phải công cụ nâng quyền:** Mọi request API đều kèm JWT thật của khe đang chọn và Backend vẫn thực thi RBAC nghiêm ngặt (ví dụ tài khoản `TECHNICIAN` cố truy cập `/billing` vẫn bị chặn ở `UnauthorizedPage` và Backend trả HTTP `403`).

---

## Phần G — Xem REAL MODE

### 1. Khởi chạy ở chế độ phát triển chuẩn (`REAL MODE` local dev)
- Backend Real: cấu hình `backend/.env` từ [backend/.env.example](backend/.env.example) (`PORT=5000`, `CORS_ALLOWED_ORIGINS="http://localhost:3000,http://127.0.0.1:3000"`) → chạy `cd backend && npm run dev`.
- Web Real: cấu hình `web/.env` từ [web/.env.example](web/.env.example) (`VITE_PORTAL_MODE=real`, `VITE_API_URL=http://localhost:5000`) → chạy `cd web && npm run dev:real` (cổng `3000`).

### 2. Xem bản Production Build (`REAL MODE` Fail-Closed)
```bash
cd web
npm run build
npm run preview
```
Mở `http://localhost:4173` để kiểm tra bản build Production:
- Không có `Session Vault` 4 slot; trang `/login` hiển thị form đăng nhập tiêu chuẩn `Đăng Nhập`.
- Sau khi đăng nhập bằng tài khoản hợp lệ, ứng dụng chỉ giữ 1 phiên duy nhất trong `localStorage` theo đúng `role` nằm trong JWT do Backend cấp.
- Các nút actor khác trên `Header` bị khóa (`disabled` + biểu tượng ổ khóa), không thể chuyển vai trò giả ở Frontend.
- Theo `portalMode.ts` và `vite.config.ts`, bản Production build (`import.meta.env.PROD === true`) luôn ép về `REAL MODE`, ngay cả khi đặt `VITE_PORTAL_MODE=test` hoặc build bằng `--mode test`.

> **Lưu ý an toàn:** Không sử dụng Production Database thật hoặc tài khoản/dữ liệu người dùng thật cho mục đích demo.

---

## Phần H — Kiểm thử và Build

Tất cả các lệnh dưới đây đã được đối chiếu trực tiếp từ [web/package.json](web/package.json) và [backend/package.json](backend/package.json):

### 1. Trong thư mục `web/`
| Lệnh | Mục đích |
| :--- | :--- |
| `npx tsc --noEmit` | Kiểm tra toàn bộ kiểu dữ liệu TypeScript (`strict: true`) |
| `npm test` | Chạy toàn bộ 11 bộ unit & contract tests bằng Node.js test runner (`auth-rbac`, `room-validation`, `technician-tasks`, `announcements-feedback`, `design-system-dashboard`, `duc-modules-verification`, `media-upload`, `api-pagination`, `prompt03-hardening`, `resident-portal`, `portal-stabilization`) |
| `npx vite build --mode test` | Kiểm tra đóng gói ở chế độ `--mode test` (Fail-Closed: ép `VITE_PORTAL_MODE='real'` và rỗng `VITE_API_URL` test trong bundle `dist/`) |
| `npm run build` | Biên dịch `tsc && vite build` tạo bản Production `web/dist/` |

### 2. Trong thư mục `backend/` *(các lệnh an toàn không reset/seed DB)*
| Lệnh | Mục đích |
| :--- | :--- |
| `npx tsc --noEmit` | Kiểm tra kiểu TypeScript Backend |
| `npm test` | Chạy 10 bộ unit test mô phỏng (không ghi vào PostgreSQL) |
| `npm run build` | Biên dịch Backend ra `backend/dist/` |
| `npm run validate:dataset` | Chạy kiểm định Dataset in-memory (`--mode=in-memory`, không ghi DB) |

---

## Phần I — Lỗi thường gặp & Cách xử lý

| Vấn đề | Nguyên nhân phổ biến | Cách khắc phục đúng |
| :--- | :--- | :--- |
| **PostgreSQL chưa chạy** | Container Docker chưa bật hoặc bị tắt sau khi khởi động lại máy | Chạy `docker compose -f docker-compose.test.yml -p apartment-test up -d` (hoặc `docker start apartment-test-postgres-test-1` nếu container đã tồn tại), kiểm tra trạng thái `healthy`. |
| **Port bị chiếm (`3001`, `5001`, `5432`, `3000`, `5000`)** | Có tiến trình cũ hoặc dịch vụ Postgres cục bộ đang giữ cổng | Dừng tiến trình cũ đang giữ cổng `3001`/`5001`, hoặc đổi `POSTGRES_PORT` trong Docker Compose + `DATABASE_URL` tương ứng cho môi trường Test. Không dùng cổng Production cho Test. |
| **Backend không kết nối được Database** | Chạy `NODE_ENV=test` làm server không listen, sai mật khẩu `test_app_user`, hoặc chưa chạy `migrate deploy` | Kiểm tra `NODE_ENV=development`, chạy `GET /ready` trên `5001`, kiểm tra đúng username/password/host/port/`apartment_test` trong `DATABASE_URL` và trạng thái `npx prisma migrate status`. |
| **Lỗi CORS trên trình duyệt** | `CORS_ALLOWED_ORIGINS` ở Backend thiếu `http://localhost:3001` (hoặc `3000`) | Bổ sung đúng origin đang mở Web vào `CORS_ALLOWED_ORIGINS` (tuyệt đối **không** dùng wildcard `*`) rồi khởi động lại Backend. |
| **Login thất bại** | Sai thông tin tài khoản, tài khoản `RESIDENT` chưa được duyệt (`isApproved=false`), hoặc bị khóa (`isActive=false`) | Kiểm tra thông báo lỗi API; nếu là cư dân mới, đăng nhập khe `BQL` vào `/residents` để phê duyệt & gán phòng đúng quy trình RBAC (không tắt kiểm tra RBAC). Nếu vượt giới hạn `429`, chờ hết cửa sổ rate limit. |
| **HTTP `401 Unauthorized`** | Token hết hạn, sai `JWT_SECRET`, hoặc tài khoản vừa logout/đổi mật khẩu (`tokenVersion` tăng) | Đăng nhập lại đúng slot vừa hết hạn; trong `TEST MODE`, các slot khác không bị xóa theo. Đảm bảo Backend Test không đổi `JWT_SECRET` giữa chừng nếu muốn giữ token cũ. |
| **HTTP `403 Forbidden`** | Truy cập route hoặc API vượt vai trò RBAC cho phép (hoặc cư dân khác phòng/chưa duyệt) | Đây là hành vi bảo vệ phân quyền đúng. Chuyển sang đúng actor có quyền trên `Header` (hoặc cấp duyệt hợp lệ) thay vì nới lỏng RBAC. |
| **`TEST MODE` badge không hiển thị** | Chạy nhầm `npm run dev` / `npm run dev:real` / `npm run preview`, hoặc thiếu `web/.env.test` | Đảm bảo có `web/.env.test` (`VITE_PORTAL_MODE=test`) và khởi chạy bằng `npm run dev:test` (cổng `3001`). Bản Production build luôn là `REAL MODE` theo thiết kế Fail-Closed. |
| **Không chuyển được actor** | Đang mở bản `REAL MODE` (các nút actor khác bị khóa theo JWT) hoặc slot đích chưa đăng nhập | Nếu đang ở `TEST MODE` (`localhost:3001`), nút actor chưa đăng nhập sẽ mở `/login` để đăng nhập khe đó. Nếu đang ở `REAL MODE`, việc khóa chuyển vai trò là hành vi bảo mật bắt buộc. |
| **Không có dữ liệu Dataset** | Test Database `apartment_test` mới tạo và chưa nạp Dataset | Bình thường: ứng dụng vẫn chạy trên DB rỗng (hiển thị Empty State). Bạn có thể tạo dữ liệu trực tiếp qua giao diện Web/API, hoặc nạp Dataset **chỉ một lần** khi DB còn rỗng hoàn toàn theo Bước 5 Phần E. |
| **Web không kết nối được API** | Backend Test chưa chạy ở `5001`, hoặc `web/.env.test` thiếu/sai `VITE_API_URL=http://localhost:5001` (hoặc dư hậu tố `/api`) | Kiểm tra `http://localhost:5001/health`, đảm bảo `VITE_API_URL=http://localhost:5001` (không thêm `/api` ở cuối) rồi khởi động lại `npm run dev:test`. |
| **Socket.IO không cập nhật realtime** | Tab trình duyệt `RESIDENT` đang bị ẩn/thu nhỏ (`document.visibilityState === 'hidden'`), token hết hạn, hoặc sai `CORS_ALLOWED_ORIGINS` | Đặt tab `RESIDENT` ở trạng thái đang hiển thị trên `/resident/notifications` để thấy badge `Đang nhận cập nhật trực tiếp`; kiểm tra console WebSocket kết nối tới cổng `5001`. |

---

## Phần J — Checklist demo

- [ ] PostgreSQL Test (`apartment_test`) đang chạy và trạng thái `healthy`.
- [ ] Backend Test đang chạy ở cổng `5001` (`NODE_ENV=development`) và `/health`, `/ready` trả `200`.
- [ ] Web Test đang chạy ở cổng `3001` (`npm run dev:test`) và hiển thị badge `TEST MODE`.
- [ ] Đăng nhập `ADMIN` vào khe `ADMIN` (xem Dashboard & Quản lý tài khoản).
- [ ] Đăng nhập `BQL` vào khe `BQL` (xem Dashboard, Cư dân/Căn hộ, Điều phối sự cố, Hóa đơn).
- [ ] Đăng nhập `TECHNICIAN` vào khe `TECHNICIAN` (xem danh sách nhiệm vụ).
- [ ] Đăng nhập `RESIDENT` đã duyệt vào khe `RESIDENT` (xem Hồ sơ, Hóa đơn, Bảng tin).
- [ ] Kiểm tra chuyển qua lại 4 nút actor trên `Header` (không gọi nhầm `/logout`, giữ phiên sau F5).
- [ ] Kiểm tra luồng ticket liên thông: `RESIDENT` báo hỏng → `BQL` phân công thợ → `TECHNICIAN` nhận việc, kê khai vật tư, hoàn thành → `RESIDENT` nghiệm thu 1–5 sao.
- [ ] Kiểm tra hóa đơn: `BQL` tạo hóa đơn (nếu chưa trùng phòng/tháng) → xem mã VietQR demo & đối soát thanh toán → `RESIDENT` xem số tiền `Còn thiếu` và lịch sử thanh toán.
- [ ] Kiểm tra feedback: `RESIDENT` gửi góp ý → `BQL` trả lời & đánh dấu giải quyết → `RESIDENT` xem phản hồi.
- [ ] Kiểm tra notification: `BQL` phát thông báo mới → tab `RESIDENT` đang mở nhận cập nhật trực tiếp qua Socket.IO.
- [ ] Kiểm tra logout từng slot (`Thoát BQL` hoặc `Thoát <ROLE>`) không làm mất 3 khe phiên còn lại.

---

## Phần K — Lưu ý an toàn

1. **Không chạy Dataset Seed trên DB đã có dữ liệu:** Seed Engine sẽ từ chối và tuyệt đối không xóa bảng hay dùng `prisma migrate reset` để ép chạy lại.
2. **Không sử dụng Production DB để demo hoặc test:** Luôn giữ tách biệt hoàn toàn `apartment_test` (`5432`) ↔ Backend Test (`5001`) ↔ Web Test (`3001`) với môi trường vận hành.
3. **Không commit `.env` hay đưa credentials lên GitHub:** Kiểm tra `.gitignore` và `git status` trước mọi lần commit.
4. **Không nhầm `REAL MODE` với `TEST MODE`:** Mọi bản `npm run build` luôn khóa về `REAL MODE`; không giả lập chuyển role ở Production.
