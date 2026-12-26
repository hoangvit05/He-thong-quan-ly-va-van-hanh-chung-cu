# KIẾN TRÚC THÔNG TIN & ĐẶC TẢ UX/UI (INFORMATION ARCHITECTURE)

> **Phiên bản baseline mã nguồn:** `e1a47a41a2e047310fd292256913807c53ee5841`
> **Phạm vi:** Một tòa chung cư quy mô vừa — Unified Responsive Web Portal (Desktop-first responsive cho nhân sự, Mobile-first cho cư dân, định hướng PWA).
> **Nguyên tắc cốt lõi:** Thiết kế theo **nhiệm vụ thường xuyên của từng actor** và **permission-driven navigation** (menu/nút sinh tự động từ `effectivePermissions` ở Backend — chỉ mang tính UX, không thay thế phân quyền API).

---

## 1. Nguyên Tắc Thiết Kế UX/UI Thống Nhất

1. **Thiết kế theo ngữ cảnh thiết bị:**
   - **Cư dân (`RESIDENT`):** Mobile-first (dễ thao tác bằng 1 tay trên điện thoại, touch target `>= 44×44px`, bottom navigation bar ở mobile cho 4–5 mục chính + nút SOS/Báo cháy truy cập nhanh rõ ràng nhưng có bước chống bấm nhầm).
   - **Nhân sự BQL & BQT:** Desktop-first responsive (bảng dữ liệu rộng có cuộn ngang an toàn, bộ lọc gọn trên thanh công cụ, slide-over drawer menu trên tablet/mobile).
2. **Thống nhất Design System (xóa bỏ phân mảnh hiện tại):**
   - Hợp nhất 3 trang đang dùng CSS tách biệt (`AnnouncementsPage`, `FeedbackManagementPage`, `TechnicianTasksPage`) và các inline `style={{...}}` nặng (`BillingManagerPage`, `TicketDispatchPage`) về bộ component chung `web/src/components/common/` (`FeatureHeader`, `StatCard`, `DataTable`, `SearchFilterBar`, `Pagination`, `Modal`, `ConfirmDialog`, `Badge`, `AlertBanner`, `EmptyState`, `LoadingSpinner`, `SecureMediaViewer`).
   - Chuẩn hóa typography (`Be Vietnam Pro`), thang spacing 4px/8px, bán kính bo góc, shadow và **hệ thống màu ngữ nghĩa theo bộ phận** (`ADMIN`: slate/rose, `RECEPTION`: blue, `TECHNICAL`: emerald, `SECURITY`: amber/red cho khẩn cấp, `ACCOUNTING`: teal/emerald, `OPERATIONS`: indigo, `BQT`: purple, `RESIDENT`: sky).
3. **Thành phần bắt buộc trên mọi trang nghiệp vụ:**
   - **Breadcrumb** nhất quán (`Tổng quan / Ticket & Work Order / #123`).
   - **Tìm kiếm, lọc, sắp xếp & phân trang** đồng bộ với query params URL (dễ bookmark/chia sẻ/refresh mà không mất bộ lọc).
   - **Trang/Panel chi tiết có Timeline & Lịch sử** (`TicketHistory`, lịch sử thanh toán, `AuditLog` bản ghi).
   - **Form validation rõ ràng** khớp validator backend (hiển thị lỗi ngay dưới trường nhập, hỗ trợ bcrypt ≤ 72 bytes UTF-8, chặn double-submit bằng lock + `Idempotency-Key` cho thao tác tiền/Ticket/báo giá).
   - **Đủ 4 trạng thái UI:** `Loading` (skeleton/spinner), `Empty` (thông điệp + CTA gợi ý), `Error` (mã lỗi/Retry/requestId thân thiện), `Success` (toast/banner rõ ràng).
   - **Xác nhận bắt buộc (`ConfirmDialog`)** cho hành động nhạy cảm/nguy hiểm: khóa tài khoản, reset MK, duyệt/hủy báo giá, phát hành/hủy hóa đơn, đảo giao dịch, đóng `FALSE_ALARM`, chốt kỳ kế toán.
   - **Accessibility (WCAG 2.2 AA):** Focus ring rõ, `aria-label` đầy đủ cho icon-only buttons, độ tương phản `>= 4.5:1`, trap phím `Escape` đúng tầng modal/lightbox.
