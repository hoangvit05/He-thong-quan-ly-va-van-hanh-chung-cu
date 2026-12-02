# Hệ thống Quản lý và Vận hành Chung cư

## 1. Tổng quan Dự án

Ứng dụng full-stack hỗ trợ quản lý vận hành tòa nhà chung cư, kết nối **Ban Quản Lý (BQL)**, **Quản trị viên (Admin)**, **Thợ kỹ thuật** và **Cư dân** trên một nền tảng dữ liệu tập trung. Hệ thống giải quyết các nghiệp vụ cốt lõi gồm quản lý căn hộ và cư dân, tiếp nhận và điều phối sự cố kỹ thuật (kèm phát hiện trùng lặp trong 24 giờ), lập và theo dõi hóa đơn phí dịch vụ qua mã VietQR, quản lý phản ánh/góp ý và phát thông báo theo thời gian thực. Toàn bộ hệ thống gồm 3 thành phần chính: **Backend API** (`backend/`), **Web Portal** (`web/`) và **Mobile Resident App** (`mobile/`).

---

## 2. Tính năng Chính theo Vai trò

### Quản trị viên (`ADMIN`)
- **Đã triển khai:**
  - Đăng nhập, xem hồ sơ (`/api/auth/me`) và đổi mật khẩu qua Web Portal (`LoginPage`, `DashboardPage`).
  - Xem danh sách, tạo tài khoản cho `BQL` và `TECHNICIAN` (`AdminAccountsPage` → `/api/admin/users`).
  - Hỗ trợ cấp API quản trị phòng, duyệt cư dân, điều phối sự cố, hóa đơn, phản hồi và thông báo ở tầng Backend (`ADMIN` hoặc `BQL`).

### Ban Quản Lý (`BQL`)
- **Đã triển khai:**
  - Theo dõi bàn làm việc tổng quan (`DashboardPage`).
  - Quản lý căn hộ (xem, tạo, cập nhật tầng/diện tích/trạng thái), xem danh sách cư dân, duyệt tài khoản cư dân mới (`isApproved`) và gán/đổi căn hộ cho cư dân (`ResidentsPage` → `/api/rooms`, `/api/apartments/residents`).
  - Điều phối phiếu sự cố: xem danh sách phiếu, nhận biết cảnh báo phiếu trùng lặp 24 giờ (`isDuplicate`), gán thợ kỹ thuật hoặc cập nhật trạng thái (`TicketDispatchPage` → `/api/tickets`).
  - Lập hóa đơn định kỳ theo tháng (`YYYY-MM`), tạo mã thanh toán VietQR động và cập nhật trạng thái thanh toán hóa đơn (`BillingManagerPage` → `/api/invoices`).
  - Tiếp nhận, trả lời và đánh dấu xử lý hòm thư góp ý (`FeedbackManagementPage` → `/api/feedback`).
  - Soạn và phát thông báo toàn tòa nhà hoặc đích danh từng căn hộ (`AnnouncementsPage` → `/api/notifications`).
- **Cần tích hợp / cấu hình bổ sung khi vận hành thực tế:**
  - Thông tin tài khoản ngân hàng nhận phí (`BQL_BANK_ID`, `BQL_ACCOUNT_NO`) hiện có giá trị fallback mẫu trong `backend/src/common/utils/vietqr.ts` nếu chưa cấu hình biến môi trường.
  - Đối soát thanh toán hóa đơn hiện do BQL thực hiện và cập nhật thủ công qua API; chưa có webhook ngân hàng tự động.

### Thợ kỹ thuật (`TECHNICIAN`)
- **Đã triển khai:**
  - Đăng nhập Web Portal và xem danh sách nhiệm vụ được giao (`TechnicianTasksPage` → `/api/technician/tickets`).
  - Cập nhật tiến độ xử lý (`ASSIGNED` → `IN_PROGRESS` → `COMPLETED`), kê khai vật tư thay thế và đính kèm đường dẫn ảnh nghiệm thu (`completedMediaUrl`).
- **Triển khai một phần:**
  - Trên Web Portal, giao diện `TechnicianTasksPage` hiện nhập và kiểm tra tính hợp lệ của `completedMediaUrl` dạng URL thay vì gọi trực tiếp luồng upload signed Cloudinary (`/api/media/signature` + `/api/media/confirm`), mặc dù Backend đã hỗ trợ purpose `materials` cho `TECHNICIAN`.

