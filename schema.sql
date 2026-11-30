-- Sport Cloud: cơ sở dữ liệu MySQL 8 / MariaDB 10.4+ (XAMPP dùng được)
-- Cách chạy: phpMyAdmin > tab SQL > dán toàn bộ file này > Thực hiện.

CREATE DATABASE IF NOT EXISTS sport_cloud CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE sport_cloud;

CREATE TABLE loai_san (
  id  INT AUTO_INCREMENT PRIMARY KEY,
  ten VARCHAR(50) NOT NULL UNIQUE
);

CREATE TABLE san_bai (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  ten           VARCHAR(100) NOT NULL,
  id_loai_san   INT NOT NULL,
  gia_thuong    INT NOT NULL CHECK (gia_thuong > 0),
  gia_cao_diem  INT NOT NULL CHECK (gia_cao_diem > 0),
  trang_thai    ENUM('Hoạt động','Bảo trì') NOT NULL DEFAULT 'Hoạt động',
  FOREIGN KEY (id_loai_san) REFERENCES loai_san(id)
);

CREATE TABLE nguoi_dung (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  ho_ten         VARCHAR(100) NOT NULL,
  so_dien_thoai  VARCHAR(15),
  email          VARCHAR(100),
  vai_tro        ENUM('KhachHang','LeTan','QuanLy') NOT NULL
);

CREATE TABLE tai_khoan (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  id_nguoi_dung  INT NOT NULL UNIQUE,
  ten_dang_nhap  VARCHAR(50) NOT NULL UNIQUE,
  mat_khau_hash  VARCHAR(255) NOT NULL,
  FOREIGN KEY (id_nguoi_dung) REFERENCES nguoi_dung(id)
);

-- Một đơn có thể gồm nhiều khung giờ (xem chi_tiet_dat).
-- sdt_khach cho phép NULL vì đặt tại quầy có thể không lấy số điện thoại.
CREATE TABLE don_dat (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  ma_don        VARCHAR(12) NULL UNIQUE,
  ten_khach     VARCHAR(100) NOT NULL,
  sdt_khach     VARCHAR(15) NULL,
  phuong_thuc   ENUM('VNPAY','MoMo','QR Banking','Tiền mặt') NOT NULL,
  id_nhan_vien  INT NULL,
  tao_luc       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_sdt (sdt_khach),
  FOREIGN KEY (id_nhan_vien) REFERENCES nguoi_dung(id)
);

-- Mỗi dòng là 1 giờ của 1 sân. Trạng thái nằm ở đây vì khách có thể hủy/check-in từng giờ.
-- hieu_luc = 1 khi lịch còn hiệu lực, NULL khi đã hủy. Ràng buộc UNIQUE bên dưới
-- chặn đặt trùng ngay ở tầng CSDL, và lịch đã hủy (NULL) không chặn việc đặt lại giờ đó.
CREATE TABLE chi_tiet_dat (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  id_don      INT NOT NULL,
  id_san      INT NOT NULL,
  ngay        DATE NOT NULL,
  gio         TINYINT NOT NULL CHECK (gio BETWEEN 6 AND 21),
  don_gia     INT NOT NULL,
  trang_thai  ENUM('Đã xác nhận','Đã check-in','Đã hủy') NOT NULL DEFAULT 'Đã xác nhận',
  hieu_luc    TINYINT NULL DEFAULT 1,
  UNIQUE KEY uq_slot (id_san, ngay, gio, hieu_luc),
  INDEX idx_ngay (ngay),
  FOREIGN KEY (id_don) REFERENCES don_dat(id),
  FOREIGN KEY (id_san) REFERENCES san_bai(id)
);

-- Dữ liệu mẫu
INSERT INTO loai_san (ten) VALUES ('Bóng đá'), ('Cầu lông'), ('Pickleball');

INSERT INTO san_bai (ten, id_loai_san, gia_thuong, gia_cao_diem) VALUES
  ('Sân 5 người A1',    1, 250000, 350000),
  ('Sân 7 người B1',    1, 450000, 600000),
  ('Sân cầu lông C1',   2,  80000, 120000),
  ('Sân pickleball D1', 3, 100000, 150000);

-- Tài khoản lễ tân và quản lý: chạy "php seed_users.php" để tạo (mật khẩu được băm bằng bcrypt).
