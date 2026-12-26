# MA TRẬN KIỂM THỬ NGHIỆM THU (ACCEPTANCE TEST MATRIX)

> **Phiên bản baseline mã nguồn:** `e1a47a41a2e047310fd292256913807c53ee5841`
> **Mục tiêu:** Đảm bảo mọi chức năng trong lộ trình Prompts 2–10 được kiểm chứng đầy đủ bằng automated tests ở tầng Unit, PostgreSQL 16 Integration (`test_app_user`), Security/RBAC, Business Workflow, Dataset, Frontend và E2E trước khi phát hành.

---

## 1. Chiến Lược & Tháp Kiểm Thử (Testing Pyramid)

| Tầng kiểm thử | Công cụ / Môi trường | Mục tiêu | Baseline hiện tại (`e1a47a4`) |
| :--- | :--- | :--- | :--- |
| **1. Backend Unit Tests** | `ts-node`, Node assert | Logic thuần, validator, state machine, Decimal, RBAC resolver | **10 suites — PASS** |
| **2. Backend Integration Tests** | PostgreSQL 16 Docker cô lập + role ít quyền `test_app_user` | Transaction, `FOR UPDATE`, CHECK constraints, migration, API ACL | **8 suites — PASS trên CI** |
| **3. Dataset Validation & Tests** | `test:dataset` & `validate:dataset` | Dữ liệu sinh nhất quán, không PII, khớp schema & business rules | **8 test suites + 8 checks — PASS** |
| **4. Web Unit & Contract Tests** | `node:test`, `node:assert/strict` | Helpers, auth vault, pagination, media upload, CSS isolation | **11 suites — PASS** |
| **5. Web Component / DOM Tests** *(mới — từ Prompt 2)* | Vitest + React Testing Library *(bổ sung sau)* | Render form, modal, RBAC menu, validation UX | Chưa có |
| **6. E2E Scenarios** *(mới — hoàn thiện Prompt 10)* | Playwright | Luồng xuyên suốt cả 8 actor trên trình duyệt thật (desktop & mobile viewport) | Chưa có |
| **7. Security / Migration Gates** | CI Step 9b, Step 11, secret scan, `npm audit` | Drift schema, ACL ít quyền, không lộ secret, zero-data-loss migration | Đang hoạt động trong `.github/workflows/ci.yml` |

---

## 2. Ma Trận Kiểm Thử Theo 8 Actor

