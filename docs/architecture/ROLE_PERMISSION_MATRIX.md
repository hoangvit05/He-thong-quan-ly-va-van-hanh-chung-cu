# MA TRẬN PHÂN QUYỀN & MÔ HÌNH TỔ CHỨC (ROLE & PERMISSION MATRIX)

> **Phiên bản baseline mã nguồn:** `e1a47a41a2e047310fd292256913807c53ee5841`
> **Mục tiêu:** Chuyển đổi an toàn từ mô hình Role thô (`ADMIN`, `BQL`, `TECHNICIAN`, `RESIDENT`) sang mô hình **Tổ chức Ban quản lý đa bộ phận + Permission-based RBAC**, thực thi nghiêm ngặt ở Backend.

---

## 1. Cấu Trúc Tổ Chức Ban Quản Lý

```mermaid
flowchart TD
    B["Tòa nhà chung cư (1 tòa duy nhất)"]
    B --> BQL["Tổ chức Ban quản lý"]
    B --> BQT["Ban quản trị (BQT) — Actor độc lập tùy chọn"]
    B --> RES["Cư dân (RESIDENT)"]

    BQL --> ADM["Quản lý / Admin (role: ADMIN)"]
    BQL --> REC["Lễ tân / CSKH (STAFF + RECEPTION)"]
    BQL --> TEC["Kỹ thuật (STAFF + TECHNICAL)"]
    BQL --> SEC["An ninh (STAFF + SECURITY)"]
    BQL --> ACC["Kế toán (STAFF + ACCOUNTING)"]
    BQL --> OPS["Vận hành (STAFF + OPERATIONS)"]
    BQL --> OTH["Nhân viên khác (STAFF + OTHER)"]
```

### 1.1. Nguyên tắc tổ chức bắt buộc
1. **Một nhân viên = một tài khoản cá nhân.** Cấm tuyệt đối dùng chung tài khoản `bql` hay `kythuat`. Mỗi nhân viên có: `User` (đăng nhập cá nhân) + `StaffProfile` (mã nhân viên, chức danh, ngày vào làm, SĐT nội bộ) + `department: StaffDepartment` + bộ quyền kế thừa từ phòng ban (kèm override cá nhân nếu cần) + `isActive` + `AuditLog` theo `userId`.
2. **Kỹ thuật là phòng ban trực thuộc BQL**, không phải một tổ chức ngang hàng với toàn bộ BQL. Tuy nhiên, `TECHNICAL` vẫn là một **actor nghiệp vụ riêng** trong Use Case vì có workflow chuyên môn riêng (nhận Work Order, ghi chỉ số, bảo trì thiết bị, xuất vật tư).
3. **Ban quản trị (`BQT`) là actor độc lập** (không thuộc `STAFF`), tài khoản tùy chọn chỉ được Admin tạo/kích hoạt khi tòa nhà có nhu cầu giám sát/phê duyệt từ BQT.
4. **Cư dân (`RESIDENT`)** chỉ truy cập dữ liệu của chính mình và phạm vi căn hộ (`roomId`) được phê duyệt (`isApproved = true`, `isActive = true`).

---

## 2. Định Nghĩa Enum & Mô Hình RBAC Mục Tiêu

### 2.1. Enum `Role` mục tiêu
| Giá trị | Ý nghĩa | Ràng buộc `department` | Ràng buộc `roomId` |
| :--- | :--- | :--- | :--- |
| `ADMIN` | Quản lý / Admin tòa nhà | `NULL` | `NULL` |
| `STAFF` | Nhân viên thuộc Ban quản lý | **Bắt buộc NOT NULL** (`StaffDepartment`) | `NULL` |
| `RESIDENT` | Cư dân tòa nhà | `NULL` | Tùy chọn (FK → `Room.id`) |
| `BQT` | Ban quản trị độc lập (tùy chọn) | `NULL` | `NULL` |

