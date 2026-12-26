# KIẾN TRÚC DỮ LIỆU MIỀN & KẾ HOẠCH MIGRATION (DOMAIN MODEL & MIGRATION PLAN)

> **Phiên bản baseline mã nguồn:** `e1a47a41a2e047310fd292256913807c53ee5841`
> **Database:** PostgreSQL 16 + Prisma ORM `5.14.0` (`backend/src/database/schema.prisma`)
> **Mục tiêu:** Thiết kế toàn bộ Domain Model cho 1 tòa chung cư quy mô vừa, đảm bảo toàn vẹn khóa ngoại, precision tài chính `Decimal(12,2)`, khả năng truy vết `AuditLog` và migration không mất dữ liệu.

---

## 1. Hiện Trạng Cơ Sở Dữ Liệu Baseline (`e1a47a4`)

### 1.1. Quy mô hiện tại
- **5 Enums:** `Role` (`ADMIN`, `BQL`, `TECHNICIAN`, `RESIDENT`), `TicketStatus` (`PENDING`, `ASSIGNED`, `IN_PROGRESS`, `COMPLETED`, `CLOSED`), `InvoiceStatus` (`UNPAID`, `PARTIALLY_PAID`, `PAID`), `RoomStatus` (`VACANT`, `OCCUPIED`, `MAINTENANCE`), `PaymentMethod` (`VIETQR`, `BANK_TRANSFER`, `CASH`).
- **9 Models:** `Room`, `User`, `Ticket`, `Invoice`, `Payment`, `Feedback`, `Notification`, `MediaAsset`, `IdempotencyRecord`.
- **3 Migrations:**
  1. `0_init/migration.sql` — 5 enums, 7 bảng nền, 9 FKs.
  2. `20261023000000_add_media_asset/migration.sql` — bảng `MediaAsset`, 2 FKs.
  3. `20261209000000_hardening_security_idempotency_constraints/migration.sql` — thêm `User.isActive`, `User.tokenVersion`, `Feedback.repliedById`, `Notification.targetRoomId`, `IdempotencyRecord`, đổi `Payment.transactionCode` sang `@unique`, siết `MediaAsset.ticketId` thành `ON DELETE RESTRICT`, và thêm **10 PostgreSQL `CHECK` constraints**.

### 1.2. 10 SQL `CHECK` Constraints Hiện Có & Ràng Buộc CI
1. `Room_area_positive_check` (`area > 0`)
2. `Ticket_rating_range_check` (`rating IS NULL OR (rating >= 1 AND rating <= 5)`)
3. `Invoice_fees_non_negative_check` (`managementFee >= 0 AND parkingFee >= 0 AND waterFee >= 0 AND otherFee >= 0`)
4. `Invoice_total_matches_fees_check` (`totalAmount = managementFee + parkingFee + waterFee + otherFee`)
5. `Invoice_paid_bounds_check` (`paidAmount >= 0 AND paidAmount <= totalAmount`)
6. `Invoice_month_format_check` (`month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`)
7. `Payment_amount_positive_check` (`amount > 0`)
8. `MediaAsset_bytes_positive_check` (`bytes > 0`)
9. `MediaAsset_resourceType_check` (`resourceType IN ('image', 'video')`)
10. `MediaAsset_deliveryType_check` (`deliveryType IN ('upload', 'authenticated', 'private')`)

> **Cảnh báo coupling CI:** `.github/workflows/ci.yml` Step 11 (`Run PL/pgSQL ACL Assertions`) hardcode chính xác 3 mảng `expected_tables` (9 bảng), `expected_seqs` (9 sequences) và `expected_checks` (10 CHECK constraints trên). **Mọi migration thêm bảng, sequence hoặc đổi/thêm CHECK constraint BẮT BUỘC phải cập nhật đồng thời `.github/workflows/ci.yml` Step 11.**

---

## 2. Sơ Đồ Quan Hệ Thực Thể Mục Tiêu (Tổng Quan)

