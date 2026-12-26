# ĐẶC TẢ SẢN PHẨM TỔNG THỂ (MASTER FEATURE SPECIFICATION)

> **Phiên bản baseline mã nguồn:** `e1a47a41a2e047310fd292256913807c53ee5841` (nhánh `main` / `Hiếu`, sau PR #37, #38, #39)
> **Loại hệ thống:** Hệ thống quản lý và vận hành **một tòa nhà chung cư quy mô vừa** (Single-Building Operational Web Platform).
> **Trạng thái tài liệu:** Đặc tả kiến trúc mục tiêu & kiểm toán hiện trạng (Prompt 1/10 — chưa sửa production code).
> **Mục tiêu chất lượng nội bộ:** Hướng tới 9.5/10 theo tiêu chí kỹ thuật nội bộ (không phải điểm đánh giá chính thức bên ngoài).

---

## 1. Tóm Tắt Điều Hành & Phạm Vi Tòa Nhà

### 1.1. Mục tiêu sản phẩm
Hệ thống số hóa toàn bộ hoạt động vận hành, dịch vụ cư dân, kỹ thuật – bảo trì, an ninh, quản trị tài chính nội bộ và kiểm soát phân quyền cho **một tòa nhà chung cư quy mô vừa** trên nền tảng **Unified Web Portal** (responsive desktop-first cho nhân sự, mobile-first cho cư dân; hướng tới hỗ trợ PWA ở giai đoạn sau).

### 1.2. Phạm vi tổ chức đã chốt
- **Chỉ quản lý 1 tòa chung cư duy nhất**, quy mô vừa (khoảng 100 căn hộ trong dữ liệu mẫu hiện tại, mở rộng linh hoạt đến ~300–500 căn hộ).
- **Không xây dựng kiến trúc SaaS đa tòa nhà / đa dự án** (không có `tenantId`, `buildingId` phân mảnh toàn hệ thống).
- Thông tin tòa nhà được quản lý tập trung qua cấu hình đơn (`BuildingConfig`): tên tòa nhà, địa chỉ, logo, giờ làm việc, thông tin liên hệ lễ tân/kỹ thuật/an ninh, tài khoản ngân hàng thu phí (cấu hình thực, không fallback giả ở production) và danh sách đường dây nóng khẩn cấp.
- **Ban quản lý (BQL)** là tổ chức gốc gồm nhiều bộ phận (`StaffDepartment`), mỗi nhân viên có **một tài khoản cá nhân riêng** (cấm dùng chung tài khoản BQL hoặc Kỹ thuật).
- **Kỹ thuật** là một phòng ban (`TECHNICAL`) trực thuộc Ban quản lý, đồng thời là một actor nghiệp vụ riêng trong Use Case vì có quy trình xử lý công việc chuyên môn riêng.
- **Ban quản trị (`BQT`)** là actor độc lập với Ban quản lý (tài khoản tùy chọn), chỉ thực hiện chức năng giám sát/phê duyệt khi được cấu hình.

### 1.3. Kiến trúc công nghệ nền tảng hiện tại (Baseline `e1a47a4`)
- **Backend:** Node.js, Express `4.19.2`, TypeScript `5.4.5`, Prisma `5.14.0`, PostgreSQL 16, Socket.IO `4.7.5`, JWT HS256 (`jsonwebtoken 9.0.2`), `bcryptjs 2.4.3`, Helmet `9.0.0`, CORS `2.8.5`, Cloudinary `2.11.0`.
- **Frontend:** React `18.3.1`, TypeScript `5.4.5`, Vite `6.4.6`, React Router DOM `7.18.7`, Axios `1.7.2`, Socket.IO Client `4.8.4`, Tailwind CSS `3.4.19`.
- **Dataset & Kiểm thử:** Prisma synthetic dataset (`backend/dataset/`), Node built-in test runner (`web/test/` — 11 suites), Backend unit tests (10 suites), PostgreSQL integration tests (8 suites), GitHub Actions CI (`.github/workflows/ci.yml`).
- **Tài liệu liên quan:**
  - [ROLE_PERMISSION_MATRIX.md](../architecture/ROLE_PERMISSION_MATRIX.md)
  - [DOMAIN_MODEL_AND_MIGRATION_PLAN.md](../architecture/DOMAIN_MODEL_AND_MIGRATION_PLAN.md)
  - [INFORMATION_ARCHITECTURE.md](../ux/INFORMATION_ARCHITECTURE.md)
  - [10_PROMPT_ROADMAP.md](../roadmap/10_PROMPT_ROADMAP.md)
  - [ACCEPTANCE_TEST_MATRIX.md](../quality/ACCEPTANCE_TEST_MATRIX.md)

---

## 2. Kết Quả Kiểm Toán Hiện Trạng (Đối Chiếu Source Code `e1a47a4`)

> Mọi nhận định dưới đây dựa trực tiếp trên mã nguồn thực tế, không suy luận từ README.

### 2.1. Ma trận trạng thái chức năng hiện tại

| Nhóm chức năng | Trạng thái | Bằng chứng mã nguồn thực tế | Ghi chú / Khoảng trống |
| :--- | :--- | :--- | :--- |
| Đăng nhập, đăng xuất (`tokenVersion++`), đổi MK | **Đã có** | `backend/src/modules/auth/handlers/auth-session.handlers.ts`, `auth-profile.handlers.ts`, `common/middleware/auth.ts` | Thiếu refresh token, session table theo thiết bị, forced-change MK sau reset |
| Chế độ `DEMO` (4 phiên JWT trong `sessionStorage`) | **Đã có (cần khóa chặt)** | `auth-session.handlers.ts:382`, `web/src/utils/portalMode.ts:97-102`, `LoginPage.tsx:289-301` | Rủi ro bảo mật nghiêm trọng ở `staging`/unset `NODE_ENV` và production override |
| Quản lý tài khoản nhân sự (`ADMIN`) | **Đã có một phần** | `admin-users.routes.ts`, `AdminDashboardView.tsx`, `AdminAccountDirectorySection.tsx` | Chưa có `StaffDepartment`, chưa có RBAC theo quyền, reset MK chưa xóa lockout |
| Quản lý căn hộ & cư dân (`Room`, `RESIDENT`) | **Đã có một phần** | `rooms.controller.ts`, `residents.routes.ts`, `ResidentsPage.tsx` | Thiếu UI tạo phòng (`ROOMS.CREATE`), thiếu UI duyệt/thu hồi cư dân tự đăng ký; thiếu hộ gia đình, khách thuê, phương tiện, chuyển đến/đi |
| Ticket báo sự cố (Loại A) | **Đã có một phần** | `tickets.controller.ts`, `tickets.handlers.ts`, `tickets-create.handler.ts`, `tickets-workflow.handlers.ts`, `TicketDispatchPage.tsx`, `TechnicianTasksPage.tsx`, `ResidentTicketsPage.tsx` | Đã có lọc trùng 24h, multi-image (tối đa 5 ảnh), materials text, rating 1–5. Thiếu `priority`, `SLA`, timeline lịch sử, `CANCELLED`, structured materials, loại sửa chữa có phí & báo giá (Loại B) |
| Hóa đơn & thanh toán | **Đã có một phần (có lỗi dữ liệu)** | `invoices.controller.ts`, `invoices-write.handlers.ts`, `BillingManagerPage.tsx`, `ResidentInvoicesPage.tsx` | **`otherFee` bị bind nhầm làm "Tiền điện"**; PR #38 chặn `PARTIALLY_PAID` ở API/UI nhưng enum DB vẫn còn; thiếu `createdById`/`recordedById`/`approvedById`, sửa/hủy/đảo giao dịch, chỉ số điện nước, biểu phí, công nợ, chi phí, ngân sách |
| VietQR thanh toán | **Bán hoàn thiện (lỗi UI)** | `common/utils/vietqr.ts`, `invoices-read.handlers.ts:231`, `ResidentInvoicesPage.tsx:442-467` | Backend fail-closed ở prod và trả `vietQrUrl` + `transferContent`, nhưng Frontend đang hardcode `/vietqr-bql.png` và tên cá nhân `'DAO TRUNG HIEU'`; lệch làm tròn `ceil()` vs `OVERPAYMENT` |
| Góp ý / Phản ánh (`Feedback`) | **Đã có** | `feedback.controller.ts`, `FeedbackManagementPage.tsx`, `ResidentFeedbackPage.tsx` | Chưa có phân loại góp ý, SLA xử lý, chuyển thành Ticket |
| Thông báo (`Notification` + Socket.IO + `/notifications`) | **Đã có một phần** | `notifications.controller.ts`, `notifications.service.ts`, `notifications.socket.ts`, `activity.service.ts`, `NotificationBell.tsx`, `NotificationsCenterPage.tsx` | Trạng thái đã đọc chỉ lưu `localStorage`; mâu thuẫn 3 chiều với `TECHNICIAN`; magic string `targetRoom='TECHNICIAN'`; mở 2 kết nối Socket.IO song song |
| Upload Cloudinary Signed | **Đã có (cần vận hành cleanup)** | `media.controller.ts`, `media-upload.service.ts`, `media-cleanup.service.ts`, `SecureMediaViewer.tsx` | Có chữ ký HMAC Intent Token, kiểm tra ownership DB và Lightbox zoom. Chưa đặt giới hạn file ở phía Cloudinary signature, `reconcileOrphanedMediaAssets()` chưa được lên lịch chạy thực tế |
| Audit Log bất biến | **Chưa có** | `activity.service.ts` (chỉ tổng hợp động từ bảng mutable) | Không có bảng `AuditLog`, không truy vết lịch sử sửa/duyệt/thu tiền/đổi quyền |
| Khẩn cấp (`SOS` & `Báo cháy`) | **Chưa có** | `ticket-categories.json` đã bỏ `pccc-bao-chay` | Cần module độc lập `EmergencyAlert`, không thay thế Ticket |
| Tài sản, Bảo trì định kỳ, Kho/Vật tư, Nhà cung cấp/Hợp đồng, Ca trực, Khách/Phương tiện, Chỉ số điện nước, Chi phí/Ngân sách, BQT, BuildingConfig, Backup/Restore, PWA | **Chưa có** | Không tồn tại trong `schema.prisma`, `backend/src/modules/`, `web/src/pages/` | Thiết kế mới trong lộ trình Prompts 2–9 |

### 2.2. Đối chiếu Tài liệu hiện có với Mã nguồn
- **`README.md` & `docs/PROJECT_MAP.md`:** Lỗi thời nhiều điểm (vẫn ghi `dev:test`/`dev:real` port 3001/3000, vẫn liệt kê `AdminAccountsPage.tsx` & `ResidentProfilePage.tsx` đã xóa, thiếu `/notifications` & `POST /api/auth/demo-sessions`, ghi sai số category là 13 thay vì 11+Khác, ghi sai dataset 2 BQL/128 users/~95% approved).
- **`backend/README.md`:** Mục 6 Cases A/B/C thiếu migration `20261209000000`; mục 8 thiếu `IdempotencyRecord` cleanup; bảng troubleshooting còn nhắc `prisma db push`.
- **`docs/api-notifications.md`:** Lỗi thời nghiêm trọng (thiếu `targetRoomId`, sai quy tắc lọc `TECHNICIAN`, sai trạng thái `expirySweepTimer`, thiếu `room:id:<roomId>`, `activity:new`, `auth:revoked`).
- **`docs/api-media.md`:** Lệch mã lỗi `500` vs thực tế `503` khi thiếu `CLOUDINARY_*` ở `/access/:publicId(*)`.
- **`backend/dataset/DATA_DICTIONARY.md` & `README.md` & `reference-data/README.md`:** Sai chi tiết index (`User.isActive`, `User.phone`, `Payment.transactionCode`, `Feedback.roomId`, `Feedback.repliedById`, `Notification.targetRoomId`, `MediaAsset.publicId`), sai endpoint idempotency (`POST /invoices/:id/pay` thay vì `PUT /invoices/:id/status`), sai quy mô dataset (`127 users`, `1 BQL`, `444 payments`, `11 categories`).
- **`demo.md`:** Khớp gần như đầy đủ với mã nguồn hiện tại sau các đợt tinh gọn giao diện gần đây.

### 2.3. Danh mục Lỗi & Nợ Kỹ Thuật Ưu Tiên (Verified Defect Register)

#### Nhóm Critical / High (Bắt buộc xử lý sớm ở Prompt 2–3)
1. **`DEF-01` [Critical — Security]** `backend/src/modules/auth/handlers/auth-session.handlers.ts:384` — `POST /api/auth/demo-sessions` chỉ chặn khi `NODE_ENV === 'production' && ENABLE_DEMO_MODE !== 'true'`, không chặn `staging` hoặc `NODE_ENV` chưa đặt (lệch với `isStrictSecretEnv()` trong `common/middleware/auth.ts:20-23`). Có thể cấp JWT thật cả 4 vai trò (gồm `ADMIN`) không cần mật khẩu.
2. **`DEF-02` [High — Security]** `web/src/utils/portalMode.ts:97-102` & `web/src/pages/LoginPage.tsx:289-301` — `getPortalMode()` ưu tiên `isDemoSessionActive()` (`sessionStorage`) trước `resolvePortalMode()` (`PROD === true`), làm vô hiệu hóa Fail-Closed trên build production; nút `DEMO` hiển thị ở mọi bản build.
3. **`DEF-03` [High — Authorization]** Không có Permission-based RBAC; toàn bộ backend chỉ dùng `requireRoles(...)` và `if (role === ...)`. Lệch tách quyền IT `ADMIN` giữa Frontend (`AppRoutes.tsx:76-83`) và Backend: `ADMIN` vẫn truy cập đầy đủ Tickets, Rooms, Residents (`GET`/`approve`), Feedback (`GET`), Notifications (`GET`/`POST`), Media.
4. **`DEF-04` [High — Data Semantics / Financial]** **`otherFee` bị gán nhãn và dùng như "Tiền điện"**, không có cột `electricFee` trong `schema.prisma` hay migrations. Ảnh hưởng toàn bộ chuỗi:
   - Schema & 2 DB CHECK constraints (`Invoice_fees_non_negative_check`, `Invoice_total_matches_fees_check`).
   - Backend (`invoices.validator.ts:154` gọi là "Phí khác", trong khi `invoice.generator.ts:245` comment "Tiền điện (lưu cột otherFee)").
   - Frontend: `BillingManagerPage.tsx:434-436`, `CreateInvoiceModal.tsx:152,157-158`, `BillingInvoiceTable.tsx:151`, `ResidentInvoicesPage.tsx:389-390`.
   - Báo cáo & dữ liệu lịch sử: không thể phân biệt khoản nào là điện và khoản nào là phí phát sinh khác nếu không có bước đối chiếu riêng. **Không được chỉ đổi nhãn!** (Xem kế hoạch migration tại `DOMAIN_MODEL_AND_MIGRATION_PLAN.md`).
5. **`DEF-05` [High — Accountability / Audit]** Không tồn tại bảng `AuditLog` bất biến; `Invoice` và `Payment` không lưu `createdById`, `approvedById`, `recordedById`; không có API sửa/hủy/đảo giao dịch hóa đơn (mọi điều chỉnh tài chính không thể truy vết chuẩn).
6. **`DEF-06` [High — Media Abuse]** `media-upload.service.ts:55-68` không đặt ràng buộc `max_file_size` / `allowed_formats` ở chữ ký upload Cloudinary (chỉ kiểm tra sau upload ở `/confirm`), cho phép tạo tệp rác không có trong DB; `reconcileOrphanedMediaAssets()` (`media-cleanup.service.ts:46`) là dead code, chưa chạy định kỳ.
7. **`DEF-07` [High — Business Workflow Gap]** `LoginPage.tsx:249-253` cho phép cư dân tự đăng ký (`isApproved: false`), nhưng `ResidentsPage.tsx` và `ResidentsTabSection.tsx` **không có UI duyệt/thu hồi cư dân** (`validateResidentForApproval()` là dead code) và **không có UI tạo căn hộ mới** (`ROOMS.CREATE` không được gọi).

#### Nhóm Medium (Xử lý theo lộ trình Prompts 2–6)
8. **`DEF-08` [Medium — AuthZ]** `backend/src/modules/tickets/technician-tickets.routes.ts:10-16` — `GET /api/technician/tickets/:id` và `PUT /api/technician/tickets/:id/status` không chặn `RESIDENT` (chỉ `GET /` chặn).
9. **`DEF-09` [Medium — Financial UX/Logic]** `ResidentInvoicesPage.tsx:442-467` hardcode `/vietqr-bql.png` và tên cá nhân `'DAO TRUNG HIEU'` thay vì dùng `qrData.vietQrUrl` và `qrData.accountNo`; `PaymentReconciliationModal.tsx:116-127` thiếu phương thức `VIETQR`; PR #38 chặn `PARTIALLY_PAID` ở API/UI trong khi DB/enum/dataset/filter chưa đồng bộ (`BillingFilterBar.tsx:101-104`, `BillingInvoiceTable.tsx:30-32`, `residentPortal.ts:115`).
10. **`DEF-10` [Medium — Financial Precision]** `invoices-read.handlers.ts:297` làm tròn VietQR **lên** (`remainingDec.ceil()`) trong khi `invoices-write.handlers.ts:224` từ chối mọi `paidAmount > remainingAmount` (`OVERPAYMENT`). Hóa đơn có phần thập phân VND khi chuyển đúng số tiền QR sẽ không ghi nhận được.
11. **`DEF-11` [Medium — Notifications]** Mâu thuẫn 3 chiều cho `TECHNICIAN`: `GET /api/notifications` ẩn thông báo toàn tòa (`targetRoom: null`), trong khi Socket.IO (`building:all`) đẩy realtime và `GET /api/notifications/activity` lại trả về. Thêm vào đó, `targetRoom = 'TECHNICIAN'` là magic string xung đột với `roomNumber = "TECHNICIAN"` (`rooms.validator.ts:141-151`). Trạng thái đã đọc chỉ lưu ở `localStorage` (mất khi đổi thiết bị/trình duyệt). Mở `/notifications` hoặc `/resident/notifications` tạo 2 kết nối Socket.IO song song.
12. **`DEF-12` [Medium — Room/User Consistency]** Vô hiệu hóa cư dân qua `PATCH /api/admin/users/:id/status` không đồng bộ `Room.status` về `VACANT`; `rooms.controller.ts:75,251` đếm `residentCount` thiếu điều kiện `isActive: true`.
13. **`DEF-13` [Medium — Rate Limit / Lockout]** Rate limit & account lockout chỉ nằm trong RAM (`InMemoryRateLimitStore`, không dùng được đa tiến trình); khóa theo `username`/`userId` độc lập với IP dễ bị tấn công DoS khóa tài khoản có chủ đích; `resetAdminUserPasswordHandler` không xóa khóa đăng nhập; thiếu rate limit trên `/api/media/confirm`, `/api/media/access/*`, `/api/invoices*`, `/api/rooms`, `/api/apartments/residents`.
14. **`DEF-14` [Medium — Auth Session UX]** Đổi mật khẩu trong chế độ `DEMO` (`AccountSecurityPage.tsx:166`, `ResidentSettingsModal.tsx:194`) đá người dùng về `/login` không có actor switcher; cập nhật `phone`/`email` ở `PUT /api/auth/me` không đồng bộ lại `activeUser` trong `AuthContext`/`storage`.

#### Nhóm Low-Medium / Low (Dọn dẹp xuyên suốt)
15. **`DEF-15` [Low-Med]** `tickets.validator.ts:75-77` cho phép no-op `currentStatus === targetStatus` ghi đè `completedMediaUrl` và phát spam `TICKET_UPDATED`; `invoices-write.handlers.ts:238-318` gửi `{ status: "UNPAID" }` trên hóa đơn đang `UNPAID` vẫn phát sự kiện `PAYMENT_RECORDED`; `createInvoiceHandler` cho phép lập hóa đơn cho phòng `VACANT`/`MAINTENANCE`.
16. **`DEF-16` [Low-Med]** `activity.service.ts:207-218` lọc thông báo cư dân chỉ theo chuỗi `targetRoom`, bỏ qua `targetRoomId`.
17. **`DEF-17` [Low]** `TechnicianTaskBadges.tsx:48-52` vẫn còn `<span>` rỗng không hiển thị ký tự sao (lưu ý: `TicketRatingTab.tsx` đã được sửa ở PR #39); `TicketDispatchTable.tsx:167` chỉ kiểm tra `t.mediaUrl` thay vì `getTicketIncidentMediaUrls(t)`; `LoginPage.tsx:153` kiểm tra `password.length > 100` thay vì 72 UTF-8 bytes bcrypt.
18. **`DEF-18` [Low]** `IdempotencyRecord` hết hạn chưa có job dọn định kỳ; advisory lock key ở `tickets-create.handler.ts:184-190` có thể va chạm giữa `roomId` và `residentId` khi `roomId = null`; một số filter query sai trả về lờ đi thay vì 400; `validateCreateStaffInput`/`validateCreateResidentInput` chưa chặn username dạng SĐT như `validateRegisterInput`.
19. **`DEF-19` [Low]** Dead code & phân mảnh UI: `TicketDispatchOverviewStats.tsx`, `DataTable.tsx`, `SearchFilterBar.tsx` chưa dùng; 3 trang (`AnnouncementsPage`, `FeedbackManagementPage`, `TechnicianTasksPage`) dùng CSS riêng tách rời design system chung; `DashboardPage.tsx:180-185` chứa ternary `isAdmin` chết; `PUT /api/admin/users/:id` cho phép sửa cả cư dân/admin khác ngoài phạm vi hiển thị mặc định; `backend/src/common/constants/api-endpoints.ts` lỗi thời.

> **Cập nhật sau PR #38/#39 (đã xác nhận sửa xong ở baseline `e1a47a4`):** `TechnicianTaskCard.tsx` đã hiển thị đủ `#id`, phòng, tầng, hạng mục, trạng thái, tiêu đề/mô tả; `TicketRatingTab.tsx` đã có icon sao SVG; `useActivityNotifications.ts` xóa ngay danh sách cũ khi đổi user/role/token; `NotificationBell.tsx` tự đóng khi đổi phiên; `Sidebar.tsx` highlight `/dashboard` cho route con BQL.

---

## 3. Các Chức Năng TUYỆT ĐỐI KHÔNG Triển Khai (Out of Scope)

1. **Không** đặt bể bơi.
2. **Không** đăng ký chăm sóc cây xanh.
3. **Không** danh mục đặt tiện ích chung cư (BBQ, phòng gym, sân tennis, phòng sinh hoạt cộng đồng...).
4. **Không** hệ thống đặt dịch vụ tiện ích chung chung.
5. **Không** tính năng cộng đồng cư dân, diễn đàn, mạng xã hội, bảng tin tương tác hai chiều, bình luận công khai, chat cộng đồng hoặc sự kiện cư dân (để giai đoạn sau ngoài phạm vi 10 prompt).
6. **Không** tạo module mới lặp lại chức năng Ticket.
7. **Không** xây dựng SaaS đa tòa nhà / đa dự án.
8. **Không** xây dựng phần mềm kế toán thuế, hóa đơn điện tử cơ quan thuế, hoặc ERP đầy đủ — chỉ tập trung vào quản trị kinh tế nội bộ một tòa nhà.
9. **Không** phát triển native mobile app riêng (Expo/React Native đã loại bỏ; dùng Responsive Web / PWA).
10. **Không** tuyên bố tích hợp phần cứng báo cháy hoặc tự động gọi 114/cơ quan cứu hộ khi chưa có tích hợp thực tế.

---

## 4. Đặc Tả Chức Năng Theo 8 Actor Mục Tiêu

### A. Cư dân (`RESIDENT`)
- **Hồ sơ & Bảo mật:** Xem/cập nhật thông tin liên hệ (SĐT, email), đổi mật khẩu, xem lịch sử đăng nhập & thu hồi phiên trên thiết bị khác.
- **Thông tin căn hộ & Hộ gia đình:** Xem thông tin căn hộ đang ở (số phòng, tầng, diện tích, trạng thái), danh sách thành viên hộ gia đình, hồ sơ người ở/khách thuê (trạng thái lưu trú, ngày chuyển đến/đi).
- **Phương tiện & Gửi xe:** Xem danh sách phương tiện đã đăng ký (ô tô, xe máy, xe đạp/xe điện), gửi yêu cầu đăng ký mới/hủy phương tiện, xem vị trí/mã thẻ xe khi được duyệt.
- **Hóa đơn, Thanh toán & Công nợ:** Xem hóa đơn hàng tháng tách rõ từng khoản (`Phí quản lý`, `Phí gửi xe`, `Tiền điện`, `Tiền nước`, `Phí sửa chữa có phí`, `Phí khác`), xem công nợ tổng hợp, xem chỉ số điện/nước từng kỳ (chỉ số cũ/mới, tiêu thụ, ảnh đồng hồ), xem thông tin chuyển khoản/QR thanh toán động, tải biên lai xác nhận thanh toán.
- **Ticket & Sửa chữa có phí:** Một cổng thống nhất hỗ trợ 2 loại:
  - Loại A (`BUILDING_MAINTENANCE`): báo sự cố thuộc trách nhiệm chung cư (tối đa 5 ảnh).
  - Loại B (`PAID_REPAIR`): yêu cầu sửa chữa trong căn hộ có thu phí — xem báo giá chi tiết, **chấp nhận hoặc từ chối báo giá**, theo dõi tiến độ, xem ảnh trước/sau, nghiệm thu & đánh giá 1–5 sao hoặc yêu cầu sửa lại.
- **Khẩn cấp độc lập:** Nút **SOS** và nút **Báo cháy** (tách biệt hoàn toàn khỏi Ticket, kèm xác nhận nhanh chống bấm nhầm và ghi chú vị trí/tình trạng ngắn).
- **Thông báo & Tài liệu:** Xem thông báo chung/riêng căn hộ (lưu trạng thái đã đọc trên server), xem và tải tài liệu/nội quy/biểu phí công khai của tòa nhà.

### B. Quản lý / Admin (`ADMIN`)
- **Dashboard toàn tòa nhà:** Tổng hợp KPI vận hành (sự cố mở/quá hạn SLA, SOS/báo cháy đang xử lý, tỷ lệ lấp đầy căn hộ, tổng công nợ, nhân sự theo bộ phận, bảo trì sắp đến hạn).
- **Quản trị nhân sự & phân quyền:** Tạo tài khoản nhân viên cá nhân (không dùng chung), cập nhật hồ sơ nhân viên (`StaffProfile`), gán/đổi `StaffDepartment`, cấp/thu hồi quyền chi tiết (override per-user), khóa/mở khóa tài khoản, reset mật khẩu (tự động xóa lockout và buộc đổi MK lần đầu).
- **Quản trị căn hộ & cư dân:** Giám sát toàn bộ căn hộ, cư dân, hộ gia đình, phương tiện (quyền vận hành đầy đủ theo ma trận quyền).
- **Giám sát Ticket & Work Order:** Theo dõi toàn bộ Loại A và Loại B, duyệt phạm vi, điều phối/tái phân công, giám sát SLA, mở lại phiếu khi cần.
- **Tài chính & Kinh tế nội bộ:** Giám sát doanh thu, chi phí, công nợ, ngân sách, dòng tiền; phê duyệt báo giá lớn, hóa đơn, phiếu chi và điều chỉnh/đảo giao dịch (áp dụng nguyên tắc maker-checker, lưu Audit Log bắt buộc).
- **Tài sản, Bảo trì, Kho, Nhà cung cấp, Hợp đồng & An ninh:** Giám sát xuyên suốt toàn bộ hoạt động vận hành và cảnh báo khẩn cấp.
- **Cấu hình tòa nhà (`BuildingConfig`), Báo cáo & Audit Log:** Cập nhật thông tin tòa nhà, ngân hàng, hotline khẩn cấp, SLA mặc định; xuất báo cáo; tra cứu `AuditLog` bất biến (chỉ đọc, không ai được sửa/xóa).

### C. Lễ tân / CSKH (`STAFF` + `RECEPTION`)
- **Tiếp nhận & Phân loại Ticket:** Tiếp nhận yêu cầu từ cư dân (Loại A & Loại B), phân loại hạng mục/ưu tiên, gán bộ phận xử lý hoặc chuyển Quản lý phân công/lập báo giá.
- **Quản lý hồ sơ cư dân & thủ tục căn hộ:** Tiếp nhận đăng ký cư dân mới, duyệt/cập nhật hồ sơ hộ gia đình, khách thuê, đăng ký chuyển đến (move-in) / chuyển đi (move-out), xác minh ban đầu đăng ký phương tiện.
- **Chăm sóc & Hỗ trợ cư dân:** Xử lý hòm thư góp ý/phản ánh (`Feedback`), phản hồi cư dân, đăng thông báo tòa nhà/căn hộ theo quyền, quản lý tài liệu nội quy.
- **Cảnh báo khẩn cấp:** Nhận thông báo tức thì khi có SOS/Báo cháy để phối hợp liên hệ cư dân.
- **Không được phép:** Tạo/khóa tài khoản nhân viên, đổi phân quyền, ghi nhận/sửa giao dịch tiền, duyệt phiếu chi, xem/xóa Audit Log.

### D. Kỹ thuật (`STAFF` + `TECHNICAL`)
- **Work Order & Xử lý sự cố:** Xem danh sách công việc được giao (gồm Loại A và Loại B đã được cư dân chấp nhận báo giá), nhận việc, cập nhật tiến độ, kê khai vật tư (liên kết tồn kho), tải ảnh/video trước & sau sửa chữa, báo hoàn thành.
- **Tài sản & Thiết bị:** Quản lý hồ sơ kỹ thuật thiết bị (thang máy, máy bơm, máy phát, HVAC, hệ thống điện/nước, chiếu sáng...), lịch sử hỏng hóc & sửa chữa.
- **Bảo trì định kỳ (Preventive Maintenance):** Thực hiện lịch bảo trì định kỳ theo checklist, ghi nhận kết quả kiểm tra thiết bị và tạo Work Order khi phát hiện bất thường.
- **Ghi chỉ số điện / nước:** Nhập chỉ số công tơ điện, đồng hồ nước theo căn hộ/kỳ, đính kèm ảnh chụp đồng hồ, gửi Kế toán kiểm tra chốt hóa đơn.
- **Kho & Vật tư:** Xem tồn kho, tạo phiếu đề xuất xuất vật tư gắn Work Order, báo cáo mức tồn kho tối thiểu.
- **Báo cáo kỹ thuật & Khẩn cấp:** Xuất báo cáo công việc kỹ thuật; nhận cảnh báo Báo cháy/SOS để hỗ trợ hiện trường kỹ thuật (điện/thang máy/cấp nước).
- **Không được phép:** Thu tiền/sửa hóa đơn, lập hoặc phê duyệt giá cuối cùng gửi cư dân (chỉ đề xuất kỹ thuật/ước tính vật tư nếu được cấp quyền), quản lý nhân sự.

### E. An ninh (`STAFF` + `SECURITY`)
- **Khách ra vào:** Ghi nhận khách đến/đi (tên, CCCD/thông tin định danh tối thiểu theo chính sách bảo mật, căn hộ tiếp đón, giờ vào/ra, người xác nhận), tra cứu lịch sử khách.
- **Xác minh phương tiện:** Tra cứu biển số, căn hộ, tình trạng duyệt thẻ xe để kiểm soát ra vào hầm/cổng.
- **Tuần tra & Nhật ký an ninh:** Thực hiện lịch tuần tra theo điểm kiểm tra (checkpoint), ghi nhận nhật ký ca trực và sự cố an ninh (mức độ, vị trí, hình ảnh, hướng xử lý).
- **Ca trực:** Xem lịch ca trực, chấm nhận ca/bàn giao ca.
- **Tiếp nhận SOS & Báo cháy (Ưu tiên cao nhất):** Nhận cảnh báo realtime kèm thông tin cư dân/căn hộ/SĐT ngay lập tức, bấm xác nhận tiếp nhận (`ACKNOWLEDGED`), chuyển `RESPONDING`, cập nhật biên bản xử lý và kết thúc (`RESOLVED` hoặc `FALSE_ALARM` có ghi chú lý do bắt buộc).
- **Không được phép:** Xem hóa đơn/công nợ/chi phí, sửa hồ sơ tài chính, quản lý nhân sự.

### F. Kế toán (`STAFF` + `ACCOUNTING`)
- **Biểu phí & Chỉ số đầu vào:** Cấu hình biểu phí (phí quản lý theo m², phí gửi xe theo loại xe, đơn giá bậc thang điện/nước, phí dịch vụ khác có hiệu lực theo ngày); kiểm tra & duyệt chỉ số điện/nước do Kỹ thuật ghi.
- **Hóa đơn & Thu phí:** Lập hóa đơn định kỳ (hàng loạt hoặc từng căn hộ, tách rõ `managementFee`, `parkingFee`, `electricFee`, `waterFee`, `repairFee` liên kết Ticket Loại B, `otherFee`), quản lý lịch thu & hạn thanh toán, xử lý công nợ quá hạn.
- **Thanh toán & Đối soát:** Ghi nhận thanh toán (`VIETQR`, `BANK_TRANSFER`, `CASH`), đối chiếu mã giao dịch duy nhất, lập phiếu điều chỉnh/đảo giao dịch (`PaymentReversal` / `CreditNote`) khi sai sót (phải có lý do & duyệt theo hạn mức, **không xóa cứng giao dịch**).
- **Chi phí, Nhà cung cấp, Ngân sách & Dòng tiền:** Lập phiếu chi (gắn nhà cung cấp/hợp đồng), theo dõi ngân sách theo hạng mục & tháng, theo dõi dòng tiền thu–chi thực tế.
- **Báo cáo tài chính nội bộ:** Xuất báo cáo doanh thu, công nợ theo tuổi nợ (aging), thu–chi, ngân sách vs thực tế (CSV/XLSX/PDF ở giai đoạn sau).
- **Kiểm soát nội bộ (Maker-Checker):** Tách người lập (`createdById`), người duyệt (`approvedById`), người ghi nhận thu tiền (`recordedById`); khóa kỳ kế toán sau khi chốt. Không làm phần mềm thuế/ERP đầy đủ.

### G. Vận hành (`STAFF` + `OPERATIONS`)
- **Công việc định kỳ & Checklist:** Lập và thực hiện checklist vệ sinh, kiểm tra khu vực chung (hành lang, sảnh, thang máy, hầm xe, sân thượng, phòng rác), theo dõi tiến độ hoàn thành.
- **Lịch vận hành & Ca trực:** Lập lịch ca trực, phân công nhiệm vụ nhân viên (lễ tân/vận hành/an ninh theo quyền), theo dõi tỷ lệ hoàn thành.
- **Nhà cung cấp & Hợp đồng dịch vụ:** Quản lý hồ sơ nhà cung cấp (vệ sinh, bảo trì thang máy, diệt côn trùng, bảo vệ...), hợp đồng dịch vụ, hạn gia hạn, cảnh báo sắp hết hạn, đánh giá chất lượng dịch vụ.
- **Báo cáo vận hành:** Tổng hợp hiệu suất công việc định kỳ, checklist lỗi và hợp đồng sắp đáo hạn.
- **Không được phép:** Sửa/duyệt giao dịch tiền, xóa Audit Log, quản trị phân quyền nhân viên.

### H. Ban quản trị (`BQT` — Actor độc lập tùy chọn)
- **Tính chất:** KHÔNG phải phòng ban nhân viên dưới BQL; là tài khoản giám sát độc lập được Admin kích hoạt khi tòa nhà có BQT sử dụng hệ thống.
- **Quyền giám sát:** Xem dashboard tóm tắt vận hành & tài chính toàn tòa nhà, báo cáo thu–chi/công nợ/ngân sách/dòng tiền, danh sách hợp đồng & nhà cung cấp, báo cáo bảo trì & SLA Ticket, nhật ký cảnh báo khẩn cấp, và tra cứu Audit Log tóm tắt (không sửa dữ liệu vận hành hàng ngày).
- **Phê duyệt có cấu hình:** Phê duyệt các hạng mục vượt hạn mức (ví dụ phiếu chi lớn, ngân sách năm, hợp đồng mới) khi hệ thống bật cờ yêu cầu duyệt BQT.
- **Không bao gồm:** Tính năng cộng đồng, diễn đàn, bình luận cư dân hay mạng xã hội.

---

## 5. Đặc Tả Các Workflow Nghiệp Vụ Cốt Lõi

### 5.1. Quy trình Ticket Thống Nhất (Loại A & Loại B)

```mermaid
flowchart TD
    A["Cư dân gửi yêu cầu (Ticket)"] --> B{"Phân loại bởi Lễ tân/BQL"}
    B -->|"Loại A: BUILDING_MAINTENANCE"| C["Phân công Kỹ thuật (ASSIGNED)"]
    C --> D["Kỹ thuật nhận việc (IN_PROGRESS)"]
    D --> E["Cập nhật vật tư & ảnh trước/sau"]
    E --> F["Báo hoàn thành (COMPLETED)"]
    F --> G{"Cư dân nghiệm thu"}
    G -->|"Chấp nhận + đánh giá"| H["CLOSED"]
    G -->|"Từ chối"| D

    B -->|"Loại B: PAID_REPAIR"| Q1["Kiểm tra phạm vi & lập báo giá (PENDING_QUOTE -> QUOTED)"]
    Q1 --> Q2{"Cư dân phản hồi báo giá"}
    Q2 -->|"Từ chối"| Q3["QUOTE_REJECTED / CANCELLED"]
    Q2 -->|"Chấp nhận (lưu bằng chứng + timestamp)"| Q4["QUOTE_APPROVED -> Tạo/Mở Work Order (ASSIGNED)"]
    Q4 --> D2["Kỹ thuật xử lý (IN_PROGRESS)"] --> F2["Hoàn thành (COMPLETED)"] --> G2{"Cư dân nghiệm thu"}
    G2 -->|"Chấp nhận"| INV["Tạo khoản phải thu / liên kết Invoice (repairFee)"] --> H
    G2 -->|"Từ chối"| D2
```

- **Quy tắc bất biến cho Loại B (`PAID_REPAIR`):**
  1. **Nghiêm cấm** bắt đầu công việc sửa chữa có phí (`ASSIGNED`/`IN_PROGRESS`) khi chưa có `TicketQuote.status = APPROVED` do chính cư dân tạo phiếu (hoặc chủ hộ hợp lệ của căn hộ đó) xác nhận.
  2. **Nghiêm cấm** tạo hóa đơn/khoản thu liên kết (`Invoice` / `InvoiceLineItem`) khi báo giá chưa được chấp nhận và công việc chưa hoàn thành nghiệm thu (trừ khoản đặt cọc nếu quy chế tòa nhà sau này cấu hình tường minh — mặc định **không** thu trước).
  3. Báo giá phải có phiên bản (`version`), hạn hiệu lực (`validUntil`), chi tiết nhân công/vật tư, tổng tiền `Decimal(12,2)`, người lập, người duyệt (nếu vượt ngưỡng).
- **Thuộc tính chung bắt buộc:** `ticketType` (`BUILDING_MAINTENANCE` | `PAID_REPAIR`), `priority` (`LOW` | `MEDIUM` | `HIGH` | `URGENT`), `slaDueAt`, `firstResponseAt`, `assignedAt`, `startedAt`, `completedAt`, `closedAt`, `cancelledAt`, `cancellationReason`, bảng lịch sử `TicketHistory` (ghi mọi chuyển trạng thái, đổi thợ, ghi chú nội bộ/công khai).
- **Trạng thái hủy rõ ràng:** Tách `CANCELLED` khỏi `CLOSED` để không làm sai lệch báo cáo tỷ lệ hoàn thành & đánh giá.

### 5.2. Cảnh báo khẩn cấp (`SOS` & `FIRE_ALARM`)
- **Độc lập hoàn toàn khỏi Ticket** (`EmergencyAlert`).
- **Luồng trạng thái:** `ACTIVE` → `ACKNOWLEDGED` (ai xác nhận, lúc nào) → `RESPONDING` → `RESOLVED` hoặc `FALSE_ALARM` (bắt buộc nhập ghi chú xác minh).
- **Tự động đính kèm:** `triggeredById`, `roomId` (tự suy ra từ hồ sơ user ở backend, không tin client), SĐT liên hệ, thời điểm kích hoạt (`createdAt`), vị trí bổ sung nếu cư dân nhập.
- **Thông báo tức thì:** Phát sự kiện Socket.IO ưu tiên cao + `Notification` khẩn tới tất cả nhân sự trực thuộc **An ninh (`SECURITY`)**, **Quản lý (`ADMIN`)** và **Lễ tân (`RECEPTION`)** (và **Kỹ thuật** đối với `FIRE_ALARM`).
- **Chống bấm nhầm & Chống lạm dụng:** Có xác nhận nhấn-giữ hoặc hộp thoại 2 giây ở UI (nhưng vẫn cực nhanh cho tình huống thật), rate-limit riêng hợp lý (không chặn oan khi khẩn cấp), **không bao giờ tự động xóa** lịch sử cảnh báo.
- **Tuyên bố trung thực:** Hệ thống chỉ cảnh báo trong phần mềm tới các bộ phận nội bộ tòa nhà. **Không có tích hợp phần cứng tủ báo cháy, cảm biến khói, hay tự động kết nối cơ quan PCCC 114/Cứu hộ.** UI phải hiển thị rõ số hotline khẩn cấp (114, 113, 115) bên cạnh nút.

### 5.3. Chu trình Tài chính nội bộ & Kinh tế tòa nhà
1. **Biểu phí (`FeeTariff`)** → quy định đơn giá theo loại phí & thời điểm hiệu lực.
2. **Chỉ số điện/nước (`UtilityMeter` & `UtilityReading`)** → Kỹ thuật ghi, đính kèm ảnh, Kế toán duyệt.
3. **Lập hóa đơn (`Invoice` + `InvoiceLineItem`)** → `DRAFT` → `ISSUED` (khóa chỉnh sửa trực tiếp các cột tiền sau khi phát hành; tách rõ `electricFee` và `otherFee` và `repairFee`).
4. **Thanh toán (`Payment`)** → Hỗ trợ cấu hình chế độ **thu đủ 1 lần** (mặc định theo PR #38) hoặc bật `allowPartialPayment` theo cấu hình `BuildingConfig` khi tòa nhà cần; luôn bắt buộc `recordedById`, `transactionCode` duy nhất, `Idempotency-Key`, khóa `FOR UPDATE`.
5. **Điều chỉnh / Hoàn tiền / Đảo giao dịch (`PaymentReversal` / `InvoiceAdjustment`)** → Maker-Checker (Kế toán lập, Admin/Trưởng kế toán duyệt), không xóa cứng `Payment` hoặc `Invoice` đã phát hành.
6. **Chi phí (`ExpenseVoucher`), Nhà cung cấp (`Vendor`), Hợp đồng (`Contract`), Ngân sách (`Budget`)** → Quy trình `DRAFT` → `PENDING_APPROVAL` → `APPROVED` → `PAID` (tùy ngưỡng có thể yêu cầu `BQT` duyệt).
7. **Khóa kỳ (`AccountingPeriod`)** → Ngăn sửa lùi ngày sau khi chốt sổ tháng.

---

## 6. Đặc Tả Các Module Dùng Chung

| Module | Mục đích & Yêu cầu tối thiểu |
| :--- | :--- |
| **Tài sản & Thiết bị (`Asset`)** | Mã tài sản, nhóm thiết bị, vị trí, nhà cung cấp, bảo hành, tình trạng vận hành, gắn với Work Order và lịch sử sửa chữa. |
| **Bảo trì định kỳ (`PreventiveMaintenancePlan` / `Run`)** | Tần suất (tuần/tháng/quý/năm), checklist chuẩn, thiết bị áp dụng, nhắc hạn tự động, tự sinh Work Order khi phát hiện lỗi. |
| **Work Order (mở rộng trên `Ticket` + `WorkOrderTask`)** | Không tạo module trùng với Ticket; hỗ trợ công việc nội bộ (không gắn cư dân) và công việc từ Ticket Loại A/B/bảo trì định kỳ. |
| **Kho & Vật tư (`InventoryItem`, `StockTransaction`)** | Danh mục vật tư, đơn vị tính, tồn kho hiện tại, định mức tối thiểu, phiếu nhập/xuất/điều chỉnh gắn Work Order hoặc nhà cung cấp, không cho âm kho. |
| **Nhà cung cấp & Hợp đồng (`Vendor`, `Contract`)** | Thông tin liên hệ, MST/tài khoản, phạm vi dịch vụ, thời hạn hợp đồng, giá trị, tệp đính kèm, cảnh báo sắp hết hạn (30/60 ngày). |
| **Ca trực & Nhiệm vụ (`ShiftSchedule`, `OperationalTask`, `ChecklistTemplate/Run`)** | Ca trực An ninh/Kỹ thuật/Lễ tân/Vận hành, bàn giao ca, checklist vệ sinh & khu vực chung. |
| **Khách & Phương tiện (`VisitorLog`, `Vehicle`, `HouseholdMember`)** | Quản lý người ra vào, thành viên hộ gia đình, khách thuê, đăng ký & xác minh phương tiện, trạng thái duyệt. |
| **Chỉ số điện / nước (`UtilityMeter`, `UtilityReading`)** | Theo căn hộ/khu vực chung, loại (`ELECTRIC`/`WATER`), chỉ số cũ/mới (kiểm tra `new >= old`), ảnh đồng hồ, trạng thái duyệt. |
| **Doanh thu, Chi phí, Ngân sách, Công nợ** | Tổng hợp từ `Invoice`/`Payment`/`ExpenseVoucher`/`Budget`, báo cáo tuổi nợ (0–30, 31–60, 61–90, >90 ngày), khóa kỳ kế toán. |
| **Báo cáo & Xuất dữ liệu** | Báo cáo theo vai trò (vận hành, kỹ thuật, an ninh, tài chính, cư dân); xuất CSV/XLSX có kiểm soát quyền `*.export` và ghi `AuditLog`. |
| **Notification Center (nâng cấp)** | Lưu trạng thái đã đọc trên DB (`NotificationRead`), tách rõ `recipientScope` thay cho magic string `'TECHNICIAN'`, **1 kết nối Socket.IO duy nhất** dùng chung toàn app. |
| **Audit Log (`AuditLog`)** | Bảng chỉ thêm (append-only) lưu `actorUserId`, `action`, `entityType`, `entityId`, `beforeData`, `afterData`, `ipAddress`, `userAgent`, `requestId`, `createdAt`. Cấm API sửa/xóa. |
| **Account Security (`UserSession` / Password Reset)** | Phiên đăng nhập theo thiết bị (cho phép thu hồi từng phiên), buộc đổi MK sau reset, xóa lockout khi Admin reset, chính sách MK an toàn (bcrypt ≤ 72 bytes UTF-8). |
| **System Settings (`BuildingConfig`)** | Cấu hình duy nhất cho 1 tòa nhà: thông tin chung, ngân hàng thanh toán, SLA mặc định, ngưỡng duyệt chi phí/báo giá, chính sách thu tiền (1 lần hay từng phần), hotline khẩn cấp. |
| **Sao lưu & Khôi phục** | Hướng dẫn & script `pg_dump` / `pg_restore` kiểm thử định kỳ, mã hóa bản sao lưu, quy trình khôi phục RPO/RTO mục tiêu. |
| **Responsive Web / PWA** | Mobile-first cho cư dân, desktop-first responsive cho nhân sự, `manifest.json` + service worker cache shell tĩnh an toàn (không cache API chứa PII/JWT). |

---

## 7. Tiêu Chí Nghiệm Thu Cấp Sản Phẩm (Acceptance Criteria)

1. **Không còn lỗ hổng phân quyền/demo mode:** `POST /api/auth/demo-sessions` bị khóa hoàn toàn trên mọi môi trường không phải `development`/`test` (fail-closed); `portalMode.ts` không cho phép ghi đè production build; 100% endpoint backend thực thi kiểm tra quyền theo permission + ownership/scope.
2. **Bảo toàn dữ liệu tuyệt đối khi migration:** Migration `Role` cũ → `ADMIN/STAFF/RESIDENT/BQT` + `StaffDepartment` và migration `electricFee` giữ nguyên 100% ID người dùng, mật khẩu hash, trạng thái, quan hệ khóa ngoại và tổng tiền hóa đơn lịch sử.
3. **Không tồn tại tính năng bị loại trừ:** Không có đặt bể bơi, chăm sóc cây xanh, đặt tiện ích, diễn đàn/cộng đồng/chat/sự kiện cư dân trong schema, API hoặc UI.
4. **Tính toàn vẹn tài chính:** Tách bạch rõ `electricFee` và `otherFee`; mọi thao tác tạo hóa đơn, thu tiền, điều chỉnh, chi phí đều lưu người thực hiện, áp dụng `Prisma.Decimal(12,2)`, DB CHECK constraints và ghi `AuditLog`.
5. **Gate bắt buộc của sửa chữa có phí:** Không thể tạo công việc sửa chữa có phí đang chạy hoặc phát hành hóa đơn sửa chữa nếu chưa có xác nhận `APPROVED` của cư dân.
6. **Cảnh báo khẩn cấp đáng tin cậy:** SOS và Báo cháy ghi nhận độc lập, đẩy realtime tới An ninh/Quản lý/Lễ tân, có quy trình tiếp nhận–xử lý–kết thúc và hiển thị tuyên bố rõ không tích hợp phần cứng PCCC/114.
7. **Chất lượng kiểm thử & CI:** Tất cả bộ test unit, integration PostgreSQL 16 (role ít quyền `test_app_user`), dataset validation, frontend tests, build và GitHub Actions CI đều PASS; không dùng dữ liệu giả hay fallback lặng lẽ khi API lỗi.