### 2.2. Enum `StaffDepartment` mục tiêu
| Giá trị | Mô tả | Ghi chú |
| :--- | :--- | :--- |
| `RECEPTION` | Lễ tân / Chăm sóc khách hàng | Tiếp nhận yêu cầu, hồ sơ cư dân, chuyển đến/đi |
| `TECHNICAL` | Kỹ thuật & Bảo trì | Work Order, thiết bị, bảo trì định kỳ, chỉ số điện/nước, kho |
| `SECURITY` | An ninh & Bảo vệ | Khách ra vào, xác minh xe, tuần tra, ca trực, SOS/Báo cháy |
| `ACCOUNTING` | Kế toán nội bộ | Biểu phí, hóa đơn, thu tiền, đối soát, chi phí, ngân sách |
| `OPERATIONS` | Vận hành | Checklist vệ sinh, lịch vận hành, ca trực, nhà cung cấp/hợp đồng |
| `OTHER` | Nhân viên khác | Quyền tối thiểu mặc định; Admin cấp thêm theo nhu cầu |
| `UNASSIGNED` | **Chỉ dùng tạm khi migration tài khoản `BQL` cũ** | Không cho tạo mới; gắn cờ buộc Admin phân loại bộ phận |

### 2.3. Quy tắc tính quyền hiệu lực (Effective Permissions)
Hệ thống sử dụng 4 bảng RBAC chuẩn hóa:
- `Permission` (`id`, `key` unique, `module`, `action`, `description`, `isSensitive`)
- `DepartmentPermission` (`department`, `permissionId`) — quyền mặc định của từng `StaffDepartment`
- `RolePermission` (`role`, `permissionId`) — quyền mặc định của `ADMIN`, `BQT`, `RESIDENT`
- `UserPermissionOverride` (`userId`, `permissionId`, `effect: GRANT | REVOKE`, `reason`, `grantedById`, `expiresAt?`)

**Thứ tự giải quyết quyền (fail-closed mặc định = TỪ CHỐI):**
1. Kiểm tra `user.isActive === true`, `tokenVersion === decoded.tv`, và nếu `RESIDENT` thì `user.isApproved === true`.
2. Lấy tập quyền nền:
   - `role === ADMIN` → quyền quản trị theo `RolePermission` (tất cả quyền trừ thao tác phá hủy Audit Log / tự duyệt maker-checker khi chính sách cấm).
   - `role === STAFF` → quyền mặc định của `user.department` từ `DepartmentPermission` (nếu `UNASSIGNED` thì **chỉ** có quyền tự xem/đổi thông tin cá nhân & nhận thông báo nội bộ cho đến khi Admin phân loại).
   - `role === BQT` hoặc `RESIDENT` → quyền mặc định từ `RolePermission`.
3. Áp dụng `UserPermissionOverride` còn hiệu lực (`expiresAt IS NULL OR expiresAt > now()`):
   - `GRANT` → thêm quyền.
   - `REVOKE` → gỡ quyền (**`REVOKE` luôn thắng nếu trùng**).
4. Áp dụng **Record-Level Scope / Ownership Check** (bắt buộc ở handler/service):
   - `RESIDENT` chỉ đọc/tác động bản ghi thuộc `userId` hoặc `roomId` của mình.
   - `TECHNICAL` không có `workorders.view_all` chỉ sửa Work Order được giao cho mình (`assignedToId === user.id`).
   - Nhân viên chỉ duyệt phiếu chi/báo giá nếu thỏa quy tắc **Maker-Checker** (`approvedById !== createdById`).

---

## 3. Danh Mục Quyền Chuẩn & Ma Trận Phân Quyền Chi Tiết

**Quy ước mã quyền:** `<module>.<action>`
**Các hành động chuẩn:** `view` (xem), `create` (tạo), `update` (sửa), `archive` (lưu trữ/xóa mềm — không xóa cứng dữ liệu nghiệp vụ), `approve` (phê duyệt), `assign` (phân công), `reconcile` (đối soát/ghi nhận thanh toán), `export` (xuất báo cáo), `manage_settings` (quản lý cấu hình), `acknowledge` (xác nhận cảnh báo), `resolve` (xử lý/đóng cảnh báo).

Ký hiệu trong bảng:
- **✓** : Có quyền mặc định (phạm vi toàn tòa nhà trừ khi có chú thích)
- **O** : Chỉ trong phạm vi bản ghi cá nhân / căn hộ / công việc được giao (**Own / Assigned**)
- **C** : Tùy chọn theo cấu hình ngưỡng / ủy quyền (**Configurable**)
- **—** : Không có quyền