```mermaid
erDiagram
    BuildingConfig ||--o{ FeeTariff : configures
    Room ||--o{ User : houses
    Room ||--o{ HouseholdMember : has
    Room ||--o{ Vehicle : registers
    Room ||--o{ VisitorLog : welcomes
    Room ||--o{ UtilityMeter : installs
    Room ||--o{ Ticket : reports
    Room ||--o{ EmergencyAlert : locates
    Room ||--o{ Invoice : billed

    User ||--o| StaffProfile : extends
    User ||--o{ UserSession : authenticates
    User ||--o{ UserPermissionOverride : overrides
    Permission ||--o{ UserPermissionOverride : grants_or_revokes
    Permission ||--o{ RolePermission : assigned_to_role
    Permission ||--o{ DepartmentPermission : assigned_to_dept

    Ticket ||--o{ TicketHistory : logs
    Ticket ||--o{ TicketQuote : quotes
    Ticket ||--o{ MediaAsset : attaches
    Ticket ||--o{ StockTransaction : consumes
    Ticket ||--o| InvoiceLineItem : billed_as

    Asset ||--o{ Ticket : linked_workorder
    Asset ||--o{ PreventiveMaintenancePlan : schedules
    PreventiveMaintenancePlan ||--o{ PreventiveMaintenanceRun : executes
    InventoryItem ||--o{ StockTransaction : tracks

    Vendor ||--o{ Contract : signs
    Vendor ||--o{ ExpenseVoucher : paid_via
    Contract ||--o{ ExpenseVoucher : references
    Budget ||--o{ ExpenseVoucher : allocates

    UtilityMeter ||--o{ UtilityReading : records
    Invoice ||--o{ InvoiceLineItem : contains
    Invoice ||--o{ Payment : settles
    Payment ||--o{ PaymentReversal : reverses

    Notification ||--o{ NotificationRead : read_by
    User ||--o{ NotificationRead : reads
    User ||--o{ AuditLog : performs
```

---

## 3. Đặc Tả Chi Tiết Từng Domain Model Mục Tiêu

> Quy ước chung:
> - Toàn bộ số tiền dùng `Decimal(12, 2)` (tuyệt đối không dùng `Float`).
> - Mọi bảng nghiệp vụ có `createdAt`, `updatedAt`; các bảng chứng từ/giao dịch tài chính, `AuditLog`, `EmergencyAlert`, `TicketHistory` là **bất biến / không xóa cứng (archive hoặc reversal)**.

### 3.1. Nhóm Identity, RBAC, Session & Audit

| Model | Mục đích | Thuộc tính chính | Quan hệ | Unique / Index | Lifecycle / Audit / Xóa | Tương thích ngược |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`User`** *(mở rộng)* | Tài khoản cá nhân duy nhất | `id`, `username`, `password`, `fullName`, `phone`, `email`, `role` (`ADMIN/STAFF/RESIDENT/BQT`), `department` (`StaffDepartment?`), `roomId?`, `isApproved`, `isActive`, `mustChangePassword`, `tokenVersion`, `lastLoginAt?` | `room?`, `staffProfile?`, `sessions[]`, `permissionOverrides[]` | Unique: `username`, `email`; Index: `[role, department, isActive]`, `[role, isApproved]`, `[roomId]`, `[phone]` | Không xóa cứng nếu có lịch sử; chỉ vô hiệu hóa (`isActive=false`, `tokenVersion++`). Ghi `AuditLog` mọi thay đổi role/dept/status/MK | Bảo toàn 100% `id`, `password`, `roomId`, 6 FKs cũ |
| **`StaffProfile`** *(mới)* | Hồ sơ nhân sự Ban quản lý | `id`, `userId`, `employeeCode`, `jobTitle`, `joinedAt`, `internalPhone?`, `note?`, `createdById` | `user` (1-1, `CASCADE`) | Unique: `userId`, `employeeCode` | Archive theo `User.isActive` | Tạo mới cho nhân sự sau migration |
| **`Permission`** *(mới)* | Danh mục quyền chuẩn | `id`, `key`, `module`, `action`, `description`, `isSensitive` | `rolePerms[]`, `deptPerms[]`, `userOverrides[]` | Unique: `key`; Index: `[module]` | Seeded bằng script idempotent; không xóa khi đang tham chiếu | Mới |
| **`RolePermission`** *(mới)* | Quyền mặc định theo `Role` | `role`, `permissionId` | `permission` (`RESTRICT`) | PK ghép `[role, permissionId]` | Ghi `AuditLog` nếu chỉnh sửa | Mới |
| **`DepartmentPermission`** *(mới)* | Quyền mặc định theo `StaffDepartment` | `department`, `permissionId` | `permission` (`RESTRICT`) | PK ghép `[department, permissionId]` | Ghi `AuditLog` nếu chỉnh sửa | Mới |
| **`UserPermissionOverride`** *(mới)* | Cấp/thu hồi quyền cá nhân | `id`, `userId`, `permissionId`, `effect` (`GRANT`/`REVOKE`), `reason`, `grantedById`, `expiresAt?` | `user`, `permission`, `grantedBy` | Unique: `[userId, permissionId]`; Index: `[expiresAt]` | Ghi `AuditLog` bắt buộc; xóa/hết hạn kích hoạt `permissions:updated` | Mới |
| **`UserSession`** *(mới)* | Phiên đăng nhập theo thiết bị | `id`, `userId`, `tokenHash`, `userAgent?`, `ipAddress?`, `expiresAt`, `revokedAt?`, `createdAt` | `user` (`CASCADE`) | Unique: `tokenHash`; Index: `[userId, revokedAt]`, `[expiresAt]` | Cho phép thu hồi từng thiết bị; job dọn session hết hạn | Song song `tokenVersion` |
| **`AuditLog`** *(mới)* | Nhật ký kiểm toán bất biến | `id`, `actorUserId?`, `actorRole?`, `actorDept?`, `action`, `entityType`, `entityId?`, `severity` (`INFO`/`WARNING`/`CRITICAL`), `beforeData?` (Json), `afterData?` (Json), `reason?`, `requestId?`, `ipAddress?`, `userAgent?`, `createdAt` | `actorUser?` (`SET NULL`) | Index: `[entityType, entityId]`, `[actorUserId, createdAt]`, `[createdAt]`, `[severity]` | **Append-only.** Không update, không delete từ app role (`REVOKE UPDATE, DELETE` trên `app_user`!) | Mới |

