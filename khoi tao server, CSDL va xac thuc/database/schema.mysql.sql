-- =====================================================================
-- SPORT CLOUD v3 - Lược đồ Cơ sở dữ liệu MySQL (Nhóm 5 - ĐH Quy Nhơn)
-- Khớp 100% với 11 bảng thực thể trong Báo cáo Thực hành Làm việc Nhóm
-- kèm các bảng mở rộng v2 + v3 (Gói tập, Hội viên, Đánh giá, Voucher,
-- Nhật ký, Yêu thích, Đặt lặp tuần, Chia tiền nhóm, Phân ca tuần).
-- =====================================================================

CREATE DATABASE IF NOT EXISTS sport_cloud
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
USE sport_cloud;

-- 1. Bảng LoaiSan (Loại sân)
CREATE TABLE IF NOT EXISTS LoaiSan (
  id_loai_san INT AUTO_INCREMENT PRIMARY KEY,
  ten_loai_san VARCHAR(100) NOT NULL UNIQUE,
  mon_the_thao VARCHAR(50) NOT NULL,
  mo_ta TEXT
);

-- 2. Bảng SanBai (Sân thể thao)
CREATE TABLE IF NOT EXISTS SanBai (
  id_san INT AUTO_INCREMENT PRIMARY KEY,
  id_loai_san INT NOT NULL,
  ten_san VARCHAR(100) NOT NULL UNIQUE,
  suc_chua INT NOT NULL DEFAULT 10,
  trang_thai VARCHAR(50) NOT NULL DEFAULT 'Sẵn sàng',
  vi_tri VARCHAR(200),
  tien_ich TEXT,
  quy_dinh TEXT,
  gia_thuong DECIMAL(12,0) NOT NULL DEFAULT 250000,
  gia_cao_diem DECIMAL(12,0) NOT NULL DEFAULT 350000,
  he_so_cuoi_tuan DECIMAL(4,2) NOT NULL DEFAULT 1.15,
  he_so_ngay_le DECIMAL(4,2) NOT NULL DEFAULT 1.30,
  hinh_anh VARCHAR(255) DEFAULT '',
  CONSTRAINT fk_sanbai_loaisan FOREIGN KEY (id_loai_san) REFERENCES LoaiSan(id_loai_san)
);

-- 3. Bảng KhungGio_Gia (Khung giờ & Mức giá)
CREATE TABLE IF NOT EXISTS KhungGio_Gia (
  id_khung_gio INT AUTO_INCREMENT PRIMARY KEY,
  id_san INT NOT NULL,
  gio_bat_dau TIME NOT NULL,
  gio_ket_thuc TIME NOT NULL,
  don_gia DECIMAL(12,0) NOT NULL,
  loai_ngay VARCHAR(50) NOT NULL DEFAULT 'Ngày thường',
  loai_khung VARCHAR(50) NOT NULL DEFAULT 'Giờ thường',
  UNIQUE KEY uq_khunggio (id_san, gio_bat_dau, loai_ngay),
  CONSTRAINT fk_khunggio_san FOREIGN KEY (id_san) REFERENCES SanBai(id_san) ON DELETE CASCADE
);

