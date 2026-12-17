# Bản Đồ Mã Nguồn Dự Án (Project Map)

Tài liệu tra cứu nhanh cấu trúc mã nguồn thực tế của hệ thống **Quản lý và Vận hành Chung cư (Unified Web Portal)**.

---

## 1. Backend API (`backend/src/`)

| Muốn sửa / tra cứu gì | Mở file nào |
|---|---|
| Khởi tạo Express, Socket.IO, CORS, Helmet, Security Startup Guards, Port | [main.ts](../backend/src/main.ts), [cors.ts](../backend/src/common/config/cors.ts) |
| Gắn toàn bộ router API (`/api/*`) | [app.module.ts](../backend/src/app.module.ts), [api-endpoints.ts](../backend/src/common/constants/api-endpoints.ts) |
| Xác thực JWT HS256, `tokenVersion`, kiểm tra live DB (`isActive`, `isApproved`), RBAC | [auth.ts](../backend/src/common/middleware/auth.ts), [security.ts](../backend/src/common/utils/security.ts) |
| Rate limiting, Idempotency DB (`IdempotencyRecord`), validation, error handler | [rate-limit.ts](../backend/src/common/middleware/rate-limit.ts), [idempotency.ts](../backend/src/common/utils/idempotency.ts), [validation.ts](../backend/src/common/utils/validation.ts), [error-handler.ts](../backend/src/common/middleware/error-handler.ts) |
| Đăng nhập, tự đăng ký cư dân (`/register`), đăng xuất (`tokenVersion++`), đổi MK, `/me` (`GET/PUT`) | [auth.controller.ts](../backend/src/modules/auth/auth.controller.ts), `modules/auth/handlers/` (`auth-session.handlers.ts`, `auth-profile.handlers.ts`), [auth.validator.ts](../backend/src/modules/auth/auth.validator.ts) |
| Quản lý tài khoản nội bộ, thống kê `/summary`, sửa, reset MK & khóa/mở (`/api/admin/users`) | [users.controller.ts](../backend/src/modules/users/users.controller.ts), [admin-users.routes.ts](../backend/src/modules/users/admin-users.routes.ts), `modules/users/handlers/` (`admin-users-read.handlers.ts`, `admin-users-write.handlers.ts`) |
| Quản lý cư dân, tạo mới, duyệt/thu hồi & gán/gỡ phòng (`/api/apartments/residents`) | [residents.routes.ts](../backend/src/modules/users/residents.routes.ts), [resident-actions.handlers.ts](../backend/src/modules/users/resident-actions.handlers.ts), `modules/users/handlers/` (`resident-approval.handlers.ts`, `resident-room.handler.ts`, `resident-create.handler.ts`), [users.validator.ts](../backend/src/modules/users/users.validator.ts) |
| CRUD Căn hộ (`/api/rooms`) | [rooms.controller.ts](../backend/src/modules/rooms/rooms.controller.ts), [rooms.validator.ts](../backend/src/modules/rooms/rooms.validator.ts) |
| Sự cố kỹ thuật (`/api/tickets`): tạo phiếu, lọc trùng 24h, phân công thợ, đánh giá | [tickets.controller.ts](../backend/src/modules/tickets/tickets.controller.ts), [tickets.handlers.ts](../backend/src/modules/tickets/tickets.handlers.ts), `modules/tickets/handlers/` (`tickets-read.handlers.ts`, `tickets-create.handler.ts`, `tickets-workflow.handlers.ts`), [tickets.validator.ts](../backend/src/modules/tickets/tickets.validator.ts) |
| Nhiệm vụ Thợ kỹ thuật (`/api/technician/tickets`) | [technician-tickets.routes.ts](../backend/src/modules/tickets/technician-tickets.routes.ts), [tickets.handlers.ts](../backend/src/modules/tickets/tickets.handlers.ts) |
| Hóa đơn, đối soát thu tiền & VietQR (Demo opt-in / Prod Fail-Closed) | [invoices.controller.ts](../backend/src/modules/invoices/invoices.controller.ts), `modules/invoices/handlers/` (`invoices-read.handlers.ts`, `invoices-write.handlers.ts`), [invoices.validator.ts](../backend/src/modules/invoices/invoices.validator.ts), [vietqr.ts](../backend/src/common/utils/vietqr.ts) |
| Hòm thư góp ý cư dân (`/api/feedback`) | [feedback.controller.ts](../backend/src/modules/feedback/feedback.controller.ts), `modules/feedback/handlers/` (`feedback-read.handlers.ts`, `feedback-write.handlers.ts`), [feedback.validator.ts](../backend/src/modules/feedback/feedback.validator.ts) |
| Thông báo & Socket.IO realtime (`/api/notifications`) | [notifications.controller.ts](../backend/src/modules/notifications/notifications.controller.ts), [notifications.service.ts](../backend/src/modules/notifications/notifications.service.ts), [notifications.socket.ts](../backend/src/modules/notifications/notifications.socket.ts), [notifications.validator.ts](../backend/src/modules/notifications/notifications.validator.ts) |
| Cloudinary Direct Signed Upload, `/access`, dọn orphan MediaAsset | [media.controller.ts](../backend/src/modules/media/media.controller.ts), [media.service.ts](../backend/src/modules/media/media.service.ts), `modules/media/services/` (`media-intent.service.ts`, `media-permission.service.ts`, `media-upload.service.ts`), [media.config.ts](../backend/src/modules/media/media.config.ts), [media.validator.ts](../backend/src/modules/media/media.validator.ts), [media-cleanup.service.ts](../backend/src/modules/media/media-cleanup.service.ts) |
| Runner kiểm thử tích hợp Backend (PostgreSQL `apartment_test`) | [integration-setup.ts](../backend/src/test/integration-setup.ts), [run-all-integration.ts](../backend/src/test/run-all-integration.ts) |