### 3.2. Nhóm Cấu hình Tòa nhà, Căn hộ, Cư dân, Phương tiện, Khách & Tài liệu

| Model | Mục đích | Thuộc tính chính | Quan hệ | Unique / Index | Lifecycle / Audit / Xóa | Tương thích ngược |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`BuildingConfig`** *(mới)* | Cấu hình duy nhất 1 tòa nhà | `id` (singleton `=1`), `name`, `address`, `logoUrl?`, `workingHours?`, `contactPhone?`, `contactEmail?`, `emergencyHotlines` (Json), `bankId?`, `bankAccountNo?`, `bankAccountName?`, `allowPartialPayment` (`false`), `expenseApprovalThreshold` (`Decimal`), `requireBqtApprovalThreshold?` (`Decimal?`), `defaultSlaHours` (Json), `updatedById?` | `updatedBy?` | CHECK `id = 1` | Cập nhật ghi `AuditLog` (`CRITICAL` nếu đổi ngân hàng/ngưỡng duyệt) | Thay fallback `vietqr` hardcode |
| **`Room`** *(mở rộng nhẹ)* | Căn hộ tòa nhà | Giữ `id`, `roomNumber`, `floor`, `area`, `status`; thêm `roomType?`, `bedrooms?`, `archivedAt?`, `note?` | Giữ nguyên + `householdMembers[]`, `vehicles[]`, `visitorLogs[]`, `utilityMeters[]`, `emergencyAlerts[]` | Unique: `roomNumber`; Index: `[floor, status]`; CHECK `area > 0` | Không xóa cứng nếu có hóa đơn/ticket; archive mềm | Giữ nguyên 100% dữ liệu cũ |
| **`HouseholdMember`** *(mới)* | Thành viên hộ / khách thuê | `id`, `roomId`, `userId?`, `fullName`, `relationship` (`OWNER`/`FAMILY`/`TENANT`), `phone?`, `idCardLast4?`, `moveInDate`, `moveOutDate?`, `isActive`, `createdById`, `updatedById?` | `room` (`RESTRICT`), `user?` (`SET NULL`) | Index: `[roomId, isActive]` | Theo dõi chuyển đến/đi; không lưu số CCCD thô toàn phần nếu không mã hóa | Bổ sung không phá `User.roomId` |
| **`Vehicle`** *(mới)* | Phương tiện & gửi xe | `id`, `roomId`, `ownerUserId?`, `plateNumber`, `vehicleType` (`CAR`/`MOTORBIKE`/`BICYCLE`/`EV_BIKE`), `brandModel?`, `cardCode?`, `status` (`PENDING`/`APPROVED`/`REJECTED`/`ARCHIVED`), `approvedById?`, `approvedAt?`, `archivedAt?` | `room`, `owner?`, `approvedBy?` | Unique: `plateNumber` (active partial unique index); Index: `[roomId, status]`, `[cardCode]` | Archive thay vì xóa cứng; gắn tính phí gửi xe định kỳ | Mới |
| **`VisitorLog`** *(mới)* | Khách ra vào | `id`, `roomId?`, `hostUserId?`, `visitorName`, `phone?`, `idDocMasked?`, `purpose`, `checkInAt`, `checkOutAt?`, `verifiedById`, `note?` | `room?`, `host?`, `verifiedBy` | Index: `[checkInAt]`, `[roomId, checkInAt]` | Lưu lịch sử an ninh; không xóa cứng | Mới |
| **`BuildingDocument`** *(mới)* | Tài liệu / nội quy tòa nhà | `id`, `title`, `category` (`RULES`/`TARIFF`/`FORM`/`REPORT`/`OTHER`), `fileUrl`, `isPublicToResidents`, `version`, `uploadedById`, `archivedAt?` | `uploadedBy` | Index: `[category, isPublicToResidents]` | Archive phiên bản cũ | Mới |

### 3.3. Nhóm Ticket Thống Nhất, Sửa Chữa Có Phí & Work Order