| Actor | Test ID | Kịch bản kiểm thử chính (Positive) | Kịch bản từ chối bắt buộc (Negative / 403 / 400) |
| :--- | :--- | :--- | :--- |
| **`RESIDENT`** | `AT-RES-01` | Xem/sửa liên hệ cá nhân, đổi MK, xem & thu hồi phiên thiết bị khác | Không sửa được `role`, `department`, `roomId`, `isApproved` |
| | `AT-RES-02` | Xem thông tin căn hộ, hộ gia đình, gửi yêu cầu đăng ký xe | Không xem được dữ liệu căn hộ khác (IDOR → 403/404) |
| | `AT-RES-03` | Tạo Ticket Loại A (≤ 5 ảnh, không video), nghiệm thu + đánh giá 1–5 sao | Không gửi quá 5 ảnh, Base64, URL giả; không đánh giá ticket người khác |
| | `AT-RES-04` | Tạo Ticket Loại B, xem báo giá, **chấp nhận / từ chối báo giá** | Không thể bị bắt đầu/tính tiền khi chưa chấp nhận báo giá |
| | `AT-RES-05` | Kích hoạt nút **SOS** & **Báo cháy** → tự gắn phòng & thông báo khẩn | Không thể giả mạo `roomId`/`triggeredById` của cư dân khác |
| | `AT-RES-06` | Xem hóa đơn (tách rõ `Tiền điện`, `Phí khác`, `Phí sửa chữa`), chỉ số điện/nước, QR động | Không gọi được API `/api/technician/*`, `/api/billing` tạo/thu tiền |
| **`ADMIN`** | `AT-ADM-01` | Tạo nhân viên cá nhân, gán `StaffDepartment`, cấp/thu hồi override quyền | Không tự khóa mình; không khóa `ADMIN` hoạt động cuối cùng |
| | `AT-ADM-02` | Phân loại tài khoản `UNASSIGNED` từ migration `BQL` cũ | Reset MK phải xóa lockout & bật `mustChangePassword` |
| | `AT-ADM-03` | Cập nhật `BuildingConfig`, xem `AuditLog` toàn hệ thống | **Không có API sửa/xóa `AuditLog`** (mọi nỗ lực UPDATE/DELETE thất bại ở DB) |
| **`RECEPTION`** | `AT-REC-01` | Duyệt cư dân mới, xử lý chuyển đến/đi, duyệt xe sơ bộ, tiếp nhận Ticket | Bị 403 khi tạo/khóa nhân viên, thu tiền, duyệt phiếu chi, xem `AuditLog` |
| | `AT-REC-02` | Phản hồi góp ý, đăng thông báo, ghi nhận khách ra vào | Bị 403 khi tự chấp nhận báo giá thay cư dân |
| **`TECHNICAL`** | `AT-TEC-01` | Nhận Work Order được giao, cập nhật vật tư, tải ảnh/video nghiệm thu, báo xong | Bị 403 khi cập nhật Work Order của kỹ thuật viên khác |
| | `AT-TEC-02` | Ghi chỉ số điện/nước kèm ảnh; thực hiện bảo trì định kỳ; đề xuất xuất kho | Bị 403 khi thu tiền, sửa hóa đơn, duyệt chỉ số mình ghi, xuất quá tồn kho |
| | `AT-TEC-03` | Chỉ thấy đúng thông báo nội bộ/toàn tòa (nhất quán GET, Socket, Activity) | Bị 403 khi truy cập `users.*`, `invoices.*`, `expenses.*` |
| **`SECURITY`** | `AT-SEC-01` | Check-in/check-out khách, xác minh biển số xe, ghi tuần tra & bàn giao ca | Bị 403 khi xem hóa đơn, công nợ, chi phí, tạo tài khoản |
| | `AT-SEC-02` | Nhận SOS/Báo cháy realtime → `ACKNOWLEDGED` → `RESPONDING` → `RESOLVED` | Bắt buộc nhập lý do khi đóng `FALSE_ALARM`; không xóa được cảnh báo |
| **`ACCOUNTING`** | `AT-ACC-01` | Cấu hình biểu phí, duyệt chỉ số điện/nước, lập hóa đơn tách `electricFee`/`otherFee`/`repairFee` | Bị 403 khi lập hóa đơn cho phòng không hợp lệ (nếu cấu hình cấm) |
| | `AT-ACC-02` | Ghi nhận thanh toán (`VIETQR`, `BANK_TRANSFER`, `CASH`), chống trùng `transactionCode` | Không thể tự duyệt `PaymentReversal` / `ExpenseVoucher` do mình lập |
| | `AT-ACC-03` | Lập báo cáo doanh thu, công nợ aging, ngân sách vs thực tế; xuất CSV | Bị 403 khi tạo/sửa dữ liệu sau khi kỳ kế toán đã `CLOSED` |
| **`OPERATIONS`** | `AT-OPS-01` | Tạo/thực hiện checklist vệ sinh, xếp ca trực, quản lý nhà cung cấp & hợp đồng | Bị 403 khi thu tiền, sửa biểu phí, xóa `AuditLog`, quản lý phân quyền |
| **`BQT`** | `AT-BQT-01` | Xem báo cáo tài chính, ngân sách, SLA, hợp đồng, cảnh báo khẩn, AuditLog tóm tắt | Bị 403 khi sửa hóa đơn, sửa Ticket, tạo nhân sự, thay đổi cấu hình |
| | `AT-BQT-02` | Phê duyệt phiếu chi vượt ngưỡng khi `requireBqtApprovalThreshold` được bật | Bị 403 nếu ngưỡng chưa kích hoạt hoặc khoản dưới hạn mức BQT |

---

## 3. Các Bộ Kiểm Thử Chuyên Sâu Bắt Buộc

### 3.1. RBAC, IDOR & Segregation of Duties (SoD)
- **`RBAC-01`:** Mọi route backend trả `401` khi thiếu/hết hạn/revoked JWT và `403` khi thiếu mã quyền tương ứng (kiểm tra tự động bằng route-table matrix test).
- **`RBAC-02`:** `UserPermissionOverride` với `effect = REVOKE` luôn ghi đè `DepartmentPermission` và `GRANT` trùng quyền.
- **`RBAC-03`:** Đổi `department` hoặc override quyền có hiệu lực ngay (phát `permissions:updated` / tăng `tokenVersion`).
- **`RBAC-04`:** Cư dân bị `403` ở mọi đường dẫn `/api/technician/*`, `/api/admin/*`, `/api/finance/*`, `/api/security/*`.
- **`RBAC-05`:** Maker-Checker chặn `createdById === approvedById` ở `ExpenseVoucher`, `PaymentReversal`, `InvoiceAdjustment`.
- **`RBAC-06`:** `POST /api/auth/demo-sessions` trả `404`/`403` ở `production`, `staging` và khi `NODE_ENV` không được thiết lập; production Web build không có nút `DEMO` và không cho `sessionStorage` bật test mode.

