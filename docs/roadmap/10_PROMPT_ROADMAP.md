# LỘ TRÌNH TRIỂN KHAI 10 PROMPT (10-PROMPT ROADMAP)

> **Phiên bản baseline mã nguồn:** `e1a47a41a2e047310fd292256913807c53ee5841`
> **Tổng số giai đoạn:** **10 prompt** tuần tự, phạm vi không trùng lặp, mỗi prompt có migration DB, API, UI, tests và kiểm tra GitHub Actions CI độc lập.

---

## 1. Sơ Đồ Phụ Thuộc Giữa 10 Prompt

```mermaid
flowchart LR
    P1["Prompt 1: Audit, Spec & Architecture"] --> P2["Prompt 2: Security, RBAC, Staff Org, AuditLog & BuildingConfig"]
    P2 --> P3["Prompt 3: Unified Ticket (A/B + Quotes) & Emergency (SOS/Fire)"]
    P2 --> P4["Prompt 4: Billing Core (electricFee fix), Tariffs, Meters & Maker-Checker"]
    P3 --> P4
    P2 --> P5["Prompt 5: Apartments, Residents, Households, Vehicles & Documents"]
    P3 --> P6["Prompt 6: Assets, PM Maintenance, Inventory, Vendors & Contracts"]
    P4 --> P6
    P5 --> P7["Prompt 7: Operations, Shifts, Checklists, Security Logs & Visitors"]
    P6 --> P7
    P2 --> P8["Prompt 8: Notification Server Read State, Media Hardening & Realtime Provider"]
    P3 --> P8
    P4 --> P9["Prompt 9: Reporting, Export, BQT Oversight, Unified UX/DS & PWA"]
    P7 --> P9
    P8 --> P9
    P9 --> P10["Prompt 10: Security Hardening, E2E QA, Backup/Restore, Docs Sync & Release"]
```

---

## 2. Chi Tiết Từng Giai Đoạn (Chính Xác 10 Prompt)

### Prompt 1 — Master Audit, Product Specification & Architecture *(HOÀN TẤT Ở PROMPT NÀY)*
- **Phụ thuộc:** Baseline `e1a47a4`.
- **Phạm vi:** Kiểm toán source code thực tế; đồng bộ `Hiếu` fast-forward theo `main`; chạy baseline tests; tạo bộ 6 tài liệu đặc tả, phân quyền, domain model, UX/IA, roadmap và ma trận test. **Không sửa production code.**
- **Deliverables:** 6 file tài liệu trong `docs/{product,architecture,ux,roadmap,quality}/`.
- **Definition of Done:** 6 tài liệu nhất quán tuyệt đối, không chứa tính năng ngoài phạm vi, `git diff --check` PASS, CI xanh trên branch `Hiếu`.