| Model | Mục đích | Thuộc tính chính | Quan hệ | Unique / Index | Lifecycle / Audit / Xóa | Tương thích ngược |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`Ticket`** *(mở rộng)* | Module thống nhất Loại A (`BUILDING_MAINTENANCE`), Loại B (`PAID_REPAIR`) & Work Order nội bộ (`INTERNAL_WORK_ORDER`) | Giữ toàn bộ cột cũ; thêm: `ticketType` (default `BUILDING_MAINTENANCE`), `priority` (`LOW`/`MEDIUM`/`HIGH`/`URGENT`, default `MEDIUM`), `assignedById?`, `assetId?`, `slaDueAt?`, `firstResponseAt?`, `assignedAt?`, `startedAt?`, `completedAt?`, `closedAt?`, `cancelledAt?`, `cancellationReason?`, `pmRunId?` | Giữ nguyên + `history[]`, `quotes[]`, `asset?`, `stockTransactions[]`, `invoiceLineItems[]` | Index cũ + `[ticketType, status]`, `[priority, slaDueAt]`, `[assetId]` | Bổ sung `PENDING_QUOTE`, `QUOTED`, `QUOTE_APPROVED`, `QUOTE_REJECTED`, `CANCELLED` vào `TicketStatus`; không xóa cứng | Ticket cũ mặc định `BUILDING_MAINTENANCE` + `MEDIUM` |
| **`TicketHistory`** *(mới)* | Timeline chuyển trạng thái & ghi chú | `id`, `ticketId`, `actorUserId?`, `eventType` (`STATUS_CHANGE`/`ASSIGN`/`NOTE`/`QUOTE`/`MEDIA`/`MATERIAL`/`RATING`), `fromStatus?`, `toStatus?`, `content`, `isInternal`, `createdAt` | `ticket` (`CASCADE`), `actor?` (`SET NULL`) | Index: `[ticketId, createdAt]` | Append-only | Backfill 1 bản ghi `CREATED` cho ticket cũ |
| **`TicketQuote`** *(mới)* | Báo giá sửa chữa có phí (Loại B) | `id`, `ticketId`, `version`, `items` (Json: mô tả, sl, đơn giá), `laborFee` (`Decimal`), `materialCost` (`Decimal`), `totalAmount` (`Decimal`), `validUntil`, `status` (`DRAFT`/`PENDING_APPROVAL`/`QUOTED`/`APPROVED`/`REJECTED`/`EXPIRED`), `createdById`, `approvedById?`, `residentRespondedById?`, `residentRespondedAt?`, `residentNote?` | `ticket` (`RESTRICT`), `createdBy`, `approvedBy?`, `respondedBy?` | Unique: `[ticketId, version]`; Index: `[status, validUntil]`; CHECK `totalAmount = laborFee + materialCost AND totalAmount >= 0` | **Bắt buộc `APPROVED` từ cư dân mới cho bắt đầu sửa & tạo `InvoiceLineItem`!** | Mới |

### 3.4. Nhóm Cảnh Báo Khẩn Cấp (Độc Lập Với Ticket)

| Model | Mục đích | Thuộc tính chính | Quan hệ | Unique / Index | Lifecycle / Audit / Xóa | Tương thích ngược |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`EmergencyAlert`** *(mới)* | Nút **SOS** & **Báo cháy** | `id`, `type` (`SOS`/`FIRE_ALARM`), `status` (`ACTIVE`/`ACKNOWLEDGED`/`RESPONDING`/`RESOLVED`/`FALSE_ALARM`), `triggeredById`, `roomId?`, `locationNote?`, `message?`, `acknowledgedById?`, `acknowledgedAt?`, `respondingAt?`, `resolvedById?`, `resolvedAt?`, `resolutionNote?`, `createdAt`, `updatedAt` | `triggeredBy`, `room?`, `acknowledgedBy?`, `resolvedBy?` | Index: `[status, type, createdAt]`, `[roomId]`, `[triggeredById]` | **Không bao giờ xóa.** Mọi chuyển trạng thái ghi `AuditLog` mức `CRITICAL`. **Disclaimer:** không tích hợp phần cứng PCCC/114 | Mới (tách khỏi Ticket) |

### 3.5. Nhóm Tài Sản, Bảo Trì Định Kỳ, Kho Vật Tư, Nhà Cung Cấp & Hợp Đồng

