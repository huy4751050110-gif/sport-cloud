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
4. Chạy `php seed_users.php` để tạo tài khoản mẫu: `letan1 / letan123` và `quanly1 / quanly123`. Hãy đổi mật khẩu khi dùng thật.
5. Mở `http://localhost/sport-cloud/` bằng trình duyệt.

## Cấu trúc
| File | Nội dung |
|---|---|
| `index.html` | Giao diện |
| `api.js` | Hàm gọi API cho giao diện |
| `api.php` | API (đặt sân, check-in, thống kê…) |
| `config.php` | Kết nối MySQL (không đưa lên GitHub) |
| `schema.sql` | Cấu trúc bảng và dữ liệu mẫu |
| `seed_users.php` | Tạo tài khoản lễ tân và quản lý mẫu |

## Thành viên
Trưởng nhóm: Nguyễn Văn Huy. Thành viên: Mai Huy Vương, Nguyễn Đức Vinh, Bounmy Silavong.
Giảng viên hướng dẫn: Phan Đình Sinh.