| Module / Mã quyền | ADMIN | RECEPTION | TECHNICAL | SECURITY | ACCOUNTING | OPERATIONS | OTHER | BQT | RESIDENT |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Tài khoản & Phân quyền** | | | | | | | | | |
| `users.view` | ✓ | — | — | — | — | — | — | C | — |
| `users.create` / `users.update` / `users.archive` | ✓ | — | — | — | — | — | — | — | — |
| `users.reset_password` / `users.manage_permissions` | ✓ | — | — | — | — | — | — | — | — |
| `staff.view` | ✓ | ✓ | O | O | O | O | O | ✓ | — |
| **Căn hộ, Cư dân & Phương tiện** | | | | | | | | | |
| `rooms.view` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | ✓ | O |
| `rooms.create` / `rooms.update` / `rooms.archive` | ✓ | — | — | — | — | — | — | — | — |
| `residents.view` | ✓ | ✓ | — | O (xác minh) | O (tên/phòng) | — | — | — | O |
| `residents.create` / `residents.update` / `residents.approve` | ✓ | ✓ | — | — | — | — | — | — | — |
| `residents.move_in_out` | ✓ | ✓ | — | — | — | — | — | — | — |
| `households.view` / `households.manage` | ✓ | ✓ | — | — | — | — | — | — | O (view/đề xuất) |
| `vehicles.view` | ✓ | ✓ | — | ✓ | ✓ | — | — | — | O |
| `vehicles.create` / `vehicles.update` / `vehicles.approve` | ✓ | ✓ | — | — | — | — | — | — | O (create/hủy) |
| **Khách ra vào & An ninh** | | | | | | | | | |
| `visitors.view` / `visitors.create` / `visitors.update` | ✓ | ✓ | — | ✓ | — | — | — | — | O (xem/đăng ký trước) |
| `security_logs.view` / `security_logs.create` / `security_logs.update` | ✓ | — | — | ✓ | — | — | — | ✓ (view) | — |
| `patrols.view` / `patrols.execute` | ✓ | — | — | ✓ | — | ✓ (view) | — | — | — |
| **Khẩn cấp (SOS & Báo cháy)** | | | | | | | | | |
| `emergency.trigger` (SOS / Báo cháy) | — | — | — | — | — | — | — | — | O |
| `emergency.view` | ✓ | ✓ | ✓ (FIRE) | ✓ | — | ✓ | — | ✓ | O (của mình) |
| `emergency.acknowledge` / `emergency.resolve` | ✓ | ✓ | — | ✓ | — | — | — | — | — |
| `emergency.export` | ✓ | — | — | ✓ | — | — | — | ✓ | — |
| **Ticket & Sửa chữa có phí (Work Order)** | | | | | | | | | |
| `tickets.view` | ✓ | ✓ | O | — | — | ✓ (view) | — | ✓ (tóm tắt) | O |
| `tickets.create` | ✓ | ✓ | — | — | — | ✓ | — | — | O |
| `tickets.update` / `tickets.assign` | ✓ | ✓ (assign/phân loại) | O (cập nhật xử lý) | — | — | — | — | — | O (hủy/nghiệm thu) |
| `tickets.reopen` / `tickets.archive` | ✓ | — | — | — | — | — | — | — | — |
| `quotes.view` | ✓ | ✓ | O | — | ✓ | — | — | C | O |
| `quotes.create` / `quotes.update` | ✓ | — | O (ước tính vật tư) | — | ✓ | — | — | — | — |
| `quotes.approve` (duyệt nội bộ trước gửi) | ✓ | — | — | — | C | — | — | C (ngưỡng lớn) | — |
| `quotes.resident_respond` (chấp nhận/từ chối) | — | — | — | — | — | — | — | — | O |
| `workorders.view` / `workorders.update` | ✓ | ✓ (view) | O | — | — | ✓ (view) | — | — | — |
| `workorders.materials` | ✓ | — | O | — | ✓ (view) | — | — | — | O (view) |
| **Tài sản, Bảo trì & Kho vật tư** | | | | | | | | | |
| `assets.view` | ✓ | — | ✓ | — | ✓ | ✓ | — | ✓ | — |
| `assets.create` / `assets.update` / `assets.archive` | ✓ | — | ✓ | — | — | C | — | — | — |
| `maintenance.view` / `maintenance.execute` | ✓ | — | ✓ | — | — | ✓ (view) | — | ✓ (view) | — |
| `maintenance.manage` (lập kế hoạch) | ✓ | — | ✓ | — | — | C | — | — | — |
| `inventory.view` | ✓ | — | ✓ | — | ✓ | ✓ | — | — | — |
| `inventory.manage` (nhập/điều chỉnh) | ✓ | — | C | — | ✓ | — | — | — | — |
| `inventory.issue` (xuất gắn Work Order) | ✓ | — | ✓ | — | — | — | — | — | — |
| **Chỉ số điện nước & Tài chính nội bộ** | | | | | | | | | |
| `meters.view` | ✓ | — | ✓ | — | ✓ | — | — | — | O (chỉ số phòng mình) |
| `meters.record` | ✓ | — | ✓ | — | — | — | — | — | — |
| `meters.approve` | ✓ | — | — | — | ✓ | — | — | — | — |
| `tariffs.view` | ✓ | ✓ | — | — | ✓ | — | — | ✓ | ✓ (bảng giá công khai) |
| `tariffs.manage` | ✓ | — | — | — | ✓ | — | — | C (approve) | — |
| `invoices.view` | ✓ | O (hỏi đáp) | — | — | ✓ | — | — | ✓ (tổng hợp) | O |
| `invoices.create` / `invoices.update` (khi `DRAFT`) | ✓ | — | — | — | ✓ | — | — | — | — |
| `invoices.approve` (phát hành) | ✓ | — | — | — | C | — | — | — | — |
| `invoices.reconcile` (ghi nhận thanh toán) | C | — | — | — | ✓ | — | — | — | — |
| `invoices.adjust` / `payments.reverse` | ✓ (approve) | — | — | — | ✓ (create đề xuất) | — | — | C | — |
| `expenses.view` | ✓ | — | — | — | ✓ | ✓ (theo HĐ) | — | ✓ | — |
| `expenses.create` | ✓ | — | — | — | ✓ | C | — | — | — |
| `expenses.approve` | ✓ | — | — | — | — | — | — | C (ngưỡng lớn) | — |
| `budgets.view` / `budgets.manage` | ✓ | — | — | — | ✓ (view/đề xuất) | — | — | ✓ (view/C approve) | — |
| `accounting_periods.close` | ✓ | — | — | — | C | — | — | — | — |
| `finance.export` | ✓ | — | — | — | ✓ | — | — | ✓ | — |
| **Vận hành, Ca trực, Nhà cung cấp & Hợp đồng** | | | | | | | | | |
| `shifts.view` | ✓ | O | O | O | O | ✓ | O | — | — |
| `shifts.manage` | ✓ | — | — | C | — | ✓ | — | — | — |
| `checklists.view` / `checklists.execute` | ✓ | — | ✓ | ✓ | — | ✓ | C | — | — |
| `checklists.manage` | ✓ | — | — | — | — | ✓ | — | — | — |
| `vendors.view` / `contracts.view` | ✓ | — | O (kỹ thuật) | — | ✓ | ✓ | — | ✓ | — |
| `vendors.manage` / `contracts.manage` | ✓ | — | — | — | C | ✓ | — | — | — |
| **Góp ý, Thông báo & Tài liệu** | | | | | | | | | |
| `feedback.view` / `feedback.reply` | ✓ | ✓ | — | — | — | — | — | ✓ (view) | O (create/view) |
| `notifications.view` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | O |
| `notifications.create` | ✓ | ✓ | — | C (khẩn) | C (nhắc nợ) | ✓ | — | — | — |
| `documents.view` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ (công khai) |
| `documents.manage` | ✓ | ✓ | — | — | — | ✓ | — | — | — |
| **Báo cáo, Audit Log & Cấu hình** | | | | | | | | | |
| `reports.view` / `reports.export` | ✓ | O | O | O | ✓ (tài chính) | ✓ (vận hành) | — | ✓ (view/export) | — |
| `audit_logs.view` / `audit_logs.export` | ✓ | — | — | — | — | — | — | ✓ (tóm tắt view) | — |
| `settings.view` / `settings.manage_settings` | ✓ | — | — | — | — | — | — | ✓ (view) | — |