| Model | Mục đích | Thuộc tính chính | Quan hệ | Unique / Index | Lifecycle / Audit / Xóa |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`Asset`** *(mới)* | Thiết bị & tài sản tòa nhà | `id`, `assetCode`, `name`, `category`, `location`, `manufacturer?`, `model?`, `serialNo?`, `purchaseDate?`, `warrantyUntil?`, `status` (`ACTIVE`/`MAINTENANCE`/`OUT_OF_SERVICE`/`RETIRED`), `vendorId?`, `note?`, `archivedAt?` | `vendor?`, `tickets[]`, `pmPlans[]` | Unique: `assetCode`; Index: `[category, status]` | Archive (`RETIRED`) |
| **`PreventiveMaintenancePlan`** *(mới)* | Lịch bảo trì định kỳ | `id`, `assetId`, `title`, `frequencyDays`, `checklistItems` (Json), `nextDueAt`, `assignedDept`, `defaultTechId?`, `isActive`, `createdById` | `asset`, `runs[]` | Index: `[isActive, nextDueAt]` | Tạm dừng (`isActive=false`) |
| **`PreventiveMaintenanceRun`** *(mới)* | Nhật ký lần thực hiện bảo trì | `id`, `planId`, `executedById`, `scheduledFor`, `completedAt?`, `status` (`SCHEDULED`/`IN_PROGRESS`/`PASSED`/`ISSUE_FOUND`/`SKIPPED`), `checklistResults` (Json), `note?`, `generatedTicketId?` | `plan`, `executedBy` | Index: `[planId, scheduledFor]`, `[status]` | Không xóa cứng |
| **`InventoryItem`** *(mới)* | Danh mục vật tư & tồn kho | `id`, `sku`, `name`, `unit`, `quantityOnHand` (`Decimal(12,2)`), `minThreshold` (`Decimal(12,2)`), `unitCost` (`Decimal(12,2)`), `location?`, `isActive` | `transactions[]` | Unique: `sku`; CHECK `quantityOnHand >= 0 AND minThreshold >= 0` | Archive (`isActive=false`) |
| **`StockTransaction`** *(mới)* | Phiếu nhập / xuất / điều chỉnh kho | `id`, `itemId`, `type` (`IN`/`OUT`/`ADJUST`), `quantity` (`Decimal(12,2)`), `unitCost?`, `ticketId?`, `vendorId?`, `reason?`, `performedById`, `approvedById?`, `createdAt` | `item`, `ticket?`, `vendor?`, `performedBy` | Index: `[itemId, createdAt]`, `[ticketId]`; CHECK `quantity > 0` | Append-only (điều chỉnh bằng giao dịch bù) |
| **`Vendor`** *(mới)* | Nhà cung cấp dịch vụ | `id`, `name`, `taxCode?`, `contactName?`, `phone?`, `email?`, `serviceCategory`, `bankInfo?`, `rating?`, `isActive` | `contracts[]`, `expenses[]`, `assets[]` | Index: `[serviceCategory, isActive]` | Archive (`isActive=false`) |
| **`Contract`** *(mới)* | Hợp đồng dịch vụ & bảo trì | `id`, `vendorId`, `contractCode`, `title`, `startDate`, `endDate`, `value` (`Decimal(12,2)`), `paymentCycle?`, `status` (`DRAFT`/`ACTIVE`/`EXPIRING`/`EXPIRED`/`TERMINATED`), `documentUrl?`, `managedById`, `approvedById?` | `vendor`, `expenses[]` | Unique: `contractCode`; Index: `[status, endDate]` | Không xóa cứng |

### 3.6. Nhóm Vận Hành, Ca Trực & Nhật Ký An Ninh

| Model | Mục đích | Thuộc tính chính | Quan hệ | Unique / Index | Lifecycle / Audit / Xóa |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`ShiftSchedule`** *(mới)* | Ca trực các bộ phận | `id`, `userId`, `department`, `shiftDate`, `shiftType` (`MORNING`/`AFTERNOON`/`NIGHT`/`FULL_DAY`), `status` (`SCHEDULED`/`CHECKED_IN`/`COMPLETED`/`ABSENT`), `handoverNote?`, `createdById` | `user` | Unique: `[userId, shiftDate, shiftType]`; Index: `[department, shiftDate]` | Ghi `AuditLog` khi đổi ca |
| **`ChecklistTemplate`** *(mới)* | Mẫu checklist vệ sinh / vận hành / tuần tra | `id`, `name`, `department`, `items` (Json), `frequency`, `isActive`, `createdById` | `runs[]` | Index: `[department, isActive]` | Archive |
| **`ChecklistRun`** *(mới)* | Kết quả thực hiện checklist | `id`, `templateId`, `areaName?`, `executedById`, `startedAt`, `completedAt?`, `results` (Json), `status` (`IN_PROGRESS`/`COMPLETED`/`ISSUE_REPORTED`), `note?` | `template`, `executedBy` | Index: `[templateId, completedAt]` | Không xóa cứng |
| **`SecurityLog`** *(mới)* | Nhật ký an ninh & tuần tra | `id`, `logType` (`PATROL`/`INCIDENT`/`HANDOVER`), `location`, `severity` (`INFO`/`LOW`/`MEDIUM`/`HIGH`), `description`, `mediaUrl?`, `recordedById`, `relatedAlertId?`, `createdAt` | `recordedBy`, `relatedAlert?` | Index: `[logType, createdAt]`, `[severity]` | Append-only |

### 3.7. Nhóm Chỉ Số Điện Nước, Biểu Phí & Tài Chính Nội Bộ

