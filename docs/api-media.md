# TÀI LIỆU KỸ THUẬT & API CONTRACT: CLOUDINARY MEDIA UPLOAD
**Phân hệ:** Tải lên & Quản lý Tệp Đa phương tiện (Media Upload)
**Công nghệ:** Node.js, Express, TypeScript, Cloudinary v2 SDK, HMAC-SHA256 Intent Tokens
**Trạng thái tích hợp:** Backend hoàn thiện; Mobile đã tích hợp luồng Direct Signed Upload cho `tickets`; Web `TechnicianTasksPage` hiện nhập/kiểm tra `completedMediaUrl` dạng URL; việc nghiệm thu upload Cloudinary thật phụ thuộc cấu hình `CLOUDINARY_*` trên máy chủ.

---

## 1. TỔNG QUAN KIẾN TRÚC TẢI LÊN TRỰC TIẾP (DIRECT SIGNED UPLOAD)

Hệ thống triển khai cơ chế **Signed Direct Upload** nhằm:
1. Giảm tải tuyệt đối lưu lượng băng thông và bộ nhớ cho máy chủ Backend (tránh việc gửi Base64 hoặc stream nhị phân dung lượng lớn qua Express).
2. Tận dụng CDN toàn cầu và khả năng nén ảnh/video tự động của Cloudinary.
3. Bảo đảm an ninh tối đa: Máy chủ Backend kiểm soát 100% cấu hình bảo mật (Folder, Public ID, Whitelist mục đích, Giới hạn kích thước, Overwrite policy, Chữ ký và Thời hạn hiệu lực).
4. **Không tin tưởng Client:** Sau khi tải lên, Client phải gửi yêu cầu xác nhận kèm **Upload Intent Token** có chữ ký HMAC-SHA256 để Backend kiểm duyệt chéo dung lượng, định dạng và quyền sở hữu trước khi chấp nhận lưu vào cơ sở dữ liệu.

```mermaid
sequenceDiagram
    autonumber
    actor Client as Web / Mobile App
    participant Backend as Backend API Server
    participant Cloudinary as Cloudinary CDN
    participant DB as PostgreSQL Database

    Note over Client,Backend: BƯỚC 1: YÊU CẦU CẤP CHỮ KÝ TẢI LÊN
    Client->>Backend: POST /api/media/signature (Bearer Token, purpose, ticketId)
    Backend->>Backend: Kiểm tra RBAC, Ticket Ownership, sinh Public ID ngẫu nhiên
    Backend->>Backend: Ký parameters bằng Cloudinary SDK & sinh Intent Token
    Backend-->>Client: 200 OK (uploadUrl, signature, publicId, intentToken, limits)

    Note over Client,Cloudinary: BƯỚC 2: TẢI LÊN TRỰC TIẾP
    Client->>Cloudinary: POST uploadUrl (File binary, signature, timestamp, public_id...)
    Cloudinary-->>Client: 200 OK (public_id, secure_url, bytes, format)

    Note over Client,Backend: BƯỚC 3: XÁC NHẬN VÀ KIỂM DUYỆT TÀI SẢN
    Client->>Backend: POST /api/media/confirm (publicId, intentToken, resourceType)
    Backend->>Backend: Xác minh tính toàn vẹn chữ ký HMAC của Intent Token
    Backend->>Cloudinary: Truy vấn Admin API kiểm tra bytes và format thực tế
    alt Dung lượng hoặc định dạng vi phạm
        Backend->>Cloudinary: Thu hồi & Xóa tệp ngay lập tức (destroy)
        Backend-->>Client: 400 Bad Request (Tệp vi phạm chính sách)
    else Tệp hợp lệ
        Backend-->>Client: 200 OK (Confirmed Asset Metadata, secureUrl)
    end

    Note over Client,DB: BƯỚC 4: GẮN URL VÀO NGHIỆP VỤ
    Client->>Backend: POST /api/tickets hoặc PUT /api/tickets/:id/status (kèm secureUrl)
    Backend->>DB: Lưu URL ảnh vào CSDL (mediaUrl / completedMediaUrl)
```

---

## 2. QUY ĐỊNH MỤC ĐÍCH TẢI LÊN & MA TRẬN PHÂN QUYỀN (RBAC)

Máy chủ áp dụng Whitelist nghiêm ngặt cho trường `purpose`. Tuyệt đối không cho phép client tự gửi đường dẫn thư mục (`folder`).