> **Lưu ý đặc biệt về `audit_logs`:** **Không tồn tại** quyền `audit_logs.update` hay `audit_logs.archive`/`delete` cho bất kỳ role nào, kể cả `ADMIN`.

---

## 4. Kiểm Soát Phân Tách Nhiệm Vụ (Segregation of Duties — SoD)

1. **Tài chính (Maker-Checker):**
   - Người tạo phiếu chi (`ExpenseVoucher.createdById`) **không được** tự phê duyệt (`approvedById`).
   - Người lập đề xuất đảo giao dịch / điều chỉnh hóa đơn (`PaymentReversal.requestedById` / `InvoiceAdjustment.requestedById`) **không được** tự duyệt (`approvedById`).
   - Với `ADMIN` thực hiện các thao tác tài chính khẩn (nếu được bật), bắt buộc ghi `AuditLog` mức `CRITICAL` kèm lý do và cảnh báo cho `BQT` (nếu có tài khoản BQT hoạt động).
2. **Sửa chữa có phí (Type B Ticket):**
   - Kỹ thuật viên chỉ được đề xuất chi phí/vật tư dự kiến; **Kế toán/Quản lý** kiểm duyệt giá gửi cư dân; **chỉ Cư dân** có quyền `quotes.resident_respond` để chấp nhận báo giá. Không nhân viên nào được giả mạo thao tác chấp nhận báo giá thay cư dân.