4. **Sửa các bất tiện điều hướng hiện tại (`e1a47a4`):**
   - Đưa `/tickets/dispatch` và `/feedback` ra **menu rõ ràng** thay vì chỉ giấu trong modal của `DashboardPage`.
   - Hiển thị nút **Đăng xuất** trực quan ở footer Sidebar / menu tài khoản (không bắt buộc mở icon bánh răng `Cài đặt` mới thấy nút đăng xuất).
   - Dùng **1 kết nối Socket.IO duy nhất** trong `RealtimeProvider` cấp App (xóa bỏ lỗi mở 2 kết nối song song ở `/notifications` và `/resident/notifications`).
   - Đồng bộ trạng thái đã đọc từ server (`NotificationRead`) thay cho `localStorage`.

---

## 2. Sơ Đồ Trang Đầy Đủ (Sitemap & Breadcrumb)

| Route | Tên trang | Breadcrumb gốc | Quyền tối thiểu (Backend) | Actor sử dụng chính | Loại trang |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `/login` | Đăng nhập / Đăng ký cư dân | — | Public | Tất cả (nút `DEMO` chỉ có ở `dev`/`test`) | Auth |
| `/unauthorized` | Không có quyền truy cập (403) | — | Public | Tất cả | System |
| `/dashboard` | Bàn làm việc theo vai trò | Tổng quan | Đã đăng nhập | Cả 8 actor (render dashboard riêng) | Dashboard |
| `/notifications` | Trung tâm thông báo (2 cột + nút `Đi tới`) | Thông báo | Đã đăng nhập | Cả 8 actor | Master-Detail |
| `/account` | Hồ sơ, Bảo mật & Phiên đăng nhập | Cá nhân | Đã đăng nhập | Cả 8 actor | Settings |
| **Quản trị & Tổ chức** | | | | | |
| `/admin/staff` | Nhân sự, Phòng ban & Phân quyền | Quản trị / Nhân sự | `users.view` | `ADMIN`, `BQT` (chỉ xem nếu C) | List + Drawer |
| `/admin/staff/permissions` | Ma trận quyền & Override cá nhân | Quản trị / Phân quyền | `users.manage_permissions` | `ADMIN` | Matrix |
| `/admin/settings` | Cấu hình tòa nhà (`BuildingConfig`) | Quản trị / Cấu hình | `settings.view` | `ADMIN`, `BQT` (chỉ xem) | Form |
| `/admin/audit-logs` | Nhật ký kiểm toán bất biến | Quản trị / Audit Log | `audit_logs.view` | `ADMIN`, `BQT` (tóm tắt) | Table + Diff |
| **Căn hộ, Cư dân & An ninh** | | | | | |
| `/rooms` | Danh mục căn hộ (gồm tạo mới/sửa/archive) | Căn hộ & Cư dân / Căn hộ | `rooms.view` | `ADMIN`, `RECEPTION`, `TECHNICAL`, `SECURITY`, `ACCOUNTING`, `OPERATIONS`, `BQT` | Table + Detail |
| `/residents` | Cư dân, Duyệt đăng ký & Chuyển đến/đi | Căn hộ & Cư dân / Cư dân | `residents.view` | `ADMIN`, `RECEPTION` | Tabs + Detail |
| `/households` | Hộ gia đình & Khách thuê | Căn hộ & Cư dân / Hộ gia đình | `households.view` | `ADMIN`, `RECEPTION` | Table + Detail |
| `/vehicles` | Phương tiện & Thẻ gửi xe | Căn hộ & Cư dân / Phương tiện | `vehicles.view` | `ADMIN`, `RECEPTION`, `SECURITY`, `ACCOUNTING` | Table + Approval |
| `/security/visitors` | Khách ra vào | An ninh / Khách ra vào | `visitors.view` | `ADMIN`, `RECEPTION`, `SECURITY` | Log + Check-in |
| `/security/patrols` | Tuần tra & Nhật ký an ninh | An ninh / Tuần tra | `security_logs.view` | `ADMIN`, `SECURITY`, `OPERATIONS` (view), `BQT` (view) | Log + Checklist |
| `/emergency` | **Trung tâm SOS & Báo cháy** | Khẩn cấp | `emergency.view` | `ADMIN`, `SECURITY`, `RECEPTION`, `TECHNICAL` (FIRE), `OPERATIONS`, `BQT` | Realtime Queue |
| **Ticket, Báo giá & Work Order** | | | | | |
| `/tickets` | Tất cả Ticket (Loại A & Loại B) | Sự cố & Sửa chữa | `tickets.view` | `ADMIN`, `RECEPTION`, `OPERATIONS` (view), `BQT` (tóm tắt) | Table + Filter |
| `/tickets/:id` | Chi tiết Ticket, Timeline, Báo giá & Media | Sự cố & Sửa chữa / `#id` | `tickets.view` | Theo scope | Detail + Timeline |
| `/quotes` | Quản lý báo giá sửa chữa có phí (Loại B) | Sự cố & Sửa chữa / Báo giá | `quotes.view` | `ADMIN`, `RECEPTION`, `ACCOUNTING`, `TECHNICAL` (O), `BQT` (C) | Table + Builder |
| `/work-orders` | Công việc Kỹ thuật (Work Order) | Kỹ thuật / Work Order | `workorders.view` | `ADMIN`, `TECHNICAL`, `RECEPTION` (view), `OPERATIONS` (view) | Cards/Table + Detail |
| **Tài sản, Bảo trì, Kho & Vận hành** | | | | | |
| `/assets` | Tài sản & Thiết bị tòa nhà | Kỹ thuật / Thiết bị | `assets.view` | `ADMIN`, `TECHNICAL`, `ACCOUNTING` (view), `OPERATIONS`, `BQT` | Table + Detail |
| `/maintenance` | Bảo trì định kỳ (PM Plans & Runs) | Kỹ thuật / Bảo trì định kỳ | `maintenance.view` | `ADMIN`, `TECHNICAL`, `OPERATIONS` (view), `BQT` (view) | Calendar + Checklist |
| `/inventory` | Kho & Vật tư kỹ thuật | Kỹ thuật / Kho vật tư | `inventory.view` | `ADMIN`, `TECHNICAL`, `ACCOUNTING`, `OPERATIONS` | Table + Tx Form |
| `/meters` | Chỉ số điện / nước | Kỹ thuật / Chỉ số điện nước | `meters.view` | `ADMIN`, `TECHNICAL`, `ACCOUNTING` | Grid + Photo |
| `/operations/checklists` | Checklist vệ sinh & khu vực chung | Vận hành / Checklist | `checklists.view` | `ADMIN`, `OPERATIONS`, `TECHNICAL`, `SECURITY` | Template + Run |
| `/operations/shifts` | Lịch ca trực & Bàn giao ca | Vận hành / Ca trực | `shifts.view` | `ADMIN`, `OPERATIONS`, `SECURITY`, `RECEPTION`, `TECHNICAL` | Weekly Matrix |
| `/vendors` | Nhà cung cấp dịch vụ | Đối tác / Nhà cung cấp | `vendors.view` | `ADMIN`, `OPERATIONS`, `ACCOUNTING`, `BQT` | Table + Detail |
| `/contracts` | Hợp đồng dịch vụ & Cảnh báo hạn | Đối tác / Hợp đồng | `contracts.view` | `ADMIN`, `OPERATIONS`, `ACCOUNTING`, `BQT` | Table + Detail |
| **Tài chính Nội bộ** | | | | | |
| `/finance/tariffs` | Biểu phí & Đơn giá | Tài chính / Biểu phí | `tariffs.view` | `ADMIN`, `ACCOUNTING`, `RECEPTION` (view), `BQT` | Table + History |
| `/billing` | Hóa đơn, Thu phí & Đối soát | Tài chính / Hóa đơn | `invoices.view` | `ADMIN`, `ACCOUNTING`, `BQT` (tổng hợp) | Table + Modals |
| `/finance/debt` | Công nợ & Tuổi nợ (Aging) | Tài chính / Công nợ | `invoices.view` | `ADMIN`, `ACCOUNTING`, `BQT` | Summary + Export |
| `/finance/expenses` | Phiếu chi & Phê duyệt chi | Tài chính / Phiếu chi | `expenses.view` | `ADMIN`, `ACCOUNTING`, `OPERATIONS` (O), `BQT` | Table + Approval |
| `/finance/budgets` | Ngân sách & Dòng tiền | Tài chính / Ngân sách | `budgets.view` | `ADMIN`, `ACCOUNTING`, `BQT` | Chart + Matrix |
| `/finance/periods` | Khóa kỳ kế toán | Tài chính / Khóa kỳ | `accounting_periods.close` | `ADMIN`, `ACCOUNTING` (C) | Table + Confirm |
| **Giao tiếp, Tài liệu & Báo cáo** | | | | | |
| `/feedback` | Góp ý / Phản ánh cư dân | Hỗ trợ / Góp ý | `feedback.view` | `ADMIN`, `RECEPTION`, `BQT` (view) | Table + Reply |
| `/announcements` | Quản lý thông báo tòa nhà | Hỗ trợ / Thông báo | `notifications.create` | `ADMIN`, `RECEPTION`, `OPERATIONS`, `ACCOUNTING` (C), `SECURITY` (C) | Table + Composer |
| `/documents` | Tài liệu & Nội quy tòa nhà | Hỗ trợ / Tài liệu | `documents.view` | Cả 8 actor (`RESIDENT` chỉ xem bản công khai) | List + Download |
| `/reports` | Trung tâm báo cáo & Xuất dữ liệu | Báo cáo | `reports.view` | `ADMIN`, `ACCOUNTING`, `OPERATIONS`, `TECHNICAL` (O), `SECURITY` (O), `RECEPTION` (O), `BQT` | Dashboard + Export |
| **Cổng Cư dân (Mobile-First)** | | | | | |
| `/resident/home` | Trang chủ cư dân (tổng quan + SOS/Báo cháy) | Trang chủ | `RESIDENT` | `RESIDENT` | Mobile Home |
| `/resident/apartment` | Căn hộ, Hộ gia đình, Khách thuê & Xe | Căn hộ | `RESIDENT` | `RESIDENT` | Tabs |
| `/resident/tickets` | Sự cố, Sửa chữa có phí & Duyệt báo giá | Sửa chữa | `RESIDENT` | `RESIDENT` | Tabs (`Tạo mới`, `Báo giá`, `Nghiệm thu`, `Lịch sử`) |
| `/resident/invoices` | Hóa đơn, Chỉ số điện nước, Công nợ & QR | Hóa đơn | `RESIDENT` | `RESIDENT` | Cards + Detail |
| `/resident/emergency` | Nút **SOS** & **Báo cháy** (+ hotline 114/113/115) | Khẩn cấp | `emergency.trigger` | `RESIDENT` | Dedicated Alert |
| `/resident/feedback` | Góp ý của tôi | Góp ý | `RESIDENT` | `RESIDENT` | Form + List |
| `/resident/notifications` | Bảng tin tòa nhà | Thông báo | `RESIDENT` | `RESIDENT` | List + Detail |
| `/resident/documents` | Nội quy & Tài liệu công khai | Tài liệu | `documents.view` | `RESIDENT` | List |