| Mục đích (`purpose`) | Vai trò được phép (`Role`) | Yêu cầu `ticketId` | Thư mục lưu trữ trên Cloudinary (`folder`) |
| :--- | :--- | :---: | :--- |
| `tickets` | `RESIDENT`, `BQL`, `ADMIN` | Không bắt buộc (Nếu có: Cư dân phải là chủ phiếu hoặc cùng căn hộ) | `apartment/tickets/${ticketId ? 'ticket_' + ticketId : 'general'}` |
| `materials` | `TECHNICIAN`, `BQL`, `ADMIN` | **BẮT BUỘC** (Thợ phải được phân công xử lý phiếu và phiếu đang `IN_PROGRESS` / `COMPLETED`) | `apartment/materials/ticket_${ticketId}` |
| `announcements` | `BQL`, `ADMIN` | Không | `apartment/announcements` |

---

## 3. GIỚI HẠN TỆP & CHÍNH SÁCH BẢO MẬT (FILE LIMITS & POLICY)

| Loại tài nguyên (`resourceType`) | Định dạng cho phép (`allowedFormats`) | Dung lượng tối đa (`maxFileSize`) | Hành vi khi vi phạm |
| :--- | :--- | :---: | :--- |
| **Ảnh (`image`)** | `jpg`, `jpeg`, `png`, `webp` | **5 MB** (5,242,880 bytes) | Bị từ chối xác nhận (400), Backend tự động kích hoạt `destroy` để xóa tệp khỏi Cloudinary CDN |
| **Video (`video`)** | `mp4`, `mov` | **20 MB** (20,971,520 bytes) | Bị từ chối xác nhận (400), Backend tự động xóa tệp |

- **Chính sách Overwrite:** Toàn bộ chữ ký được sinh ra với `overwrite: false`. Không ai có thể tải đè hoặc phá hủy ảnh cũ bằng cách gửi trùng tên file.
- **Tính ngẫu nhiên của Public ID:** Máy chủ sinh định danh duy nhất chứa dấu thời gian và chuỗi ngẫu nhiên mã hóa entropy cao (`crypto.randomBytes(6)`), ngăn chặn việc đoán trước đường dẫn ảnh sự cố của căn hộ khác.

---

## 4. CHI TIẾT API CONTRACTS

### 4.1. Cấp chữ ký tải lên trực tiếp (`POST /api/media/signature`)
- **URL:** `/api/media/signature`
- **Method:** `POST`
- **Headers:** `Authorization: Bearer <JWT_TOKEN>`, `Content-Type: application/json`

#### Request Body:
```json
{
  "purpose": "tickets",
  "resourceType": "image",
  "ticketId": 12
}
```

#### Response Success (HTTP 200 OK):
```json
{
  "success": true,
  "data": {
    "cloudName": "apartment_cloud",
    "apiKey": "123456789012345",
    "timestamp": 1729600000,
    "signature": "a1b2c3d4e5f67890abcdef1234567890abcdef12",
    "folder": "apartment/tickets/ticket_12",
    "publicId": "tickets_u42_1729600000_3a8b9c1d2e",
    "resourceType": "image",
    "deliveryType": "authenticated",
    "uploadUrl": "https://api.cloudinary.com/v1_1/apartment_cloud/image/upload",
    "allowedFormats": ["jpg", "jpeg", "png", "webp"],
    "maxFileSize": 5242880,
    "tags": "apartment,tickets,u_42,t_12",
    "context": "uploaded_by=42|purpose=tickets|ticket_id=12",
    "intentToken": "eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOjQyfQ.signature_hash_here"
  },
  "message": "Cấp chữ ký tải lên Cloudinary thành công."
}
```
> [!NOTE]
> `apiSecret` tuyệt đối không được trả về trong response.

---

### 4.2. Hướng dẫn Client thực hiện Direct Upload lên Cloudinary
Sau khi nhận được thông tin từ endpoint `/api/media/signature`, Client gửi `multipart/form-data` trực tiếp lên `uploadUrl` (không gửi kèm JWT của hệ thống và phải truyền đúng `type: data.deliveryType` và `overwrite: 'false'` khớp với chữ ký Backend đã tạo):