---

## 2. Database, Docker Test & Dataset (`backend/src/database/`, `docker/`, `backend/dataset/`)

| Muốn sửa / tra cứu gì | Mở file nào |
|---|---|
| Prisma Schema (9 models, 5 enums) & Prisma Client singleton | [schema.prisma](../backend/src/database/schema.prisma), [prisma.ts](../backend/src/database/prisma.ts) |
| Cấu hình Docker PostgreSQL Test & role ít quyền `test_app_user` | [docker-compose.test.yml](../docker-compose.test.yml), [01-init-test-app-user.sh](../docker/test-init/01-init-test-app-user.sh) |
| Cấu hình quy mô & seed Dataset (công cụ khởi tạo tùy chọn) | [dataset.config.ts](../backend/dataset/config/dataset.config.ts), [seed/index.ts](../backend/dataset/seed/index.ts) |
| Generators & Dữ liệu tham chiếu tiếng Việt | `backend/dataset/seed/generators/`, [ticket-categories.json](../backend/dataset/reference-data/ticket-categories.json), [vietnamese-content.json](../backend/dataset/reference-data/vietnamese-content.json) |
| Bộ kiểm định Dataset & tài liệu phụ | [validate.ts](../backend/dataset/validation/validate.ts), [counts.check.ts](../backend/dataset/validation/checks/counts.check.ts), [backend/dataset/README.md](../backend/dataset/README.md), [DATA_DICTIONARY.md](../backend/dataset/DATA_DICTIONARY.md) |

---

## 3. Unified Web Portal (`web/`)

### Hạ tầng chung, AuthContext, Session Vault & Chế độ Test/Real