3. **Dữ liệu nhạy cảm cư dân (PII):**
   - Chỉ `ADMIN`, `RECEPTION` (và `SECURITY` phạm vi xác minh khách/xe, `ACCOUNTING` phạm vi tên/phòng lập hóa đơn) được truy cập thông tin liên hệ cư dân.
   - Mọi truy vấn xuất danh sách cư dân/báo cáo phải kiểm tra `*.export` và ghi `AuditLog`.
4. **Tài khoản & Khẩn cấp:**
   - Admin không thể tự khóa tài khoản của chính mình hoặc khóa/giáng quyền `ADMIN` hoạt động cuối cùng.
   - Mọi thao tác xác nhận/đóng cảnh báo `SOS`/`FIRE_ALARM` bắt buộc lưu người xử lý, thời gian và ghi chú xác minh (đặc biệt khi chọn `FALSE_ALARM`).

---

## 5. Kế Hoạch Migration An Toàn Từ Role Cũ (`ADMIN / BQL / TECHNICIAN / RESIDENT`)

### 5.1. Ràng buộc bảo toàn dữ liệu tuyệt đối
Tất cả 6 khóa ngoại (`Ticket.residentId`, `Ticket.technicianId`, `Feedback.residentId`, `Feedback.repliedById`, `Notification.authorId`, `MediaAsset.uploaderId`) và `IdempotencyRecord.userId` đều tham chiếu tới **`User.id` (PK nguyên)**, KHÔNG tham chiếu tới `User.role`. Do đó, cập nhật `Role` giữ nguyên **100%** `User.id`, `password` (hash Bcrypt), `isApproved`, `isActive`, `tokenVersion`, `roomId` và toàn bộ lịch sử liên quan.

### 5.2. Quy tắc ánh xạ vai trò cũ → mới (KHÔNG tự suy đoán phòng ban)

| Role cũ | Role mới | `department` sau migration | Lý do / Hành động tiếp theo |
| :--- | :--- | :--- | :--- |
| `ADMIN` | `ADMIN` | `NULL` | Giữ nguyên quyền quản trị hệ thống |
| `TECHNICIAN` | `STAFF` | `TECHNICAL` | Xác định chắc chắn 100% từ vai trò chuyên môn cũ |
| `RESIDENT` | `RESIDENT` | `NULL` | Giữ nguyên phòng căn hộ (`roomId`), `isApproved`, lịch sử |
| `BQL` | `STAFF` | **`UNASSIGNED`** | **KHÔNG tự suy đoán** (có thể là Quản lý, Lễ tân, Kế toán hoặc Vận hành). Giữ `isActive = true` để không khóa oan, gắn cờ cảnh báo trên Dashboard Admin yêu cầu phân loại bộ phận; tạm thời cấp gói quyền tương thích có thời hạn chỉ khi Admin bật cấu hình chuyển tiếp (mặc định: chỉ quyền tối thiểu an toàn + xem danh sách yêu cầu, **không** cho thao tác phá hủy). |

> **An toàn chuyển đổi:** Trước khi chạy migration enum trên môi trường có dữ liệu thật, bắt buộc backup `pg_dump` và xuất báo cáo danh sách các tài khoản `role = 'BQL'` để Admin đối chiếu phân loại (`ADMIN` hoặc `STAFF` + `RECEPTION`/`ACCOUNTING`/`OPERATIONS`/`OTHER`).