```javascript
// Ví dụ JavaScript / React Web / React Native:
const formData = new FormData();
formData.append('file', fileObject); // File từ input file hoặc ImagePicker
formData.append('api_key', data.apiKey);
formData.append('timestamp', String(data.timestamp));
formData.append('signature', data.signature);
formData.append('folder', data.folder);
formData.append('public_id', data.publicId);
formData.append('type', data.deliveryType);
formData.append('overwrite', 'false');
formData.append('tags', data.tags);
formData.append('context', data.context);

const uploadResponse = await fetch(data.uploadUrl, {
  method: 'POST',
  body: formData,
});
const uploadResult = await uploadResponse.json();
// Kiểm tra uploadResult.public_id khớp `${data.folder}/${data.publicId}` trước khi gọi /api/media/confirm
```

---

### 4.3. Xác nhận và kiểm duyệt tài sản (`POST /api/media/confirm`)
- **URL:** `/api/media/confirm`
- **Method:** `POST`
- **Headers:** `Authorization: Bearer <JWT_TOKEN>`, `Content-Type: application/json`

#### Request Body:
```json
{
  "publicId": "apartment/tickets/ticket_12/tickets_u42_1729600000_3a8b9c1d2e",
  "intentToken": "eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOjQyfQ.signature_hash_here",
  "resourceType": "image"
}
```

#### Response Success (HTTP 200 OK):
```json
{
  "success": true,
  "data": {
    "publicId": "apartment/tickets/ticket_12/tickets_u42_1729600000_3a8b9c1d2e",
    "secureUrl": "https://res.cloudinary.com/apartment_cloud/image/authenticated/v1729600010/apartment/tickets/ticket_12/tickets_u42_1729600000_3a8b9c1d2e.png",
    "resourceType": "image",
    "format": "png",
    "bytes": 1048576,
    "purpose": "tickets",
    "ticketId": 12,
    "width": 1920,
    "height": 1080,
    "confirmedAt": "2026-10-22T23:05:00.000Z"
  },
  "message": "Xác nhận tệp tải lên thành công."
}
```
*(Ghi chú: Sau khi kiểm duyệt qua Cloudinary Admin API, Backend lưu/cập nhật bản ghi vào bảng `MediaAsset` với `isConfirmed = true`; các trường `ticketId`, `width`, `height`, `duration` chỉ xuất hiện khi có dữ liệu tương ứng).*

---

### 4.4. Lấy đường dẫn truy cập có chữ ký có thời hạn (`GET /api/media/access/:publicId(*)`)
- **Route Backend:** `/api/media/access/:publicId(*)`
- **Method:** `GET`
- **Headers:** `Authorization: Bearer <JWT_TOKEN>`
- **Mục đích:** Cấp URL tạm thời có chữ ký bảo mật từ Cloudinary (`cloudinary.utils.private_download_url`) cho các tài sản đã được xác nhận (`MediaAsset.isConfirmed = true`) với thời hạn hiệu lực (TTL) cố định là **1 giờ** (3600 giây). Thông số `resourceType`, `format` và `deliveryType` được Backend lấy trực tiếp từ bản ghi `MediaAsset` trong PostgreSQL (không tin tưởng query parameter từ client).

#### Cách truyền `publicId` chứa dấu gạch chéo (`/`):
Do `publicId` trên Cloudinary được tổ chức theo cấu trúc thư mục (ví dụ: `apartment/tickets/ticket_12/tickets_u42_1729600000_3a8b9c1d2e`), Backend sử dụng cú pháp route wildcard của Express `/:publicId(*)` để tiếp nhận toàn bộ chuỗi đường dẫn phân cấp:

- **Cách 1 (Khuyến nghị chuẩn REST / Wildcard):** Truyền trực tiếp chuỗi `publicId` vào path segments:
  ```http
  GET /api/media/access/apartment/tickets/ticket_12/tickets_u42_1729600000_3a8b9c1d2e
  ```
  Express sẽ tự động gán toàn bộ chuỗi `apartment/tickets/ticket_12/...` vào `req.params.publicId`. Đây là cách tương thích tự nhiên nhất với route wildcard hiện tại.