| Model | Mục đích | Thuộc tính chính | Quan hệ | Unique / Index | Lifecycle / Audit / Xóa |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`FeeTariff`** *(mới)* | Biểu phí có hiệu lực theo thời gian | `id`, `feeType` (`MANAGEMENT`/`PARKING_CAR`/`PARKING_BIKE`/`PARKING_EV`/`ELECTRIC`/`WATER`/`OTHER`), `name`, `unitPrice` (`Decimal(12,2)`), `tierConfig?` (Json), `unit`, `effectiveFrom`, `effectiveTo?`, `isActive`, `createdById`, `approvedById?` | — | Index: `[feeType, effectiveFrom]` | Không sửa biểu phí đã chốt hóa đơn; tạo version mới |
| **`UtilityMeter`** *(mới)* | Công tơ điện / đồng hồ nước | `id`, `roomId?`, `areaCode?`, `type` (`ELECTRIC`/`WATER`), `meterSerial`, `isActive` | `room?`, `readings[]` | Unique: `meterSerial`; Index: `[roomId, type]` | Archive |
| **`UtilityReading`** *(mới)* | Chỉ số điện/nước hàng tháng | `id`, `meterId`, `month` (`YYYY-MM`), `previousValue` (`Decimal(12,2)`), `currentValue` (`Decimal(12,2)`), `consumption` (`Decimal(12,2)`), `photoUrl?`, `status` (`RECORDED`/`APPROVED`/`BILLED`), `recordedById`, `approvedById?`, `approvedAt?` | `meter` | Unique: `[meterId, month]`; CHECK `currentValue >= previousValue AND consumption = currentValue - previousValue` | Không sửa sau khi `BILLED` |
| **`Invoice`** *(mở rộng)* | Hóa đơn hàng tháng | Giữ `roomId`, `month`, `managementFee`, `parkingFee`, `waterFee`, `otherFee`, `totalAmount`, `paidAmount`, `dueDate`, `status`; **thêm:** `electricFee` (`Decimal(12,2)`), `repairFee` (`Decimal(12,2)`), `workflowStatus` (`DRAFT`/`ISSUED`/`VOIDED`), `createdById?`, `approvedById?`, `approvedAt?`, `issuedAt?`, `voidReason?` | `room`, `payments[]`, `lineItems[]`, `adjustments[]` | Unique `[roomId, month]`; CHECK tất cả fee `>= 0` và `totalAmount = managementFee + parkingFee + electricFee + waterFee + repairFee + otherFee`; CHECK `paidAmount` bounds | Không xóa cứng; sau `ISSUED` chỉ sửa qua `InvoiceAdjustment`/`VOIDED` |
| **`InvoiceLineItem`** *(mới)* | Chi tiết từng dòng hóa đơn | `id`, `invoiceId`, `feeType`, `description`, `quantity`, `unitPrice`, `amount` (`Decimal(12,2)`), `ticketId?`, `utilityReadingId?` | `invoice` (`CASCADE`), `ticket?`, `utilityReading?` | Index: `[invoiceId]`, `[ticketId]` | Khóa cùng `Invoice` |
| **`Payment`** *(mở rộng)* | Giao dịch thu tiền | Giữ `invoiceId`, `amount`, `paymentMethod`, `transactionCode`, `note`, `paidAt`; **thêm:** `recordedById?`, `isReversed` (`false`), `idempotencyKey?` | `invoice`, `recordedBy?`, `reversals[]` | Unique `transactionCode`; CHECK `amount > 0` | **Không xóa cứng;** chỉ đảo bằng `PaymentReversal` |
| **`PaymentReversal`** *(mới)* | Đảo giao dịch thu tiền nhầm | `id`, `paymentId`, `amount` (`Decimal(12,2)`), `reason`, `status` (`PENDING_APPROVAL`/`APPROVED`/`REJECTED`), `requestedById`, `approvedById?`, `approvedAt?` | `payment`, `requestedBy`, `approvedBy?` | Index: `[paymentId, status]` | Maker-Checker bắt buộc |
| **`ExpenseVoucher`** *(mới)* | Phiếu chi nội bộ | `id`, `voucherCode`, `vendorId?`, `contractId?`, `budgetCategory`, `description`, `amount` (`Decimal(12,2)`), `status` (`DRAFT`/`PENDING_APPROVAL`/`APPROVED`/`PAID`/`REJECTED`), `createdById`, `approvedById?`, `bqtApprovedById?`, `paidAt?`, `receiptUrl?` | `vendor?`, `contract?` | Unique: `voucherCode`; CHECK `amount > 0`; Index: `[status, createdAt]` | Maker-Checker bắt buộc |
| **`Budget`** *(mới)* | Ngân sách theo năm/tháng/hạng mục | `id`, `year`, `month?`, `category`, `plannedAmount` (`Decimal(12,2)`), `createdById`, `approvedById?`, `note?` | — | Unique: `[year, month, category]`; CHECK `plannedAmount >= 0` | Ghi `AuditLog` |
| **`AccountingPeriod`** *(mới)* | Khóa kỳ kế toán tháng | `id`, `month` (`YYYY-MM`), `status` (`OPEN`/`CLOSED`), `closedById?`, `closedAt?` | — | Unique: `month` | Ngăn tạo/đảo giao dịch lùi vào kỳ `CLOSED` |