### 5.3. Trình tự SQL PostgreSQL không mất dữ liệu (Zero-Data-Loss)
Vì PostgreSQL không hỗ trợ `ALTER TYPE ... DROP VALUE` và không cho dùng giá trị enum mới trong cùng transaction sau `ADD VALUE`:
1. `CREATE TYPE "Role_new" AS ENUM ('ADMIN', 'STAFF', 'RESIDENT', 'BQT');`
2. `CREATE TYPE "StaffDepartment" AS ENUM ('RECEPTION', 'TECHNICAL', 'SECURITY', 'ACCOUNTING', 'OPERATIONS', 'OTHER', 'UNASSIGNED');`
3. `ALTER TABLE "User" ADD COLUMN "department" "StaffDepartment";`
4. Backfill `department` từ `role` **trước** khi đổi kiểu cột `role`:
   - `UPDATE "User" SET "department" = 'TECHNICAL' WHERE "role"::text = 'TECHNICIAN';`
   - `UPDATE "User" SET "department" = 'UNASSIGNED' WHERE "role"::text = 'BQL';`
5. `ALTER TABLE "User" ALTER COLUMN "role" DROP DEFAULT;`
6. `ALTER TABLE "User" ALTER COLUMN "role" TYPE "Role_new" USING (CASE "role"::text WHEN 'BQL' THEN 'STAFF' WHEN 'TECHNICIAN' THEN 'STAFF' ELSE "role"::text END)::"Role_new";`
7. `ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'RESIDENT'::"Role_new";`
8. `DROP TYPE "Role"; ALTER TYPE "Role_new" RENAME TO "Role";`
9. Thêm `CHECK` constraint bảo đảm nhất quán:
   `User_role_department_consistency_check`: `CHECK (("role" = 'STAFF' AND "department" IS NOT NULL) OR ("role" <> 'STAFF' AND "department" IS NULL))`.
10. Đồng bộ `Notification.targetRoom = 'TECHNICIAN'` sang cột mới `targetScope` (`ALL` / `ROOM` / `DEPARTMENT`) + `targetDepartment = 'TECHNICAL'`, giữ cột `targetRoom` giai đoạn chuyển tiếp rồi bỏ ở phase sau.
11. Đồng bộ toàn bộ `.github/workflows/ci.yml` Step 11 (`expected_tables`, `expected_seqs`, `expected_checks`), `backend/dataset/**` và test suites trong cùng Prompt.

---

## 6. Kiến Trúc Thực Thi Quyền Ở Backend

```mermaid
flowchart LR
    REQ["HTTP / Socket.IO Request"] --> AUTH["requireAuth: Verify JWT HS256 + DB sync (isActive, isApproved, tokenVersion)"]
    AUTH --> PERM["loadEffectivePermissions (Role + Department + Overrides)"]
    PERM --> MW["requirePermissions('module.action')"]
    MW --> SCOPE["Record-Level Scope & Ownership Check (roomId / userId / assignedToId / SoD)"]
    SCOPE --> BIZ["Service / Prisma Transaction + AuditLog"]
```

- **Quy tắc bắt buộc:**
  1. Backend **luôn** là nguồn sự thật duy nhất về phân quyền; Frontend chỉ dùng `effectivePermissions` trả về từ `/api/auth/me` (và refresh khi socket nhận sự kiện `permissions:updated`) để ẩn/hiện menu và nút nhằm cải thiện UX.
  2. Thay thế dần toàn bộ `requireRoles(...)` và `if (role === Role.BQL)` bằng `requirePermissions(...)` (có thể giữ wrapper tương thích nội bộ ngắn hạn trong Prompt 2 và xóa dứt điểm khi hoàn tất migration).
  3. Mọi sự kiện `Socket.IO` (`notification:new`, `activity:new`, `emergency:alert`, `permissions:updated`) đều join room theo `user:<id>`, `role:<role>`, `dept:<department>`, `room:id:<roomId>` — **không** dựa vào `building:all` chung chung gây rò rỉ thông báo sai phạm vi (giải quyết dứt điểm lỗi `DEF-11` với `TECHNICIAN`).
  4. Khi Admin đổi `department` hoặc `UserPermissionOverride` của nhân viên: tự động tăng `tokenVersion` hoặc phát `permissions:updated` để buộc tải lại quyền ngay lập tức trên mọi phiên.
  5. Chặn triệt để lỗ hổng `DEF-08`: mọi route dưới `/api/technician/tickets/*` bắt buộc yêu cầu `workorders.view` / `workorders.update`, cư dân truy cập sẽ bị `403`.