### Prompt 2 — Security Lockdown, Permission RBAC, Staff Org, AuditLog & BuildingConfig
- **Phụ thuộc:** Prompt 1.
- **Phạm vi (DB Migration #1):**
  - Khóa cứng `DEF-01` & `DEF-02`: `POST /api/auth/demo-sessions` fail-closed ở mọi env trừ `dev`/`test`; sửa `portalMode.ts` không cho `sessionStorage` vượt qua production lock; ẩn nút `DEMO` trên build production.
  - Migration không mất dữ liệu `Role` (`ADMIN`, `STAFF`, `RESIDENT`, `BQT`) + `StaffDepartment` (`RECEPTION`, `TECHNICAL`, `SECURITY`, `ACCOUNTING`, `OPERATIONS`, `OTHER`, `UNASSIGNED`) + `StaffProfile` + `Permission` + `RolePermission` + `DepartmentPermission` + `UserPermissionOverride` + `UserSession` + `AuditLog` + `BuildingConfig` + `User.mustChangePassword`.
  - Áp dụng middleware `requirePermissions(...)` trên toàn bộ endpoint hiện có (xóa dứt điểm `DEF-03`, `DEF-08`, `DEF-14`).
  - Sửa `DEF-13`: tách rate-limit/lockout an toàn (tránh lockout DoS theo username), reset MK xóa lockout và bật `mustChangePassword`, thêm rate limit cho các route còn thiếu.
  - Xây dựng UI `/admin/staff`, `/admin/staff/permissions`, `/admin/audit-logs`, `/admin/settings` và nút Đăng xuất trực quan + màn hình cảnh báo `UNASSIGNED`.
- **Không bao gồm:** Ticket báo giá, SOS/Báo cháy, hóa đơn `electricFee`.
- **Definition of Done:** Migration bảo toàn 100% `User.id`/hash/FKs; `ci.yml` Step 11 cập nhật & PASS; negative RBAC tests PASS cho mọi role/department; AuditLog append-only kiểm chứng ở DB (`test_app_user` không UPDATE/DELETE được).

### Prompt 3 — Unified Ticket Workflow (Type A & B + Quote Approval) & Emergency Alerts (SOS / Fire)
- **Phụ thuộc:** Prompt 2.
- **Phạm vi (DB Migration #2):**
  - Mở rộng `Ticket` (`ticketType`, `priority`, `SLA` timestamps, `CANCELLED`, `assignedById`, `cancellationReason`), thêm `TicketHistory` và `TicketQuote` (Loại B sửa chữa có phí).
  - Bắt buộc gate: **chỉ cư dân** duyệt báo giá (`APPROVED`) trước khi bắt đầu việc hoặc sinh khoản phải thu.
  - Tạo module độc lập `EmergencyAlert` (`SOS` & `FIRE_ALARM`) — API, Socket.IO `emergency:alert`, UI Cư dân (`/resident/emergency` kèm disclaimer không tích hợp 114/tủ báo cháy + hotline `tel:`) và màn hình `/emergency` cho An ninh/Admin/Lễ tân/Kỹ thuật.
  - Sửa `DEF-15` (phần Ticket no-op), `DEF-17` (`TechnicianTaskBadges.tsx` sao rỗng, `TicketDispatchTable.tsx` attachment đa ảnh), `DEF-18` (advisory lock key collision).
  - Hiển thị rõ menu `/tickets` và `/quotes` (không còn giấu trong modal dashboard).
- **Definition of Done:** Integration tests chứng minh không thể `IN_PROGRESS` Ticket Loại B khi chưa duyệt báo giá; SOS/Báo cháy đẩy đúng bộ phận; lịch sử `TicketHistory` ghi đủ.

### Prompt 4 — Billing Core (`electricFee` Fix), Tariffs, Utility Meters, Internal Finance & Maker-Checker
- **Phụ thuộc:** Prompt 2, Prompt 3.
- **Phạm vi (DB Migration #3):**
  - Sửa triệt để **`DEF-04`**: thêm `Invoice.electricFee` và `Invoice.repairFee`, cập nhật 2 SQL CHECK constraints, backend validators/handlers, 4 file UI và dataset (**không** tự động suy đoán chuyển `otherFee` lịch sử; kèm script dry-run đối soát).
  - Thêm `FeeTariff`, `UtilityMeter`, `UtilityReading` (Kỹ thuật ghi kèm ảnh, Kế toán duyệt), `InvoiceLineItem` (liên kết Ticket Loại B hoàn thành), `Invoice.workflowStatus` (`DRAFT`/`ISSUED`/`VOIDED`), `createdById`/`approvedById`, `Payment.recordedById`, `PaymentReversal`, `ExpenseVoucher`, `Budget`, `AccountingPeriod`.
  - Xử lý dứt điểm `DEF-09` & `DEF-10`: VietQR động từ `BuildingConfig` + `qrData.vietQrUrl` + `accountNo` + `transferContent` (bỏ hardcode `/vietqr-bql.png` và tên cá nhân), nhất quán làm tròn VND (không gây lỗi `OVERPAYMENT`), đồng bộ chế độ thu 1 lần vs `allowPartialPayment`, bổ sung `VIETQR` vào `PaymentReconciliationModal`.
  - Xử lý `DEF-15` (phần Invoice no-op & chặn lập hóa đơn cho phòng không hợp lệ ngoài cấu hình).
  - Xây dựng UI `/finance/{tariffs,debt,expenses,budgets,periods}`, `/meters` và nâng cấp `/billing` + `/resident/invoices`.
- **Definition of Done:** Kiểm thử Decimal precision, Maker-Checker (tự duyệt bị 403), khóa kỳ kế toán, không xóa cứng giao dịch, liên kết `TicketQuote APPROVED → InvoiceLineItem` PASS trên PG 16.

### Prompt 5 — Apartments, Residents Lifecycle, Households, Vehicles & Documents
- **Phụ thuộc:** Prompt 2.
- **Phạm vi (DB Migration #4):**
  - Mở rộng `Room` (loại phòng, archive mềm) và hoàn thiện UI bị thiếu (`DEF-07`): **tạo căn hộ mới**, **duyệt/thu hồi cư dân tự đăng ký**.
  - Sửa `DEF-12`: vô hiệu hóa cư dân cuối cùng đồng bộ lại `Room.status`; đếm `residentCount` lọc đủ `isActive: true`.
  - Thêm `HouseholdMember` (thành viên hộ, khách thuê, chuyển đến/đi), `Vehicle` (đăng ký/duyệt phương tiện gắn phí gửi xe), `BuildingDocument` (nội quy/tài liệu công khai).
  - Cập nhật UI `/rooms`, `/residents`, `/households`, `/vehicles`, `/documents`, `/resident/apartment`, `/resident/documents`.
- **Definition of Done:** Vòng đời cư dân tự đăng ký → duyệt → gán phòng → thêm thành viên/xe → chuyển đi/khóa đồng bộ trạng thái phòng hoàn chỉnh và có tests.

### Prompt 6 — Assets, Preventive Maintenance, Inventory, Vendors & Contracts
- **Phụ thuộc:** Prompt 3, Prompt 4.
- **Phạm vi (DB Migration #5):**
  - Thêm `Asset`, `PreventiveMaintenancePlan`, `PreventiveMaintenanceRun` (phát hiện lỗi tự sinh `Ticket` Work Order nội bộ), `InventoryItem`, `StockTransaction` (nhập/xuất gắn Work Order, CHECK chống âm kho), `Vendor`, `Contract` (cảnh báo hết hạn 30/60 ngày, gắn với `ExpenseVoucher`).
  - UI `/assets`, `/maintenance`, `/inventory`, `/vendors`, `/contracts`.
- **Definition of Done:** Xuất kho nguyên tử trong transaction (chặn concurrent âm kho bằng `FOR UPDATE`), bảo trì định kỳ sinh đúng Work Order, liên kết hợp đồng → phiếu chi.

### Prompt 7 — Operations Checklists, Shift Schedules, Visitors & Security Logs
- **Phụ thuộc:** Prompt 5, Prompt 6.
- **Phạm vi (DB Migration #6):**
  - Thêm `ShiftSchedule`, `ChecklistTemplate`, `ChecklistRun`, `VisitorLog`, `SecurityLog` (nhật ký tuần tra/sự cố/bàn giao ca).
  - UI `/operations/checklists`, `/operations/shifts`, `/security/visitors`, `/security/patrols` và nâng cấp Dashboard `SECURITY` / `OPERATIONS` / `RECEPTION`.
- **Definition of Done:** Check-in/out khách, xác minh biển số xe, tuần tra & bàn giao ca, checklist khu vực chung chạy end-to-end theo đúng RBAC.

### Prompt 8 — Server-Side Notification Center, Single Realtime Provider & Media Hardening
- **Phụ thuộc:** Prompt 2, Prompt 3.
- **Phạm vi (DB Migration #7):**
  - Nâng cấp `Notification` (`targetScope`, `targetDepartment`, `priority`, `entityType`, `entityId`, `targetPath`) thay thế magic string `'TECHNICIAN'`; thêm `NotificationRead` lưu trạng thái đã đọc trên PostgreSQL; thêm index `Feedback.repliedById`.
  - Sửa dứt điểm `DEF-11`, `DEF-16`: thống nhất quy tắc nhận thông báo cho `TECHNICAL`, dùng `targetRoomId` trong activity feed, triển khai **1 `RealtimeProvider` (Socket.IO) duy nhất** ở cấp App (xóa kết nối kép).
  - Sửa dứt điểm `DEF-06` & `DEF-18`: cấu hình upload constraints, lên lịch `reconcileOrphanedMediaAssets()` + dọn `IdempotencyRecord` và `UserSession` hết hạn định kỳ.
- **Definition of Done:** Đọc thông báo đồng bộ giữa 2 trình duyệt khác nhau; chỉ 1 Socket.IO connection mỗi tab; orphan cleanup job có unit/integration tests.

### Prompt 9 — Reporting, Export, BQT Oversight, Unified Design System & PWA
- **Phụ thuộc:** Prompt 4, Prompt 7, Prompt 8.
- **Phạm vi:**
  - Xây dựng `/reports` (vận hành, kỹ thuật, an ninh, tài chính, tuổi nợ, SLA Ticket) và xuất CSV/XLSX có kiểm soát quyền `*.export` + ghi `AuditLog`.
  - Hoàn thiện dashboard riêng & quyền giám sát/phê duyệt ngưỡng lớn cho actor **`BQT`**.
  - Hợp nhất CSS/layout (`AnnouncementsPage`, `FeedbackManagementPage`, `TechnicianTasksPage`, `BillingManagerPage`, `TicketDispatchPage`) về Design System chung, xóa dead code (`DEF-19`).
  - Triển khai PWA cơ bản (`manifest.json`, service worker chỉ cache static shell, không cache API chứa PII/JWT) + tối ưu mobile-first cho cư dân.
- **Definition of Done:** Không còn file CSS riêng phân mảnh hoặc dead component; export CSV an toàn chống formula injection; Lighthouse/responsive check đạt chuẩn mobile & desktop.

### Prompt 10 — Security Hardening, E2E QA, Backup/Restore, Docs Sync & Release Readiness
- **Phụ thuộc:** Prompt 9.
- **Phạm vi:**
  - Audit bảo mật cuối cùng (OWASP Top 10, IDOR, SoD, Rate Limit, CSP/Helmet, dependency vulnerabilities, secret scan).
  - Chạy bộ E2E Playwright cho các luồng quan trọng cả 8 actor (xem `ACCEPTANCE_TEST_MATRIX.md`).
  - Viết & kiểm thử thực tế script sao lưu/khôi phục PostgreSQL (`pg_dump` / `pg_restore` sang DB thử nghiệm).
  - Đồng bộ toàn bộ tài liệu bị lỗi thời (`README.md`, `backend/README.md`, `docs/PROJECT_MAP.md`, `docs/api-notifications.md`, `docs/api-media.md`, `backend/dataset/README.md`, `DATA_DICTIONARY.md`, `reference-data/README.md`).
  - Chạy full CI Gate trên GitHub Actions.
- **Definition of Done:** Toàn bộ unit, integration PG 16, dataset, web, E2E và CI PASS; báo cáo Release Readiness trung thực (phân rõ phần đã verify và phần cần môi trường production thật như SMTP/Cloudinary live/Redis).

---

## 3. Bảng Truy Vết Lỗi Kiểm Toán (`DEF-01`..`DEF-19`) → Prompt Xử Lý

| Mã lỗi | Mô tả ngắn | Prompt xử lý |
| :--- | :--- | :---: |
| `DEF-01` | `POST /api/auth/demo-sessions` không chặn `staging`/unset `NODE_ENV` | **Prompt 2** |
| `DEF-02` | `portalMode.ts` override production lock + nút `DEMO` hiện ở prod | **Prompt 2** |
| `DEF-03` | Thiếu Permission-based RBAC & `ADMIN` vẫn full quyền vận hành ở backend | **Prompt 2** |
| `DEF-04` | `otherFee` bị bind nhầm làm "Tiền điện" (thiếu `electricFee`) | **Prompt 4** |
| `DEF-05` | Thiếu `AuditLog` bất biến & thiếu `createdById`/`approvedById`/`recordedById` | **Prompt 2** (AuditLog) & **Prompt 4** (Finance) |
| `DEF-06` | Media signature thiếu limit phía Cloudinary & cleanup chưa chạy | **Prompt 8** |
| `DEF-07` | Thiếu UI tạo phòng & duyệt/thu hồi cư dân tự đăng ký | **Prompt 5** |
| `DEF-08` | `/api/technician/tickets/:id` không chặn `RESIDENT` | **Prompt 2** |
| `DEF-09` | Hardcode `/vietqr-bql.png` + `'DAO TRUNG HIEU'`, thiếu `VIETQR` option, lệch `PARTIALLY_PAID` | **Prompt 4** |
| `DEF-10` | VietQR `ceil()` lệch `OVERPAYMENT` rejection | **Prompt 4** |
| `DEF-11` | Mâu thuẫn 3 chiều `TECHNICIAN` notifications, magic string, `localStorage`, 2 socket | **Prompt 8** |
| `DEF-12` | Khóa cư dân không đồng bộ `Room.status`, đếm thiếu `isActive: true` | **Prompt 5** |
| `DEF-13` | Rate limit/lockout in-memory, lockout DoS, reset MK chưa clear lock, thiếu limit | **Prompt 2** (lockout/limits) & **Prompt 10** (Redis guide) |
| `DEF-14` | Đổi MK ở `DEMO` đá về `/login`, sửa `/me` không sync `AuthContext` | **Prompt 2** |
| `DEF-15` | No-op `TICKET_UPDATED`, no-op `PAYMENT_RECORDED`, bill phòng `VACANT` | **Prompt 3** (Ticket) & **Prompt 4** (Invoice) |
| `DEF-16` | `activity.service.ts` lọc cư dân bỏ qua `targetRoomId` | **Prompt 8** |
| `DEF-17` | `TechnicianTaskBadges.tsx` sao rỗng, attachment icon đa ảnh, `LoginPage` 100 chars | **Prompt 2** (Login) & **Prompt 3** (Ticket UI) |
| `DEF-18` | `IdempotencyRecord` cleanup, advisory lock key collision, query validation | **Prompt 3** (Lock) & **Prompt 8** (Cleanup) |
| `DEF-19` | Dead code, CSS phân mảnh 3 trang, stale `api-endpoints.ts`, doc drift | **Prompt 9** (UI/CSS) & **Prompt 10** (Docs) |
