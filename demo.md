# Khởi chạy hệ thống, Chế độ DEMO & Tài khoản 4 Actor

Hệ thống đã được thống nhất về **1 giao diện đăng nhập duy nhất**, **2 lệnh khởi chạy terminal duy nhất**, và nút **`DEMO`** ở góc trên bên phải màn hình đăng nhập.

> **Lưu ý:** GitHub chỉ lưu mã nguồn (không lưu dữ liệu PostgreSQL Docker và không lưu file `.env`).
> Khi mới pull code về máy lần đầu, hãy làm **Mục 1** một lần duy nhất để khởi tạo database và nạp sẵn bộ 4 tài khoản demo. Những lần sau chỉ cần làm **Mục 2**.

---

## 1. Thiết lập lần đầu cho máy mới pull từ GitHub (chỉ làm 1 lần)

Thực hiện trên **Windows PowerShell** tại thư mục gốc dự án.

### Bước 1 — Cài đặt thư viện & sinh Prisma Client
```powershell
cd backend
npm ci
npm run prisma:generate
cd ..\web
npm ci
cd ..
```

### Bước 2 — Khởi tạo PostgreSQL Container (cổng `5432`)
Đặt mật khẩu cục bộ (tự chọn) rồi dựng container cô lập:
```powershell
$env:POSTGRES_PASSWORD = "<MAT_KHAU_ADMIN_TEST>"
$env:POSTGRES_APP_PASSWORD = "<MAT_KHAU_APP_TEST>"
docker compose -f docker-compose.test.yml -p apartment-test up -d
```

### Bước 3 — Áp dụng Prisma migrations & khóa quyền bảng migration
```powershell
cd backend
$env:DATABASE_URL = "postgresql://test_user:<MAT_KHAU_ADMIN_TEST>@127.0.0.1:5432/apartment_test?schema=public"
npx prisma migrate deploy --schema=src/database/schema.prisma
docker exec apartment-test-postgres-test-1 psql -U test_user -d apartment_test -c 'REVOKE ALL ON TABLE public."_prisma_migrations" FROM test_app_user;'
Remove-Item Env:DATABASE_URL
cd ..
```

### Bước 4 — Tạo file cấu hình cục bộ từ mẫu (đã bị `.gitignore` chặn commit)
```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item web\.env.example web\.env
```
Mở `backend\.env` và cấu hình:
- `DATABASE_URL` trỏ tới database cục bộ (cổng `5432`).
- `JWT_SECRET` → một chuỗi ngẫu nhiên tối thiểu 32 ký tự.

### Bước 5 — Nạp Dataset Seed vào Database trống (tạo sẵn 4 tài khoản demo)
> Chỉ chạy 1 lần khi database còn **rỗng hoàn toàn (0 bản ghi)**. Seed Engine sẽ tự từ chối nếu DB đã có dữ liệu.
```powershell
cd backend
Get-Content ".env" | ForEach-Object {
  if ($_ -match '^\s*([^#=]+?)\s*=\s*(.*)$') {
    [Environment]::SetEnvironmentVariable($matches[1].Trim(), $matches[2].Trim().Trim('"').Trim("'"), 'Process')
  }
}
$env:ALLOW_DATASET_SEED = "true"
$env:DATASET_DB_ALLOWLIST = "127.0.0.1:5432/apartment_test"
npx ts-node dataset/seed/index.ts
Remove-Item Env:ALLOW_DATASET_SEED, Env:DATASET_DB_ALLOWLIST
cd ..
```

---

## 2. Lệnh khởi chạy hằng ngày (chỉ 2 terminal)

**Terminal 1 — Backend (cổng `5000`):**
```powershell
cd backend
npm run dev
```

**Terminal 2 — Frontend (cổng `3000`):**
```powershell
cd web
npm run dev
```

Mở trình duyệt tại: **`http://localhost:3000`**

---

## 3. Cách vào REAL MODE và DEMO MODE từ cùng 1 màn hình đăng nhập

- **Vào REAL MODE (đăng nhập thường):** Nhập tài khoản và mật khẩu rồi bấm **Đăng nhập**. Hệ thống mở đúng 1 phiên duy nhất theo vai trò (`localStorage`), ẩn thanh chuyển đổi 4 actor và hiển thị biểu tượng actor đang đăng nhập ở góc trên bên trái.
- **Vào DEMO MODE (4 actor):** Bấm nút **`DEMO`** màu vàng ở **góc trên bên phải** màn hình `/login`. Hệ thống gọi `POST /api/auth/demo-sessions` để nhận 4 JWT thật cho 4 vai trò (`ADMIN`, `BQL`, `TECHNICIAN`, `RESIDENT`) và mở thẳng giao diện có thanh chuyển đổi giữa cả 4 actor mà không cần nhập mật khẩu. Bấm **Thoát DEMO** trên Header để quay về `/login`.

---

## 4. Tài khoản & Dataset đã đồng bộ (tất cả mật khẩu đều là `111`)

> **Lưu ý:** 100% tài khoản trong Dataset Seed (**127 tài khoản**: 1 ADMIN, 1 BQL, 5 TECHNICIAN, 120 RESIDENT) đều dùng chung mật khẩu kiểm thử **`111`**, đã kích hoạt và phê duyệt sẵn (`isApproved = true`, `isActive = true`). Tuyệt đối không dùng các tài khoản/mật khẩu này cho Production.

### 4.1. Bộ 4 tài khoản DEMO chính