| Thành phần / Chức năng | Mở file nào |
|---|---|
| Điểm khởi chạy & bao bọc `BrowserRouter` + `AuthProvider` | [main.tsx](../web/src/main.tsx), [App.tsx](../web/src/App.tsx) |
| Quản lý trạng thái xác thực tập trung, `switchActor`, logout từng slot, `sessionEpoch` | [AuthContext.tsx](../web/src/contexts/AuthContext.tsx) |
| Cấu hình `TEST MODE` vs `REAL MODE` (Fail-Closed khi `PROD === true`) | [portalMode.ts](../web/src/utils/portalMode.ts), [vite.config.ts](../web/vite.config.ts), [.env.example](../web/.env.example), [.env.test.example](../web/.env.test.example) |
| Session Vault (`unified_test_session_vault_v1` trên `sessionStorage`), `localStorage` chuẩn `REAL MODE`, RBAC `evaluateRouteAccess`, `applyRequestAuth`, `formatAxiosError` | [auth.ts](../web/src/utils/auth.ts), `utils/auth/` ([types.ts](../web/src/utils/auth/types.ts), [rbac.ts](../web/src/utils/auth/rbac.ts), [axiosHelpers.ts](../web/src/utils/auth/axiosHelpers.ts)) |
| Axios client, API origin (`VITE_API_URL`), hủy request khi đổi phiên (`AbortController`), xử lý 401/403/429 | [axiosClient.ts](../web/src/api/axiosClient.ts), [endpoints.ts](../web/src/api/endpoints.ts) |
| Khung giao diện hợp nhất, thanh điều hướng 4 actor (`ADMIN`, `BQL`, `TECHNICIAN`, `RESIDENT`), Sidebar động | [AppLayout.tsx](../web/src/components/Layout/AppLayout.tsx), [Header.tsx](../web/src/components/Layout/Header.tsx), [Sidebar.tsx](../web/src/components/Layout/Sidebar.tsx), [menu.ts](../web/src/constants/menu.ts) |
| Danh mục sự cố thống nhất 4 actor & Favicon | [ticketCategories.ts](../web/src/constants/ticketCategories.ts), [index.html](../web/index.html), [favicon.ico](../web/public/favicon.ico), [favicon.svg](../web/public/favicon.svg) |
| Định tuyến 4 actor & Route Guards (`RequireAuth`, `RequireRole`, `RootRedirect`) | [AppRoutes.tsx](../web/src/routes/AppRoutes.tsx), [RouteGuard.tsx](../web/src/routes/RouteGuard.tsx), [UnauthorizedPage.tsx](../web/src/pages/UnauthorizedPage.tsx), [LoginPage.tsx](../web/src/pages/LoginPage.tsx) (`pages/login/`: [ResidentRegisterForm.tsx](../web/src/pages/login/ResidentRegisterForm.tsx)) |
| Phân trang an toàn, khóa idempotency & Design System dùng chung | [apiPagination.ts](../web/src/utils/apiPagination.ts), [adminPagination.ts](../web/src/utils/adminPagination.ts), [idempotency.ts](../web/src/utils/idempotency.ts), [components/common/index.ts](../web/src/components/common/index.ts), [SecureMediaViewer.tsx](../web/src/components/common/SecureMediaViewer.tsx) |
| Cloudinary Direct Signed Upload & Signed Media Access (Web) | [mediaUpload.ts](../web/src/utils/mediaUpload.ts), [types.ts](../web/src/utils/media/types.ts), [validation.ts](../web/src/utils/media/validation.ts), [signedUpload.ts](../web/src/utils/media/signedUpload.ts), [access.ts](../web/src/utils/media/access.ts) |

### Phân hệ trang theo 4 Actor