### 3.2. Tài Chính, `electricFee` & Độ Chính Xác Số Học
- **`FIN-01`:** `Invoice_fees_non_negative_check` & `Invoice_total_matches_fees_check` từ chối mọi giá trị âm hoặc `totalAmount` lệch tổng 6 cột phí (`managementFee`, `parkingFee`, `electricFee`, `waterFee`, `repairFee`, `otherFee`).
- **`FIN-02`:** `electricFee` và `otherFee` độc lập hoàn toàn từ DB → API → UI → Báo cáo → Dataset.
- **`FIN-03`:** Race condition: 2 request thanh toán đồng thời cùng `Invoice` qua `Promise.all` → nhờ `SELECT ... FOR UPDATE`, chỉ 1 request thành công, không bao giờ xảy ra overpayment.
- **`FIN-04`:** `Idempotency-Key`: gửi lại thanh toán giống hệt không cộng dồn 2 lần; gửi khác payload cùng key trả `409 Conflict`.
- **`FIN-05`:** VietQR động dùng `BuildingConfig` / `qrData.vietQrUrl`; nhất quán làm tròn VND (không gây `OVERPAYMENT` khi nộp đúng số QR).
- **`FIN-06`:** Không thể xóa cứng `Invoice` đã `ISSUED` hoặc `Payment`; sai sót chỉ xử lý qua `PaymentReversal` / `VOIDED` kèm `AuditLog`.
- **`FIN-07`:** `StockTransaction` xuất kho đồng thời không thể làm `quantityOnHand < 0`.

### 3.3. Ticket Loại B (Sửa Chữa Có Phí)
- **`TICK-B-01`:** Cố chuyển Ticket Loại B sang `ASSIGNED` / `IN_PROGRESS` khi chưa có `TicketQuote.status = APPROVED` → **bị chặn 400/409**.
- **`TICK-B-02`:** Nhân viên (`ADMIN`/`RECEPTION`/`TECHNICAL`/`ACCOUNTING`) gọi endpoint `quotes.resident_respond` → **bị chặn 403**.
- **`TICK-B-03`:** Cư dân căn hộ khác gọi `quotes.resident_respond` → **bị chặn 403**.
- **`TICK-B-04`:** Chấp nhận báo giá → hoàn thành → cư dân nghiệm thu → tự tạo `InvoiceLineItem` đúng số tiền báo giá, không trùng lặp khi retry.
- **`TICK-B-05`:** Từ chối báo giá → Ticket đóng trạng thái `QUOTE_REJECTED`, **không** sinh `Invoice` hay Work Order.

### 3.4. Cảnh Báo Khẩn Cấp (`SOS` & `FIRE_ALARM`)
- **`EMR-01`:** Kích hoạt `SOS` tự gắn đúng `triggeredById` & `roomId` từ DB (bỏ qua nếu client cố gửi ID khác).
- **`EMR-02`:** Đẩy Socket.IO `emergency:alert` tới đúng nhóm (`SECURITY`, `ADMIN`, `RECEPTION`; thêm `TECHNICAL` cho `FIRE_ALARM`); **không** gửi nhầm tới cư dân căn hộ khác.
- **`EMR-03`:** Quy trình `ACTIVE → ACKNOWLEDGED → RESPONDING → RESOLVED/FALSE_ALARM` lưu đủ người và thời điểm; đóng `FALSE_ALARM` thiếu ghi chú bị `400`.
- **`EMR-04`:** Không tồn tại endpoint xóa `EmergencyAlert`; DB `test_app_user` không `DELETE` được.

### 3.5. Migration An Toàn (Zero-Data-Loss)
- **`MIG-01`:** Dựng snapshot DB với dữ liệu `e1a47a4` (gồm `ADMIN`, `BQL`, `TECHNICIAN`, `RESIDENT`, `Invoice.otherFee > 0`, `Ticket`, `Feedback`, `Notification`, `MediaAsset`), chạy toàn bộ migration mới:
  - 100% `User.id`, `password` hash, `roomId`, `isApproved`, `isActive`, `tokenVersion` giữ nguyên.
  - Tài khoản `BQL` cũ được gán `STAFF` + `UNASSIGNED` (không bị suy đoán sai).
  - Tài khoản `TECHNICIAN` cũ được gán `STAFF` + `TECHNICAL`.
  - Mọi FK trên 6 bảng + `IdempotencyRecord.userId` nguyên vẹn 100%.
  - Mọi `Invoice.totalAmount` & `paidAmount` lịch sử không đổi dù chỉ `0.01` VND.
- **`MIG-02`:** Shadow DB `prisma migrate diff --exit-code` = 0 (không drift).