- **Cách 2 (Mã hóa URL qua HTTP Client):**
  Nếu client sử dụng `encodeURIComponent(publicId)`:
  ```http
  GET /api/media/access/apartment%2Ftickets%2Fticket_12%2Ftickets_u42_1729600000_3a8b9c1d2e
  ```
  *Lưu ý kiến trúc mạng:* Trong môi trường Node.js/Express, ký tự `%2F` trong path có thể được giải mã trước khi khớp route. Tuy nhiên, nếu hệ thống được triển khai đằng sau Reverse Proxy (như Nginx, AWS CloudFront, Cloudflare), một số proxy có cấu hình mặc định từ chối hoặc chuẩn hóa ký tự `%2F` trong URL path. Do đó, nếu môi trường proxy gặp lỗi định tuyến khi mã hóa `%2F`, client nên chuyển sang **Cách 1** (truyền path trực tiếp không encode dấu `/`).

#### Ma trận phân quyền truy cập (DB-backed Record-Level Access Control):
Backend truy vấn bản ghi `MediaAsset` từ PostgreSQL, từ chối mọi tài sản không tồn tại (`404`) hoặc chưa xác nhận (`isConfirmed !== true` -> `403`, áp dụng cho cả `ADMIN`/`BQL`), rồi kiểm tra quyền dựa trên `asset.purpose` và liên kết `asset.ticket`:
1. `ADMIN` và `BQL`: Toàn quyền lấy link truy cập đối với mọi tài sản đã xác nhận (`isConfirmed = true`).
2. Tài sản có `asset.purpose === 'announcements'` trong CSDL: Cho phép mọi người dùng đã đăng nhập (`RESIDENT`, `TECHNICIAN`) truy cập.
3. Tài sản sự cố (`tickets`) và vật tư (`materials`):
   - Khi đã gắn với `ticketId` (`asset.ticketId !== null`):
     - `RESIDENT`: Chỉ được truy cập nếu là chủ tạo phiếu hoặc cùng thuộc căn hộ (`roomId`) của phiếu đó.
     - `TECHNICIAN`: Chỉ được truy cập nếu phiếu sự cố được phân công trực tiếp cho mình (`ticket.technicianId === currentUser.id`).
   - Khi chưa gắn `ticketId` (`asset.ticketId === null`): Chỉ cho phép chính người đã tải lên (`asset.uploaderId === currentUser.id`).
4. Các giá trị `purpose` khác hoặc role ngoài phạm vi trên đều bị từ chối mặc định (`403 Forbidden`).

#### Response Thành công (HTTP 200 OK):
```json
{
  "success": true,
  "data": {
    "publicId": "apartment/tickets/ticket_12/tickets_u42_1729600000_3a8b9c1d2e",
    "accessUrl": "https://res.cloudinary.com/apartment_cloud/image/authenticated/s--signature_hash--/v1729600000/apartment/tickets/ticket_12/tickets_u42_1729600000_3a8b9c1d2e.jpg"
  },
  "message": "Tạo đường dẫn truy cập có chữ ký thành công."
}
```

