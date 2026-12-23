# Sport Cloud v3 — Nền tảng quản lý và đặt lịch sân thể thao trực tuyến (Nhóm 5)

Ứng dụng web toàn diện xây dựng từ **Báo cáo Thực hành Làm việc Nhóm — Nhóm 5 (Khoa CNTT, Trường Đại học Quy Nhơn)**, đã nâng cấp hoàn chỉnh cả **3 gói sản xuất (Gói 1 + Gói 2 + Gói 3)** với **0 thư viện phụ thuộc runtime** (`node:sqlite`, `node:http`, `node:crypto`).

## 1. Khởi chạy & Kiểm thử

Yêu cầu: **Node.js ≥ 22.5**

```bash
# Chạy máy chủ chính thức tại http://localhost:3000
npm start

# Chạy 12 bộ kiểm thử API, QR ISO, SSE, Rate-Limit, VNPAY HMAC & MySQL
npm test

# Chạy kiểm thử E2E trình duyệt thực với Playwright (Desktop + Mobile + Dark + VI/EN)
npm run test:e2e
```

## 2. Tài khoản mẫu (Mật khẩu chung: `123456`)

| Vai trò | Tên đăng nhập | Họ tên | Ghi chú |
|---|---|---|---|
| **Quản lý** | `quanly` | Nguyễn Văn Huy | Doanh thu & Dự báo 7 ngày, Heatmap 7×16, Phân ca kéo-thả, Sân/Giá, Dịch vụ/Kho, Voucher, Nhật ký & Xuất MySQL/Excel/PDF |
| **Nhân viên lễ tân** | `letan1` | Mai Huy Vương | Đang trực ca: Ma trận lịch ngày/tuần, Đặt tại quầy, Duyệt đơn, Quét QR Check-in/Gym, Hóa đơn POS & Tính tiền thối |
| **Nhân viên lễ tân** | `letan2` | Nguyễn Đức Vinh | Ngoài ca trực — dùng kiểm thử khóa 5 lần sai hoặc xóa tài khoản |
| **Khách hàng** | `khachhang` | Bounmy Silavong | Thẻ hội viên Gym 3 tháng (`SC-GYM-1001`, tự động giảm 10% đặt sân) |
| **Khách hàng** | `minhanh` | Trần Minh Anh | Thẻ hội viên VIP 1 năm (`SC-GYM-1002`, tự động giảm 15% đặt sân) |

## 3. Điểm nhấn nâng cấp v3 (3 Gói)