### Cư dân (`RESIDENT`)
- **Đã triển khai:**
  - Đăng nhập, khôi phục phiên (`AsyncStorage`) và đổi mật khẩu trên Mobile App (`AuthScreen`); tài khoản `RESIDENT` bị chặn đăng nhập trên Web Portal.
  - Xem thông tin hồ sơ cá nhân và căn hộ (`ProfileScreen`).
  - Gửi phiếu báo hỏng sự cố cho căn hộ hoặc khu vực chung, theo dõi tiến độ xử lý, nghiệm thu và chấm điểm 1–5 sao khi phiếu ở trạng thái `COMPLETED` (`CreateTicketScreen`, `TicketTimelineScreen`, `RatingScreen`).
  - Đính kèm ảnh/video sự cố qua luồng Cloudinary Direct Signed Upload (`mobile/src/api/media.ts`).
  - Tra cứu hóa đơn theo tháng, xem lịch sử thanh toán và hiển thị mã VietQR (`InvoiceScreen`).
  - Gửi góp ý/phản ánh và xem phản hồi của BQL (`FeedbackScreen`).
  - Xem bảng tin và nhận thông báo mới theo thời gian thực qua Socket.IO khi ứng dụng đang mở (`NotificationScreen`).
- **Chưa triển khai / cần nghiệm thu ngoại vi:**
  - Thông báo đẩy khi đóng ứng dụng (background/killed push notifications qua FCM/APNs) chưa được triển khai.
  - Nghiệm thu thực tế trên iOS native, upload Cloudinary với cấu hình production và giao dịch đối soát ngân hàng thật chưa hoàn tất (chi tiết xem [mobile/QA_REPORT_2026-11-27.md](mobile/QA_REPORT_2026-11-27.md)).

---

## 3. Kiến trúc Hệ thống

Hệ thống tuân theo kiến trúc Client–Server tách biệt giữa giao diện quản trị Web, ứng dụng di động Cư dân và máy chủ Backend API tập trung:

```mermaid
flowchart LR
    Web["Web Portal<br/>(React + Vite + Tailwind)"] -->|REST API / JWT| API["Backend API<br/>(Express + TypeScript)"]
    Mobile["Mobile Resident App<br/>(React Native + Expo)"] -->|REST API / JWT| API
    Mobile <-->|Socket.IO / JWT| API
    Mobile -->|Direct Signed Upload| Cloudinary["Cloudinary CDN"]
    API -->|Prisma ORM| DB[("PostgreSQL 16")]
    API -->|Admin API Verify / Signed Access| Cloudinary
    API -->|Dynamic QR URL| VietQR["VietQR (img.vietqr.io)"]
```

- **Backend (`backend/`):** Express HTTP server (mặc định cổng `5000`) gắn bộ router `/api`, xác thực JWT HS256, kiểm soát phân quyền theo vai trò (`ADMIN`, `BQL`, `TECHNICIAN`, `RESIDENT`), tích hợp Socket.IO trên cùng HTTP server để đẩy sự kiện `notification:new` theo room (`building:all`, `staff:all`, `technician:all`, `room:<roomNumber>`, `user:<userId>`).
- **Web Portal (`web/`):** Ứng dụng SPA React + Vite (cổng dev `3000`) dành cho `ADMIN`, `BQL` và `TECHNICIAN`, giao tiếp với Backend qua Axios + JWT interceptor.
- **Mobile App (`mobile/`):** Ứng dụng Expo / React Native dành riêng cho `RESIDENT`, giao tiếp với Backend qua Axios + JWT, nhận thông báo realtime qua `socket.io-client` khi app đang mở và tải tệp media trực tiếp lên Cloudinary theo chữ ký do Backend cấp.
- **Cơ sở dữ liệu:** PostgreSQL giao tiếp qua Prisma Client 5 với transaction ACID cho nghiệp vụ thanh toán và kiểm soát truy cập ở mức bản ghi.

---

## 4. Công nghệ Sử dụng