> **Xác nhận ngoài phạm vi:** Sitemap **không** chứa bất kỳ route nào cho đặt bể bơi, chăm sóc cây xanh, đặt tiện ích, diễn đàn, cộng đồng hay chat cư dân.

---

## 3. Cấu Trúc Menu Động Theo Từng Actor (Sidebar Grouped by Domain)

| Actor | Nhóm menu & Các mục hiển thị chính |
| :--- | :--- |
| **`ADMIN` (Quản lý)** | **Tổng quan:** Bàn làm việc, Trung tâm Khẩn cấp<br>**Nhân sự & Hệ thống:** Nhân sự & Phòng ban, Ma trận quyền, Audit Log, Cấu hình tòa nhà<br>**Căn hộ & Cư dân:** Căn hộ, Cư dân, Hộ gia đình, Phương tiện<br>**Sự cố & Kỹ thuật:** Ticket & Báo giá, Work Order, Tài sản, Bảo trì định kỳ, Kho vật tư, Chỉ số điện nước<br>**An ninh & Vận hành:** Khách ra vào, Tuần tra & Nhật ký, Ca trực, Checklist, Nhà cung cấp & Hợp đồng<br>**Tài chính & Báo cáo:** Biểu phí, Hóa đơn & Thu phí, Công nợ, Phiếu chi, Ngân sách, Khóa kỳ, Báo cáo<br>**Hỗ trợ:** Góp ý, Thông báo, Tài liệu |
| **`RECEPTION` (Lễ tân / CSKH)** | **Tổng quan:** Bàn làm việc, Cảnh báo Khẩn cấp<br>**Tiếp đón & Cư dân:** Căn hộ (xem), Cư dân & Chuyển đến/đi, Hộ gia đình, Phương tiện, Khách ra vào<br>**Hỗ trợ & Yêu cầu:** Ticket (Loại A & B), Báo giá (xem), Góp ý cư dân<br>**Truyền thông:** Thông báo, Tài liệu nội quy, Lịch trực của tôi |
| **`TECHNICAL` (Kỹ thuật)** | **Tổng quan:** Bàn làm việc, Cảnh báo Báo cháy<br>**Bảo trì & Xử lý:** Work Order của tôi, Báo giá ước tính (O), Thiết bị & Tài sản, Bảo trì định kỳ<br>**Tài nguyên & Chỉ số:** Kho vật tư, Ghi chỉ số điện/nước<br>**Nội bộ:** Lịch trực của tôi, Báo cáo kỹ thuật, Tài liệu kỹ thuật |
| **`SECURITY` (An ninh)** | **Tổng quan:** Bàn làm việc, **Trung tâm SOS & Báo cháy** (nổi bật đầu tiên)<br>**Kiểm soát:** Khách ra vào, Xác minh phương tiện, Căn hộ (xem)<br>**Tuần tra & Ca trực:** Tuần tra & Nhật ký an ninh, Lịch trực & Bàn giao ca, Báo cáo an ninh |
| **`ACCOUNTING` (Kế toán)** | **Tổng quan:** Bàn làm việc<br>**Thu phí & Hóa đơn:** Biểu phí, Duyệt chỉ số điện/nước, Hóa đơn & Thu phí, Công nợ & Tuổi nợ, Báo giá sửa chữa (Loại B)<br>**Chi phí & Đối tác:** Phiếu chi, Ngân sách & Dòng tiền, Nhà cung cấp & Hợp đồng, Khóa kỳ<br>**Báo cáo:** Báo cáo tài chính nội bộ |
| **`OPERATIONS` (Vận hành)** | **Tổng quan:** Bàn làm việc<br>**Vận hành định kỳ:** Checklist vệ sinh & khu vực chung, Lịch ca trực, Giám sát Ticket/Work Order (xem)<br>**Đối tác:** Nhà cung cấp, Hợp đồng dịch vụ<br>**Hỗ trợ & Báo cáo:** Thông báo, Tài liệu, Báo cáo vận hành |
| **`RESIDENT` (Cư dân — Mobile Bottom Nav + Menu)** | **Thanh dưới mobile (5 nút):** Trang chủ · Sửa chữa · **Khẩn cấp (SOS/Cháy)** · Hóa đơn · Thêm<br>**Trong mục "Thêm" / Sidebar desktop:** Căn hộ & Xe, Chỉ số điện nước, Góp ý, Bảng tin, Tài liệu nội quy, Cài đặt tài khoản |
| **`BQT` (Giám sát độc lập)** | **Tổng quan:** Bàn làm việc giám sát<br>**Giám sát tài chính:** Hóa đơn (tổng hợp), Công nợ, Phiếu chi (duyệt ngưỡng lớn), Ngân sách, Báo cáo tài chính<br>**Giám sát vận hành:** Hợp đồng & Nhà cung cấp, Tài sản & Bảo trì (xem), Ticket/SLA (tóm tắt), Cảnh báo khẩn cấp (xem), Audit Log (tóm tắt), Tài liệu |

