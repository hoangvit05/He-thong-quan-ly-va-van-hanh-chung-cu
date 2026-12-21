# Chạy TEST MODE & Tài khoản 4 Actor

> **Lưu ý:** GitHub chỉ lưu mã nguồn (không lưu dữ liệu PostgreSQL Docker và không lưu file `.env.test`).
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

### Bước 2 — Khởi tạo PostgreSQL Test Container (cổng `5432`)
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

### Bước 4 — Tạo 2 file cấu hình cục bộ từ mẫu (đã bị `.gitignore` chặn commit)
```powershell
Copy-Item backend\.env.test.example backend\.env.test
Copy-Item web\.env.test.example web\.env.test
```
Mở `backend\.env.test` và sửa:
- `<YOUR_TEST_APP_PASSWORD>` → đúng `<MAT_KHAU_APP_TEST>` đã đặt ở Bước 2.
- `JWT_SECRET` → một chuỗi ngẫu nhiên tối thiểu 32 ký tự.

### Bước 5 — Nạp Dataset Seed vào Test Database trống (tạo sẵn 4 tài khoản demo)
> Chỉ chạy 1 lần khi database `apartment_test` còn **rỗng hoàn toàn (0 bản ghi)**. Seed Engine sẽ tự từ chối nếu DB đã có dữ liệu.
```powershell
cd backend
Get-Content ".env.test" | ForEach-Object {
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

## 2. Lệnh chạy TEST MODE hằng ngày (sau khi đã thiết lập)

### Bước 1 — Bật PostgreSQL Test
```powershell
docker start apartment-test-postgres-test-1
```

### Bước 2 — Chạy Backend Test (Terminal 1, cổng `5001`)
```powershell
cd backend
Get-Content ".env.test" | ForEach-Object {
  if ($_ -match '^\s*([^#=]+?)\s*=\s*(.*)$') {
    [Environment]::SetEnvironmentVariable($matches[1].Trim(), $matches[2].Trim().Trim('"').Trim("'"), 'Process')
  }
}
npm run dev
```

### Bước 3 — Chạy Frontend Web Test (Terminal 2, cổng `3001`)
```powershell
cd web
npm run dev:test
```

### Bước 4 — Truy cập giao diện TEST MODE
```text
http://localhost:3001/login
```

---

## 3. Tài khoản kiểm thử của 4 Actor (do Dataset Seed tạo sẵn)

| Actor | Vai trò hiển thị | Tài khoản | Mật khẩu |
|---|---|---|---|
| `ADMIN` | Quản trị | `ad111` | `111` |
| `BQL` | Ban quản lý | `bql111` | `111` |
| `TECHNICIAN` | Kỹ thuật | `tech111` | `111` |
| `RESIDENT` | Cư dân | `res111` | `111` |

> **Ghi chú:** Các tài khoản phụ khác do Dataset Seed tạo (`bql_02`, `technician_02`–`technician_05`, `cudan_<phòng>_<stt>`) cũng dùng chung mật khẩu kiểm thử `111`. Chỉ dùng các tài khoản và mật khẩu này trong môi trường kiểm thử/demo cục bộ — tuyệt đối không dùng cho Production.