### 3.8. Nhóm Thông Báo, Media & Hạ Tầng Kỹ Thuật

| Model | Mục đích | Thuộc tính chính / Nâng cấp | Unique / Index | Lưu ý |
| :--- | :--- | :--- | :--- | :--- |
| **`Notification`** *(mở rộng)* | Thông báo tòa nhà / phòng / bộ phận / khẩn | Giữ cột cũ; thêm `targetScope` (`ALL`/`ROOM`/`DEPARTMENT`/`USER`/`ROLE`), `targetDepartment?`, `priority` (`NORMAL`/`HIGH`/`URGENT`), `entityType?`, `entityId?`, `targetPath?` | Index: `[targetScope, targetDepartment, createdAt]`, `[targetRoomId, createdAt]` | Loại bỏ dần magic string `'TECHNICIAN'` |
| **`NotificationRead`** *(mới)* | Trạng thái đã đọc trên **server** | `notificationId`, `userId`, `readAt` | PK ghép `[notificationId, userId]`; Index: `[userId, readAt]` | Thay thế `localStorage` (`DEF-11`) |
| **`MediaAsset`** *(giữ + job cleanup)* | Tài sản Cloudinary có kiểm duyệt | Giữ nguyên schema; gắn `reconcileOrphanedMediaAssets()` vào scheduler định kỳ + cấu hình upload constraints ở Cloudinary | Giữ nguyên | Không đổi provider |
| **`IdempotencyRecord`** *(giữ + cleanup)* | Chống gửi trùng HTTP mutation | Giữ nguyên; bổ sung job dọn bản ghi `expiresAt < now()` | Giữ nguyên | Cân nhắc thêm index `[userId, expiresAt]` |
| **`Feedback`** *(giữ + mở rộng nhẹ)* | Góp ý / phản ánh cư dân | Giữ nguyên; thêm index `@@index([repliedById])`, `category?`, `linkedTicketId?` | Bổ sung index cho `repliedById` | Có thể nâng cấp góp ý → Ticket khi cần |

---

## 4. Kế Hoạch Migration Chuyên Sâu: `otherFee` → `electricFee` + `otherFee` (`DEF-04`)

### 4.1. Phân tích tác động toàn hệ thống
Hiện trạng tại `e1a47a4`:
- **Database (`schema.prisma`, `20261209000000`):** Chỉ có 4 cột phí `managementFee`, `parkingFee`, `waterFee`, `otherFee`. Không có `electricFee`.
- **DB Constraints:**
  - `Invoice_fees_non_negative_check` tham chiếu trực tiếp 4 cột cũ.
  - `Invoice_total_matches_fees_check` ép `totalAmount = managementFee + parkingFee + waterFee + otherFee`.
- **Backend:** `invoices.validator.ts:154` gọi `otherFee` là "Phí khác", `invoices-write.handlers.ts` không có `electricFee`, `invoice.generator.ts:245` ghi comment `"Tiền điện (lưu cột otherFee)"`.
- **Frontend:** `BillingManagerPage.tsx:434-436`, `CreateInvoiceModal.tsx:152,157-158`, `BillingInvoiceTable.tsx:151`, `ResidentInvoicesPage.tsx:389-390` bind `"Tiền điện"` trực tiếp vào `otherFee` và **không có ô nhập `"Phí khác"`**.
- **Báo cáo / Dữ liệu lịch sử:** Dữ liệu đã lưu ở DB có thể trộn lẫn: dữ liệu seed từ dataset đặt tiền điện vào `otherFee`, còn dữ liệu do người dùng nhập qua `API` có thể đặt phí phát sinh khác vào `otherFee`.

### 4.2. Quy trình Migration an toàn (Không mất dữ liệu, Không đoán mò)
1. **Bước 1 — Schema & SQL CHECK constraints (Prompt 4):**
   - Thêm cột `"electricFee" DECIMAL(12,2) NOT NULL DEFAULT 0` và `"repairFee" DECIMAL(12,2) NOT NULL DEFAULT 0` vào `"Invoice"`.
   - `DROP CONSTRAINT "Invoice_fees_non_negative_check"` → `ADD CONSTRAINT` bao gồm đủ 6 cột phí (`>= 0`).
   - `DROP CONSTRAINT "Invoice_total_matches_fees_check"` → `ADD CONSTRAINT` kiểm tra `totalAmount = managementFee + parkingFee + electricFee + waterFee + repairFee + otherFee`.
   - Cập nhật đồng thời `.github/workflows/ci.yml` Step 11 (giữ đúng tên hoặc cập nhật mảng `expected_checks`).
   - **QUY TẮC BẢO TOÀN:** Trong migration tự động, **tuyệt đối KHÔNG tự động `SET electricFee = otherFee, otherFee = 0`**, vì các môi trường có thể chứa hóa đơn "phí khác" thật. Mọi dữ liệu lịch sử giữ nguyên `totalAmount`, `paidAmount`, `otherFee` và `electricFee = 0`.
