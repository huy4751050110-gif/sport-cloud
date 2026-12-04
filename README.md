# Sport Cloud

Nền tảng quản lý và đặt lịch sân thể thao trực tuyến (Nhóm 5, Khoa Công nghệ thông tin, Trường Đại học Quy Nhơn).

## Chức năng
- **Khách hàng:** xem sân và khung giờ trống, đặt nhiều giờ, thanh toán (giả lập), xem và hủy lịch.
- **Lễ tân:** xem ma trận lịch theo ngày, đặt tại quầy, check-in.
- **Quản lý:** thống kê doanh thu, quản lý sân và giá, bảo trì sân.

## Công nghệ
HTML, CSS, JavaScript thuần, PHP (PDO), MySQL.

## Cài đặt (XAMPP)
1. Chép thư mục dự án vào `C:\xampp\htdocs\sport-cloud`.
2. Mở phpMyAdmin, chạy toàn bộ file `schema.sql` để tạo database `sport_cloud`.
3. Chép `config.example.php` thành `config.php` và sửa thông tin kết nối MySQL.
4. Mở `http://localhost/sport-cloud/cai_dat.php` để kiểm tra kết nối và tạo tài khoản mẫu `letan1 / letan123`, `quanly1 / quanly123`. Xóa file `cai_dat.php` sau khi dùng và đổi mật khẩu khi dùng thật.
5. Khách hàng vào `http://localhost/sport-cloud/`. Nhân viên vào `http://localhost/sport-cloud/login.html`.

## Cấu trúc
| File | Nội dung |
|---|---|
| `index.html`, `khach.js` | Trang khách hàng (đặt sân, lịch của tôi) |
| `login.html`, `dangnhap.js` | Trang đăng nhập nhân viên |
| `staff.html`, `letan.js` | Trang lễ tân (ma trận lịch, đặt tại quầy, check-in) |
| `manager.html`, `quanly.js` | Trang quản lý (doanh thu, sân và giá) |
| `common.js`, `style.css` | Mã và giao diện dùng chung (header, footer) |
| `api.js`, `api.php` | Gọi API và API phía máy chủ |
| `config.php` | Kết nối MySQL (không đưa lên GitHub) |
| `schema.sql` | Cấu trúc bảng và dữ liệu mẫu |
| `cai_dat.php`, `seed_users.php` | Chẩn đoán kết nối và tạo tài khoản mẫu |

## Thành viên
Trưởng nhóm: Nguyễn Văn Huy. Thành viên: Mai Huy Vương, Nguyễn Đức Vinh, Bounmy Silavong.
Giảng viên hướng dẫn: Phan Đình Sinh.
