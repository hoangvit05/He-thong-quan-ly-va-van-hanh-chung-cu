# HƯỚNG DẪN KHỞI CHẠY & KIỂM THỬ MOBILE

Tài liệu này hướng dẫn cài đặt, khởi chạy và kiểm thử ứng dụng cư dân trên Android Emulator hoặc iOS Simulator. Các bước được trình bày theo [hướng dẫn Backend](../backend/README.md), với lệnh chạy dành cho Mobile.

Nguyệt phụ trách điều hướng, đăng nhập, quản lý phiên, hồ sơ, hóa đơn và bảng tin. Thuần phụ trách báo hỏng, theo dõi sửa chữa, nghiệm thu và góp ý. Kết quả kiểm thử và những việc cần phối hợp được ghi trong [báo cáo QA](QA_REPORT_2026-11-27.md).

---

## 1. Yêu cầu môi trường (Prerequisites)

- Cài Node.js `22.x LTS` hoặc `24.x LTS` (CI trong [mobile.yml](../.github/workflows/mobile.yml) sử dụng Node `24`) và npm theo [README gốc](../README.md); kiểm tra bằng `node --version`, `npm --version`.
- Cài Git. Khi cài thư viện, dùng đúng phiên bản trong lockfile và giữ nguyên phiên bản Expo/React Native của dự án.
- Phiên bản dự án đang dùng: **Expo SDK 51, React Native 0.74.5, React 18.2.0**.
- Với Android, cần Android Studio, SDK Platform Tools (`adb`), Android Emulator và một máy ảo (AVD). Cấu hình đã kiểm thử: **Android 14 / API 34, Google APIs x86_64, trang nhớ 4 KB**.
- Dùng Expo Go hỗ trợ SDK 51. Bản đã kiểm thử là **2.31.2**, tải tại [trang Expo cho SDK 51](https://expo.dev/go?device=false&platform=android&sdkVersion=51). Bản mới nhất trên Play Store có thể không phù hợp với dự án.
- iOS Simulator cần **macOS và Xcode**, không chạy trực tiếp trên Windows. Nhóm cần dùng máy Mac để thực hiện phần kiểm thử iOS.
- Để kiểm thử với dữ liệu thật từ Backend, cần Backend đang chạy và tài khoản **RESIDENT đã duyệt**. Docker/PostgreSQL được thiết lập ở phía Backend; các bài unit test và lệnh xuất bundle Mobile không cần hai dịch vụ này.

---

## 2. Cài đặt Dependencies

Từ thư mục gốc repository:

```powershell
cd mobile
npm ci
```

Chạy lại `npm ci` khi thiết lập trên máy mới hoặc khi dependencies/lockfile thay đổi. Nếu ứng dụng có lỗi, hãy sửa trong mã nguồn thay vì chỉnh trực tiếp `node_modules`.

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

Địa chỉ Backend không thêm `/api` ở cuối, vì các endpoint trong mã đã có sẵn phần này.

| Nơi chạy Mobile | Địa chỉ Backend |
| --- | --- |
| Android Emulator, Backend trên cùng máy | `http://10.0.2.2:5000` — mặc định |
| iOS Simulator, Backend trên cùng Mac | `http://localhost:5000` |
| Thiết bị thật | IP LAN hoặc URL Backend được nhóm cung cấp |

Để đổi địa chỉ Backend, tạo `mobile/.env` từ [.env.example](.env.example) rồi đặt giá trị sau:

```dotenv
EXPO_PUBLIC_API_URL=http://10.0.2.2:5000
```

Sau khi đổi địa chỉ, hãy khởi động lại Metro. Các biến `EXPO_PUBLIC_*` được đưa vào ứng dụng, nên chỉ dùng cho cấu hình công khai; không lưu mật khẩu, JWT secret hoặc thông tin kết nối PostgreSQL ở đây.

Tài khoản kiểm thử do phía Backend cung cấp. Nếu dùng môi trường demo riêng trên máy này, bạn có thể xem thông tin trong `.local-work/dev-environment/demo-credentials.json` ở thư mục gốc dự án. File này được Git bỏ qua và không bắt buộc phải có trên máy của các thành viên khác. Giữ mật khẩu trong file local, không ghi vào README hoặc commit.

---

## 4. Chuẩn bị Backend và Dữ liệu Demo

1. Chuẩn bị Backend theo tài liệu và hướng dẫn môi trường của nhóm.
2. Xác nhận `GET /health` trả HTTP 200. Ví dụ kiểm tra trên máy Windows chạy Backend:

```powershell
Invoke-WebRequest http://127.0.0.1:5000/health -UseBasicParsing
```

3. Dùng tài khoản RESIDENT đã được duyệt và gắn với một căn hộ. Chuẩn bị thêm hóa đơn, thông báo và sự cố để có dữ liệu kiểm tra các màn hình.
4. Giữ Backend và database chạy trong suốt quá trình kiểm thử.

Môi trường demo trên máy này dùng PostgreSQL cổng **5433**, database `apartment_nguyet_dev`. Bộ integration test trong README Backend dùng database và cổng riêng, kèm cơ chế kiểm tra đích kết nối. Khi làm theo hướng dẫn đó, hãy kiểm tra đúng môi trường; không chạy lệnh tạo/reset database test lên database demo đang dùng.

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

Trong Android Studio, chọn **Device Manager → Create Virtual Device → Pixel 6 → Android 14/API 34 → Google APIs x86_64 → Finish**. Nếu chưa có system image, hãy tải về, sau đó khởi động máy ảo và chờ màn hình chính hiện ra.

Kiểm tra từ PowerShell:

```powershell
$adb = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
& $adb devices -l
```

Chỉ tiếp tục khi thiết bị có trạng thái `device`. Nếu thấy `offline`, hãy kiểm tra lại kết nối. Khi mở nhiều máy ảo, dùng `-s <serial>` để chọn đúng máy.

Kéo file APK Expo Go SDK 51 đã tải ở bước 1 vào máy ảo để cài đặt. **Mở Expo Go và chờ màn hình Home trước khi mở dự án**. Cách này đã giúp tránh lỗi khởi tạo UIManager trong lần kiểm thử trước. Lỗi từng xuất hiện trên cả API 37/16 KB và API 34 khi mở liên kết dự án lúc Expo Go chưa chạy, nên chưa đủ cơ sở kết luận nguyên nhân là kích thước trang nhớ.

---

## 6. Khởi chạy Mobile

Mở terminal tại thư mục `mobile`, chạy lệnh dưới đây và giữ terminal mở trong lúc sử dụng ứng dụng:

```powershell
npm start -- --localhost
```

Khi máy ảo đã sẵn sàng, nhấn **a** trong terminal Expo để mở ứng dụng trên Android. Trên Mac, nhấn **i** để mở iOS Simulator đã cài phiên bản hệ điều hành phù hợp.

Nếu chạy trên **thiết bị thật** qua Expo Go SDK 51, cấu hình `EXPO_PUBLIC_API_URL=http://<LAN-IP-máy-chạy-Backend>:5000` trong `mobile/.env`, chạy `npm start` (không truyền `--localhost`) cùng mạng Wi-Fi và quét mã QR trong Expo Go.

Nếu cần kết nối Android thủ công, mở terminal thứ hai:

```powershell
$adb = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
& $adb -s emulator-5554 reverse tcp:8081 tcp:8081
```

Trong Expo Go, chọn **Enter URL manually** rồi nhập `exp://127.0.0.1:8081`. Nếu `adb devices` hiển thị serial khác, thay serial trong lệnh phía trên cho khớp. Khi mở thành công, ứng dụng sẽ hiện màn hình đăng nhập hoặc khôi phục phiên cư dân đã lưu. Nếu có phần giới thiệu developer menu của Expo Go, bấm Continue rồi đóng menu bằng nút X để tiếp tục.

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

Nếu R: đã trỏ đúng dự án này, chỉ cần dùng `Set-Location R:\mobile` và chạy Metro từ đó. Kiểm tra các ánh xạ bằng `subst.exe` trước khi tạo mới, tránh ghi đè ổ đang dùng. Khi phát triển ứng dụng, không đặt `CI=1` vì Metro sẽ ngừng theo dõi thay đổi file.

---

## 7. Kiểm tra Tự động (Automated Checks)

Từ `mobile`:

```powershell
npm run typecheck
npm test
npm run export:android
npx expo export --platform ios --output-dir .local-build/ios
```

- `npm run typecheck` kiểm tra lỗi TypeScript. `npm test` chạy các bài test dùng API và thành phần native giả lập (`test/*.test.cjs`), không thay thế việc kiểm thử trên thiết bị/máy ảo thật hoặc các dịch vụ bên ngoài.
- Lệnh export tạo bundle và tài nguyên tại `.local-build/android` hoặc `.local-build/ios`. Kết quả này **không phải APK/IPA**; vẫn cần mở ứng dụng trên thiết bị hoặc máy ảo để kiểm thử giao diện.
- [Workflow Mobile checks](../.github/workflows/mobile.yml) chạy các bước kiểm tra trên CI. Xem kết quả của lần chạy trên GitHub trước khi ghi nhận CI đã đạt.
- Phạm vi kiểm thử trên thiết bị thật / iOS native / upload Cloudinary thật / thông báo đẩy khi đóng ứng dụng (FCM/APNs) hiện chưa hoàn tất nghiệm thu; chi tiết trạng thái kiểm thử đợt **27–28/11/2026** xem tại [báo cáo QA](QA_REPORT_2026-11-27.md).

Kết quả ghi nhận đến ngày 28/11/2026: **TypeScript PASS**, **62/62 unit/component tests PASS** và **76/76 ca API thật PASS**. Các kết quả này đã được xác minh trước đó và được giữ lại trong báo cáo.

Đợt kiểm thử Android bổ sung đạt **38/38 ca ở lần chạy cuối**. Các ca bao gồm nhập Việt–Anh, sửa giữa câu, dán văn bản đến giới hạn 100/200/500/2.000 ký tự, gửi sự cố và góp ý, nghiệm thu có nhận xét tiếng Việt, quyền truy cập và chọn tệp, lỗi upload, socket và kết nối lại, hết hạn phiên và đăng nhập lại. Đợt trước đạt 44/45 ca; phần nhận xét dài đã được kiểm tra thêm bằng Gboard và clipboard. Những lần ADB/Expo Go bị gián đoạn vẫn được giữ trong lịch sử kiểm thử.

Bundle Android đã xuất thành công với 792 modules; **bundle iOS: PASS, 793 modules**. Kết quả xuất bundle chưa thay thế việc kiểm thử ứng dụng trên iOS. Mật khẩu tài khoản không thay đổi trong đợt bổ sung. Một số lần nhập ngay sau khi chuyển ngôn ngữ Gboard có ký tự khác dự kiến; các ca đạt khi bàn phím đã ổn định và ô nhập được chọn đúng. Nguyên nhân của hiện tượng lúc chuyển ngôn ngữ vẫn cần kiểm tra thêm. Chi tiết xem [báo cáo QA](QA_REPORT_2026-11-27.md).

> **Cập nhật hardening sau Prompt 10:** Luồng Direct Signed Upload phân tách rõ `signature` / `upload` / `confirm` và lưu phục hồi hai bước (`pending_confirm` khi `/api/media/confirm` lỗi tạm thời để xác nhận lại idempotent; `confirmed_waiting_ticket` sau khi `/confirm` thành công để tạo phiếu lại khi app khởi động lại mà không upload lại hay phụ thuộc Intent Token hết hạn, chỉ xóa khi Ticket tạo xong hoặc người dùng bỏ tệp; client không tự xóa orphan asset trên Cloudinary). Socket.IO giới hạn reconnect (`3` lần trước khi ổn định `30s`) và tự khởi tạo lại đúng phiên khi token đổi. `money()` parse Decimal bằng chuỗi chính xác và từ chối `number` không an toàn (`> MAX_SAFE_INTEGER`). Kiểm thử tự động cập nhật: **77/77 unit/component tests PASS**, **TypeScript PASS**, **Android export bundle PASS** (792 modules); **Android Native (emulator/thiết bị thật)**, **iOS Native** và **Cloudinary Live** giữ trạng thái **NOT RUN** do môi trường hiện tại chưa có AVD/thiết bị kết nối, macOS hoặc thông số Cloudinary live.

---

## 8. Kiểm thử Thủ công (Manual Acceptance)

Dùng dữ liệu demo để kiểm thử. Với mỗi ca, ghi lại thiết bị, ngày thực hiện, thao tác, kết quả mong đợi, kết quả thực tế và ảnh nếu gặp lỗi. Đánh dấu hoàn thành sau khi đã chạy và xác nhận đúng kịch bản.

1. **Đăng nhập/phiên:** thử mật khẩu đúng, mật khẩu sai và tài khoản chưa được duyệt. Kiểm tra khi đóng rồi mở lại ứng dụng, khi mất mạng và khi đăng xuất. Hồ sơ phải hiển thị đúng căn hộ của tài khoản đang dùng.
2. **Bàn phím và cuộn:** giữ chuột rồi kéo từ dưới lên để mô phỏng thao tác vuốt. Thử khi bàn phím đang mở, đã đóng và khi bắt đầu vuốt trong ô nhập nhiều dòng. Bạn cần cuộn được tới nút cuối trang và dùng nút Back để đóng bàn phím.
3. **Tiếng Việt/Anh:** dùng bàn phím Android có tiếng Việt, chẳng hạn Gboard, để nhập `Ống nước bị rò rỉ / Water leak`. Thử thêm/xóa dấu và sửa giữa câu trong các ô tiêu đề, mô tả, góp ý và nhận xét. Để thêm tiếng Việt, vào **Settings → System → Keyboard → On-screen keyboard → Gboard → Languages → Add keyboard → Vietnamese → QWERTY → Done**, đồng thời giữ English (US). Nhấn giữ phím cách hoặc dùng phím quả địa cầu để đổi ngôn ngữ. Chờ bàn phím ổn định trước khi gõ; chọn English khi nhập mật khẩu ASCII. Kiểm tra bộ gõ Windows riêng để biết lỗi có xuất hiện khi truyền phím từ máy tính vào máy ảo hay không.
4. **Mật khẩu:** dùng nút hiện/ẩn để xem lại nội dung vừa nhập. Thử nhập xác nhận sai, sau đó nhập đúng. Ứng dụng giữ nguyên chữ có dấu và khoảng trắng, không tự đổi `ư` thành `w`. Nếu muốn mật khẩu ASCII, chọn bàn phím English. Sau khi đổi mật khẩu demo thành công, cập nhật lại thông tin đăng nhập trong file local.
5. **Hóa đơn:** thử tìm bằng `2026-11`, `11/2026` và `2026 - 11`. Tháng không hợp lệ phải có thông báo lỗi. Khi xóa hết ô nhập hoặc bấm **Xóa bộ lọc**, danh sách phải hiện lại các tháng khác. Mở chi tiết hóa đơn và cuộn qua mã QR đến phần lịch sử thanh toán.
6. **Thanh toán:** đối chiếu số dư với Backend và kiểm tra thông tin trong QR. Quét mã chỉ giúp điền thông tin chuyển khoản; hóa đơn được cập nhật sau khi BQL đối soát và Mobile tải lại dữ liệu. Không chuyển tiền thật khi thử với dữ liệu demo.
7. **Sự cố:** thử tạo phiếu cho căn hộ và khu vực chung, kiểm tra cảnh báo phiếu trùng. Theo dõi khi BQL phân công và thợ cập nhật trạng thái từ Web, sau đó nghiệm thu phiếu COMPLETED bằng đánh giá từ 1 đến 5 sao.
8. **Media:** thử cấp hoặc từ chối quyền camera, hủy chọn tệp, chọn tệp quá dung lượng hoặc sai định dạng. Kiểm tra cả bước tải tệp lên và xác nhận với Backend. Giới hạn là 5 MB cho ảnh JPG/PNG/WebP và 20 MB cho video MP4/MOV; không gửi Base64.
9. **Góp ý/thông báo:** gửi góp ý và xem phản hồi của BQL. Kiểm tra phân trang, tải lại danh sách và thông báo đúng căn hộ. Thử nhận cập nhật qua socket khi ứng dụng đang mở, sau đó thử mất mạng rồi kết nối lại.

Khi màn hình đang mở, ứng dụng tải lại tiến độ phiếu mỗi 15 giây và góp ý mỗi 30 giây. Bảng tin nhận cập nhật qua Socket.IO khi ứng dụng hoạt động. **Push khi app đóng chưa được triển khai**; phần này cần phối hợp với Backend và cấu hình dịch vụ thông báo.

---

## 9. Dừng Môi trường và Giữ Dữ liệu (Safe Cleanup)

- Dừng Metro bằng **Ctrl+C** tại terminal đã chạy nó.
- Dừng máy ảo bằng **Device Manager → Stop**; không cần Wipe Data.
- Dừng Backend/database theo hướng dẫn của môi trường đó. Giữ volume để dùng lại dữ liệu demo.
- Nếu bạn đã tạo ánh xạ R: ở bước 6, hãy dừng Metro và đóng các terminal đang dùng R:. Sau đó về thư mục gốc thật của dự án và chạy `subst.exe R: /D`. Chỉ bỏ ánh xạ do mình tạo.
- `node_modules`, `.env`, `.local-build` và `.local-work` là file local; không đưa vào commit. Ảnh/log cá nhân đặt trong thư mục local bị Git bỏ qua.
- Trước khi bàn giao, kiểm tra `git status --short` và `git diff --check`. Tự xem lại các thay đổi rồi mới commit/push.

---

## 10. Xử lý Lỗi Thường Gặp (Troubleshooting)

| Hiện tượng | Cách kiểm tra / xử lý |
| --- | --- |
| Không kết nối Backend | Kiểm tra /health và xem Docker, Backend đã chạy chưa. Trên Android Emulator, dùng 10.0.2.2 để kết nối tới máy tính. Khởi động lại Metro sau khi đổi địa chỉ API. |
| Không kết nối Metro | Kiểm tra terminal Metro, cổng 8081 và adb reverse. Nếu mở nhiều máy ảo, kiểm tra serial trong lệnh có đúng máy đang dùng không. |
| Expo Go không hỗ trợ SDK | Cài bản hỗ trợ SDK 51 từ trang Expo đã dẫn; không nâng cả dự án chỉ để khớp Expo Go mới nhất. |
| UIManager lỗi / app thoát lúc mở | Mở Expo Go, chờ màn hình Home rồi mới mở URL dự án. Nếu vẫn lỗi, lưu log AndroidRuntime để tìm nguyên nhân; hiện chưa xác định lỗi do Backend hay kích thước trang nhớ. |
| Expo Go không phản hồi khi thử chuỗi dài | Đã có một lần Expo Go không phản hồi (ANR) khi nhập nhanh bằng ADB. Nếu gặp lại, lưu ảnh, log và đoạn văn bản không nhạy cảm để thử lại. Mở lại Expo Go; nếu màn hình bị kẹt, thử nhấn Power để tắt rồi bật màn hình. Việc nhập chậm thành công chưa xác nhận rằng lỗi nhập nhanh đã hết. |
| Màn hình máy ảo đen | Thử nhấn Power để tắt màn hình, nhấn lại để bật rồi mở khóa. Người kiểm thử đã khôi phục được màn hình bằng cách này. Nguyên nhân chưa rõ; chưa cần khôi phục cài đặt gốc. |
| Con lăn chuột không cuộn như mong đợi | Giữ chuột trái rồi kéo từ dưới lên trong vùng nội dung để mô phỏng vuốt trên điện thoại. Nếu vẫn không cuộn được, ghi lại màn hình đang thử và bàn phím đang mở hay đóng. |
| Telex Windows mất chữ khi nhập vào máy ảo | Lỗi vẫn được ghi nhận ngày 28/11. Tạm dùng Gboard tiếng Việt trong Android; phần nhập từ Windows vào máy ảo cần được kiểm tra riêng. |
| Ký tự đầu sau khi đổi ngôn ngữ Gboard không như dự kiến | Đợi bàn phím ổn định, chạm lại ô nhập và kiểm tra nội dung trước khi gửi. Đã có lần ký tự đầu bị sai sau khi đổi ngôn ngữ; những lần thử sau khi chọn lại ô nhập đã đạt, nhưng nguyên nhân vẫn chưa được xác định. |
| Mật khẩu hiện ký tự khác dự định | Bấm Hiện để kiểm tra, chọn English nếu muốn ký tự ASCII. Mobile không tự bỏ dấu hoặc đổi chuỗi mật khẩu. |
| Sửa mã nhưng app không thay đổi | Kiểm tra Metro đang chạy từ đúng thư mục và không đặt CI=1. Chọn Reload trong menu Expo; chỉ thêm --clear khi cần xóa cache Metro. |
| QR hiện nhưng chưa ghi nhận thanh toán | Hóa đơn chỉ được cập nhật sau khi BQL đối soát. Thử nút Kiểm tra lại thanh toán, rồi đóng chi tiết và tải lại danh sách để xem lịch sử mới nhất. |

Tham khảo: [React Native ScrollView](https://reactnative.dev/docs/scrollview), [TextInput](https://reactnative.dev/docs/textinput), [Android Emulator](https://developer.android.com/studio/run/emulator).

Để hoàn tất nghiệm thu Mobile, cần kiểm tra ứng dụng trên thiết bị hoặc máy ảo và xác nhận các luồng phối hợp với Backend/Web trong môi trường thực tế của nhóm.