2. **Bước 2 — Script đối soát dữ liệu lịch sử có kiểm duyệt (tùy chọn khi deploy thật):**
   - Viết script dry-run xuất danh sách hóa đơn cũ có `otherFee > 0` để Kế toán/BQL xác nhận dòng nào thực chất là Tiền điện, rồi mới chạy script chuyển đổi có ghi `AuditLog` (`INVOICE_LEGACY_FEE_RECLASSIFIED`).
3. **Bước 3 — Backend & Frontend & Dataset:**
   - Backend `invoices.validator.ts`, `invoices-write.handlers.ts`, `invoices-read.handlers.ts` chấp nhận đầy đủ 6 cột phí.
   - Frontend hiển thị đủ `Phí quản lý`, `Phí gửi xe`, `Tiền điện` (bind `electricFee`), `Tiền nước` (bind `waterFee`), `Phí sửa chữa` (bind `repairFee`, read-only từ Ticket Loại B), `Phí khác` (bind `otherFee`).
   - Cập nhật `backend/dataset/seed/generators/invoice.generator.ts`, `financial.check.ts`, `DATA_DICTIONARY.md` sinh tiền điện vào `electricFee` và phí khác vào `otherFee`.

---

## 5. Chiến Lược Migration Theo Giai Đoạn & An Toàn Rollback

| Giai đoạn | Prompt | Migration / Thay đổi DB chính | Cập nhật CI Step 11? |
| :--- | :---: | :--- | :---: |
| Nền tảng bảo mật & RBAC | **Prompt 2** | `Role` (`ADMIN/STAFF/RESIDENT/BQT`), `StaffDepartment`, `StaffProfile`, `Permission`, `RolePermission`, `DepartmentPermission`, `UserPermissionOverride`, `UserSession`, `AuditLog`, `BuildingConfig`, `User.mustChangePassword` | **Có** |
| Ticket thống nhất & Khẩn cấp | **Prompt 3** | Mở rộng `Ticket` (`ticketType`, `priority`, `SLA`, `CANCELLED`...), `TicketHistory`, `TicketQuote`, `EmergencyAlert` | **Có** |
| Tài chính & Sửa lỗi `electricFee` | **Prompt 4** | `Invoice.electricFee`, `Invoice.repairFee`, `InvoiceLineItem`, `workflowStatus`, `Payment.recordedById`, `PaymentReversal`, `FeeTariff`, `UtilityMeter`, `UtilityReading`, `ExpenseVoucher`, `Budget`, `AccountingPeriod` | **Có** |
| Cư dân, Khách, Xe & Tài liệu | **Prompt 5** | Mở rộng `Room`, `HouseholdMember`, `Vehicle`, `VisitorLog`, `BuildingDocument` | **Có** |
| Tài sản, Bảo trì, Kho, NCC, Ca trực | **Prompt 6** | `Asset`, `PreventiveMaintenancePlan/Run`, `InventoryItem`, `StockTransaction`, `Vendor`, `Contract`, `ShiftSchedule`, `ChecklistTemplate/Run`, `SecurityLog` | **Có** |
| Thông báo server & dọn Media | **Prompt 7** | `Notification` (`targetScope`, `targetDepartment`), `NotificationRead`, index `Feedback.repliedById` | **Có** |

### Nguyên tắc an toàn bắt buộc khi chạy mọi Migration
1. **Expand → Backfill → Verify → Contract:** Thêm cột/bảng mới nullable hoặc có default trước; backfill dữ liệu; chạy verification assertions; chỉ drop cột cũ ở prompt sau khi toàn bộ code đã chuyển sang cột mới.
2. **Backup trước migration:** `pg_dump --format=custom` trước khi deploy trên môi trường có dữ liệu.
3. **Kiểm tra drift bằng Shadow DB:** Giữ nguyên Step 9b của `.github/workflows/ci.yml` (`prisma migrate diff --exit-code`).
4. **Quyền tối thiểu `test_app_user`:** `AuditLog` chỉ cấp `SELECT, INSERT` (cấm `UPDATE, DELETE, TRUNCATE`) cho application role trong môi trường production/test hardening.
5. **Không sửa migration cũ đã apply:** Mọi thay đổi đều tạo thư mục migration mới theo thứ tự timestamp.