| Actor | Route chính | File chính & Thư mục con |
|---|---|---|
| **ADMIN** | `/dashboard`, `/admin/accounts`, `/account` | [DashboardPage.tsx](../web/src/pages/DashboardPage.tsx) (`pages/dashboard/`: [types.ts](../web/src/pages/dashboard/types.ts), [AdminDashboardView.tsx](../web/src/pages/dashboard/AdminDashboardView.tsx), [BqlDashboardDetailsSection.tsx](../web/src/pages/dashboard/BqlDashboardDetailsSection.tsx))<br>[AdminAccountsPage.tsx](../web/src/pages/AdminAccountsPage.tsx) (`pages/admin-accounts/`: [CreateStaffFormCard.tsx](../web/src/pages/admin-accounts/CreateStaffFormCard.tsx), [AdminAccountModals.tsx](../web/src/pages/admin-accounts/AdminAccountModals.tsx))<br>[AccountSecurityPage.tsx](../web/src/pages/AccountSecurityPage.tsx) |
| **BQL** | `/dashboard`, `/residents`, `/tickets/dispatch`, `/billing`, `/feedback`, `/announcements`, `/account` | [DashboardPage.tsx](../web/src/pages/DashboardPage.tsx) (`pages/dashboard/`)<br>[ResidentsPage.tsx](../web/src/pages/ResidentsPage.tsx) (`pages/residents/`: [ResidentsOverviewStats.tsx](../web/src/pages/residents/ResidentsOverviewStats.tsx), [RoomsTabSection.tsx](../web/src/pages/residents/RoomsTabSection.tsx), [ResidentsTabSection.tsx](../web/src/pages/residents/ResidentsTabSection.tsx), [CreateResidentModal.tsx](../web/src/pages/residents/CreateResidentModal.tsx), [roomValidation.ts](../web/src/utils/roomValidation.ts))<br>[TicketDispatchPage.tsx](../web/src/pages/TicketDispatchPage.tsx) (`pages/ticket-dispatch/`: [TicketDispatchOverviewStats.tsx](../web/src/pages/ticket-dispatch/TicketDispatchOverviewStats.tsx), [TicketDispatchFilterBar.tsx](../web/src/pages/ticket-dispatch/TicketDispatchFilterBar.tsx), [TicketDispatchTable.tsx](../web/src/pages/ticket-dispatch/TicketDispatchTable.tsx))<br>[BillingManagerPage.tsx](../web/src/pages/BillingManagerPage.tsx) (`pages/billing/`: [BillingOverviewStats.tsx](../web/src/pages/billing/BillingOverviewStats.tsx), [BillingFilterBar.tsx](../web/src/pages/billing/BillingFilterBar.tsx), [BillingInvoiceTable.tsx](../web/src/pages/billing/BillingInvoiceTable.tsx))<br>[FeedbackManagementPage.tsx](../web/src/pages/FeedbackManagementPage.tsx) (`pages/feedback/`, [feedback-management.css](../web/src/styles/feedback-management.css))<br>[AnnouncementsPage.tsx](../web/src/pages/AnnouncementsPage.tsx) (`pages/announcements/`, [announcements.css](../web/src/styles/announcements.css), [announcementsFeedbackValidation.ts](../web/src/utils/announcementsFeedbackValidation.ts))<br>[AccountSecurityPage.tsx](../web/src/pages/AccountSecurityPage.tsx) |
| **TECHNICIAN** | `/technician/tasks`, `/technician/notifications`, `/account` | [TechnicianTasksPage.tsx](../web/src/pages/TechnicianTasksPage.tsx) (`pages/technician-tasks/`: [TechnicianOverviewStats.tsx](../web/src/pages/technician-tasks/TechnicianOverviewStats.tsx), [TechnicianFilterBar.tsx](../web/src/pages/technician-tasks/TechnicianFilterBar.tsx), [technician-tasks.css](../web/src/styles/technician-tasks.css), [technicianTaskValidation.ts](../web/src/utils/technicianTaskValidation.ts))<br>[TechnicianNotificationsPage.tsx](../web/src/pages/TechnicianNotificationsPage.tsx), [AccountSecurityPage.tsx](../web/src/pages/AccountSecurityPage.tsx) |
| **RESIDENT** | `/resident/profile`, `/resident/tickets`, `/resident/invoices`, `/resident/feedback`, `/resident/notifications` | [ResidentProfilePage.tsx](../web/src/pages/resident-portal/ResidentProfilePage.tsx)<br>[ResidentTicketsPage.tsx](../web/src/pages/resident-portal/ResidentTicketsPage.tsx) (`tickets/`: [CreateTicketTab.tsx](../web/src/pages/resident-portal/tickets/CreateTicketTab.tsx), [TicketTimelineTab.tsx](../web/src/pages/resident-portal/tickets/TicketTimelineTab.tsx), [TicketRatingTab.tsx](../web/src/pages/resident-portal/tickets/TicketRatingTab.tsx))<br>[ResidentInvoicesPage.tsx](../web/src/pages/resident-portal/ResidentInvoicesPage.tsx)<br>[ResidentFeedbackPage.tsx](../web/src/pages/resident-portal/ResidentFeedbackPage.tsx)<br>[ResidentNotificationsPage.tsx](../web/src/pages/resident-portal/ResidentNotificationsPage.tsx), [useResidentNotificationSocket.ts](../web/src/utils/useResidentNotificationSocket.ts), [residentPortal.ts](../web/src/utils/residentPortal.ts) |

---

## 4. Kiểm thử Web (`web/test/`) & CI/CD (`.github/workflows/`)

| Thành phần | Mở file nào |
|---|---|
| Scripts chạy `dev:test` (`3001`), `dev:real` (`3000`), `build`, `test` | [web/package.json](../web/package.json), [backend/package.json](../backend/package.json) |
| Kiểm thử Auth, RBAC, Session Vault, PortalMode & Bảo mật Web | [auth-rbac.test.js](../web/test/auth-rbac.test.js), [prompt03-hardening.test.js](../web/test/prompt03-hardening.test.js), [portal-stabilization.test.js](../web/test/portal-stabilization.test.js), [resident-portal.test.js](../web/test/resident-portal.test.js), [api-pagination.test.js](../web/test/api-pagination.test.js), [media-upload.test.js](../web/test/media-upload.test.js), [room-validation.test.js](../web/test/room-validation.test.js), [technician-tasks.test.js](../web/test/technician-tasks.test.js), [announcements-feedback.test.js](../web/test/announcements-feedback.test.js), [design-system-dashboard.test.js](../web/test/design-system-dashboard.test.js), [duc-modules-verification.test.js](../web/test/duc-modules-verification.test.js) |
| Hướng dẫn demo, cài đặt TEST/REAL MODE & Tài liệu đặc tả API | [demo.md](../demo.md), [api-media.md](../docs/api-media.md), [api-notifications.md](../docs/api-notifications.md) |
| GitHub Actions CI Pipeline | [ci.yml](../.github/workflows/ci.yml) |
