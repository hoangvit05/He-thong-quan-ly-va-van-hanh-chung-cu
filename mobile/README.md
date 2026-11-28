# HƯỚNG DẪN KHỞI CHẠY & KIỂM THỬ MOBILE

Tài liệu hướng dẫn thiết lập ứng dụng cư dân từ môi trường mới, chạy kiểm thử tự động và kiểm thử trên Android Emulator/iOS Simulator. Cách trình bày theo [hướng dẫn Backend](../backend/README.md); các lệnh bên dưới dành riêng cho Mobile.

Nguyệt phụ trách điều hướng, đăng nhập/phiên, hồ sơ, hóa đơn và bảng tin. Thuần phụ trách báo hỏng, tiến độ, nghiệm thu và góp ý. Xem [báo cáo kiểm thử và đầu việc phối hợp](QA_REPORT_2026-11-27.md).

---

## 1. Yêu cầu môi trường (Prerequisites)

- Node.js và npm theo môi trường chung của dự án; dùng cùng phiên bản đã chạy được Backend. Kiểm tra bằng `node --version`, `npm --version`.
- Git; cài dependencies bằng lockfile, không tự nâng Expo/React Native khi thiết lập.
- Runtime dự án: **Expo SDK 51, React Native 0.74.5, React 18.2.0**.
- Android: Android Studio, SDK Platform Tools (`adb`), Android Emulator và một AVD. Cấu hình đã chạy được: **Android 14 / API 34, Google APIs x86_64, trang nhớ 4 KB**.
- Expo Go tương thích SDK 51: bản dùng trong kiểm thử là **2.31.2**. Tải từ [trang Expo cho SDK 51](https://expo.dev/go?device=false&platform=android&sdkVersion=51), không mặc định dùng bản mới nhất trên Play Store.
- iOS Simulator cần **macOS và Xcode**; Windows không chạy trực tiếp iOS Simulator. Kiểm thử iOS được thực hiện trên máy Mac của thành viên nhóm.
- Backend và tài khoản **RESIDENT đã duyệt** để kiểm thử tích hợp. Docker/PostgreSQL thuộc môi trường Backend; không cần chúng để chạy unit test hoặc xuất bundle Mobile.

---

## 2. Cài đặt Dependencies

Từ thư mục gốc repository:

```powershell
cd mobile
npm ci
```

Chỉ chạy lại `npm ci` khi cài máy mới hoặc dependencies/lockfile thay đổi. Không chỉnh sửa `node_modules` để khắc phục lỗi ứng dụng.

| Vị trí | Nội dung |
| --- | --- |
| `App.tsx`, `src/auth/` | Khởi tạo, đăng nhập, khôi phục phiên, đăng xuất |
| `src/navigation/` | Điều hướng các màn hình Nguyệt và Thuần |
| `src/components/` | Trường nhập, mật khẩu, vùng cuộn và thành phần dùng chung |
| `src/api/` | Axios/JWT, endpoint, validation, upload và cập nhật dữ liệu |
| `src/screens/` | Màn hình nghiệp vụ |
| `test/resident.test.cjs` | Kiểm thử logic/màn hình với API và native giả lập |

---

## 3. Cấu hình Môi trường (Environment Setup)

API URL không chứa đường dẫn `/api` ở cuối; endpoint trong mã đã có tiền tố này.

| Nơi chạy Mobile | Địa chỉ Backend |
| --- | --- |
| Android Emulator, Backend trên cùng máy | `http://10.0.2.2:5000` — mặc định |
| iOS Simulator, Backend trên cùng Mac | `http://localhost:5000` |
| Thiết bị thật | IP LAN hoặc URL Backend được nhóm cung cấp |

Nếu cần thay đổi, tạo `mobile/.env` từ [.env.example](.env.example), đặt:

```dotenv
EXPO_PUBLIC_API_URL=http://10.0.2.2:5000
```

Khởi động lại Metro sau khi thay đổi. `EXPO_PUBLIC_*` được đưa vào ứng dụng: chỉ đặt cấu hình công khai, không đặt mật khẩu, JWT secret hoặc thông tin PostgreSQL.

Tài khoản kiểm thử do Backend cấp. Trên workspace có môi trường demo riêng, thông tin nằm trong `.local-work/dev-environment/demo-credentials.json` ở gốc repo; đây là file cá nhân bị Git bỏ qua, không phải file bắt buộc có trên máy mọi thành viên. Không đưa mật khẩu demo vào README hay commit.

---

## 4. Chuẩn bị Backend và Dữ liệu Demo

1. Chuẩn bị Backend theo tài liệu và hướng dẫn môi trường của nhóm.
2. Xác nhận `GET /health` trả HTTP 200. Ví dụ kiểm tra trên máy Windows chạy Backend:

```powershell
Invoke-WebRequest http://127.0.0.1:5000/health -UseBasicParsing
```

3. Tài khoản RESIDENT cần được duyệt, gắn căn hộ và có dữ liệu hóa đơn, thông báo, sự cố để thử các màn hình.
4. Giữ Backend và database chạy trong suốt quá trình kiểm thử.

Môi trường demo local hiện có dùng PostgreSQL cổng **5433**, database `apartment_nguyet_dev`. Môi trường integration test trong README Backend dùng database/cổng khác và có safety guard riêng. Không áp dụng lệnh tạo/reset database test lên database demo đang sử dụng.

Các API Mobile sử dụng:

| Chức năng | API |
| --- | --- |
| Đăng nhập, hồ sơ, đổi mật khẩu | `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/change-password` |
| Hóa đơn/VietQR | `GET /api/invoices/my-invoice`, `GET /api/invoices/:id/vietqr` |
| Bảng tin | `GET /api/notifications`; Socket.IO `notification:new` |
| Sự cố/tiến độ/nghiệm thu | `POST /api/tickets`, `GET /api/tickets/my-tickets`, `GET /api/tickets/:id`, `POST /api/tickets/:id/rate` |
| Góp ý | `POST /api/feedback`, `GET /api/feedback/my-feedback` |
| Media | `POST /api/media/signature`, `POST /api/media/confirm` |

---

## 5. Chuẩn bị Máy ảo (Emulator Setup)

Trong Android Studio: **Device Manager → Create Virtual Device → Pixel 6 → Android 14/API 34 → Google APIs x86_64 → Finish**. Tải system image nếu chưa có. Khởi động AVD và chờ màn hình chính.

Kiểm tra từ PowerShell:

```powershell
$adb = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
& $adb devices -l
```

Thiết bị phải có trạng thái `device`, không phải `offline`. Nếu có nhiều máy ảo, chọn đúng máy bằng `-s <serial>`.

Cài APK Expo Go SDK 51 tải ở bước 1 bằng cách kéo APK vào máy ảo. **Mở Expo Go và chờ màn hình Home trước khi mở dự án**: cách này đã tránh lỗi khởi tạo UIManager trong phiên kiểm thử. API 37/16 KB từng gặp lỗi, nhưng API 34 cũng từng lỗi khi mở liên kết trực tiếp từ trạng thái Expo Go chưa chạy; chưa kết luận page size là nguyên nhân.

---

## 6. Khởi chạy Mobile

Từ thư mục `mobile`, mở terminal riêng và giữ nó chạy:

```powershell
npm start -- --localhost
```

Khi máy ảo sẵn sàng, nhấn **a** trong terminal Expo để mở Android. Với Mac, nhấn **i** để mở iOS Simulator đã cài runtime phù hợp.

Nếu cần kết nối Android thủ công, mở terminal thứ hai:

```powershell
$adb = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
& $adb -s emulator-5554 reverse tcp:8081 tcp:8081
```

Trong Expo Go chọn **Enter URL manually**, nhập `exp://127.0.0.1:8081`. Thay serial nếu kết quả `adb devices` khác. Mở ứng dụng thành công phải hiện màn hình đăng nhập hoặc khôi phục phiên cư dân. Nếu Expo Go hiện phần giới thiệu developer menu, bấm Continue rồi đóng menu bằng nút X trước khi thao tác ứng dụng.

### Đường dẫn dự án có dấu trên Windows

Nếu Metro báo `Invalid character in header content ["X-React-Native-Project-Root"]`, ánh xạ thư mục gốc repo sang một ký tự ổ đĩa trống. Đây là đường dẫn tạm, không di chuyển dữ liệu.

Mở PowerShell tại **gốc repo**:

```powershell
$mobileRepoPath = (Get-Location).Path
if (Get-PSDrive -Name R -ErrorAction SilentlyContinue) {
    throw 'R: is already in use. Check subst before reusing it.'
}
subst.exe R: $mobileRepoPath
if ($LASTEXITCODE -ne 0) { throw 'Cannot create temporary drive.' }
Set-Location R:\mobile
npm start -- --localhost
```

Nếu R: đã ánh xạ đúng repo này, dùng `Set-Location R:\mobile` và chạy Metro từ đó; không tạo lại hoặc ghi đè ổ đang dùng. Có thể xem các ánh xạ bằng `subst.exe`. Không đặt `CI=1` khi phát triển tương tác vì Metro sẽ không theo dõi thay đổi file.

---

## 7. Kiểm tra Tự động (Automated Checks)

Từ `mobile`:

```powershell
npm run typecheck
npm test
npm run export:android
npx expo export --platform ios --output-dir .local-build/ios
```

- Typecheck kiểm tra TypeScript; test kiểm tra màn hình, phiên, dữ liệu gửi, media và cập nhật dữ liệu.
- Các lệnh export chỉ tạo bundle/assets tại `.local-build/android` hoặc `.local-build/ios`; **không tạo APK/IPA** và không chứng minh giao diện native đã được nghiệm thu.
- Test giả lập không kiểm chứng được bộ gõ Windows/Gboard, thao tác chạm/cuộn hoặc quyền camera thật.
- [Workflow Mobile checks](../.github/workflows/mobile.yml) thực hiện các bước kiểm tra trên CI. Chỉ xác nhận CI sau khi có kết quả chạy tương ứng trên GitHub.

Cập nhật 28/11/2026: giữ kết quả đã xác minh **TypeScript PASS**, **62/62 unit/component tests PASS**, **76/76 ca API thật PASS**. Lượt Android bổ sung đạt **38/38 ca ở lần chạy cuối**: nhập Việt–Anh/sửa giữa câu, dán giới hạn 100/200/500/2.000 ký tự, gửi sự cố/góp ý, nghiệm thu có nhận xét tiếng Việt, quyền/chọn tệp và lỗi upload, socket/kết nối lại, hết hạn phiên và đăng nhập lại. Lượt Android trước đó đạt 44/45; ca nhận xét dài đã được kiểm tra bổ sung bằng Gboard/clipboard, còn giữ lịch sử lỗi ADB/Expo Go. Bundle Android: 792 modules; **bundle iOS: PASS, 793 modules**, chưa thay thế nghiệm thu iOS native. Mật khẩu tài khoản được giữ nguyên. Các lần nhập ngay sau đổi ngôn ngữ Gboard từng có sai khác; khi bàn phím/focus ổn định các ca trên đạt, chưa kết luận đã sửa lỗi khởi tạo bộ gõ. Xem [báo cáo QA](QA_REPORT_2026-11-27.md).

---

## 8. Kiểm thử Thủ công (Manual Acceptance)

Dùng dữ liệu demo; ghi thiết bị, ngày, thao tác, kết quả mong đợi/thực tế và ảnh lỗi. Chỉ đánh dấu hoàn thành sau khi chạy đúng kịch bản.

1. **Đăng nhập/phiên:** đúng/sai mật khẩu, tài khoản chờ duyệt, thoát/mở lại, mất mạng và đăng xuất. Kiểm tra hồ sơ đúng căn hộ.
2. **Bàn phím và cuộn:** kéo chuột từ dưới lên để mô phỏng vuốt; thử cả khi bàn phím đóng/mở và khi bắt đầu vuốt trên vùng nhập nhiều dòng. Kiểm tra tới được nút cuối trang và nút Back đóng bàn phím.
3. **Tiếng Việt/Anh:** dùng bàn phím Android có tiếng Việt (ví dụ Gboard) để nhập `Ống nước bị rò rỉ / Water leak`, thêm/xóa dấu, sửa giữa câu; kiểm tra tiêu đề, mô tả, góp ý và nhận xét. Nếu chưa có tiếng Việt, mở **Settings → System → Keyboard → On-screen keyboard → Gboard → Languages → Add keyboard → Vietnamese → QWERTY → Done**; giữ cả English (US). Nhấn giữ phím cách hoặc dùng phím quả địa cầu để chuyển ngôn ngữ. Đợi bàn phím hiện ổn định rồi gõ; chọn English cho mật khẩu ASCII. Thử bộ gõ Windows riêng để phân biệt lỗi truyền phím vào máy ảo.
4. **Mật khẩu:** dùng nút hiện/ẩn để kiểm tra chuỗi nhập; thử xác nhận sai rồi đúng. Ứng dụng giữ nguyên chữ có dấu và khoảng trắng, không tự đổi `ư` thành `w`. Nếu muốn mật khẩu ASCII, chọn bàn phím English khi nhập. Đồng bộ thông tin local sau khi đổi mật khẩu demo thành công.
5. **Hóa đơn:** thử `2026-11`, `11/2026`, `2026 - 11`; tháng sai phải báo lỗi; xóa toàn bộ ô nhập hoặc bấm **Xóa bộ lọc** phải hiện lại mọi tháng. Mở chi tiết, cuộn qua QR đến lịch sử thanh toán.
6. **Thanh toán:** kiểm tra số dư từ Backend và thông tin QR. QR hỗ trợ điền thông tin chuyển khoản; không tự xác nhận thanh toán. BQL đối soát rồi Mobile tải lại. Không chuyển tiền thật để thử dữ liệu demo.
7. **Sự cố:** tạo phiếu căn hộ/khu chung, cảnh báo trùng, theo dõi phân công/cập nhật từ Web và nghiệm thu phiếu COMPLETED với 1–5 sao.
8. **Media:** cấp/từ chối camera, hủy chọn, tệp quá giới hạn/sai loại và upload/xác nhận thật. Ảnh JPG/PNG/WebP tối đa 5 MB, video MP4/MOV tối đa 20 MB; không gửi Base64.
9. **Góp ý/thông báo:** gửi và xem phản hồi BQL, phân trang/tải lại, đúng phạm vi căn hộ, socket khi đang mở app, mất mạng/kết nối lại.

Tiến độ phiếu tự tải lại mỗi 15 giây; góp ý mỗi 30 giây khi màn hình đang mở. Bảng tin nhận Socket.IO khi app hoạt động. **Push khi app đóng chưa được triển khai**; cần phối hợp Backend và cấu hình dịch vụ.

---

## 9. Dừng Môi trường và Giữ Dữ liệu (Safe Cleanup)

- Dừng Metro bằng **Ctrl+C** tại terminal đã chạy nó.
- Dừng máy ảo bằng **Device Manager → Stop**; không cần Wipe Data.
- Dừng Backend/database theo hướng dẫn của môi trường đó. Giữ volume để dùng lại dữ liệu demo.
- Nếu chính bạn tạo ánh xạ R: ở bước 6, sau khi dừng Metro và đóng terminal dùng R:, trở về thư mục gốc thật rồi chạy `subst.exe R: /D`. Chỉ bỏ đúng ánh xạ mình đã tạo.
- `node_modules`, `.env`, `.local-build` và `.local-work` là file local; không đưa vào commit. Ảnh/log cá nhân đặt trong thư mục local bị Git bỏ qua.
- Kiểm tra `git status --short` và `git diff --check` trước bàn giao. Không commit/push tự động.

---

## 10. Xử lý Lỗi Thường Gặp (Troubleshooting)

| Hiện tượng | Cách kiểm tra / xử lý |
| --- | --- |
| Không kết nối Backend | Kiểm tra /health, Docker và Backend; Android dùng 10.0.2.2 thay cho localhost của máy ảo; khởi động lại Metro sau khi đổi API URL. |
| Không kết nối Metro | Kiểm tra terminal Metro, cổng 8081 và adb reverse; hai thiết bị không được dùng nhầm serial. |
| Expo Go không hỗ trợ SDK | Cài bản hỗ trợ SDK 51 từ trang Expo đã dẫn; không nâng cả dự án chỉ để khớp Expo Go mới nhất. |
| UIManager lỗi / app thoát lúc mở | Mở Expo Go Home trước, chờ khởi tạo rồi mở URL dự án. Nếu còn lỗi, lưu log AndroidRuntime; chưa mặc định quy lỗi cho Backend hay page size. |
| Expo Go không phản hồi khi thử chuỗi dài | Đã ghi nhận một ANR trong kiểm thử nhập nhanh bằng ADB; lưu ảnh/log và nội dung không nhạy cảm để tái hiện. Mở lại Expo Go; nếu hiển thị bị kẹt, thử Power tắt/bật màn hình. Nhập chậm đạt không chứng minh lỗi nhập nhanh đã hết; xem báo cáo QA. |
| Màn hình máy ảo đen | Theo ghi nhận của người kiểm thử: nhấn nút Power của máy ảo để tắt màn hình, nhấn lại để bật và mở khóa. Đây là cách khôi phục hiển thị, chưa phải kết luận nguyên nhân hoặc yêu cầu factory reset. |
| Con lăn chuột không cuộn như mong đợi | Thử giữ chuột trái và kéo từ dưới lên trong vùng nội dung để mô phỏng vuốt. Nếu vuốt vẫn kẹt, ghi rõ màn hình và trạng thái bàn phím. |
| Telex Windows mất chữ khi nhập vào máy ảo | Người dùng xác nhận vẫn lỗi ngày 28/11. Dùng Gboard tiếng Việt trong Android; kiểm thử riêng đường truyền Windows → Emulator. Chưa ghi nhận đã sửa Telex Windows. |
| Ký tự đầu sau khi đổi ngôn ngữ Gboard không như dự kiến | Đợi bàn phím ổn định, chạm lại ô nhập và kiểm tra chuỗi trước khi gửi. Đã ghi nhận sai khác ở lượt đầu; kiểm thử khi focus ổn định đạt. Đây là quan sát môi trường nhập, chưa có kết luận nguyên nhân. |
| Mật khẩu hiện ký tự khác dự định | Bấm Hiện để kiểm tra, chọn English nếu muốn ký tự ASCII. Mobile không tự bỏ dấu hoặc đổi chuỗi mật khẩu. |
| Sửa mã nhưng app không thay đổi | Metro phải chạy từ đúng thư mục, không dùng CI=1. Reload trong menu Expo; chỉ dùng --clear khi cần xóa cache Metro. |
| QR hiện nhưng chưa ghi nhận thanh toán | QR không phải biên nhận. BQL phải đối soát; thử nút Kiểm tra lại thanh toán, đóng chi tiết và tải lại danh sách để cập nhật lịch sử. |

Tham khảo: [React Native ScrollView](https://reactnative.dev/docs/scrollview), [TextInput](https://reactnative.dev/docs/textinput), [Android Emulator](https://developer.android.com/studio/run/emulator).

Mobile chỉ hoàn tất nghiệm thu khi các luồng native và phối hợp Backend/Web thực tế đều đạt.