### 3.6. Security, Notification & Media
- **`SEC-01`:** Brute-force login / lockout không khóa chéo do attacker spam username; `reset-password` xóa lockout.
- **`SEC-02`:** Rate limit áp dụng trên `/api/media/confirm`, `/api/media/access/*`, `/api/invoices*`, `/api/rooms`, `/api/residents`.
- **`SEC-03`:** Xuất CSV trung hòa các giá trị bắt đầu bằng `=`, `+`, `-`, `@` (chống CSV Formula Injection).
- **`NTF-01`:** Trạng thái đã đọc lưu trên `NotificationRead` đồng bộ chính xác giữa 2 phiên trình duyệt khác nhau.
- **`NTF-02`:** Mỗi tab trình duyệt chỉ mở **1** kết nối Socket.IO duy nhất.
- **`MED-01`:** Job `reconcileOrphanedMediaAssets()` dọn đúng asset xác nhận nhưng không gắn sau TTL và không chạm asset đã gắn `Ticket`.

---

## 4. Kịch Bản E2E Trọng Tâm (Playwright — Prompt 10)

1. **`E2E-01` (Nhân sự & RBAC):** Admin tạo lễ tân & kỹ thuật viên → lễ tân bị 403 khi mở tài chính → Admin cấp override tạm → truy cập được → thu hồi → 403 ngay.
2. **`E2E-02` (Ticket Loại A):** Cư dân tạo phiếu kèm 3 ảnh → Lễ tân gán Kỹ thuật → Kỹ thuật xem ảnh phóng to, nhận việc, ghi vật tư, tải ảnh sau sửa, báo xong → Cư dân nghiệm thu 5 sao → đóng phiếu.
3. **`E2E-03` (Ticket Loại B Có Phí):** Cư dân yêu cầu sửa chữa có phí → BQL/KT lập báo giá → cư dân xem và chấp nhận → KT xử lý & hoàn thành → cư dân nghiệm thu → tự tạo `InvoiceLineItem` đúng số tiền → Kế toán ghi nhận thanh toán.
4. **`E2E-04` (Khẩn cấp):** Cư dân kích hoạt SOS (viewport mobile 390px) → An ninh (desktop 1440px) thấy overlay realtime, bấm tiếp nhận, xử lý và đóng → lịch sử lưu bất biến.
5. **`E2E-05` (Chu trình Tài chính):** Kỹ thuật ghi chỉ số điện/nước kèm ảnh → Kế toán duyệt → lập hóa đơn (tách rõ Điện & Phí khác) → cư dân xem hóa đơn & QR động → Kế toán ghi nhận thanh toán → Kế toán thử tự đảo giao dịch bị chặn → Admin duyệt đảo → AuditLog ghi đủ vết.
6. **`E2E-06` (Cư dân mới):** Tự đăng ký → chưa đăng nhập được → Lễ tân duyệt & gán phòng → đăng nhập thành công → đăng ký xe → Lễ tân duyệt xe → chuyển đi → phòng tự cập nhật trạng thái khi hết cư dân hoạt động.
7. **`E2E-07` (Thông báo đa thiết bị):** Gửi thông báo → cư dân đọc ở trình duyệt A → mở trình duyệt B đã hiển thị "Đã đọc".
8. **`E2E-08` (BQT giám sát):** BQT xem báo cáo tài chính/công nợ/AuditLog tóm tắt → duyệt phiếu chi vượt ngưỡng → không thể sửa hóa đơn trực tiếp.

---

## 5. Yêu Cầu Cổng Kiểm Tra CI/CD (`.github/workflows/ci.yml`)

1. **`whitespace`:** `git diff --check`, không tracked `.env`, `*.sh` giữ LF, quét secret trên toàn repo & `web/src/**`.
2. **`backend`:** `prisma validate` → `prisma generate` → `tsc --noEmit` → `npm run build` → Unit tests → PostgreSQL 16 Docker cô lập → Shadow DB drift check → `prisma migrate deploy` → **PL/pgSQL ACL Assertions** (cập nhật đồng bộ mảng `expected_tables`, `expected_seqs`, `expected_checks`, kiểm tra `AuditLog` cấm UPDATE/DELETE trên `test_app_user`) → Integration tests → Teardown.
3. **`dataset`:** `prisma generate` → `npm run test:dataset` → `npm run validate:dataset`.
4. **`web`:** `tsc --noEmit` → `npm test` → (từ Prompt 2: component tests) → `npm run build` → Quét secret trong `web/dist/` (bổ sung assert không chứa nút/endpoint `DEMO` trong production bundle).
5. **`e2e` *(từ Prompt 10)*:** Khởi chạy stack cô lập + chạy 8 kịch bản Playwright E2E ở cả desktop & mobile viewport.
6. **Quy tắc merge:** Mọi PR vào `main` chỉ được merge khi toàn bộ job CI báo `success`, không bỏ qua test lỗi hoặc dùng mock thay DB thật cho constraint/transaction.