---

## 4. Blueprint Dashboard Riêng Cho Từng Bộ Phận

| Actor / Dashboard | KPI Cards (Hàng trên) | Hàng đợi ưu tiên / Bảng chính | Biểu đồ / Widget phụ | Hành động nhanh (Primary CTA) |
| :--- | :--- | :--- | :--- | :--- |
| **`ADMIN`** | SOS/Cháy đang mở · Ticket quá hạn SLA · Tài khoản `UNASSIGNED` cần phân loại · Tỷ lệ lấp đầy căn hộ · Tổng công nợ · Phiếu chi chờ duyệt | Hàng đợi cảnh báo khẩn + Ticket quá hạn SLA + Yêu cầu phê duyệt (báo giá lớn, phiếu chi, đảo giao dịch) | Thu–chi theo tháng · Ticket theo trạng thái · Phân bổ nhân sự theo bộ phận | Tạo nhân viên · Phân loại `UNASSIGNED` · Mở Cấu hình tòa nhà |
| **`RECEPTION`** | Ticket mới chờ phân loại · Cư dân chờ duyệt · Phương tiện chờ duyệt · Góp ý chưa phản hồi | Danh sách Ticket mới + Cư dân tự đăng ký / thủ tục chuyển đến–đi | Lịch trực hôm nay · Khách đang ở trong tòa nhà | Tiếp nhận Ticket · Duyệt cư dân · Check-in khách |
| **`TECHNICAL`** | Work Order được giao · Đang xử lý · Sắp quá hạn SLA · Bảo trì định kỳ đến hạn · Vật tư dưới ngưỡng | Thẻ Work Order sắp xếp theo mức ưu tiên & SLA (gồm Loại A & Loại B đã được duyệt báo giá) | Tiến độ ghi chỉ số điện/nước tháng hiện tại | Nhận việc · Ghi chỉ số · Đề xuất xuất kho |
| **`SECURITY`** | **SOS/Báo cháy đang ACTIVE** · Khách đang trong tòa nhà · Điểm tuần tra chưa kiểm tra · Sự cố an ninh hôm nay | Banner khẩn cấp cố định trên cùng + Danh sách khách ra vào hôm nay | Lịch ca trực & ghi chú bàn giao ca trước | Xác nhận cảnh báo · Check-in khách · Ghi nhật ký tuần tra |
| **`ACCOUNTING`** | Chỉ số chờ duyệt · Hóa đơn `DRAFT` chờ phát hành · Tổng công nợ & quá hạn · Thu trong tháng · Phiếu chi chờ xử lý | Hóa đơn sắp/đã quá hạn + Báo giá Loại B chờ lập/duyệt + Yêu cầu đảo giao dịch | Thu vs Chi vs Ngân sách tháng · Tuổi nợ (Aging chart) | Lập hóa đơn tháng · Ghi nhận thanh toán · Tạo phiếu chi |
| **`OPERATIONS`** | Checklist hôm nay (hoàn thành/tổng) · Ca trực thiếu người · Hợp đồng sắp hết hạn (30/60 ngày) · Ticket khu vực chung mở | Danh sách checklist quá hạn + Hợp đồng sắp đáo hạn | Tỷ lệ hoàn thành checklist 7 ngày gần nhất | Tạo/chạy checklist · Xếp ca trực · Thêm hợp đồng |
| **`RESIDENT`** | Công nợ hiện tại (+ cảnh báo hạn) · Ticket đang xử lý · Báo giá chờ xác nhận · Thông báo chưa đọc | 2 nút nhanh **Báo sự cố / Sửa chữa** & **Xem hóa đơn**; khối cảnh báo nổi bật **SOS / Báo cháy** kèm hotline 114/113/115 | Tóm tắt tiêu thụ điện/nước tháng gần nhất | Gửi báo hỏng · Duyệt báo giá · Thanh toán QR |
| **`BQT`** | Doanh thu vs Chi phí tháng · Tổng công nợ · Tỷ lệ SLA đạt chuẩn · Số cảnh báo khẩn cấp tháng · Khoản chờ BQT duyệt | Hàng đợi hạng mục vượt ngưỡng cần BQT duyệt + Tóm tắt hợp đồng sắp hết hạn | Xu hướng dòng tiền 6 tháng · Ngân sách vs thực tế | Xem báo cáo · Phê duyệt khoản vượt hạn mức |