### Gói 1 — Độ tin cậy, Bảo mật & Thời gian thực
- **Mã QR chuẩn quốc tế ISO/IEC 18004 (`public/js/qr.js`)**: Tự mã hóa Reed-Solomon GF(256), ECC mức M, chọn mặt nạ tối ưu (8 masks), quét thực tế bằng Camera iOS/Android, Zalo hoặc máy quét mã vạch tại quầy.
- **Realtime Server-Sent Events (`/api/stream` + `public/js/realtime.js`)**: Đồng bộ tức thì sơ đồ ca trống, giữ chỗ 5 phút, duyệt đơn và check-in giữa nhiều trình duyệt mà không làm mất dữ liệu người dùng đang gõ.
- **Bảo mật sản xuất (`src/utils/ratelimit.js`, `server.js`)**: Giới hạn tốc độ theo IP/tài khoản (`429 Too Many Requests`), bộ tiêu đề bảo mật (`CSP`, `HSTS`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`), cookie `HttpOnly; SameSite=Lax; Secure` (production) và tự ẩn `demo_otp` khi `NODE_ENV=production`.
- **Phân trang phía máy chủ (`?page=&limit=`)**: Áp dụng trên Lịch sử đặt sân, Duyệt đơn lễ tân, Hóa đơn giao dịch và Nhật ký hệ thống kèm nút **Tải thêm**.

### Gói 2 — Trải nghiệm "Wow" UX & Quản trị thông minh
- **Ứng dụng PWA cài đặt được (`manifest.webmanifest`, `sw.js`)**: Cài đặt trực tiếp lên màn hình chính điện thoại/máy tính, lưu đệm xem lịch khi mất mạng và thông báo cập nhật phiên bản mới.
- **Đặt sân thông minh (`smartBookingController.js`)**:
  - **Sân yêu thích (`SanYeuThich`)** & **Gợi ý ca trống gần nhất** (giữ ca 1 chạm).
  - **Đặt lịch cố định hằng tuần (`LichLap` — 2/4/8 tuần)**: Phát hiện trước các tuần trùng lịch và cho phép đặt thông minh các tuần còn trống.
  - **Chia tiền sân cùng đội (`ChiaTienNhom`)**: Tự chia đều tổng sân, sinh mã QR thanh toán phần mỗi người và link chia sẻ `/?split=SC-SPLIT-...` để đồng đội vào báo đã đóng.
- **Trí tuệ Quản lý (`reportController.js`, `shiftController.js`)**:
  - **Dự báo doanh thu 7 ngày tới** (hồi quy tuyến tính kết hợp hệ số mùa vụ theo thứ trong tuần).
  - **Bản đồ nhiệt 2 chiều `7 × 16` (Thứ 2..CN × 06h..21h)** nhận diện khung giờ vàng.
  - **Bảng phân ca tuần kéo-thả (`PhanCaTuan`)**: Kéo thả nhân viên vào 3 ca × 7 ngày, đồng bộ tức thì với ca trực nhân viên.
- **Đa ngôn ngữ Việt / Anh (`VI | EN`)**, **Giao diện Sáng / Tối (`Stadium Light` / `Midnight Turf`)**, **Vòng đếm ngược SVG 5 phút** và **View Transitions**.

### Gói 3 — Kiến trúc Mô-đun, Cổng VNPAY HMAC-SHA512, MySQL & Playwright E2E
- **Kiến trúc ES Modules sạch (`public/js/views/**`)**: Toàn bộ 17 file giao diện được tách mô-đun rõ ràng, mỗi file **< 250 dòng**.
- **Cổng thanh toán VNPAY v2.1.0 (`src/utils/vnpay.js`)**: Sắp xếp tham số chuẩn và ký `HMAC-SHA512` (`POST /api/payments/vnpay/create-url`) kèm webhook xác thực chữ ký IPN an toàn thời gian hằng (`GET /api/payments/vnpay/ipn`).
- **Tương thích & Xuất bản sao lưu MySQL (`database/schema.mysql.sql`, `database/mysqlAdapter.js`)**: Đầy đủ toàn bộ bảng cốt lõi & bảng mở rộng v3, cho phép tải trực tiếp file `.sql` (`DDL + INSERT`) từ trang Quản lý để import vào MySQL / phpMyAdmin.
- **Kiểm thử tự động Playwright E2E (`tests/e2e/sport-cloud.spec.mjs`)**: Kiểm chứng tự động 3 luồng vàng + Sáng/Tối + VI/EN + Mobile `390×844` không tràn ngang + 0 lỗi console.

## 4. Biến môi trường tùy chọn

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `PORT` | `3000` | Cổng HTTP server (dual-stack IPv4/IPv6) |
| `DB_DRIVER` | `sqlite` | Đặt `mysql` để chạy trực tiếp với MySQL (`MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE`) theo `database/schema.mysql.sql` |
| `SPORT_CLOUD_DB` | `data/sport_cloud.db` | Đường dẫn SQLite DB (hoặc `:memory:` khi test) |
| `NODE_ENV` | `development` | Đặt `production` để bật `HSTS`, `Secure` cookie và ẩn `demo_otp` |
| `SC_DEMO` | `0` | Đặt `1` nếu vẫn muốn hiện `demo_otp` trên môi trường demo |
| `VNPAY_TMN_CODE` | `SPORTCLD` | Mã Website VNPAY Sandbox/Production |
| `VNPAY_HASH_SECRET` | *(sandbox key)* | Chuỗi bí mật ký `HMAC-SHA512` VNPAY |