#### Các mã lỗi thường gặp:
- `400 Bad Request`: Thiếu hoặc sai định dạng `publicId` (chứa `..`, `\`, hoặc bắt đầu bằng `/`).
- `401 Unauthorized`: Thiếu Bearer Token hoặc token không hợp lệ.
- `403 Forbidden`: Tài sản chưa xác nhận hoặc người dùng không có quyền truy cập tài sản này.
- `404 Not Found`: Không tìm thấy bản ghi `MediaAsset` hoặc phiếu sự cố liên quan trong CSDL.
- `503 Service Unavailable`: Máy chủ chưa cấu hình biến môi trường Cloudinary (`CLOUDINARY_*`).

---

## 5. BẢO VỆ QUYỀN RIÊNG TƯ & TÌNH TRẠNG TÍCH HỢP CLIENT

1. **Khi Cư dân hoặc BQL tạo phiếu sự cố (`POST /api/tickets`):**
   - **Mobile App (`mobile/src/api/media.ts`):** Đã tích hợp đầy đủ quy trình Direct Signed Upload với `purpose: 'tickets'` khi cư dân đính kèm ảnh/video trong `CreateTicketScreen`.
   - Sau khi xác nhận thành công (`POST /api/media/confirm`, bắt buộc lưu bền vững vào `MediaAsset` PostgreSQL theo chế độ fail-closed), gửi `mediaUrl: secureUrl` khi gọi `POST /api/tickets`.
   - Validator và `verifyTicketMediaOwnership` từ chối mọi URL ngoài domain Cloudinary (`res.cloudinary.com`, khớp `CLOUDINARY_CLOUD_NAME` nếu đã cấu hình), chặn Base64, và xác minh quyền sở hữu `MediaAsset` theo tài khoản thực hiện request (`uploaderId === currentUser.id`, tách biệt với `residentId` khi BQL tạo phiếu hộ cư dân).
2. **Khi Thợ kỹ thuật hoàn thành sửa chữa (`PUT /api/tickets/:id/status`):**
   - **Backend (`media.service.ts`):** Hỗ trợ đầy đủ `purpose: 'materials'` kèm `ticketId` cho `TECHNICIAN` được phân công khi phiếu ở trạng thái `IN_PROGRESS` hoặc `COMPLETED`.
   - **Web Portal (`web/src/pages/TechnicianTasksPage.tsx`):** Hiện tại giao diện Web nhận và kiểm tra `completedMediaUrl` dạng URL hợp lệ (`isSafeMediaUrl`) chứ chưa tích hợp luồng chọn file và gọi `/api/media/signature` + `/api/media/confirm` trực tiếp từ trình duyệt (do Backend từ chối URL ngoài Cloudinary đã xác nhận, chỉ URL hợp lệ từ quy trình Cloudinary đã confirm mới qua được bước kiểm duyệt phía máy chủ).

---

## 6. DANH MỤC MÃ LỖI HTTP CHUẨN

| HTTP Status | Mã lỗi nội bộ / Thông báo | Nguyên nhân |
|:---:|---|---|
| **400** | `Mục đích tải lên '...' không được chấp nhận` | `purpose` không nằm trong whitelist (`tickets`, `materials`, `announcements`) |
| **400** | `Không được tự ý chỉ định thư mục (folder)` | Client tự ý truyền trường `folder` |
| **400** | `MISSING_TICKET_ID` / `INVALID_TICKET_STATUS` | `purpose: 'materials'` thiếu `ticketId`, hoặc trạng thái phiếu không phải `IN_PROGRESS`/`COMPLETED` |
| **400** | `FILE_TOO_LARGE` / `INVALID_FORMAT` | Dung lượng hoặc định dạng tệp thực tế trên Cloudinary vi phạm giới hạn 5MB (ảnh) / 20MB (video) |
| **400** | `EXPIRED_INTENT_TOKEN` / `INVALID_INTENT_TOKEN` / `INVALID_INTENT_SIGNATURE` / `MALFORMED_INTENT_PAYLOAD` | Intent Token hết hạn (> 15 phút), sai định dạng hoặc sai chữ ký HMAC |
| **400** | `MISMATCHED_PUBLIC_ID` / `MISMATCHED_RESOURCE_TYPE` | `publicId` hoặc `resourceType` gửi lên `/confirm` không khớp với Intent Token |
| **401** | `Mã xác thực không hợp lệ` | Thiếu hoặc sai Bearer Token |
| **403** | `FORBIDDEN_PURPOSE` / `FORBIDDEN_TECH_PURPOSE` / `FORBIDDEN_RESIDENT_MATERIALS` | Vai trò người dùng không được phép dùng `purpose` tương ứng |
| **403** | `FORBIDDEN_TECH_TICKET` / `FORBIDDEN_TICKET_ACCESS` / `FORBIDDEN_OWNERSHIP` | Thợ chưa được giao phiếu, cư dân truy cập phiếu căn hộ khác, hoặc xác nhận Intent Token của người khác |
| **404** | `NOT_FOUND_TICKET` / `ASSET_NOT_FOUND` | Không tìm thấy `ticketId` trong CSDL hoặc chưa tìm thấy tệp trên Cloudinary |
| **502** | `CLOUDINARY_API_ERROR` | Lỗi kết nối hoặc phản hồi từ Cloudinary Admin API khi xác nhận tệp |
| **503** | `Dịch vụ lưu trữ tệp Cloudinary chưa được cấu hình trên máy chủ` | Thiếu biến môi trường `CLOUDINARY_*` khi gọi `/api/media/signature` (riêng `/api/media/access/:publicId(*)` trả `500` nếu thiếu cấu hình) |

---

## 7. CẤU HÌNH BIẾN MÔI TRƯỜNG CẦN THIẾT (.ENV)

```ini
# Cloudinary Media Upload Credentials
CLOUDINARY_CLOUD_NAME="your_cloud_name_here"
CLOUDINARY_API_KEY="your_api_key_here"
CLOUDINARY_API_SECRET="your_api_secret_here"
```