-- 4. Bảng User (Thông tin người dùng)
CREATE TABLE IF NOT EXISTS `User` (
  id_user INT AUTO_INCREMENT PRIMARY KEY,
  ho_ten VARCHAR(100) NOT NULL,
  role VARCHAR(50) NOT NULL DEFAULT 'Khách hàng',
  sdt VARCHAR(15) NOT NULL,
  email VARCHAR(100) NOT NULL,
  avatar VARCHAR(255) DEFAULT '',
  chuc_vu VARCHAR(100) DEFAULT '',
  ca_lam_viec VARCHAR(100) DEFAULT '',
  dang_truc_ca TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 5. Bảng TaiKhoan (Tài khoản hệ thống)
CREATE TABLE IF NOT EXISTS TaiKhoan (
  id_tai_khoan INT AUTO_INCREMENT PRIMARY KEY,
  tai_khoan VARCHAR(50) NOT NULL UNIQUE,
  mat_khau VARCHAR(255) NOT NULL,
  id_user INT NOT NULL UNIQUE,
  so_lan_sai INT NOT NULL DEFAULT 0,
  khoa_den DATETIME NULL,
  trang_thai VARCHAR(50) NOT NULL DEFAULT 'Hoạt động',
  CONSTRAINT fk_taikhoan_user FOREIGN KEY (id_user) REFERENCES `User`(id_user) ON DELETE CASCADE
);

-- 6. Bảng HeThongSession (Phiên làm việc)
CREATE TABLE IF NOT EXISTS HeThongSession (
  session_id VARCHAR(100) PRIMARY KEY,
  user_id INT NOT NULL,
  login_time DATETIME NOT NULL,
  logout_time DATETIME NULL,
  CONSTRAINT fk_session_taikhoan FOREIGN KEY (user_id) REFERENCES TaiKhoan(id_tai_khoan) ON DELETE CASCADE
);

-- 7. Bảng LichDat (Phiếu đặt sân)
CREATE TABLE IF NOT EXISTS LichDat (
  id_lich_dat INT AUTO_INCREMENT PRIMARY KEY,
  ma_dat_san VARCHAR(40) NOT NULL UNIQUE,
  id_user INT NOT NULL,
  ten_khach_le VARCHAR(100) DEFAULT '',
  sdt_khach_le VARCHAR(15) DEFAULT '',
  id_san INT NOT NULL,
  id_khung_gio INT NOT NULL,
  ngay_dat DATE NOT NULL,
  tong_tien DECIMAL(12,0) NOT NULL,
  tien_coc DECIMAL(12,0) NOT NULL DEFAULT 0,
  phuong_thuc_tt VARCHAR(50) DEFAULT '',
  trang_thai VARCHAR(50) NOT NULL DEFAULT 'Tạm khóa',
  ma_qr VARCHAR(64) NOT NULL UNIQUE,
  hold_expires_at DATETIME NULL,
  checkin_time DATETIME NULL,
  checkout_time DATETIME NULL,
  ly_do_huy TEXT,
  ghi_chu TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_lichdat_user FOREIGN KEY (id_user) REFERENCES `User`(id_user),
  CONSTRAINT fk_lichdat_san FOREIGN KEY (id_san) REFERENCES SanBai(id_san),
  CONSTRAINT fk_lichdat_khunggio FOREIGN KEY (id_khung_gio) REFERENCES KhungGio_Gia(id_khung_gio)
);

-- 8. Bảng DichVu (Dịch vụ bổ sung)
CREATE TABLE IF NOT EXISTS DichVu (
  id_dich_vu INT AUTO_INCREMENT PRIMARY KEY,
  ten_dich_vu VARCHAR(100) NOT NULL UNIQUE,
  loai_dich_vu VARCHAR(50) NOT NULL DEFAULT 'Nước uống',
  don_vi_tinh VARCHAR(30) NOT NULL DEFAULT 'Chai',
  don_gia DECIMAL(12,0) NOT NULL,
  so_luong_ton INT NOT NULL DEFAULT 0,
  trang_thai VARCHAR(50) NOT NULL DEFAULT 'Đang bán'
);

-- Bảng mở rộng: Gói tập Gym & Hội viên
CREATE TABLE IF NOT EXISTS GoiTap (
  id_goi INT AUTO_INCREMENT PRIMARY KEY,
  ten_goi VARCHAR(120) NOT NULL UNIQUE,
  thoi_han_thang INT NOT NULL,
  gia_goi DECIMAL(12,0) NOT NULL,
  mo_ta TEXT,
  quyen_loi TEXT,
  trang_thai VARCHAR(50) NOT NULL DEFAULT 'Đang mở'
);

CREATE TABLE IF NOT EXISTS HoiVien (
  id_hoi_vien INT AUTO_INCREMENT PRIMARY KEY,
  id_user INT NOT NULL UNIQUE,
  ma_the VARCHAR(40) NOT NULL UNIQUE,
  id_goi INT NOT NULL,
  ten_goi VARCHAR(120) NOT NULL,
  ngay_bat_dau DATE NOT NULL,
  ngay_het_han DATE NOT NULL,
  trang_thai VARCHAR(50) NOT NULL DEFAULT 'Đang hoạt động',
  ly_do_tam_ngung TEXT,
  tam_ngung_den DATE NULL,
  so_buoi_tap INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_hoivien_user FOREIGN KEY (id_user) REFERENCES `User`(id_user) ON DELETE CASCADE,
  CONSTRAINT fk_hoivien_goi FOREIGN KEY (id_goi) REFERENCES GoiTap(id_goi)
);

-- 9. Bảng HoaDon (Hóa đơn thanh toán)
CREATE TABLE IF NOT EXISTS HoaDon (
  id_hoa_don INT AUTO_INCREMENT PRIMARY KEY,
  ma_hoa_don VARCHAR(40) NOT NULL UNIQUE,
  id_lich_dat INT NULL,
  id_hoi_vien INT NULL,
  id_nhan_vien INT NULL,
  loai_hoa_don VARCHAR(50) NOT NULL DEFAULT 'Thuê sân',
  ten_khach VARCHAR(100) DEFAULT '',
  thoi_gian_tao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  tong_tien DECIMAL(12,0) NOT NULL,
  phuong_thuc_tt VARCHAR(50) DEFAULT 'Tiền mặt',
  trang_thai VARCHAR(50) NOT NULL DEFAULT 'Chưa thanh toán',
  ghi_chu TEXT,
  CONSTRAINT fk_hoadon_lichdat FOREIGN KEY (id_lich_dat) REFERENCES LichDat(id_lich_dat) ON DELETE SET NULL,
  CONSTRAINT fk_hoadon_hoivien FOREIGN KEY (id_hoi_vien) REFERENCES HoiVien(id_hoi_vien) ON DELETE SET NULL,
  CONSTRAINT fk_hoadon_nhanvien FOREIGN KEY (id_nhan_vien) REFERENCES `User`(id_user) ON DELETE SET NULL
);

-- 10. Bảng ChiTietHoaDonDichVu (Chi tiết dịch vụ hóa đơn)
CREATE TABLE IF NOT EXISTS ChiTietHoaDonDichVu (
  id_chi_tiet INT AUTO_INCREMENT PRIMARY KEY,
  id_hoa_don INT NOT NULL,
  id_dich_vu INT NOT NULL,
  so_luong INT NOT NULL,
  don_gia DECIMAL(12,0) NOT NULL,
  CONSTRAINT fk_cthd_hoadon FOREIGN KEY (id_hoa_don) REFERENCES HoaDon(id_hoa_don) ON DELETE CASCADE,
  CONSTRAINT fk_cthd_dichvu FOREIGN KEY (id_dich_vu) REFERENCES DichVu(id_dich_vu)
);

-- 11. Bảng DoanhThu (Quản lý doanh thu)
CREATE TABLE IF NOT EXISTS DoanhThu (
  id_doanh_thu INT AUTO_INCREMENT PRIMARY KEY,
  id_hoa_don INT NOT NULL,
  nguon_thu VARCHAR(50) NOT NULL DEFAULT 'Thuê sân',
  id_san INT NULL,
  tong_tien DECIMAL(12,0) NOT NULL,
  ngay_tinh DATE NOT NULL,
  ghi_chu TEXT,
  CONSTRAINT fk_doanhthu_hoadon FOREIGN KEY (id_hoa_don) REFERENCES HoaDon(id_hoa_don) ON DELETE CASCADE,
  CONSTRAINT fk_doanhthu_san FOREIGN KEY (id_san) REFERENCES SanBai(id_san) ON DELETE SET NULL
);

-- Bảng mở rộng v2 + v3: Đánh giá, Voucher, Nhật ký, Yêu thích, Đặt lặp, Chia tiền, Phân ca tuần
CREATE TABLE IF NOT EXISTS DanhGia (
  id_danh_gia INT AUTO_INCREMENT PRIMARY KEY,
  id_san INT NOT NULL,
  id_user INT NOT NULL,
  so_sao TINYINT NOT NULL,
  noi_dung TEXT NOT NULL,
  thoi_gian DATETIME NOT NULL,
  CONSTRAINT fk_danhgia_san FOREIGN KEY (id_san) REFERENCES SanBai(id_san) ON DELETE CASCADE,
  CONSTRAINT fk_danhgia_user FOREIGN KEY (id_user) REFERENCES `User`(id_user) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS MaGiamGia (
  id_ma INT AUTO_INCREMENT PRIMARY KEY,
  ma_code VARCHAR(40) NOT NULL UNIQUE,
  mo_ta VARCHAR(255) DEFAULT '',
  loai_giam VARCHAR(20) NOT NULL DEFAULT 'percent',
  gia_tri DECIMAL(12,2) NOT NULL,
  don_toi_thieu DECIMAL(12,0) NOT NULL DEFAULT 0,
  giam_toi_da DECIMAL(12,0) NOT NULL DEFAULT 200000,
  so_luot_toi_da INT NOT NULL DEFAULT 100,
  da_dung INT NOT NULL DEFAULT 0,
  het_han DATE NOT NULL,
  trang_thai VARCHAR(40) NOT NULL DEFAULT 'Đang mở'
);

CREATE TABLE IF NOT EXISTS NhatKyHoatDong (
  id_log INT AUTO_INCREMENT PRIMARY KEY,
  id_user INT NULL,
  ten_nguoi_thuc_hien VARCHAR(100) NOT NULL DEFAULT 'Hệ thống',
  vai_tro VARCHAR(40) NOT NULL DEFAULT 'Hệ thống',
  hanh_dong VARCHAR(120) NOT NULL,
  doi_tuong VARCHAR(120) DEFAULT '',
  chi_tiet TEXT,
  thoi_gian DATETIME NOT NULL
);

CREATE TABLE IF NOT EXISTS SanYeuThich (
  id_user INT NOT NULL,
  id_san INT NOT NULL,
  created_at DATETIME NOT NULL,
  PRIMARY KEY (id_user, id_san),
  CONSTRAINT fk_fav_user FOREIGN KEY (id_user) REFERENCES `User`(id_user) ON DELETE CASCADE,
  CONSTRAINT fk_fav_san FOREIGN KEY (id_san) REFERENCES SanBai(id_san) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS LichLap (
  id_lap INT AUTO_INCREMENT PRIMARY KEY,
  ma_lap VARCHAR(40) NOT NULL UNIQUE,
  id_user INT NOT NULL,
  id_san INT NOT NULL,
  khung_gio_csv VARCHAR(255) NOT NULL,
  ngay_bat_dau DATE NOT NULL,
  so_tuan INT NOT NULL,
  trang_thai VARCHAR(40) NOT NULL DEFAULT 'Hoạt động',
  created_at DATETIME NOT NULL,
  CONSTRAINT fk_lap_user FOREIGN KEY (id_user) REFERENCES `User`(id_user) ON DELETE CASCADE,
  CONSTRAINT fk_lap_san FOREIGN KEY (id_san) REFERENCES SanBai(id_san) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS ChiaTienNhom (
  id_chia INT AUTO_INCREMENT PRIMARY KEY,
  ma_chia VARCHAR(40) NOT NULL UNIQUE,
  id_lich_dat INT NOT NULL UNIQUE,
  id_user INT NOT NULL,
  so_nguoi INT NOT NULL DEFAULT 10,
  ghi_chu VARCHAR(255) DEFAULT '',
  danh_sach_dong TEXT NOT NULL,
  created_at DATETIME NOT NULL,
  CONSTRAINT fk_split_lich FOREIGN KEY (id_lich_dat) REFERENCES LichDat(id_lich_dat) ON DELETE CASCADE,
  CONSTRAINT fk_split_user FOREIGN KEY (id_user) REFERENCES `User`(id_user) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS PhanCaTuan (
  id_phan_ca INT AUTO_INCREMENT PRIMARY KEY,
  ngay DATE NOT NULL,
  ca_lam VARCHAR(40) NOT NULL,
  id_user INT NOT NULL,
  ghi_chu VARCHAR(200) DEFAULT '',
  UNIQUE KEY uq_phanca (ngay, ca_lam, id_user),
  CONSTRAINT fk_phanca_user FOREIGN KEY (id_user) REFERENCES `User`(id_user) ON DELETE CASCADE
);
