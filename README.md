# Hệ Thống Quản Lý và Vận Hành Chung Cư (Unified Web Portal)

[![CI Pipeline](https://github.com/hoangvit05/He-thong-quan-ly-va-van-hanh-chung-cu/actions/workflows/ci.yml/badge.svg)](https://github.com/hoangvit05/He-thong-quan-ly-va-van-hanh-chung-cu/actions/workflows/ci.yml)

---

## Mục Lục

1. [Giới thiệu dự án](#1-giới-thiệu-dự-án)
2. [Tổng quan kiến trúc](#2-tổng-quan-kiến-trúc)
3. [Cấu trúc thư mục](#3-cấu-trúc-thư-mục)
4. [Bốn Actor và phạm vi nghiệp vụ](#4-bốn-actor-và-phạm-vi-nghiệp-vụ)
5. [Kiến trúc Unified Web Portal](#5-kiến-trúc-unified-web-portal)
6. [TEST MODE (Môi trường kiểm thử đa phiên)](#6-test-mode-môi-trường-kiểm-thử-đa-phiên)
7. [REAL MODE (Môi trường vận hành chuẩn)](#7-real-mode-môi-trường-vận-hành-chuẩn)
8. [Hướng dẫn Dataset kiểm thử (tùy chọn)](#8-hướng-dẫn-dataset-kiểm-thử-tùy-chọn)
9. [Cài đặt và khởi chạy](#9-cài-đặt-và-khởi-chạy)
10. [Database và API](#10-database-và-api)
11. [Kiểm thử và đảm bảo chất lượng](#11-kiểm-thử-và-đảm-bảo-chất-lượng)
12. [Các hạn chế đã biết](#12-các-hạn-chế-đã-biết)
13. [Bảo mật và triển khai](#13-bảo-mật-và-triển-khai)
14. [Hướng phát triển](#14-hướng-phát-triển)

---

## 1. Giới thiệu dự án

**Hệ Thống Quản Lý và Vận Hành Chung Cư** là ứng dụng full-stack phục vụ quản trị, vận hành tòa nhà, bảo trì kỹ thuật và tiện ích cư dân trên một nền tảng dữ liệu thống nhất.

- **Mục tiêu kiến trúc:** Hợp nhất giao diện làm việc của cả 4 vai trò (**`ADMIN`**, **`BQL`**, **`TECHNICIAN`**, **`RESIDENT`**) vào **một Unified Web Portal duy nhất**, dùng chung `Header`, `Sidebar`, hệ thống định tuyến và lớp xác thực phân quyền chặt chẽ theo JWT và RBAC của Backend.
- **Hướng dẫn demo & khởi chạy chi tiết từng bước:** Xem [demo.md](demo.md).
- **Nghiệp vụ cốt lõi:**
  - Quản lý tài khoản nhân sự nội bộ (`BQL`, `TECHNICIAN`) và trạng thái hoạt động (`isActive`).
  - Quản lý danh mục căn hộ (`VACANT`, `OCCUPIED`, `MAINTENANCE`), phê duyệt tài khoản cư dân (`isApproved`) và gán/đổi căn hộ.
  - Luồng xử lý sự cố kỹ thuật liên thông: Cư dân báo hỏng → BQL lọc trùng 24 giờ & điều phối thợ → Kỹ thuật viên nhận việc, kê khai vật tư, báo hoàn thành → Cư dân nghiệm thu & chấm điểm 1–5 sao.
  - Lập hóa đơn định kỳ hàng tháng theo phòng, sinh thông tin chuyển khoản VietQR động, đối soát thanh toán từng phần/đủ và tra cứu lịch sử giao dịch.
  - Hòm thư góp ý hai chiều giữa Cư dân và Ban Quản Lý.
  - Phát thông báo toàn tòa nhà hoặc đích danh từng căn hộ kèm cập nhật trực tiếp qua Socket.IO khi tab trình duyệt đang mở.

### Công nghệ đang sử dụng

| Thành phần | Công nghệ & Thư viện (theo `package.json`) | Ghi chú |
| :--- | :--- | :--- |
| **Backend Runtime** | Node.js (22.x / 24.x LTS), Express `^4.19.2`, TypeScript `^5.4.5` | CI chạy Node 24 LTS |
| **ORM & Database** | Prisma (`prisma` / `@prisma/client` `^5.14.0`), PostgreSQL 16 | `postgres:16-alpine` trong `docker-compose.test.yml` |
| **Xác thực & Bảo mật** | `jsonwebtoken` `^9.0.2`, `bcryptjs` `^2.4.3`, `helmet` `^9.0.0`, `cors` `^2.8.5` | JWT HS256 kèm `tokenVersion` |
| **Realtime & Media** | `socket.io` `^4.7.5`, `cloudinary` `^2.11.0` | Direct Signed Upload & Webhook-less Socket.IO |
| **Web Frontend** | React `^18.3.1`, Vite `^6.4.6`, React Router DOM `^7.18.7`, Tailwind CSS `^3.4.19`, Axios `^1.7.2`, `socket.io-client` `^4.8.4` | SPA hợp nhất 4 actor |
| **CI/CD** | GitHub Actions ([.github/workflows/ci.yml](.github/workflows/ci.yml)) | Whitespace, Hygiene, Backend + PG ACL, Dataset, Web Build |

---

## 2. Tổng quan kiến trúc

```mermaid
flowchart LR
    Web["Unified Web Portal (web/)<br/>ADMIN | BQL | TECHNICIAN | RESIDENT"] -->|REST API + JWT + Idempotency-Key| API["Backend API (backend/)<br/>Express + TypeScript (RBAC)"]
    Web <-->|Socket.IO + JWT| API
    Web -->|Direct Signed Upload| Cloud["Cloudinary CDN<br/>(tùy chọn theo cấu hình)"]
    API -->|Prisma ORM| PG[("PostgreSQL 16<br/>(9 Models, 5 Enums)")]
    API -->|Admin API Verify / Signed Access| Cloud
    API -->|Dynamic QR URL| VietQR["VietQR (img.vietqr.io)"]
```

- **Backend API (`backend/`):** Express HTTP Server + Socket.IO tích hợp trên cùng một HTTP Server ([backend/src/main.ts](backend/src/main.ts)). Mọi route nghiệp vụ gắn dưới `/api/*` qua [backend/src/app.module.ts](backend/src/app.module.ts), kiểm tra JWT + đồng bộ trạng thái người dùng trực tiếp từ PostgreSQL (`isActive`, `isApproved`, `role`, `roomId`, `tokenVersion`).
- **Web Frontend (`web/`):** Ứng dụng SPA React + Vite duy nhất phục vụ cả 4 actor (**bao gồm đầy đủ phân hệ Cư dân `RESIDENT` đã chuyển lên Web** tại `web/src/pages/resident-portal/`). Trên nhánh `main` hiện tại chỉ tồn tại ứng dụng Web (`web/`) và Backend (`backend/`), không có ứng dụng Mobile.
- **Database (PostgreSQL 16 + Prisma):** Lưu trữ dữ liệu nghiệp vụ thật với 9 models và 10 ràng buộc `CHECK` bảo vệ toàn vẹn ở tầng PostgreSQL.
- **Dataset (`backend/dataset/`):** Bộ công cụ dòng lệnh **tùy chọn** dùng để sinh dữ liệu kiểm thử tổng hợp ban đầu cho Test Database trống; ứng dụng Web và Backend hoạt động bình thường trên dữ liệu rỗng, dữ liệu thủ công hoặc dữ liệu vận hành thực tế mà không phụ thuộc vào Dataset.
- **Dịch vụ ngoại vi:**
  - **VietQR:** Sinh URL mã QR chuyển khoản động tại `backend/src/common/utils/vietqr.ts`. Production bắt buộc cấu hình tài khoản ngân hàng thật (`BQL_BANK_ID`, `BQL_ACCOUNT_NO`); Non-production hỗ trợ cờ opt-in `ALLOW_DEMO_VIETQR=true` để thử nghiệm.
  - **Cloudinary:** Luồng Direct Signed Upload (`/api/media/signature`, `/api/media/confirm`, `/api/media/access/:publicId`), lưu metadata xác thực vào `MediaAsset`. Yêu cầu cấu hình biến môi trường Cloudinary hợp lệ để hoạt động.
  - **Socket.IO:** Đẩy sự kiện `notification:new` theo phòng (`building:all`, `staff:all`, `technician:all`, `room:<roomNumber>`, `user:<userId>`) khi tab trình duyệt đang hiển thị.

---

## 3. Cấu trúc thư mục

```text
He-thong-quan-ly-va-van-hanh-chung-cu/
├── .github/workflows/
│   └── ci.yml                              # Pipeline CI chính (Git, Backend, PG ACL, Dataset, Web)
├── backend/
│   ├── dataset/                            # Bộ sinh & kiểm định dữ liệu kiểm thử (tùy chọn)
│   │   ├── config/dataset.config.ts        # Quy mô mục tiêu, tỷ lệ tham khảo, seed ngẫu nhiên đơn định
│   │   ├── fixtures/README.md              # Phân biệt static fixtures và synthetic dataset
│   │   ├── reference-data/                 # Danh mục sự cố & nội dung mẫu tiếng Việt (JSON)
│   │   ├── reports/validation-report.json  # Báo cáo kiểm định lịch sử
│   │   ├── seed/                           # Điều phối seed & 8 generators + PRNG/Decimal/Password utils
│   │   └── validation/                     # Suites kiểm thử M3–M10 & checks toàn vẹn (8 nhóm)
│   ├── src/
│   │   ├── common/                         # config/cors.ts, constants, auth/error/rate-limit middleware, vietqr/security
│   │   ├── database/                       # schema.prisma (9 models), prisma.ts, 3 migrations/
│   │   ├── modules/                        # auth, users, rooms, tickets, invoices, feedback, notifications, media (tách handlers/ & services/)
│   │   ├── test/                           # Setup integration test, ResourceTracker & runner
│   │   ├── app.module.ts                   # Gắn toàn bộ router /api/*
│   │   └── main.ts                         # HTTP Express + Socket.IO + Security Startup Guards
│   ├── .env.example                        # Mẫu cấu hình Backend & PostgreSQL Test Runner
│   ├── package.json
│   └── README.md                           # Tài liệu kỹ thuật Backend & Integration Tests (chỉ đọc)
├── docker/test-init/
│   └── 01-init-test-app-user.sh            # Khởi tạo PostgreSQL least-privilege role test_app_user
├── docs/
│   ├── PROJECT_MAP.md                      # Bản đồ tra cứu nhanh mã nguồn toàn dự án
│   ├── api-media.md                        # Đặc tả API Cloudinary Direct Signed Upload
│   └── api-notifications.md                # Đặc tả REST API Notifications & Socket.IO
├── web/
│   ├── src/
│   │   ├── api/
│   │   │   ├── axiosClient.ts              # Base URL, gắn JWT theo slot/epoch, Abort, xử lý 401/403/429
│   │   │   └── endpoints.ts                # Danh mục đường dẫn /api/* tập trung
│   │   ├── components/
│   │   │   ├── Layout/                     # AppLayout.tsx, Header.tsx (thanh 4 actor), Sidebar.tsx
│   │   │   └── common/                     # UI Design System (Button, Modal, Card, StatCard, SecureMediaViewer...)
│   │   ├── constants/
│   │   │   ├── menu.ts                     # Định nghĩa menu điều hướng tách biệt cho 4 role
│   │   │   └── ticketCategories.ts         # Danh mục sự cố thống nhất cho RESIDENT, BQL & TECHNICIAN
│   │   ├── contexts/AuthContext.tsx        # Quản lý trạng thái xác thực, chuyển actor, logout từng khe
│   │   ├── pages/
│   │   │   ├── AdminAccountsPage.tsx       # Quản trị, sửa, đặt lại MK & khóa/mở tài khoản (ADMIN) + admin-accounts/
│   │   │   ├── AccountSecurityPage.tsx     # Hồ sơ, cập nhật liên hệ & đổi mật khẩu nhân sự (ADMIN/BQL/TECH)
│   │   │   ├── DashboardPage.tsx           # Dashboard IT Admin (/summary) hoặc KPI vận hành BQL + dashboard/
│   │   │   ├── ResidentsPage.tsx           # Quản lý căn hộ, tạo/duyệt/thu hồi & gán/gỡ phòng cư dân (BQL) + residents/
│   │   │   ├── TicketDispatchPage.tsx      # Điều phối sự cố & cảnh báo trùng 24h (BQL) + ticket-dispatch/
│   │   │   ├── BillingManagerPage.tsx      # Hóa đơn, VietQR & đối soát thu tiền (BQL) + billing/
│   │   │   ├── FeedbackManagementPage.tsx  # Tiếp nhận & trả lời góp ý (BQL) + feedback/
│   │   │   ├── AnnouncementsPage.tsx       # Soạn & phát thông báo tòa nhà (BQL) + announcements/
│   │   │   ├── TechnicianTasksPage.tsx     # Xử lý nhiệm vụ & vật tư (TECHNICIAN) + technician-tasks/
│   │   │   ├── TechnicianNotificationsPage.tsx # Bảng tin thông báo nội bộ cho Kỹ thuật viên (TECHNICIAN)
│   │   │   ├── LoginPage.tsx               # Đăng nhập hợp nhất & tự đăng ký tài khoản Cư dân chờ duyệt + login/
│   │   │   ├── UnauthorizedPage.tsx        # Giao diện từ chối truy cập HTTP 403
│   │   │   └── resident-portal/            # 5 màn hình Cư dân (Profile, Tickets + tabs, Invoices, Feedback, Notifications)
│   │   ├── routes/                         # AppRoutes.tsx & RouteGuard.tsx (RequireAuth, RequireRole, RootRedirect)
│   │   ├── styles/                         # CSS cô lập theo root class cho Technician, Announcements, Feedback Management
│   │   ├── utils/
│   │   │   ├── auth.ts                     # Session Vault 4 slot, token storage, epoch, evaluateRouteAccess (+ utils/auth/)
│   │   │   ├── portalMode.ts               # Phân giải TEST MODE / REAL MODE theo nguyên tắc Fail-Closed
│   │   │   ├── residentPortal.ts           # Helpers cho 5 trang Cư dân (tiền tệ decimal, trạng thái phòng)
│   │   │   ├── mediaUpload.ts & media/     # Direct Signed Upload & Signed Media Access
│   │   │   └── useResidentNotificationSocket.ts # Hook Socket.IO đồng bộ active session & tab visibility
│   │   ├── App.tsx                         # Root BrowserRouter + AuthProvider + AppRoutes
│   │   └── main.tsx
│   ├── public/                             # favicon.ico & favicon.svg
│   ├── test/                               # 11 file unit & contract test chạy bằng Node test runner
│   ├── .env.example                        # Mẫu biến môi trường Web chuẩn (REAL MODE)
│   ├── .env.test.example                   # Mẫu biến môi trường Web TEST MODE (cổng 3001 / API 5001)
│   ├── index.html                          # Khai báo favicon và root mount
│   ├── package.json
│   └── vite.config.ts                      # Tách cổng dev (3001 test / 3000 real) & ép Fail-Closed khi build
├── .env.example                            # Mẫu biến môi trường gốc cho Docker Test & Backend
├── demo.md                                 # Hướng dẫn cài đặt, khởi chạy TEST/REAL MODE & kịch bản demo
└── docker-compose.test.yml                 # Container PostgreSQL 16 kiểm thử cô lập
```

---

## 4. Bốn Actor và phạm vi nghiệp vụ

Hệ thống phân quyền thực tế trên cả Frontend (`RouteGuard.tsx`, `menu.ts`) và Backend (`requireAuth`, `requireRoles`) cho 4 actor:

### 1. Quản trị viên hệ thống (`ADMIN` — Mô hình IT Admin)
- **Trang chủ mặc định:** `/admin/accounts`
- **Các chức năng đã xác minh trên Web:**
  - **Dashboard hệ thống (`/dashboard`):** Chỉ gọi `GET /api/admin/users/summary` để hiển thị thống kê tài khoản (`ADMIN`, `BQL`, `TECHNICIAN`, `RESIDENT` chờ duyệt, trạng thái `isActive` và 5 tài khoản mới nhất); không gọi API tài chính/hóa đơn hay vận hành tòa nhà.
  - **Quản lý tài khoản (`/admin/accounts`):** Xem danh sách tài khoản phân trang, tạo tài khoản `BQL` và `TECHNICIAN`, chỉnh sửa thông tin (`PUT /api/admin/users/:id`), đặt lại mật khẩu kèm thu hồi phiên cũ (`POST /api/admin/users/:id/reset-password`, chặn tự reset chính mình), kích hoạt hoặc vô hiệu hóa tài khoản (`PATCH /api/admin/users/:id/status`). Tài khoản bị vô hiệu hóa bị Backend từ chối đăng nhập (`403`) và thu hồi JWT hiện hành (`tokenVersion`).
  - **Tài khoản & Bảo mật (`/account`):** Tự cập nhật số điện thoại/email (`PUT /api/auth/me`) và đổi mật khẩu cá nhân (`POST /api/auth/change-password`).
- **Phân tách quyền (IT Admin):** `ADMIN` không truy cập các route nghiệp vụ vận hành/tài chính của `BQL` (`/residents`, `/tickets/dispatch`, `/billing`, `/feedback`, `/announcements`) trên Web UI và bị Backend chặn `403` ở các endpoint hóa đơn (`GET/POST /api/invoices`, `/my-invoice`, `/:id/vietqr`, `PUT /:id/status`), xử lý góp ý (`POST/PUT /api/feedback/:id/reply`, `PATCH /api/feedback/:id/status`), và đánh giá sự cố (`POST /api/tickets/:id/rate`).

### 2. Ban Quản Lý (`BQL`)
- **Trang chủ mặc định:** `/dashboard`
- **Các chức năng đã xác minh trên Web:**
  - **Dashboard (`/dashboard`):** Xem KPI vận hành tổng hợp toàn tòa nhà từ API thực tế và chuyển nhanh tới các phân hệ nghiệp vụ.
  - **Quản lý Căn hộ & Cư dân (`/residents`):** Xem/tìm kiếm/lọc/phân trang danh mục căn hộ, tạo căn hộ mới, cập nhật thông tin phòng (`floor`, `area`, `status`); tạo mới cư dân trực tiếp (`POST /api/apartments/residents`), lọc cư dân theo trạng thái duyệt, phê duyệt (`PUT /:id/approve`), thu hồi phê duyệt (`PUT /:id/revoke`), gán/đổi căn hộ và gỡ phòng move-out (`PUT /:id/room` với `roomId: null`).
  - **Điều phối sự cố (`/tickets/dispatch`):** Xem KPI 7 chỉ số sự cố (kể cả `Trùng lặp 24h`), tìm kiếm & lọc theo trạng thái/danh mục/căn hộ/cờ trùng lặp, xem chi tiết phiếu + ảnh hiện trạng, phân công hoặc đổi Kỹ thuật viên (`PUT /api/tickets/:id/assign`).
  - **Quản lý hóa đơn & đối soát (`/billing`):** Xem thống kê hóa đơn, lọc theo tháng/căn hộ/trạng thái, lập hóa đơn định kỳ mới (`POST /api/invoices` kèm chống trùng theo `(roomId, month)`), xem mã chuyển khoản VietQR động, đối soát thu tiền từng phần hoặc toàn phần (`PUT /api/invoices/:id/status` với `Idempotency-Key`), xem lịch sử các đợt thanh toán (`Payment`).
  - **Quản lý phản ánh (`/feedback`):** Xem danh sách hòm thư góp ý, lọc trạng thái đã giải quyết/chờ xử lý, soạn câu trả lời cho cư dân và cập nhật trạng thái xử lý (`POST /api/feedback/:id/reply`, `PATCH /api/feedback/:id/status`).
  - **Thông báo tòa nhà (`/announcements`):** Lọc thông báo theo phạm vi toàn tòa / riêng căn hộ, soạn và phát thông báo toàn tòa hoặc chọn đích danh 1 căn hộ (`POST /api/notifications`), kích hoạt broadcast Socket.IO.
  - **Tài khoản & Bảo mật (`/account`):** Tự cập nhật số điện thoại/email và đổi mật khẩu cá nhân.

### 3. Kỹ thuật viên (`TECHNICIAN`)
- **Trang chủ mặc định:** `/technician/tasks`
- **Các chức năng đã xác minh trên Web:**
  - **Danh sách nhiệm vụ (`/technician/tasks`):** Xem KPI cá nhân và danh sách phiếu được phân công cho chính kỹ thuật viên (`GET /api/technician/tickets`), tìm kiếm theo phòng/tiêu đề/mô tả và lọc theo trạng thái/danh mục.
  - **Nhận & xử lý nhiệm vụ:** Xác nhận bắt đầu sửa (`ASSIGNED` → `IN_PROGRESS`), cập nhật kê khai vật tư thay thế (`POST /api/technician/tickets/:id/materials`), báo hoàn thành công việc (`IN_PROGRESS` → `COMPLETED`) kèm tùy chọn tải ảnh/video nghiệm thu trực tiếp qua Cloudinary Direct Signed Upload (khi môi trường có cấu hình Cloudinary).
  - **Thông báo chung (`/technician/notifications`):** Xem các thông báo toàn tòa từ Ban Quản Lý.
  - **Tài khoản & Bảo mật (`/account`):** Tự cập nhật số điện thoại/email và đổi mật khẩu cá nhân.
- **Bảo vệ phân quyền:** Không thể truy cập vào danh sách toàn bộ sự cố, hóa đơn, tài khoản hay góp ý của cư dân (Frontend trả `UnauthorizedPage`, Backend trả HTTP `403`).

### 4. Cư dân (`RESIDENT`)
- **Trang chủ mặc định:** `/resident/profile`
- **Các chức năng đã xác minh trên Web (`web/src/pages/resident-portal/` & `LoginPage.tsx`):**
  - **Tự đăng ký tài khoản (`/login`):** Biểu mẫu đăng ký cư dân mới (`POST /api/auth/register`) luôn gán `role = RESIDENT`, `isApproved = false` (chờ BQL duyệt), hỗ trợ gắn số phòng tùy chọn (chặn phòng `MAINTENANCE`).
  - **Hồ sơ & Căn hộ của tôi (`/resident/profile`):** Xem thông tin tài khoản, trạng thái phê duyệt, thông tin căn hộ đang ở (`roomNumber`, `floor`, `area`, nhãn trạng thái tiếng Việt), tự cập nhật liên hệ (`PUT /api/auth/me`) và thực hiện đổi mật khẩu (thu hồi toàn bộ JWT cũ qua `tokenVersion`).
  - **Báo hỏng & theo dõi sự cố (`/resident/tickets`):**
    - Tab *Báo sự cố mới*: Chọn nhanh theo danh mục sự cố thống nhất (13 nhóm đồng bộ từ [ticket-categories.json](backend/dataset/reference-data/ticket-categories.json) + `Khác`, hoặc nhập tự do tối đa 50 ký tự), gửi phiếu sự cố cho căn hộ hoặc khu vực chung (kèm `Idempotency-Key`, tùy chọn ảnh/video khi có cấu hình Cloudinary).
    - Tab *Theo dõi tiến độ*: Tự làm mới 15 giây hoặc bấm cập nhật thủ công để xem tiến trình 5 bước, thợ phụ trách, vật tư đã kê khai, và nút **Hủy phiếu** khi phiếu đang ở trạng thái `PENDING` (`PUT /api/tickets/:id/status` `{ status: 'CLOSED' }`).
    - Tab *Nghiệm thu & đánh giá*: Chấm 1–5 sao, nhập nhận xét và xác nhận đóng phiếu (`COMPLETED` → `CLOSED`), hoặc bấm **Yêu cầu sửa lại** khi chưa đạt (`COMPLETED` → `IN_PROGRESS`).
  - **Hóa đơn & thanh toán (`/resident/invoices`):** Tra cứu danh sách hóa đơn theo tháng (`YYYY-MM` hoặc `MM/YYYY`), xem số tiền `Còn thiếu` tính chính xác theo chuỗi thập phân, chi tiết các khoản phí, mã VietQR + thông tin chuyển khoản thủ công và lịch sử các đợt thanh toán đã đối soát.
  - **Góp ý của tôi (`/resident/feedback`):** Gửi góp ý mới cho BQL và theo dõi trạng thái xử lý + nội dung giải đáp từ BQL.
  - **Bảng tin tòa nhà (`/resident/notifications`):** Đọc thông báo toàn tòa và thông báo riêng căn hộ của mình; tự động làm mới danh sách theo thời gian thực qua Socket.IO khi tab đang mở và hiển thị.

---

## 5. Kiến trúc Unified Web Portal & Separation of Concerns

### Kiến trúc mô-đun (Modularization & Separation of Concerns)

- **Backend (`backend/src/modules/`)**: Các controller/route lớn (`auth`, `users`, `tickets`, `invoices`, `feedback`) được tách thành thin router/controller điều phối middleware & validation và tầng `handlers/` chuyên trách nghiệp vụ đọc/ghi; riêng `media` tách `media.service.ts` (barrel) thành tầng `services/` (`media-intent.service.ts`, `media-permission.service.ts`, `media-upload.service.ts`).
- **Web Frontend (`web/src/`)**: Lớp xác thực & phân quyền tách `utils/auth.ts` cùng `utils/auth/` (`types.ts`, `rbac.ts`, `axiosHelpers.ts`); các trang có nhiều khối UI/nghiệp vụ (`ResidentsPage`, `BillingManagerPage`, `TicketDispatchPage`, `TechnicianTasksPage`, `DashboardPage`, `AdminAccountsPage`, `LoginPage`) tách sub-components hiển thị và form/modal vào thư mục con tương ứng, giữ nguyên state container ở trang chính.

Ứng dụng Web (`web/`) sử dụng kiến trúc Single-Page Application hợp nhất trong [web/src/App.tsx](web/src/App.tsx):

```text
BrowserRouter
 └── AuthProvider (contexts/AuthContext.tsx + utils/portalMode.ts + utils/auth.ts)
      └── AppRoutes (routes/AppRoutes.tsx)
           ├── /login (LoginPage)
           ├── /unauthorized (UnauthorizedPage)
           └── RequireAuth (RouteGuard.tsx)
                └── AppLayout (components/Layout/AppLayout.tsx)
                     ├── Sidebar (thay đổi menu động theo activeRole trong menu.ts)
                     ├── Header (dùng chung, chứa thanh 4 nút ADMIN / BQL / TECHNICIAN / RESIDENT)
                     └── <main> -> <Outlet key="${userId}:${role}:${epoch}" /> (remount sạch khi đổi actor)
```

### Bảng ánh xạ Routes & Phân quyền (`AppRoutes.tsx` & `menu.ts`)

| Route | Trang thành phần | Role được phép | Mô tả |
| :--- | :--- | :--- | :--- |
| `/login` | `LoginPage` | Công khai | Đăng nhập chuẩn (`REAL MODE`) hoặc đăng nhập theo từng slot (`TEST MODE`) |
| `/unauthorized` | `UnauthorizedPage` | Công khai / Đã login | Hiển thị lỗi HTTP `403`, nút quay lại trang làm việc của role hiện tại hoặc thoát slot |
| `/` | `RootRedirect` | Đã xác thực | Chuyển hướng về trang mặc định theo role (`/admin/accounts`, `/dashboard`, `/technician/tasks`, `/resident/profile`) |
| `/dashboard` | `DashboardPage` | `ADMIN`, `BQL` | Dashboard IT Admin (`ADMIN`) hoặc tổng quan KPI vận hành (`BQL`) |
| `/admin/accounts` | `AdminAccountsPage` | `ADMIN` | Quản trị, sửa, đặt lại mật khẩu & khóa/mở tài khoản |
| `/residents` | `ResidentsPage` | `BQL` | Quản lý căn hộ, tạo/duyệt/thu hồi & gán/gỡ phòng cư dân |
| `/tickets/dispatch` *(alias `/ticket-dispatch`)* | `TicketDispatchPage` | `BQL` | Điều phối sự cố & cảnh báo trùng 24 giờ |
| `/billing` | `BillingManagerPage` | `BQL` | Lập hóa đơn, xem VietQR, đối soát thanh toán |
| `/feedback` | `FeedbackManagementPage` | `BQL` | Trả lời & đóng hòm thư góp ý |
| `/announcements` | `AnnouncementsPage` | `BQL` | Tạo & phát thông báo tòa nhà |
| `/technician/tasks` *(alias `/technician-tasks`)* | `TechnicianTasksPage` | `TECHNICIAN` | Nhận việc, kê khai vật tư, báo hoàn thành |
| `/technician/notifications` | `TechnicianNotificationsPage` | `TECHNICIAN` | Bảng tin thông báo toàn tòa cho Kỹ thuật viên |
| `/account` | `AccountSecurityPage` | `ADMIN`, `BQL`, `TECHNICIAN` | Cập nhật liên hệ & đổi mật khẩu tài khoản nhân sự |
| `/resident/profile` | `ResidentProfilePage` | `RESIDENT` | Hồ sơ cá nhân, cập nhật liên hệ, thông tin phòng, đổi mật khẩu |
| `/resident/tickets` | `ResidentTicketsPage` | `RESIDENT` | Tạo phiếu, theo dõi/hủy phiếu, nghiệm thu 1–5 sao hoặc yêu cầu sửa lại |
| `/resident/invoices` | `ResidentInvoicesPage` | `RESIDENT` | Xem hóa đơn, VietQR và lịch sử thanh toán |
| `/resident/feedback` | `ResidentFeedbackPage` | `RESIDENT` | Gửi góp ý & theo dõi phản hồi của BQL |
| `/resident/notifications` | `ResidentNotificationsPage` | `RESIDENT` | Bảng tin tòa nhà & kết nối Socket.IO realtime |

### Cơ chế đồng bộ phiên & cô lập Request (`AuthContext` & `axiosClient`)

- **`AuthContext.tsx`:** Nguồn sự thật duy nhất trên UI cho `activeActor`, `activeUser`, `activeToken`, `activeRole`, `actorSlots`, `sessionEpoch`, đồng bộ tương thích với các hàm tiện ích (`getStoredUser`, `getStoredToken`, `setAuthSession`, `clearAuthSession`) cho tất cả trang nghiệp vụ hiện có.
- **Tăng `sessionEpoch` & `AbortController`:** Khi chuyển actor hoặc logout trong `TEST MODE`, `sessionEpoch` tăng lên, hủy các request Axios đang treo của phiên cũ và remount `<Outlet key=...>` trong `AppLayout` để không rò rỉ dữ liệu hay polling timer giữa 2 actor.
- **Xử lý HTTP status nhất quán trong `axiosClient.ts`:**
  - `401 Unauthorized`: Xóa đúng khe phiên hết hạn và thông báo đăng nhập lại (tránh redirect lặp khi đang ở `/login`).
  - `403 Forbidden`: Phân biệt lỗi thiếu quyền RBAC thông thường (giữ nguyên phiên) với mã lỗi tài khoản bị vô hiệu hóa hoặc chưa phê duyệt (thu hồi khe phiên tương ứng).

---

## 6. TEST MODE (Môi trường kiểm thử đa phiên)

`TEST MODE` được thiết kế để kiểm thử nghiệp vụ liên thông cả 4 actor trên **dữ liệu và JWT thật từ Backend Test** kết nối tới **PostgreSQL Test Database (`apartment_test`)**.

- **Cổng và dịch vụ tách biệt:**
  - Web Test: `http://localhost:3001` (`npm run dev:test`, dùng `VITE_PORTAL_MODE=test` và `VITE_API_URL=http://localhost:5001`).
  - Backend Test: `http://localhost:5001` (chạy từ source Backend chuẩn với `PORT=5001`, **`NODE_ENV=development`**, `JWT_SECRET` riêng, `CORS_ALLOWED_ORIGINS="http://localhost:3001,http://127.0.0.1:3001"`).
  - Database Test: PostgreSQL 16 `apartment_test` qua Docker container cô lập (`docker-compose.test.yml`), kết nối bằng tài khoản ít quyền `test_app_user`.
- **Session Vault 4 khe (`unified_test_session_vault_v1`):**
  - Lưu trữ trong **`sessionStorage`** (cô lập theo từng tab và theo origin `localhost:3001`, không dùng chung với origin `localhost:3000` của Real Development).
  - Quản lý 4 slot độc lập: `ADMIN`, `BQL`, `TECHNICIAN`, `RESIDENT`.
  - **Bắt buộc xác thực thật:** `TEST MODE` **không phải chế độ bỏ qua đăng nhập**. Mỗi slot phải đăng nhập bằng tài khoản hợp lệ qua `POST /api/auth/login`, nhận JWT thật do Backend Test ký, và Frontend kiểm tra vai trò trả về khớp đúng với slot đang chọn.
  - **Chuyển đổi nhanh giữa 4 actor:** Nhấn vào nút trên thanh điều hướng ở `Header`: nếu slot đã có phiên hợp lệ, giao diện chuyển ngay sang Sidebar/nội dung và token của actor đó mà không gọi API `/logout` của slot cũ; nếu slot chưa đăng nhập, hệ thống điều hướng về `/login` để nhập thông tin slot đó.
  - **Reload & Logout độc lập:** Tải lại trang (F5) giữ nguyên cả 4 slot trong `sessionStorage`. Bấm `Thoát <ROLE>` chỉ gọi `POST /api/auth/logout` với JWT của đúng tài khoản trong slot đó (tăng `tokenVersion` trong DB) và xóa đúng slot đó, 3 slot còn lại vẫn hoạt động bình thường. *(Lưu ý: Không dùng chung 1 tài khoản cho nhiều slot; khi một tài khoản logout hoặc đổi mật khẩu, toàn bộ JWT của tài khoản đó đều bị thu hồi ở Backend.)*

---

## 7. REAL MODE (Môi trường vận hành chuẩn)

`REAL MODE` là chế độ mặc định và **bắt buộc cho mọi bản build Production**.

- **Nguyên tắc Fail-Closed (`portalMode.ts` & `vite.config.ts`):**
  - Nếu `import.meta.env.PROD === true`, chế độ luôn bị khóa cứng về **`'real'`**, không có ngoại lệ — ngay cả khi đặt `VITE_PORTAL_MODE=test` hoặc chạy `vite build --mode test`. Ở bước bundler (`vite.config.ts`), `npm run build` cũng ép `import.meta.env.VITE_PORTAL_MODE='real'`.
  - Chỉ bật `'test'` khi **đồng thời** thỏa mãn: `DEV === true`, `PROD === false`, `MODE === 'test'`, `VITE_PORTAL_MODE === 'test'`.
- **Hành vi bảo mật trên UI trong `REAL MODE`:**
  - Chỉ duy trì **1 phiên đăng nhập duy nhất** theo role của người dùng trong `localStorage` (`token`, `user`).
  - Không khởi tạo `Session Vault` 4 slot; không hiển thị giao diện chọn khe trên `LoginPage` (`npm run build` / `vite preview` đã xác minh).
  - Sau khi đăng nhập, trên thanh điều hướng `Header`, các nút actor không thuộc vai trò thực tế của người dùng bị khóa (`disabled`) kèm biểu tượng ổ khóa và không thể tự chuyển role.
  - Tuyệt đối không có nút gạt nào trên Frontend để thay đổi `DATABASE_URL` hay chuyển trỏ sang Backend Production/Test.
- **Cấu hình vận hành chuẩn:**
  - Backend vận hành cấu hình `NODE_ENV=production`, `DATABASE_URL` trỏ Database vận hành độc lập, `JWT_SECRET` ngẫu nhiên độ dài >= 32 ký tự khác hoàn toàn `JWT_SECRET` Test, `CORS_ALLOWED_ORIGINS` liệt kê rõ domain Web vận hành, `ALLOW_DEV_AUTH_HEADERS="false"`, `ALLOW_DEMO_VIETQR="false"`, và khai báo đầy đủ tài khoản ngân hàng VietQR thật (`BQL_BANK_ID`, `BQL_ACCOUNT_NO`, `BQL_ACCOUNT_NAME`).
  - Web Production cấu hình `VITE_API_URL` (hoặc để trống nếu chạy same-origin qua Reverse Proxy).
- **Trạng thái kiểm chứng hiện tại:** Chế độ `REAL MODE` mới được kiểm chứng ở mức static build (`npm run build`), unit/contract tests (`auth-rbac.test.js`), và `vite preview` trang `/login`. **Chưa thực hiện kiểm thử trực tiếp trên Backend/Database Production vận hành thực tế (`NOT VERIFIED`).**

---

## 8. Hướng dẫn Dataset kiểm thử (tùy chọn)

Thư mục `backend/dataset/` chứa công cụ sinh dữ liệu mẫu tổng hợp phục vụ khởi tạo nhanh môi trường kiểm thử/demo.

> **Yêu cầu kiến trúc quan trọng:** Dataset **KHÔNG phải** nguồn dữ liệu bắt buộc để ứng dụng hoạt động. Website và Backend hoạt động bình thường trên:
> 1. Database mới rỗng hoàn toàn chưa có dữ liệu nghiệp vụ (hiển thị Empty State hợp lý).
> 2. Database đã được nạp Dataset.
> 3. Dữ liệu tạo thủ công qua Web hoặc nhập từ nguồn thực tế.
> 4. Dữ liệu cũ kết hợp dữ liệu mới phát sinh thêm từ các thao tác CRUD.

- **Các thành phần sinh dữ liệu (`backend/dataset/seed/`):**
  - 7 generator chính sinh dữ liệu có quan hệ khóa ngoại nhất quán theo thứ tự `Room` → `User` → `Invoice` → `Payment` → `Ticket` → `Feedback` → `Notification` (sử dụng PRNG Mulberry32 với `RANDOM_SEED = 20261111`), kèm `media-asset.generator.ts` tuân thủ **Zero-Asset Policy** (`MediaAsset = 0`, tuyệt đối không tạo URL Cloudinary giả).
- **Quy mô cấu hình (`backend/dataset/config/dataset.config.ts` → `DATASET_CONFIG.TARGET_COUNTS`):**
  - `ROOMS`: `100`
  - `USERS`: `1` `ADMIN`, `2` `BQL`, `5` `TECHNICIAN`, `100–150` `RESIDENT`
  - `TICKETS`: `150–200` (có mô phỏng ~6% cờ trùng lặp 24 giờ `isDuplicate` và ~15% sự cố khu vực chung `roomId = null`)
  - `INVOICES`: `400–600`, `PAYMENTS`: `300–500`
  - `FEEDBACKS`: `30–50`, `NOTIFICATIONS`: `20–30`, `MEDIA_ASSETS`: `0`
- **Quy ước tài khoản kiểm thử do Dataset sinh:**
  - `ad111` (`ADMIN`), `bql111`, `bql_02` (`BQL`), `tech111`, `technician_02`–`technician_05` (`TECHNICIAN`), và `res111` cùng `cudan_<roomNumber>_<unitIndex>` (`RESIDENT`, trong đó `res111` luôn đã duyệt và toàn bộ cư dân có ~95% đã duyệt / ~5% chưa duyệt `isApproved = false`).
  - Mật khẩu mặc định của tài khoản synthetic được định nghĩa trong `backend/dataset/seed/utils/password.ts` (chỉ dùng cho môi trường dev/test; **không công khai giá trị mật khẩu trong tài liệu và không dùng cho tài khoản thật**).
- **Cơ chế bảo vệ của Seed Engine (`backend/dataset/seed/index.ts`):**
  - Từ chối ngay nếu `NODE_ENV === 'production'`.
  - Bắt buộc `ALLOW_DATASET_SEED=true` và biến `DATASET_DB_ALLOWLIST` phải khớp chính xác `host:port/database` từ `DATABASE_URL`.
  - Chặn mọi target có dấu hiệu Production (`prod`, `production`, `live`, `main`, `master`, `release`).
  - **Atomic Empty Check (`Serializable` transaction):** Chỉ thực thi khi toàn bộ bảng nghiệp vụ trong DB đích đều **rỗng hoàn toàn (0 bản ghi)**; tuyệt đối từ chối chạy đè/chạy lại (`non-idempotent`) trên Database đã có dữ liệu và không dùng `TRUNCATE` hay `deleteMany()`.
- **Dataset Validator (`backend/dataset/validation/validate.ts`):**
  - Chế độ `--mode=in-memory`: Kiểm thử 8 nhóm tiêu chuẩn toàn vẹn trực tiếp trên snapshot bộ nhớ.
  - Chế độ `--mode=database`: Chỉ đọc (`RepeatableRead`), yêu cầu `ALLOW_DATASET_VALIDATION=true` + `DATASET_DB_ALLOWLIST`. *Lưu ý: Validator và `counts.check.ts` hiện ràng buộc quy mô cố định theo `DATASET_CONFIG.TARGET_COUNTS` và đối chiếu danh sách 8 models ban đầu, không dùng để kiểm định database sau khi đã phát sinh CRUD.*

---

## 9. Cài đặt và khởi chạy

Xem hướng dẫn demo và kiểm thử đầy đủ từng bước (kèm checklist và xử lý lỗi thường gặp) tại [demo.md](demo.md).

### Yêu cầu tiên quyết
- **Node.js** `22.x LTS` hoặc `24.x LTS` (tránh Node 20 đã EOL) và `npm`.
- **PostgreSQL 16** (hoặc **Docker + Docker Compose**).

### Quy trình khởi chạy đầy đủ môi trường TEST MODE (cô lập với Production)

#### A. Cài đặt dependencies
```bash
# Tại thư mục gốc repository
cd backend
npm ci
npm run prisma:generate

cd ../web
npm ci
```

#### B. Khởi động PostgreSQL Test Container cô lập
Tại thư mục gốc repository, đặt mật khẩu kiểm thử cục bộ qua biến môi trường (không dùng mật khẩu mặc định) rồi khởi động `docker-compose.test.yml` với project `-p apartment-test`:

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

#### C. Xác nhận tài khoản Database ứng dụng (`test_app_user`)
Script [docker/test-init/01-init-test-app-user.sh](docker/test-init/01-init-test-app-user.sh) tự động tạo database `apartment_test` (thuộc sở hữu quản trị `test_user`) và vai trò ít quyền `test_app_user` (chỉ có `SELECT, INSERT, UPDATE, DELETE` trên bảng nghiệp vụ và `USAGE, SELECT, UPDATE` trên sequences). Kiểm tra container khỏe mạnh:
```bash
docker compose -f docker-compose.test.yml -p apartment-test ps
```

#### D. Áp dụng Migration hiện có lên `apartment_test`
Sử dụng tài khoản quản trị `test_user` tại thư mục `backend/` để chạy `prisma migrate deploy` (áp dụng 3 migrations: `0_init`, `20261023000000_add_media_asset`, `20261209000000_hardening_security_idempotency_constraints`):
```bash
cd backend
DATABASE_URL="postgresql://test_user:<YOUR_TEST_ADMIN_PASSWORD>@127.0.0.1:5432/apartment_test?schema=public" \
  npx prisma migrate deploy --schema=src/database/schema.prisma
```
*(Khuyến nghị sau khi deploy lần đầu thu hồi quyền trên bảng lịch sử migration với user ứng dụng: `REVOKE ALL ON TABLE public."_prisma_migrations" FROM test_app_user;`.)*

#### E. Cấu hình Backend Test (cổng `5001`)
Tạo cấu hình cục bộ (đã được `.gitignore` loại trừ, không commit lên Git) với các biến sau trỏ về `apartment_test`:
- `PORT=5001`
- **`NODE_ENV=development`** *(BẮT BUỘC: Trong [backend/src/main.ts](backend/src/main.ts#L130), câu lệnh `if (process.env.NODE_ENV !== 'test') server.listen(...)` sẽ **không mở cổng HTTP** nếu đặt `NODE_ENV=test`!)*
- `DATABASE_URL="postgresql://test_app_user:<YOUR_TEST_APP_PASSWORD>@127.0.0.1:5432/apartment_test?schema=public"`
- `JWT_SECRET="<RANDOM_TEST_SECRET_AT_LEAST_32_CHARS>"` *(khác hoàn toàn bản Production)*
- `CORS_ALLOWED_ORIGINS="http://localhost:3001,http://127.0.0.1:3001"`
- `ALLOW_DEV_AUTH_HEADERS="false"`
- `ALLOW_DEMO_VIETQR="true"` *(opt-in cho thanh toán thử nghiệm không dùng tài khoản thật)*

#### F. Khởi chạy Backend Test
Tại `backend/` sau khi nạp biến môi trường Test:
```bash
cd backend
npx ts-node src/main.ts
```
*(Hoặc `npm run dev` dùng `nodemon src/main.ts` nếu chạy với file `backend/.env` cục bộ đã cấu hình cho Test. Kiểm tra máy chủ mở cổng và kết nối DB tại `http://localhost:5001/health` và `http://localhost:5001/ready`.)*

#### G. Cấu hình và khởi chạy Web Test (cổng `3001`)
Sao chép [web/.env.test.example](web/.env.test.example) thành `web/.env.test` (kiểm tra chứa `VITE_PORTAL_MODE=test` và `VITE_API_URL=http://localhost:5001`), sau đó chạy:
```bash
cd web
npm run dev:test
```
Truy cập Unified Web Portal ở chế độ kiểm thử tại `http://localhost:3001`.

#### H. Đăng nhập từng Actor trong Session Vault
1. Trên `Header`, lần lượt nhấn 4 nút `ADMIN`, `BQL`, `TECHNICIAN`, `RESIDENT`.
2. Đăng nhập từng slot bằng tài khoản đúng role (tạo thủ công hoặc từ Dataset nếu đã nạp).
3. Chuyển đổi qua lại giữa 4 nút actor để thao tác và kiểm chứng dữ liệu liên thông mà không mất phiên của các slot khác.

#### I. (Tùy chọn) Nạp Dataset ban đầu vào `apartment_test` đang trống
Chỉ thực hiện khi `apartment_test` **rỗng hoàn toàn (0 bản ghi)** và đã xác minh đúng target DB thử nghiệm:
```bash
cd backend
NODE_ENV=development \
DATABASE_URL="postgresql://test_app_user:<YOUR_TEST_APP_PASSWORD>@127.0.0.1:5432/apartment_test?schema=public" \
ALLOW_DATASET_SEED=true \
DATASET_DB_ALLOWLIST="127.0.0.1:5432/apartment_test" \
npx ts-node dataset/seed/index.ts
```

### Khởi chạy phát triển chuẩn (REAL MODE local dev, cổng `3000` / `5000`)
- Backend: Cấu hình `backend/.env` từ [backend/.env.example](backend/.env.example) (`PORT=5000`, `CORS_ALLOWED_ORIGINS="http://localhost:3000,http://127.0.0.1:3000"`) → `cd backend && npm run dev`.
- Web: Cấu hình `web/.env` từ [web/.env.example](web/.env.example) (`VITE_PORTAL_MODE=real`, `VITE_API_URL=http://localhost:5000`) → `cd web && npm run dev:real`.

---

## 10. Database và API

### Lược đồ Prisma ([backend/src/database/schema.prisma](backend/src/database/schema.prisma))

Lược đồ hiện tại gồm **9 models** và **5 enums** (`Role`, `TicketStatus`, `InvoiceStatus`, `RoomStatus`, `PaymentMethod`):

| Model | Mô tả & Các trường / Ràng buộc quan trọng |
| :--- | :--- |
| **`Room`** | Căn hộ/phòng (`roomNumber` duy nhất, `floor`, `area > 0`, `status`: `VACANT \| OCCUPIED \| MAINTENANCE`). |
| **`User`** | Người dùng (`username` duy nhất, `email` duy nhất nullable, `password` Bcrypt, `role`, `roomId` FK → `Room`, `isApproved`, `isActive`, `tokenVersion`). |
| **`Ticket`** | Phiếu sự cố (`title`, `category`, `description`, `status`: `PENDING \| ASSIGNED \| IN_PROGRESS \| COMPLETED \| CLOSED`, `roomId` nullable cho khu vực chung, `residentId` FK, `technicianId` FK, `materials`, `mediaUrl`, `completedMediaUrl`, `rating` 1–5, `ratingComment`, `isDuplicate`). |
| **`Invoice`** | Hóa đơn tháng (`@@unique([roomId, month])`, 4 khoản phí `Decimal(12,2)`, `totalAmount`, `paidAmount`, `dueDate`, `status`: `UNPAID \| PARTIALLY_PAID \| PAID`). |
| **`Payment`** | Lịch sử giao dịch thu tiền (`invoiceId` FK → `Invoice`, `amount > 0` `Decimal(12,2)`, `paymentMethod`, `transactionCode` duy nhất khi khác null, `note`, `paidAt`). |
| **`Feedback`** | Góp ý cư dân (`residentId` FK, `roomId` FK nullable, `title`, `content`, `reply`, `repliedById` FK → `User`, `isResolved`, `repliedAt`). |
| **`Notification`** | Thông báo tòa nhà (`title`, `content`, `targetRoom`, `targetRoomId` FK → `Room`, `authorId` FK → `User`, `createdAt`). |
| **`MediaAsset`** | Tài nguyên Cloudinary đã xác minh qua Admin API (`publicId` duy nhất, `url`, `resourceType`, `deliveryType`, `purpose`, `bytes`, `format`, `uploaderId` FK, `ticketId` FK, `isConfirmed`, `confirmedAt`). |
| **`IdempotencyRecord`** | Khóa chống gửi lặp bền vững (`@@unique([userId, endpoint, idempotencyKey])`, `requestHash`, `statusCode`, `responseBody`, `state`, `expiresAt`). |

### Danh mục API chính theo Module ([backend/src/app.module.ts](backend/src/app.module.ts))

| Module | Base Path | Endpoints chính | Quyền mặc định |
| :--- | :--- | :--- | :--- |
| **Health** | `/` | `GET /health`, `GET /ready` | Công khai |
| **Auth** | `/api/auth` | `POST /login`, `POST /register` (cư dân tự đăng ký chờ duyệt), `POST /logout`, `POST /change-password`, `GET /me`, `PUT /me` | `/login` & `/register` công khai; còn lại `requireAuth` |
| **Admin Users** | `/api/admin/users` | `GET /summary` (`ADMIN`), `GET /` (`ADMIN \| BQL`), `POST /` (`ADMIN`), `PUT /:id` (`ADMIN`), `PUT /:id/approve` (`ADMIN \| BQL`), `PATCH /:id/status` (`ADMIN`), `POST /:id/reset-password` (`ADMIN`) | `ADMIN` (toàn hệ thống) / `BQL` (chỉ đọc thợ & duyệt cư dân alias) |
| **Residents** | `/api/apartments/residents` | `GET /` (`ADMIN \| BQL`), `POST /` (`BQL`), `PUT /:id/approve` (`ADMIN \| BQL`), `PUT /:id/revoke` (`BQL`), `PUT /:id/room` (`BQL`, hỗ trợ `roomId: null` gỡ phòng) | `BQL` (tạo/gỡ phòng/thu hồi) / `ADMIN` (chỉ đọc/alias duyệt) |
| **Rooms** | `/api/rooms` | `GET /`, `POST /`, `PUT /:id` | `ADMIN \| BQL` |
| **Tickets** | `/api/tickets` | `GET /my-tickets`, `GET /`, `GET /:id`, `POST /` (hỗ trợ `Idempotency-Key`), `PUT /:id/assign` (`ADMIN \| BQL`), `PUT /:id/status`, `POST /:id/materials`, `POST /:id/rate` (chỉ `RESIDENT` chủ phiếu) | Kiểm soát chi tiết theo vai trò & sở hữu |
| **Technician Tasks** | `/api/technician/tickets` | `GET /`, `GET /:id`, `PUT /:id/status`, `POST /:id/materials` | `TECHNICIAN` (được phân công) / `ADMIN` / `BQL` |
| **Invoices** | `/api/invoices` | `GET /` (`BQL \| RESIDENT`), `POST /` (`BQL`), `GET /my-invoice` (`RESIDENT`), `GET /:id/vietqr` (`BQL \| RESIDENT`), `PUT /:id/status` (`BQL`, hỗ trợ `Idempotency-Key`) | `BQL` (quản lý/đối soát) & `RESIDENT` (theo căn hộ); chặn `ADMIN` (`403`) |
| **Feedback** | `/api/feedback` | `POST /`, `GET /my-feedback`, `GET /`, `GET /:id`, `POST\|PUT /:id/reply` (`BQL`), `PATCH /:id/status` (`BQL`) | Cư dân gửi/xem của mình; chỉ `BQL` xử lý & trả lời |
| **Notifications** | `/api/notifications` | `GET /`, `POST /` (`ADMIN \| BQL`) + Socket.IO event `notification:new` | `requireAuth`; lọc phạm vi phòng cho `RESIDENT` |
| **Media** | `/api/media` | `POST /signature`, `POST /confirm`, `GET /access/:publicId(*)` | `requireAuth` + kiểm tra `purpose` & quyền phiếu |

---

## 11. Kiểm thử và đảm bảo chất lượng

### Các lệnh kiểm thử có sẵn trong `package.json`

| Phạm vi | Thư mục chạy | Lệnh thực tế | Mục đích |
| :--- | :--- | :--- | :--- |
| **Web TypeScript** | `web/` | `npx tsc --noEmit` | Kiểm tra kiểu toàn bộ mã nguồn Web |
| **Web Unit & Contract Tests** | `web/` | `npm test` | Chạy tuần tự 11 bộ test (`auth-rbac`, `room-validation`, `technician-tasks`, `announcements-feedback`, `design-system-dashboard`, `duc-modules-verification`, `media-upload`, `api-pagination`, `prompt03-hardening`, `resident-portal`, `portal-stabilization`) |
| **Web Production Build** | `web/` | `npm run build` | Biên dịch `tsc && vite build` kèm khóa Fail-Closed `REAL MODE` |
| **Backend Unit Tests** | `backend/` | `npm test` | Chạy 10 bộ unit test mô phỏng cho toàn bộ modules & middleware |
| **Backend TypeScript / Build** | `backend/` | `npx tsc --noEmit` / `npm run build` | Kiểm tra kiểu và biên dịch Backend |
| **Backend Integration Tests** | `backend/` | `npm run test:integration` | Kiểm thử tích hợp với PostgreSQL `apartment_test` qua user ít quyền `test_app_user` |
| **Dataset Tests & Validation** | `backend/` | `npm run test:dataset` / `npm run validate:dataset` | Chạy 8 suites M3–M10 và kiểm định in-memory |

### Tóm tắt kết quả đã xác minh

- **Web TypeScript (`npx tsc --noEmit`), Unit Tests (`npm test`: 167/167 pass trên 11 suites), Production Build (`npm run build`):** Đạt `PASS`.
- **Backend TypeScript (`npx tsc --noEmit`), Build (`npm run build`), Unit Tests mô phỏng (`npm test`: 771/771 pass trên 10 suites), Dataset Tests (`npm run test:dataset`: 275/275 pass trên 8 suites) & Dataset Validation (`npm run validate:dataset`: 8/8 PASS):** Đạt `PASS` (không ghi dữ liệu thử nghiệm vào Database khi chạy unit/in-memory suites).
- **Kiểm thử E2E & Hồi quy trên trình duyệt thật (Google Chrome headless CDP, `http://localhost:3001` → `http://localhost:5001` → PostgreSQL `apartment_test`):**
  - Đã kiểm chứng đầy đủ RBAC trên cả UI (`UnauthorizedPage` HTTP 403) và API (`403` cho truy cập trái quyền, giữ nguyên phiên), từ chối cư dân chưa duyệt (`403`), vô hiệu hóa/mở khóa tài khoản nhân sự (`403` khi khóa).
  - Đã kiểm chứng toàn bộ vòng đời liên thông giữa 4 actor (`ADMIN` quản trị nhân sự + tiêu đề Dashboard riêng, `BQL` tạo/sửa căn hộ & duyệt/gán phòng cư dân, `RESIDENT` báo hỏng với danh mục thống nhất → `BQL` gán việc & lọc danh mục chuẩn → `TECHNICIAN` nhận việc, kê khai vật tư, hoàn thành → `RESIDENT` nghiệm thu 5 sao, `BQL` lập hóa đơn + VietQR demo + đối soát → `RESIDENT` xem số tiền `Còn thiếu` & lịch sử thanh toán, `RESIDENT` gửi góp ý → `BQL` trả lời/đóng, `BQL` phát thông báo toàn tòa & riêng căn hộ → tab `RESIDENT` tự cập nhật qua Socket.IO mà không reload).
  - Đã kiểm chứng responsive không tràn ngang tại Desktop (`1440×900`) và Mobile (`390×844`) cho cả 4 actor với **0** lỗi console / exception / HTTP ngoài dự kiến.
  - Đã xác minh thu hồi JWT khi logout từng khe (`tokenVersion` tăng trong DB, JWT cũ trả HTTP `401`) và tách biệt 4 slot trong Session Vault qua reload trang.
  - Đã đối chiếu trực tiếp dữ liệu lưu và đọc lại bằng truy vấn `psql` trên PostgreSQL `apartment_test`.
- **Phân biệt phạm vi kiểm chứng:**
  - *VietQR demo* và *đối soát thanh toán thủ công* trên Test Database không thay thế cho webhook ngân hàng thật.
  - *Socket.IO realtime* khi tab đang mở không đồng nghĩa có *Web Push nền khi đóng trình duyệt*.
  - *Unit test* và *In-memory test* không thay thế cho kiểm thử *End-to-End* với Backend và Database thật.

---

## 12. Các hạn chế đã biết

Các lỗi Frontend, Backend và Dataset đã được khắc phục trong các đợt ổn định hóa: chuẩn hóa danh mục sự cố thống nhất (`web/src/constants/ticketCategories.ts`) kèm mở rộng bộ lọc alias đa chiều ở Backend (`expandTicketCategoryFilterTerms` trong `tickets.validator.ts` / `tickets.handlers.ts` kết hợp an toàn với `search` qua `where.AND`), đồng bộ room Socket.IO khi đổi tên phòng (`renameSocketRoom`), bổ sung khóa hàng `FOR UPDATE` chống race condition khi vô hiệu hóa `ADMIN` hoạt động cuối cùng, khắc phục thứ tự dọn orphan `MediaAsset` tránh TOCTOU, siết kiểm tra tham số phân trang/số nguyên `MAX_POSTGRES_INT4`, cô lập CSS 3 stylesheet (`technician-tasks.css`, `feedback-management.css`, `announcements.css`), cập nhật tiêu đề Dashboard theo role `ADMIN`, đồng bộ Dataset generators/validator (`User.isActive`, `User.tokenVersion`, `Feedback.repliedById`, `Notification.targetRoomId`) cùng `backend/README.md`, `backend/dataset/README.md`, `DATA_DICTIONARY.md`.

Các hạn chế thực tế còn tồn tại được ghi nhận trung thực:

1. **Upload Cloudinary thật chưa được kiểm chứng (`NOT VERIFIED`):** Môi trường kiểm thử chưa cấu hình credentials Cloudinary (`CLOUDINARY_*`) nên luồng Direct Signed Upload tới Cloudinary CDN và lưu `MediaAsset` chưa được thử nghiệm với dịch vụ thật.
2. **Chưa kiểm thử trực tiếp trên Real Database / Backend Production (`NOT VERIFIED`):** Việc vận hành `REAL MODE` mới được xác minh ở cấu hình tĩnh, build bundle, `vite preview` trang `/login` và unit/contract tests; chưa chạy trên hạ tầng Backend/PostgreSQL Production thật.
3. **Thanh toán chưa tích hợp webhook ngân hàng tự động:** Việc xác nhận tiền vào hóa đơn (`UNPAID` → `PARTIALLY_PAID` → `PAID`) dựa trên thao tác đối soát thủ công của `BQL`.
4. **Chưa có Web Push khi đóng trình duyệt:** Socket.IO chỉ duy trì kết nối và cập nhật bảng tin khi tab của `RESIDENT` đang mở và hiển thị (`document.visibilityState === 'visible'`).
5. **Dataset `counts.check.ts` kiểm đếm theo quy mô cố định của bộ sinh mẫu:** Quy chuẩn kiểm định Dataset (`DATASET_CONFIG.TARGET_COUNTS`) chỉ phục vụ thẩm định sandbox Dataset khởi tạo, không áp dụng cho Database vận hành thực tế hoặc Database đã phát sinh thêm dữ liệu.

---

## 13. Bảo mật và triển khai

- **Xác thực & Thu hồi phiên:** JWT ký `HS256` kèm claim `tv` (`tokenVersion`). Mọi request đều được `extractUser` kiểm tra live trong PostgreSQL (`isActive`, `isApproved`, `role`, `roomId`, `tokenVersion`); đổi mật khẩu, vô hiệu hóa hoặc logout đều tăng `tokenVersion` và ngắt Socket.IO ngay lập tức.
- **RBAC hai lớp:** Kết hợp `RouteGuard.tsx` trên Frontend và middleware `requireAuth` / `requireRoles` + kiểm tra sở hữu phòng/người dùng tại từng controller Backend.
- **CORS Allowlist chặt chẽ:** Từ chối wildcard `*`, bắt buộc khai báo tường minh `CORS_ALLOWED_ORIGINS` ở `production`.
- **Production Fail-Closed & Phân tách môi trường:** `portalMode.ts` và `vite.config.ts` đảm bảo bản `npm run build` luôn chạy `REAL MODE` với `Session Vault` bị tắt hoàn toàn. Backend Test và Backend Real sử dụng 2 `JWT_SECRET` và 2 `DATABASE_URL` hoàn toàn độc lập; không có công tắc Frontend nào cho phép đổi Database.
- **Quản lý bí mật & Vệ sinh mã nguồn:** Toàn bộ file `.env*` cục bộ (ngoại trừ `*.example`) bị `.gitignore` chặn; không lưu mật khẩu thử nghiệm hay secrets trong mã nguồn Frontend; `axiosClient.ts` và validator không ghi token hoặc thông tin nhạy cảm ra log/bundle.

---

## 14. Hướng phát triển

1. Kiểm thử nghiệm thu trực tiếp **Cloudinary Direct Signed Upload** với tài khoản sandbox/production hợp lệ và kiểm thử **REAL MODE** trên môi trường Staging tách biệt có Database và Backend độc lập trước khi go-live.
2. Xem xét bổ sung webhook đối soát ngân hàng tự động và Web Push Service Worker khi mở rộng sản phẩm.