---

## 5. Luồng Thao Tác Tiêu Biểu & Chiến Lược PWA / Responsive

### 5.1. Luồng Khẩn cấp trên Cư dân (SOS & Báo cháy)
1. Cư dân bấm nút **SOS** hoặc **Báo cháy** (có ở Trang chủ cư dân & mục Khẩn cấp trên thanh điều hướng dưới mobile).
2. Hộp thoại xác nhận nhanh (nhấn giữ 1.5s hoặc bấm **Xác nhận gửi ngay**) hiển thị rõ:
   - Thông tin tự động đính kèm (tên cư dân, căn hộ, SĐT).
   - Lưu ý ngắn gọn: *"Hệ thống chỉ gửi cảnh báo nội bộ tới An ninh & Ban quản lý — **KHÔNG** tự động gọi 114/113/115 hoặc kích hoạt tủ báo cháy vật lý."*
   - Nút quay số trực tiếp `tel:114` / `tel:113` / `tel:115`.
3. Gửi `POST /api/emergency-alerts` → Phát Socket.IO `emergency:alert` → Màn hình `ADMIN`, `SECURITY`, `RECEPTION` (và `TECHNICAL` với `FIRE_ALARM`) hiện overlay đỏ toàn cục kèm âm thanh tùy chọn cho đến khi có người bấm **Xác nhận tiếp nhận**.

### 5.2. Luồng Responsive & PWA (Không làm Native App riêng)
- **Breakpoints chuẩn Tailwind:** Mobile `< 640px`, Tablet `640–1023px`, Desktop `1024–1279px`, Wide `>= 1280px`.
- **PWA (Prompt 9):**
  - `manifest.json` (tên, icon, màu chủ đạo, `display: standalone`), hỗ trợ "Thêm vào màn hình chính" cho cư dân trên iOS/Android.
  - Service Worker **chỉ** cache static assets (JS/CSS/icon/offline fallback page). **Tuyệt đối không** cache response API chứa dữ liệu cá nhân, JWT, hóa đơn, Ticket hoặc signed URL Cloudinary.
- **Realtime Provider đơn lẻ:** 1 `Socket.IO` instance gắn ở `AppLayout` xử lý tập trung `notification:new`, `activity:new`, `emergency:alert`, `permissions:updated` và `auth:revoked`, loại bỏ hoàn toàn trùng lặp kết nối.
