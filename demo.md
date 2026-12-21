# Chạy TEST MODE & Tài khoản 4 Actor

## 1. Lệnh chạy TEST MODE (Windows PowerShell)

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

## 2. Tài khoản kiểm thử của 4 Actor

| Actor | Vai trò hiển thị | Tài khoản | Mật khẩu |
|---|---|---|---|
| `ADMIN` | Quản trị | `ad111` | `111` |
| `BQL` | Ban quản lý | `bql111` | `111` |
| `TECHNICIAN` | Kỹ thuật | `tech111` | `111` |
| `RESIDENT` | Cư dân | `res111` | `111` |