| Thành phần | Công nghệ chính | Phiên bản (theo `package.json` / cấu hình) |
| :--- | :--- | :--- |
| **Backend API** | Node.js, Express, TypeScript | Node 24 LTS (CI), Express `^4.19.2`, TypeScript `^5.4.5` |
| **ORM & Database** | Prisma, PostgreSQL | `prisma` / `@prisma/client` `^5.14.0`, PostgreSQL `16` (`postgres:16-alpine` trong Docker test) |
| **Realtime & Auth** | Socket.IO, JSON Web Token, Bcryptjs | `socket.io` `^4.7.5`, `jsonwebtoken` `^9.0.2`, `bcryptjs` `^2.4.3` |
| **Media Upload** | Cloudinary SDK | `cloudinary` `^2.11.0` |
| **Web Portal** | React, Vite, React Router, Tailwind CSS, Axios | React `^18.3.1`, Vite `^5.2.11`, React Router `^6.23.1`, Tailwind CSS `^3.4.19`, Axios `^1.7.2` |
| **Mobile App** | Expo, React Native, React Navigation, Socket.IO Client | Expo `~51.0.39`, React Native `0.74.5`, React `18.2.0`, `@react-navigation/native` `^6.1.17`, `socket.io-client` `4.8.1` |
| **CI/CD** | GitHub Actions | Node 24 LTS, Docker Compose (`ci.yml`, `mobile.yml`) |

---

## 5. Tổng quan Cơ sở dữ liệu

Lược đồ cơ sở dữ liệu được định nghĩa duy nhất tại [backend/src/database/schema.prisma](backend/src/database/schema.prisma) trên **PostgreSQL**, gồm **8 models** và **5 enums**:

- **8 Models:**
  - `Room`: Thông tin căn hộ (`roomNumber` duy nhất, `floor`, `area`, `status`).
  - `User`: Tài khoản người dùng (`username`, `email` duy nhất, `password` Bcrypt hash, `role`, `roomId` nullable, `isApproved`).
  - `Ticket`: Phiếu báo hỏng (`category`, `description`, `status`, `roomId` nullable cho khu vực chung, `residentId`, `technicianId`, `materials`, `rating`, `isDuplicate`).
  - `Invoice`: Hóa đơn dịch vụ theo tháng (`@@unique([roomId, month])`, các khoản phí kiểu `Decimal(12, 2)`, `totalAmount`, `paidAmount`, `status`).
  - `Payment`: Lịch sử giao dịch thanh toán gắn với `Invoice` (`amount` kiểu `Decimal(12, 2)`, `paymentMethod`, `transactionCode`).
  - `Feedback`: Góp ý/phản ánh của cư dân và nội dung trả lời từ BQL (`reply`, `isResolved`, `repliedAt`).
  - `Notification`: Thông báo toàn tòa nhà (`targetRoom = null`) hoặc theo `roomNumber` (`targetRoom`).
  - `MediaAsset`: Metadata tệp ảnh/video đã xác minh qua Cloudinary Admin API (`publicId`, `url`, `purpose`, `isConfirmed`, liên kết `User` và `Ticket`).
- **5 Enums:** `Role`, `TicketStatus`, `InvoiceStatus`, `RoomStatus`, `PaymentMethod`.

Xem chi tiết toàn bộ trường, kiểu dữ liệu và ràng buộc trong [backend/dataset/DATA_DICTIONARY.md](backend/dataset/DATA_DICTIONARY.md) và các migration tại `backend/src/database/migrations/`.

---

## 6. Cấu trúc Thư mục

