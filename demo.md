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

## 4. Tài khoản 4 Actor (do Dataset Seed tạo sẵn)

| Actor | Vai trò hiển thị | Tài khoản | Mật khẩu |
| :--- | :--- | :--- | :--- |
| `ADMIN` | Quản trị | `ad111` | `111` |
| `BQL` | Ban quản lý | `bql111` | `111` |
| `TECHNICIAN` | Kỹ thuật viên | `bkt111` | `111` |
| `RESIDENT` | Cư dân đã duyệt | `cd111` | `111` |

> **Ghi chú:** Các tài khoản phụ khác do Dataset Seed tạo (`bql_02`, `technician_02`–`technician_05`, `cudan_<phòng>_<stt>`) cũng dùng chung mật khẩu kiểm thử `111`. Chỉ dùng các tài khoản và mật khẩu này trong môi trường kiểm thử/demo cục bộ — tuyệt đối không dùng cho Production.

---

## 5. Kiểm tra nhanh Backend
- `http://localhost:5000/health` → HTTP `200`
- `http://localhost:5000/ready` → HTTP `200` (`database: connected`)