| Actor | Vai trò | Họ và tên | Tài khoản | Mật khẩu | Dữ liệu liên kết sẵn |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `ADMIN` | Quản trị viên | Quản Trị Viên Hệ Thống | `ad111` | `111` | Quản lý toàn bộ 127 tài khoản, 13 thông báo đã gửi, 18 phản hồi góp ý |
| `BQL` | Ban quản lý (duy nhất) | Nguyễn Thị Thanh Mai | `bql111` | `111` | Quản lý căn hộ, cư dân, điều phối sự cố, hóa đơn, 12 thông báo, 12 phản hồi góp ý |
| `TECHNICIAN` | Kỹ thuật viên | Lê Văn Kỹ Thuật | `bkt111` | `111` | Được phân công **33 phiếu sự cố** |
| `RESIDENT` | Cư dân (Phòng `101`, Tầng `1`) | Trần Thị Cường | `cd111` | `111` | **3 phiếu sự cố**, **2 góp ý**, **5 hóa đơn** |

### 4.2. Toàn bộ 7 tài khoản nhân sự (ADMIN / BQL / TECHNICIAN)

| ID | Tài khoản | Mật khẩu | Vai trò | Họ và tên | Phiếu được gán / Thông báo / Phản hồi |
| :---: | :--- | :---: | :--- | :--- | :--- |
| `1` | `ad111` | `111` | `ADMIN` | Quản Trị Viên Hệ Thống | 13 thông báo · 18 phản hồi góp ý |
| `2` | `bql111` | `111` | `BQL` | Nguyễn Thị Thanh Mai | 12 thông báo · 12 phản hồi góp ý |
| `3` | `bkt111` | `111` | `TECHNICIAN` | Lê Văn Kỹ Thuật | **33 phiếu** |
| `4` | `technician_02` | `111` | `TECHNICIAN` | Phạm Hữu Điện | **26 phiếu** |
| `5` | `technician_03` | `111` | `TECHNICIAN` | Vũ Minh Nước | **38 phiếu** |
| `6` | `technician_04` | `111` | `TECHNICIAN` | Hoàng Đình Thang | **30 phiếu** |
| `7` | `technician_05` | `111` | `TECHNICIAN` | Đỗ Quang Lạnh | **20 phiếu** |

### 4.3. Tài khoản Cư dân (120 tài khoản — tất cả mật khẩu `111`)

- Tài khoản chính: **`cd111`** (Phòng `101`, Tầng `1`, mật khẩu `111`).
- 119 tài khoản còn lại theo quy tắc: **`cudan_<số_phòng>_<stt>`** (ví dụ: `cudan_102_1`, `cudan_102_2`, `cudan_104_1`, `cudan_106_1`, ...), tất cả mật khẩu **`111`**, đã phê duyệt 100% và gắn với căn hộ đang ở (`OCCUPIED`).

| Tài khoản | Mật khẩu | Họ và tên | Căn hộ | Tầng |
| :--- | :---: | :--- | :---: | :---: |
| `cd111` | `111` | Trần Thị Cường | `101` | `1` |
| `cudan_102_1` | `111` | Dương Đình Vy | `102` | `1` |
| `cudan_102_2` | `111` | Võ Ngọc Long | `102` | `1` |
| `cudan_104_1` | `111` | Đoàn Anh An | `104` | `1` |
| `cudan_104_2` | `111` | Võ Hữu Linh | `104` | `1` |
| `cudan_106_1` | `111` | Đỗ Minh Giang | `106` | `1` |
| `cudan_106_2` | `111` | Dương Kim Quân | `106` | `1` |
| `cudan_107_1` | `111` | Hồ Thu Lan | `107` | `1` |
| `cudan_107_2` | `111` | Võ Hồng Hương | `107` | `1` |
| `cudan_108_1` | `111` | Hoàng Hữu Hùng | `108` | `1` |
| `cudan_108_2` | `111` | Lê Anh Sơn | `108` | `1` |
| `cudan_109_1` | `111` | Nguyễn Hải Phong | `109` | `1` |

### 4.4. Quy mô & chuẩn logic Dataset (`seed = 20261111`)

- **Room:** `100` căn hộ (`OCCUPIED` / `VACANT` / `MAINTENANCE`)
- **User:** `127` tài khoản (100% mật khẩu `111`, 0 tài khoản chưa duyệt, 0 tài khoản khóa; **chỉ 1 tài khoản BQL: `bql111`**)
- **Ticket:** `175` phiếu (11 hạng mục, **đã bỏ PCCC**; `cd111` có 3 phiếu gốc liên kết trực tiếp với `bkt111`)
- **Invoice:** `500` hóa đơn (chỉ 2 trạng thái `PAID` / `UNPAID`, **0 hóa đơn `PARTIALLY_PAID`**; cột `otherFee` hiển thị là **Tiền điện**)
- **Payment:** `444` giao dịch (chỉ `BANK_TRANSFER` / `CASH`, **0 giao dịch `VIETQR`**)
- **Feedback:** `40` góp ý (`cd111` có 2 góp ý sẵn)
- **Notification:** `25` thông báo (gồm **5 thông báo nội bộ BQL → Ban Kỹ Thuật** cho toàn bộ tài khoản BKT và 20 thông báo toàn tòa nhà / riêng căn hộ)
- **MediaAsset:** `0` (Zero-Asset Policy)

---

## 5. Kiểm tra nhanh Backend
- `http://localhost:5000/health` → HTTP `200`
- `http://localhost:5000/ready` → HTTP `200` (`database: connected`)