```text
He-thong-quan-ly-va-van-hanh-chung-cu/
├── .github/workflows/
│   ├── ci.yml                     # CI: Git whitespace, Backend tests/PostgreSQL ACL, Web build/test
│   └── mobile.yml                 # CI: Mobile typecheck, tests, Android bundle export
├── backend/
│   ├── dataset/                   # Bộ sinh dữ liệu mẫu đơn định & bộ kiểm định (8 checks)
│   │   ├── config/                # Cấu hình quy mô & seed (dataset.config.ts)
│   │   ├── fixtures/              # Tài liệu phân biệt static fixtures và synthetic dataset
│   │   ├── reference-data/        # Danh mục sự cố & nội dung tiếng Việt (JSON)
│   │   ├── reports/               # Báo cáo kiểm định JSON
│   │   ├── seed/                  # Seed orchestration & generators theo 8 models
│   │   └── validation/            # Runner & suites kiểm định in-memory / database
│   ├── src/
│   │   ├── common/                # Constants, auth/error middleware, types, security/vietqr utils
│   │   ├── database/              # schema.prisma, prisma.ts, migrations/
│   │   ├── modules/               # 8 modules: auth, users, rooms, tickets, invoices, feedback, notifications, media
│   │   ├── test/                  # Integration test setup, ResourceTracker & runner tổng
│   │   ├── app.module.ts          # Root router gắn toàn bộ API /api/*
│   │   └── main.ts                # Entry point Express + Socket.IO (port 5000)
│   ├── package.json
│   └── README.md                  # Hướng dẫn Clean-room & Integration Tests Backend
├── docker/test-init/              # Script khởi tạo least-privilege role cho PostgreSQL test
├── docs/
│   ├── api-media.md               # Hợp đồng API Cloudinary Direct Signed Upload
│   └── api-notifications.md       # Hợp đồng API Notifications & Socket.IO Realtime
├── mobile/
│   ├── src/
│   │   ├── api/                   # apiClient, endpoints, media upload, hooks & socket updates
│   │   ├── auth/                  # AuthContext quản lý phiên đăng nhập
│   │   ├── components/            # UI components dùng chung
│   │   ├── navigation/            # AppNavigator (5 bottom tabs + modal sửa chữa)
│   │   └── screens/               # 8 màn hình cho cư dân
│   ├── test/                      # Bộ test màn hình & luồng cư dân (resident.test.cjs)
│   ├── App.tsx
│   ├── package.json
│   ├── QA_REPORT_2026-11-27.md    # Báo cáo QA Mobile (27–28/11/2026)
│   └── README.md                  # Hướng dẫn cài đặt, chạy & kiểm thử Mobile
├── web/
│   ├── src/
│   │   ├── api/                   # axiosClient (VITE_API_URL) & endpoints
│   │   ├── components/            # Layout & UI components dùng chung
│   │   ├── constants/             # Cấu hình menu theo vai trò (menu.ts)
│   │   ├── pages/                 # 10 trang giao diện (Login, Dashboard, Admin, BQL, Technician, Unauthorized)
│   │   ├── routes/                # AppRoutes & RouteGuard phân quyền RBAC
│   │   └── utils/                 # Quản lý phiên, phân trang & validation
│   ├── test/                      # Bộ test logic & RBAC cho Web
│   ├── package.json
│   └── vite.config.ts
├── .env.example                   # Mẫu biến môi trường cho Backend & Docker test
└── docker-compose.test.yml        # PostgreSQL 16 test container cô lập
```

---

## 7. Yêu cầu Môi trường (Prerequisites)

- **Bắt buộc:**
  - **Node.js** `22.x LTS` hoặc `24.x LTS` (CI đang sử dụng Node `24`; tránh Node `20` do đã EOL theo [backend/README.md](backend/README.md)) và **npm**.
  - **PostgreSQL 16** (cài đặt cục bộ hoặc chạy qua **Docker & Docker Compose**).
  - **Git**.
- **Tùy chọn theo phân hệ:**
  - **Mobile Android:** Android Studio, SDK Platform Tools (`adb`), Android Emulator (đã kiểm thử với Android 14 / API 34) và Expo Go tương thích **Expo SDK 51**.
  - **Mobile iOS:** macOS + Xcode (iOS Simulator).
  - **Upload ảnh/video thật:** Tài khoản **Cloudinary** hợp lệ (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`).

---

## 8. Cấu hình Biến môi trường

Không commit bất kỳ file `.env`, mật khẩu, `JWT_SECRET`, thông tin kết nối DB hay khóa API thật nào lên Git.

| Thành phần | File mẫu | Biến quan trọng | Ghi chú |
| :--- | :--- | :--- | :--- |
| **Backend Runtime** | [backend/.env.example](backend/.env.example) | `PORT`, `DATABASE_URL`, `JWT_SECRET` | Sao chép thành `backend/.env` khi chạy server từ `backend/` (`main.ts` gọi `dotenv.config()` theo thư mục làm việc hiện tại). Mặc định `PORT=5000`. |
| **Backend (Tùy chọn)** | [.env.example](.env.example) | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `BQL_BANK_ID`, `BQL_ACCOUNT_NO` | Đặt trong `backend/.env` (riêng `CLOUDINARY_*` trong `media.config.ts` có fallback đọc `../.env` nếu chạy từ `backend/`). |
| **Test DB Container** | [.env.example](.env.example) | `POSTGRES_PASSWORD`, `POSTGRES_APP_PASSWORD`, `POSTGRES_PORT` | Dùng ở thư mục gốc repo (qua shell env hoặc `.env` tại gốc) khi khởi động `docker-compose.test.yml` (cổng mặc định `5432`). |
| **Integration Test Runner** | [backend/.env.example](backend/.env.example) | `DATABASE_URL` | Truyền `DATABASE_URL` trỏ vào `test_app_user` trên `apartment_test` (`?schema=public`) khi chạy `npm run test:integration` từ `backend/`. |
| **Web Portal** | [web/.env.example](web/.env.example) | `VITE_API_URL` | API Origin (không gồm `/api` ở cuối). Dev mặc định fallback về `http://localhost:5000`; production để trống sẽ dùng same-origin `''`. |
| **Mobile App** | [mobile/.env.example](mobile/.env.example) | `EXPO_PUBLIC_API_URL` | API Origin (không gồm `/api`). Mặc định `http://10.0.2.2:5000` (Android Emulator) hoặc `http://localhost:5000` (iOS Simulator); thiết bị thật dùng IP LAN máy chạy Backend. |

---

## 9. Hướng dẫn Khởi chạy Nhanh (Quick Start)

### A. Backend API (`backend/`)

1. Tạo `backend/.env` từ [backend/.env.example](backend/.env.example) (hoặc [.env.example](.env.example) nếu dùng thêm Cloudinary) và đảm bảo PostgreSQL đang hoạt động.
2. Cài đặt thư viện, sinh Prisma Client, áp dụng migration và khởi chạy dev server:

```bash
cd backend
npm ci
npm run prisma:generate
npx prisma migrate deploy --schema=src/database/schema.prisma
npm run dev
```

Máy chủ mặc định chạy tại `http://localhost:5000` (kiểm tra trạng thái tại `GET /health`).
Với quy trình dựng PostgreSQL test container cô lập, phân quyền `test_app_user` hoặc xử lý migration trên DB sẵn có, xem chi tiết tại [backend/README.md](backend/README.md).

*(Tùy chọn) Nạp dữ liệu mẫu cho môi trường dev/demo trống:* Xem hướng dẫn và các cờ bảo vệ an toàn (`ALLOW_DATASET_SEED=true`, `DATASET_DB_ALLOWLIST`) tại [backend/dataset/README.md](backend/dataset/README.md).

### B. Web Portal (`web/`)

1. Tạo `web/.env` từ [web/.env.example](web/.env.example) nếu cần trỏ tới địa chỉ Backend khác `http://localhost:5000`.
2. Cài đặt thư viện và chạy Vite dev server (cổng `3000`):

```bash
cd web
npm ci
npm run dev
```

Build bản production:

```bash
cd web
npm run build
```

### C. Mobile App (`mobile/`)

1. Tạo `mobile/.env` từ [mobile/.env.example](mobile/.env.example) và cấu hình `EXPO_PUBLIC_API_URL` nếu chạy trên thiết bị thật.
2. Cài đặt thư viện và khởi động Expo Metro:

```bash
cd mobile
npm ci
npm start
```

3. Nhấn `a` trong terminal Expo để mở trên Android Emulator (đã cài Expo Go hỗ trợ SDK 51) hoặc quét QR trên thiết bị dùng Expo Go SDK 51.
Lưu ý về đường dẫn thư mục có dấu tiếng Việt trên Windows, cấu hình Android Emulator và khắc phục lỗi Metro xem tại [mobile/README.md](mobile/README.md).

---

## 10. Kiểm thử và Đảm bảo Chất lượng

| Phạm vi | Lệnh thực thi (tại thư mục tương ứng) | Mô tả kiểm tra |
| :--- | :--- | :--- |
| **Backend Unit Tests** | `cd backend && npm test` | Chạy unit tests cho các modules (`tickets`, `feedback`, `invoices`, `auth`, `users`, `rooms`, `notifications`, `media`), `error-handler` và `resource-tracker`. |
| **Backend Integration Tests** | `cd backend && npm run test:integration` | Chạy integration tests trên PostgreSQL thật (`apartment_test` qua role `test_app_user`, xem [backend/README.md](backend/README.md)). |
| **Backend Typecheck / Build** | `cd backend && npx tsc --noEmit` (hoặc `npm run build`) | Kiểm tra kiểu TypeScript và biên dịch mã nguồn Backend. |
| **Web Tests & Build** | `cd web && npx tsc --noEmit && npm test && npm run build` | Kiểm tra TypeScript, chạy toàn bộ test theo script `test` (8 file kiểm thử trong `web/package.json`) và build bundle Vite. |
| **Mobile Checks** | `cd mobile && npm run typecheck && npm test && npm run export:android` | Kiểm tra TypeScript, chạy `test/*.test.cjs` (với API/native giả lập) và xuất bundle Android. |
| **Dataset Validation** | `cd backend && npm run test:dataset && npm run validate:dataset` | Chạy các bộ test M3–M10 và kiểm định 8 nhóm tiêu chuẩn in-memory (hoặc thêm `--mode=database` kèm `ALLOW_DATASET_VALIDATION=true` và `DATASET_DB_ALLOWLIST`, xem [backend/dataset/README.md](backend/dataset/README.md)). |

- **CI/CD (GitHub Actions):**
  - [.github/workflows/ci.yml](.github/workflows/ci.yml): Tự động kiểm tra `git diff --check`, hygiene & rò rỉ secret mã nguồn/build, Backend `prisma validate`/build/unit tests, đối chiếu `migrations` vs `schema.prisma` (shadow DB), PostgreSQL least-privilege ACL/integration tests, Dataset in-memory tests/validation và Web typecheck/test/build.
  - [.github/workflows/mobile.yml](.github/workflows/mobile.yml): Tự động kiểm tra Mobile typecheck, `npm test`, `npm run export:android` và quét rò rỉ secret trong bundle khi có thay đổi tại `mobile/` (hoặc chạy thủ công qua `workflow_dispatch`).
- **Báo cáo kiểm thử Mobile:** Xem kết quả chạy kiểm thử Android Emulator / Expo Go ghi nhận trong đợt ngày **27–28/11/2026** và các hạng mục còn cần nghiệm thu ngoại vi tại [mobile/QA_REPORT_2026-11-27.md](mobile/QA_REPORT_2026-11-27.md).

---

## 11. Danh mục Tài liệu

| Tài liệu | Nội dung |
| :--- | :--- |
| [backend/README.md](backend/README.md) | Thiết lập sạch Backend, Docker test container, quy trình migration và integration tests |
| [mobile/README.md](mobile/README.md) | Thiết lập Mobile, Android Emulator, Expo Go SDK 51 và xử lý lỗi thường gặp |
| [mobile/QA_REPORT_2026-11-27.md](mobile/QA_REPORT_2026-11-27.md) | Báo cáo kiểm thử Mobile ngày 27–28/11/2026 và các điều kiện nghiệm thu còn lại |
| [backend/dataset/README.md](backend/dataset/README.md) | Cấu trúc, quy tắc an toàn database, lệnh seed và validation cho Dataset |
| [backend/dataset/DATA_DICTIONARY.md](backend/dataset/DATA_DICTIONARY.md) | Từ điển dữ liệu chi tiết cho toàn bộ 8 Prisma models |
| [docs/api-media.md](docs/api-media.md) | Đặc tả API và luồng bảo mật Cloudinary Direct Signed Upload |
| [docs/api-notifications.md](docs/api-notifications.md) | Đặc tả REST API thông báo và Socket.IO Realtime |

---

## 12. Quy trình Phát triển và Đóng góp

- Làm việc trên nhánh phát triển phù hợp; giữ phạm vi thay đổi gọn theo đúng nhiệm vụ.
- Chạy `npx tsc --noEmit` và các bộ test liên quan cho phân hệ bạn chỉnh sửa trước khi tạo commit.
- Kiểm tra `git status --short` và `git diff --check` để bảo đảm không có lỗi khoảng trắng hay thay đổi ngoài ý muốn.
- Tuyệt đối không commit thông tin nhạy cảm (`.env`, mật khẩu, token, credentials, dữ liệu cá nhân thật).
- Mở Pull Request theo quy trình làm việc của repository khi tích hợp thay đổi.
