'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createMysqlCliAdapter, getMysqlConfigFromEnv } = require('./mysqlAdapter');
const { hashPassword, generateCode } = require('../src/utils/crypto');
const { formatDateYMD, formatDateTime } = require('../src/utils/http');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = process.env.SPORT_CLOUD_DB || path.join(DATA_DIR, 'sport_cloud.db');

let dbInstance = null;

function getDb() {
  if (dbInstance) return dbInstance;
  const mysqlCfg = getMysqlConfigFromEnv();
  if (mysqlCfg.driver === 'mysql') {
    const mdb = createMysqlCliAdapter(mysqlCfg);
    seedIfEmpty(mdb);
    seedEnhancementsIfNeeded(mdb);
    dbInstance = mdb;
    return mdb;
  }
  if (DB_PATH !== ':memory:') {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  }
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  initSchema(db);
  seedIfEmpty(db);
  seedEnhancementsIfNeeded(db);
  dbInstance = db;
  return db;
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS LoaiSan (
      id_loai_san INTEGER PRIMARY KEY AUTOINCREMENT,
      ten_loai_san TEXT NOT NULL UNIQUE,
      mon_the_thao TEXT NOT NULL,
      mo_ta TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS SanBai (
      id_san INTEGER PRIMARY KEY AUTOINCREMENT,
      id_loai_san INTEGER NOT NULL,
      ten_san TEXT NOT NULL UNIQUE,
      suc_chua INTEGER NOT NULL DEFAULT 10,
      trang_thai TEXT NOT NULL DEFAULT 'Sẵn sàng',
      vi_tri TEXT NOT NULL DEFAULT 'Khu A - Tổ hợp Sport Cloud Quy Nhơn',
      tien_ich TEXT NOT NULL DEFAULT 'Đèn LED chuẩn thi đấu, Nước uống miễn phí, Bãi giữ xe rộng, Phòng thay đồ',
      quy_dinh TEXT NOT NULL DEFAULT 'Vui lòng đến trước 10 phút để check-in. Hủy lịch trước 2 giờ để được hoàn cọc. Mang giày thể thao phù hợp mặt sân.',
      gia_thuong REAL NOT NULL DEFAULT 250000,
      gia_cao_diem REAL NOT NULL DEFAULT 350000,
      he_so_cuoi_tuan REAL NOT NULL DEFAULT 1.15,
      he_so_ngay_le REAL NOT NULL DEFAULT 1.3,
      hinh_anh TEXT DEFAULT '',
      FOREIGN KEY (id_loai_san) REFERENCES LoaiSan(id_loai_san)
    );

    CREATE TABLE IF NOT EXISTS KhungGio_Gia (
      id_khung_gio INTEGER PRIMARY KEY AUTOINCREMENT,
      id_san INTEGER NOT NULL,
      gio_bat_dau TEXT NOT NULL,
      gio_ket_thuc TEXT NOT NULL,
      don_gia REAL NOT NULL,
      loai_ngay TEXT NOT NULL DEFAULT 'Ngày thường',
      loai_khung TEXT NOT NULL DEFAULT 'Giờ thường',
      UNIQUE(id_san, gio_bat_dau, loai_ngay),
      FOREIGN KEY (id_san) REFERENCES SanBai(id_san) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS User (
      id_user INTEGER PRIMARY KEY AUTOINCREMENT,
      ho_ten TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'Khách hàng',
      sdt TEXT NOT NULL,
      email TEXT NOT NULL,
      avatar TEXT DEFAULT '',
      chuc_vu TEXT DEFAULT '',
      ca_lam_viec TEXT DEFAULT '',
      dang_truc_ca INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS TaiKhoan (
      id_tai_khoan INTEGER PRIMARY KEY AUTOINCREMENT,
      tai_khoan TEXT NOT NULL UNIQUE,
      mat_khau TEXT NOT NULL,
      id_user INTEGER NOT NULL UNIQUE,
      so_lan_sai INTEGER NOT NULL DEFAULT 0,
      khoa_den TEXT DEFAULT NULL,
      trang_thai TEXT NOT NULL DEFAULT 'Hoạt động',
      FOREIGN KEY (id_user) REFERENCES User(id_user) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS HeThongSession (
      session_id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      login_time TEXT NOT NULL,
      logout_time TEXT DEFAULT NULL,
      FOREIGN KEY (user_id) REFERENCES TaiKhoan(id_tai_khoan) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS LichDat (
      id_lich_dat INTEGER PRIMARY KEY AUTOINCREMENT,
      ma_dat_san TEXT NOT NULL UNIQUE,
      id_user INTEGER NOT NULL,
      ten_khach_le TEXT DEFAULT '',
      sdt_khach_le TEXT DEFAULT '',
      id_san INTEGER NOT NULL,
      id_khung_gio INTEGER NOT NULL,
      ngay_dat TEXT NOT NULL,
      tong_tien REAL NOT NULL,
      tien_coc REAL NOT NULL DEFAULT 0,
      phuong_thuc_tt TEXT DEFAULT '',
      trang_thai TEXT NOT NULL DEFAULT 'Tạm khóa',
      ma_qr TEXT NOT NULL UNIQUE,
      hold_expires_at TEXT DEFAULT NULL,
      checkin_time TEXT DEFAULT NULL,
      checkout_time TEXT DEFAULT NULL,
      ly_do_huy TEXT DEFAULT '',
      ghi_chu TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (id_user) REFERENCES User(id_user),
      FOREIGN KEY (id_san) REFERENCES SanBai(id_san),
      FOREIGN KEY (id_khung_gio) REFERENCES KhungGio_Gia(id_khung_gio)
    );

    CREATE TABLE IF NOT EXISTS DichVu (
      id_dich_vu INTEGER PRIMARY KEY AUTOINCREMENT,
      ten_dich_vu TEXT NOT NULL UNIQUE,
      loai_dich_vu TEXT NOT NULL DEFAULT 'Nước uống',
      don_vi_tinh TEXT NOT NULL DEFAULT 'Chai',
      don_gia REAL NOT NULL,
      so_luong_ton INTEGER NOT NULL DEFAULT 0,
      trang_thai TEXT NOT NULL DEFAULT 'Đang bán'
    );

    CREATE TABLE IF NOT EXISTS GoiTap (
      id_goi INTEGER PRIMARY KEY AUTOINCREMENT,
      ten_goi TEXT NOT NULL UNIQUE,
      thoi_han_thang INTEGER NOT NULL,
      gia_goi REAL NOT NULL,
      mo_ta TEXT DEFAULT '',
      quyen_loi TEXT DEFAULT '',
      trang_thai TEXT NOT NULL DEFAULT 'Đang mở'
    );

    CREATE TABLE IF NOT EXISTS HoiVien (
      id_hoi_vien INTEGER PRIMARY KEY AUTOINCREMENT,
      id_user INTEGER NOT NULL UNIQUE,
      ma_the TEXT NOT NULL UNIQUE,
      id_goi INTEGER NOT NULL,
      ten_goi TEXT NOT NULL,
      ngay_bat_dau TEXT NOT NULL,
      ngay_het_han TEXT NOT NULL,
      trang_thai TEXT NOT NULL DEFAULT 'Đang hoạt động',
      ly_do_tam_ngung TEXT DEFAULT '',
      tam_ngung_den TEXT DEFAULT NULL,
      so_buoi_tap INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (id_user) REFERENCES User(id_user) ON DELETE CASCADE,
      FOREIGN KEY (id_goi) REFERENCES GoiTap(id_goi)
    );

    CREATE TABLE IF NOT EXISTS LichSuTapGym (
      id_tap INTEGER PRIMARY KEY AUTOINCREMENT,
      id_hoi_vien INTEGER NOT NULL,
      id_nhan_vien INTEGER DEFAULT NULL,
      thoi_gian_vao TEXT NOT NULL,
      ghi_chu TEXT DEFAULT '',
      FOREIGN KEY (id_hoi_vien) REFERENCES HoiVien(id_hoi_vien) ON DELETE CASCADE,
      FOREIGN KEY (id_nhan_vien) REFERENCES User(id_user)
    );

    CREATE TABLE IF NOT EXISTS HoaDon (
      id_hoa_don INTEGER PRIMARY KEY AUTOINCREMENT,
      ma_hoa_don TEXT NOT NULL UNIQUE,
      id_lich_dat INTEGER DEFAULT NULL,
      id_hoi_vien INTEGER DEFAULT NULL,
      id_nhan_vien INTEGER DEFAULT NULL,
      loai_hoa_don TEXT NOT NULL DEFAULT 'Thuê sân',
      ten_khach TEXT DEFAULT '',
      thoi_gian_tao TEXT NOT NULL,
      tong_tien REAL NOT NULL,
      phuong_thuc_tt TEXT DEFAULT 'Tiền mặt',
      trang_thai TEXT NOT NULL DEFAULT 'Chưa thanh toán',
      ghi_chu TEXT DEFAULT '',
      FOREIGN KEY (id_lich_dat) REFERENCES LichDat(id_lich_dat) ON DELETE SET NULL,
      FOREIGN KEY (id_hoi_vien) REFERENCES HoiVien(id_hoi_vien) ON DELETE SET NULL,
      FOREIGN KEY (id_nhan_vien) REFERENCES User(id_user) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS ChiTietHoaDonDichVu (
      id_chi_tiet INTEGER PRIMARY KEY AUTOINCREMENT,
      id_hoa_don INTEGER NOT NULL,
      id_dich_vu INTEGER NOT NULL,
      so_luong INTEGER NOT NULL,
      don_gia REAL NOT NULL,
      FOREIGN KEY (id_hoa_don) REFERENCES HoaDon(id_hoa_don) ON DELETE CASCADE,
      FOREIGN KEY (id_dich_vu) REFERENCES DichVu(id_dich_vu)
    );

    CREATE TABLE IF NOT EXISTS DoanhThu (
      id_doanh_thu INTEGER PRIMARY KEY AUTOINCREMENT,
      id_hoa_don INTEGER NOT NULL,
      nguon_thu TEXT NOT NULL DEFAULT 'Thuê sân',
      id_san INTEGER DEFAULT NULL,
      tong_tien REAL NOT NULL,
      ngay_tinh TEXT NOT NULL,
      ghi_chu TEXT DEFAULT '',
      FOREIGN KEY (id_hoa_don) REFERENCES HoaDon(id_hoa_don) ON DELETE CASCADE,
      FOREIGN KEY (id_san) REFERENCES SanBai(id_san) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS ThongBao (
      id_thong_bao INTEGER PRIMARY KEY AUTOINCREMENT,
      id_user INTEGER NOT NULL,
      tieu_de TEXT NOT NULL,
      noi_dung TEXT NOT NULL,
      da_doc INTEGER NOT NULL DEFAULT 0,
      thoi_gian TEXT NOT NULL,
      FOREIGN KEY (id_user) REFERENCES User(id_user) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS MaKhoiPhuc (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      id_tai_khoan INTEGER NOT NULL,
      ma_otp TEXT NOT NULL,
      het_han TEXT NOT NULL,
      da_dung INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (id_tai_khoan) REFERENCES TaiKhoan(id_tai_khoan) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS DanhGia (
      id_danh_gia INTEGER PRIMARY KEY AUTOINCREMENT,
      id_san INTEGER NOT NULL,
      id_user INTEGER NOT NULL,
      so_sao INTEGER NOT NULL CHECK (so_sao >= 1 AND so_sao <= 5),
      noi_dung TEXT NOT NULL DEFAULT '',
      thoi_gian TEXT NOT NULL,
      FOREIGN KEY (id_san) REFERENCES SanBai(id_san) ON DELETE CASCADE,
      FOREIGN KEY (id_user) REFERENCES User(id_user) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS MaGiamGia (
      id_ma INTEGER PRIMARY KEY AUTOINCREMENT,
      ma_code TEXT NOT NULL UNIQUE,
      mo_ta TEXT NOT NULL DEFAULT '',
      loai_giam TEXT NOT NULL DEFAULT 'percent',
      gia_tri REAL NOT NULL,
      don_toi_thieu REAL NOT NULL DEFAULT 0,
      giam_toi_da REAL NOT NULL DEFAULT 200000,
      so_luot_toi_da INTEGER NOT NULL DEFAULT 100,
      da_dung INTEGER NOT NULL DEFAULT 0,
      het_han TEXT NOT NULL,
      trang_thai TEXT NOT NULL DEFAULT 'Đang mở'
    );

    CREATE TABLE IF NOT EXISTS NhatKyHoatDong (
      id_log INTEGER PRIMARY KEY AUTOINCREMENT,
      id_user INTEGER DEFAULT NULL,
      ten_nguoi_thuc_hien TEXT NOT NULL DEFAULT 'Hệ thống',
      vai_tro TEXT NOT NULL DEFAULT 'Hệ thống',
      hanh_dong TEXT NOT NULL,
      doi_tuong TEXT NOT NULL DEFAULT '',
      chi_tiet TEXT NOT NULL DEFAULT '',
      thoi_gian TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS SanYeuThich (
      id_user INTEGER NOT NULL,
      id_san INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (id_user, id_san),
      FOREIGN KEY (id_user) REFERENCES User(id_user) ON DELETE CASCADE,
      FOREIGN KEY (id_san) REFERENCES SanBai(id_san) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS LichLap (
      id_lap INTEGER PRIMARY KEY AUTOINCREMENT,
      ma_lap TEXT NOT NULL UNIQUE,
      id_user INTEGER NOT NULL,
      id_san INTEGER NOT NULL,
      khung_gio_csv TEXT NOT NULL,
      ngay_bat_dau TEXT NOT NULL,
      so_tuan INTEGER NOT NULL,
      trang_thai TEXT NOT NULL DEFAULT 'Hoạt động',
      created_at TEXT NOT NULL,
      FOREIGN KEY (id_user) REFERENCES User(id_user) ON DELETE CASCADE,
      FOREIGN KEY (id_san) REFERENCES SanBai(id_san) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ChiaTienNhom (
      id_chia INTEGER PRIMARY KEY AUTOINCREMENT,
      ma_chia TEXT NOT NULL UNIQUE,
      id_lich_dat INTEGER NOT NULL UNIQUE,
      id_user INTEGER NOT NULL,
      so_nguoi INTEGER NOT NULL DEFAULT 10,
      ghi_chu TEXT DEFAULT '',
      danh_sach_dong TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      FOREIGN KEY (id_lich_dat) REFERENCES LichDat(id_lich_dat) ON DELETE CASCADE,
      FOREIGN KEY (id_user) REFERENCES User(id_user) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS PhanCaTuan (
      id_phan_ca INTEGER PRIMARY KEY AUTOINCREMENT,
      ngay TEXT NOT NULL,
      ca_lam TEXT NOT NULL,
      id_user INTEGER NOT NULL,
      ghi_chu TEXT DEFAULT '',
      UNIQUE(ngay, ca_lam, id_user),
      FOREIGN KEY (id_user) REFERENCES User(id_user) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_lichdat_san_ngay ON LichDat(id_san, ngay_dat);
    CREATE INDEX IF NOT EXISTS idx_lichdat_user ON LichDat(id_user);
    CREATE INDEX IF NOT EXISTS idx_doanhthu_ngay ON DoanhThu(ngay_tinh);
    CREATE INDEX IF NOT EXISTS idx_danhgia_san ON DanhGia(id_san);
  `);
}

function roundToThousand(val) {
  return Math.round(Number(val) / 1000) * 1000;
}

function syncCourtTimeSlots(db, courtId, giaThuong, giaCaoDiem, heSoCuoiTuan = 1.15, heSoNgayLe = 1.3) {
  const dayTypes = [
    { name: 'Ngày thường', mult: 1.0 },
    { name: 'Cuối tuần', mult: Number(heSoCuoiTuan) || 1.15 },
    { name: 'Ngày lễ', mult: Number(heSoNgayLe) || 1.3 },
  ];

  const selectStmt = db.prepare(
    'SELECT id_khung_gio FROM KhungGio_Gia WHERE id_san = ? AND gio_bat_dau = ? AND loai_ngay = ?'
  );
  const insertStmt = db.prepare(
    'INSERT INTO KhungGio_Gia (id_san, gio_bat_dau, gio_ket_thuc, don_gia, loai_ngay, loai_khung) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const updateStmt = db.prepare(
    'UPDATE KhungGio_Gia SET don_gia = ?, loai_khung = ? WHERE id_khung_gio = ?'
  );

  for (const dt of dayTypes) {
    for (let h = 6; h <= 21; h++) {
      const start = `${String(h).padStart(2, '0')}:00`;
      const end = `${String(h + 1).padStart(2, '0')}:00`;
      const isPeak = h >= 17;
      const basePrice = isPeak ? Number(giaCaoDiem) : Number(giaThuong);
      const price = roundToThousand(basePrice * dt.mult);
      const slotType = isPeak ? 'Giờ cao điểm' : 'Giờ thường';

      const existing = selectStmt.get(courtId, start, dt.name);
      if (existing) {
        updateStmt.run(price, slotType, existing.id_khung_gio);
      } else {
        insertStmt.run(courtId, start, end, price, dt.name, slotType);
      }
    }
  }
}

function seedIfEmpty(db) {
  const existingUsers = db.prepare('SELECT COUNT(*) AS c FROM User').get();
  if (existingUsers.c > 0) return;

  const now = new Date();
  const today = formatDateYMD(now);
  const nowStr = formatDateTime(now);
  const daysAgo = (n) => {
    const d = new Date(now);
    d.setDate(d.getDate() - n);
    return formatDateYMD(d);
  };
  const daysLater = (n) => {
    const d = new Date(now);
    d.setDate(d.getDate() + n);
    return formatDateYMD(d);
  };

  db.exec('BEGIN TRANSACTION');
  try {
    // 1. LoaiSan
    const loaiSanData = [
      ['Sân 5 người', 'Bóng đá', 'Sân cỏ nhân tạo chuẩn FIFA mini 5v5, lưới chắn bóng an toàn và hệ thống đèn LED chống chói.'],
      ['Sân 7 người', 'Bóng đá', 'Sân cỏ nhân tạo kích thước 7v7 rộng rãi, thoát nước nhanh, phù hợp thi đấu phong trào.'],
      ['Sân cầu lông', 'Cầu lông', 'Sân thảm PVC chuẩn thi đấu trong nhà, mái cao thoáng mát, ánh sáng không chói mắt.'],
      ['Sân Pickleball', 'Pickleball', 'Sân mặt Acrylic ngoài trời có mái che, lưới chuẩn USAPA, độ nảy bóng ổn định.'],
      ['Phòng tập Gym', 'Gym', 'Khu vực tạ tự do, máy cardio hiện đại, phòng xông hơi và tủ khóa cá nhân.'],
    ];
    const insertLoai = db.prepare('INSERT INTO LoaiSan (ten_loai_san, mon_the_thao, mo_ta) VALUES (?, ?, ?)');
    const loaiIds = {};
    for (const [ten, mon, moTa] of loaiSanData) {
      const r = insertLoai.run(ten, mon, moTa);
      loaiIds[ten] = Number(r.lastInsertRowid);
    }

    // 2. SanBai
    const sanData = [
      [loaiIds['Sân 5 người'], 'Sân 5 người A1', 10, 'Sẵn sàng', 'Khu A - 170 An Dương Vương, Quy Nhơn', 'Cỏ nhân tạo 50mm, Đèn LED 400W, Khán đài nhỏ, Wifi, Tủ lạnh nước uống', 'Giày đinh TF/IC. Không hút thuốc trên mặt cỏ. Hủy trước 2 giờ để hoàn cọc.', 250000, 350000, 1.15, 1.3],
      [loaiIds['Sân 5 người'], 'Sân 5 người A2', 10, 'Sẵn sàng', 'Khu A - 170 An Dương Vương, Quy Nhơn', 'Cỏ nhân tạo mới thay 2026, Đèn LED, Bãi xe miễn phí, Phòng tắm nóng lạnh', 'Giày đinh TF/IC. Đến nhận sân trước 10 phút.', 250000, 350000, 1.15, 1.3],
      [loaiIds['Sân 7 người'], 'Sân 7 người B1', 14, 'Sẵn sàng', 'Khu B - Tổ hợp Sport Cloud', 'Kích thước chuẩn 7v7, Bảng tỷ số điện tử, Ghế chờ đội bóng, Nước lọc miễn phí', 'Vui lòng giữ vệ sinh chung và không mang chai thủy tinh vào sân.', 450000, 600000, 1.15, 1.3],
      [loaiIds['Sân cầu lông'], 'Sân cầu lông C1', 4, 'Sẵn sàng', 'Nhà thi đấu C - Tầng 1', 'Thảm Yonex xanh chuẩn, Trần cao 10m, Quạt thông gió công suất lớn', 'Bắt buộc mang giày đế non-marking khi vào thảm cầu lông.', 80000, 120000, 1.15, 1.25],
      [loaiIds['Sân cầu lông'], 'Sân cầu lông C2', 4, 'Sẵn sàng', 'Nhà thi đấu C - Tầng 1', 'Thảm PVC chống trượt, Ghế nghỉ, Tủ đựng vợt cá nhân', 'Bắt buộc mang giày cầu lông đế mềm.', 80000, 120000, 1.15, 1.25],
      [loaiIds['Sân Pickleball'], 'Sân Pickleball D1', 4, 'Sẵn sàng', 'Khu D - Sân có mái che', 'Mặt sơn Acrylic 7 lớp, Có cho thuê vợt Carbon & bóng thi đấu', 'Giày thể thao đế sạch, hạn chế tiếng ồn sau 22h.', 100000, 150000, 1.15, 1.25],
      [loaiIds['Phòng tập Gym'], 'Phòng Gym Sport Cloud Pro', 35, 'Sẵn sàng', 'Tòa nhà Chính - Tầng 2', 'Máy chạy bộ Technogym, Khu tạ rời, Phòng xông hơi, Tủ locker thông minh, Khăn tập', 'Mang khăn tập cá nhân và trả tạ về giá sau khi sử dụng.', 60000, 80000, 1.1, 1.2],
    ];
    const insertSan = db.prepare(`
      INSERT INTO SanBai (id_loai_san, ten_san, suc_chua, trang_thai, vi_tri, tien_ich, quy_dinh, gia_thuong, gia_cao_diem, he_so_cuoi_tuan, he_so_ngay_le)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const sanIds = {};
    for (const row of sanData) {
      const r = insertSan.run(...row);
      const id = Number(r.lastInsertRowid);
      sanIds[row[1]] = id;
      syncCourtTimeSlots(db, id, row[7], row[8], row[9], row[10]);
    }

    // 3. Users & TaiKhoan (Group 5 members + sample customers)
    const defaultHash = hashPassword('123456');
    const insertUser = db.prepare(`
      INSERT INTO User (ho_ten, role, sdt, email, avatar, chuc_vu, ca_lam_viec, dang_truc_ca, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertTK = db.prepare(`
      INSERT INTO TaiKhoan (tai_khoan, mat_khau, id_user) VALUES (?, ?, ?)
    `);

    const users = [
      { ho_ten: 'Nguyễn Văn Huy', role: 'Quản lý', sdt: '0905100001', email: 'huy.manager@sportcloud.vn', chuc_vu: 'Quản lý tổ hợp', ca_lam_viec: 'Hành chính (08:00 - 17:00)', dang_truc_ca: 1, tai_khoan: 'quanly' },
      { ho_ten: 'Mai Huy Vương', role: 'Nhân viên', sdt: '0905100002', email: 'vuong.staff@sportcloud.vn', chuc_vu: 'Lễ tân ca sáng', ca_lam_viec: 'Ca sáng (06:00 - 14:00)', dang_truc_ca: 1, tai_khoan: 'letan1' },
      { ho_ten: 'Nguyễn Đức Vinh', role: 'Nhân viên', sdt: '0905100003', email: 'vinh.staff@sportcloud.vn', chuc_vu: 'Lễ tân ca chiều', ca_lam_viec: 'Ca chiều (14:00 - 22:00)', dang_truc_ca: 0, tai_khoan: 'letan2' },
      { ho_ten: 'Bounmy Silavong', role: 'Khách hàng', sdt: '0912345678', email: 'bounmy@sportcloud.vn', chuc_vu: '', ca_lam_viec: '', dang_truc_ca: 0, tai_khoan: 'khachhang' },
      { ho_ten: 'Trần Minh Anh', role: 'Khách hàng', sdt: '0987654321', email: 'minhanh@gmail.com', chuc_vu: '', ca_lam_viec: '', dang_truc_ca: 0, tai_khoan: 'minhanh' },
      { ho_ten: 'Lê Hoàng Nam', role: 'Khách hàng', sdt: '0935112233', email: 'hoangnam@gmail.com', chuc_vu: '', ca_lam_viec: '', dang_truc_ca: 0, tai_khoan: 'hoangnam' },
    ];
    const userIds = {};
    for (const u of users) {
      const r = insertUser.run(u.ho_ten, u.role, u.sdt, u.email, '', u.chuc_vu, u.ca_lam_viec, u.dang_truc_ca, nowStr);
      const id = Number(r.lastInsertRowid);
      userIds[u.tai_khoan] = id;
      insertTK.run(u.tai_khoan, defaultHash, id);
    }

    // 4. DichVu (Drinks & Rentals)
    const dichVuData = [
      ['Nước suối Aquafina 500ml', 'Nước uống', 'Chai', 10000, 120],
      ['Nước bù khoáng Revive', 'Nước uống', 'Chai', 15000, 85],
      ['Nước tăng lực Sting / Redbull', 'Nước uống', 'Lon', 18000, 60],
      ['Trà đá bình 5L (cả đội)', 'Nước uống', 'Bình', 25000, 30],
      ['Thuê bóng đá số 5 chuẩn', 'Cho thuê', 'Quả/Trận', 30000, 18],
      ['Thuê vợt cầu lông Yonex', 'Cho thuê', 'Cây/Giờ', 40000, 16],
      ['Thuê vợt Pickleball Carbon', 'Cho thuê', 'Cây/Giờ', 50000, 14],
      ['Ống cầu lông Thành Công (12 quả)', 'Đồ ăn', 'Ống', 195000, 24],
      ['Thuê bộ áo Bib chia đội (7 áo)', 'Cho thuê', 'Bộ', 35000, 12],
      ['Khăn lạnh thể thao', 'Đồ ăn', 'Cái', 5000, 150],
    ];
    const insertDV = db.prepare(
      'INSERT INTO DichVu (ten_dich_vu, loai_dich_vu, don_vi_tinh, don_gia, so_luong_ton) VALUES (?, ?, ?, ?, ?)'
    );
    const dvIds = {};
    for (const row of dichVuData) {
      const r = insertDV.run(...row);
      dvIds[row[0]] = Number(r.lastInsertRowid);
    }

    // 5. GoiTap (Gym / Membership packages)
    const goiTapData = [
      ['Gói Gym Linh Hoạt 1 Tháng', 1, 450000, 'Phù hợp người mới bắt đầu tập luyện và trải nghiệm hệ thống phòng Gym Sport Cloud.', 'Tập không giới hạn khung giờ, Tủ locker miễn phí, Đo chỉ số InBody 1 lần'],
      ['Gói Hội Viên Tiêu Chuẩn 3 Tháng', 3, 1200000, 'Tiết kiệm 11% cùng ưu đãi đặt sân thể thao trong hệ thống.', 'Tập Gym không giới hạn, Giảm 10% phí thuê sân cầu lông/pickleball, Xông hơi miễn phí'],
      ['Gói Hội Viên VIP 1 Năm', 12, 4200000, 'Gói toàn diện dành cho hội viên gắn bó lâu dài với đặc quyền ưu tiên.', 'Tập Gym + Xông hơi + Khăn tập miễn phí, Giảm 15% đặt sân, 2 buổi PT định hướng miễn phí, Bảo lưu tối đa 30 ngày'],
    ];
    const insertGoi = db.prepare(
      'INSERT INTO GoiTap (ten_goi, thoi_han_thang, gia_goi, mo_ta, quyen_loi) VALUES (?, ?, ?, ?, ?)'
    );
    const goiIds = {};
    for (const row of goiTapData) {
      const r = insertGoi.run(...row);
      goiIds[row[0]] = Number(r.lastInsertRowid);
    }

    // 6. Seed HoiVien (Members)
    const insertHV = db.prepare(`
      INSERT INTO HoiVien (id_user, ma_the, id_goi, ten_goi, ngay_bat_dau, ngay_het_han, trang_thai, so_buoi_tap)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const hv1 = Number(insertHV.run(
      userIds.khachhang, 'SC-GYM-1001', goiIds['Gói Hội Viên Tiêu Chuẩn 3 Tháng'], 'Gói Hội Viên Tiêu Chuẩn 3 Tháng',
      daysAgo(25), daysLater(65), 'Đang hoạt động', 14
    ).lastInsertRowid);
    const hv2 = Number(insertHV.run(
      userIds.minhanh, 'SC-GYM-1002', goiIds['Gói Hội Viên VIP 1 Năm'], 'Gói Hội Viên VIP 1 Năm',
      daysAgo(60), daysLater(305), 'Đang hoạt động', 32
    ).lastInsertRowid);
    const hv3 = Number(insertHV.run(
      userIds.hoangnam, 'SC-GYM-1003', goiIds['Gói Gym Linh Hoạt 1 Tháng'], 'Gói Gym Linh Hoạt 1 Tháng',
      daysAgo(40), daysAgo(10), 'Hết hạn', 9
    ).lastInsertRowid);

    // Seed Gym Check-in history
    const insertGymLog = db.prepare(
      'INSERT INTO LichSuTapGym (id_hoi_vien, id_nhan_vien, thoi_gian_vao, ghi_chu) VALUES (?, ?, ?, ?)'
    );
    insertGymLog.run(hv1, userIds.letan1, `${daysAgo(3)} 07:15:00`, 'Check-in buổi sáng');
    insertGymLog.run(hv1, userIds.letan2, `${daysAgo(1)} 17:40:00`, 'Check-in khung giờ chiều');
    insertGymLog.run(hv2, userIds.letan1, `${daysAgo(2)} 06:30:00`, 'Check-in gói VIP');

    // 7. Seed sample LichDat, HoaDon, ChiTietHoaDonDichVu, DoanhThu for rich live demo
    const findSlot = db.prepare('SELECT id_khung_gio, don_gia FROM KhungGio_Gia WHERE id_san = ? AND gio_bat_dau = ? AND loai_ngay = ?');
    const insertBooking = db.prepare(`
      INSERT INTO LichDat (ma_dat_san, id_user, id_san, id_khung_gio, ngay_dat, tong_tien, tien_coc, phuong_thuc_tt, trang_thai, ma_qr, checkin_time, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertInvoice = db.prepare(`
      INSERT INTO HoaDon (ma_hoa_don, id_lich_dat, id_hoi_vien, id_nhan_vien, loai_hoa_don, ten_khach, thoi_gian_tao, tong_tien, phuong_thuc_tt, trang_thai, ghi_chu)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertRev = db.prepare(`
      INSERT INTO DoanhThu (id_hoa_don, nguon_thu, id_san, tong_tien, ngay_tinh, ghi_chu)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const insertInvItem = db.prepare(`
      INSERT INTO ChiTietHoaDonDichVu (id_hoa_don, id_dich_vu, so_luong, don_gia)
      VALUES (?, ?, ?, ?)
    `);

    const seedBookings = [
      // Today's bookings for Staff Matrix & Check-in demo
      { code: 'SC-BK-2001', user: userIds.khachhang, name: 'Bounmy Silavong', san: sanIds['Sân 5 người A1'], hour: '08:00', date: today, status: 'Đã check-in', pay: 'VNPAY', checkin: `${today} 07:55:00`, paid: true },
      { code: 'SC-BK-2002', user: userIds.minhanh, name: 'Trần Minh Anh', san: sanIds['Sân 5 người A1'], hour: '18:00', date: today, status: 'Đã xác nhận', pay: 'MoMo', checkin: null, paid: true },
      { code: 'SC-BK-2003', user: userIds.hoangnam, name: 'Lê Hoàng Nam', san: sanIds['Sân 7 người B1'], hour: '19:00', date: today, status: 'Chờ duyệt', pay: 'Tiền mặt', checkin: null, paid: false },
      { code: 'SC-BK-2004', user: userIds.khachhang, name: 'Bounmy Silavong', san: sanIds['Sân cầu lông C1'], hour: '17:00', date: today, status: 'Đã xác nhận', pay: 'QR Banking', checkin: null, paid: true },
      { code: 'SC-BK-2005', user: userIds.minhanh, name: 'Trần Minh Anh', san: sanIds['Sân Pickleball D1'], hour: '16:00', date: today, status: 'Đã xác nhận', pay: 'VNPAY', checkin: null, paid: true },
      // Past 10 days completed bookings for Revenue Analytics
      { code: 'SC-BK-1990', user: userIds.khachhang, name: 'Bounmy Silavong', san: sanIds['Sân 5 người A1'], hour: '18:00', date: daysAgo(1), status: 'Hoàn thành', pay: 'VNPAY', checkin: `${daysAgo(1)} 17:55:00`, paid: true },
      { code: 'SC-BK-1991', user: userIds.minhanh, name: 'Trần Minh Anh', san: sanIds['Sân 7 người B1'], hour: '19:00', date: daysAgo(1), status: 'Hoàn thành', pay: 'QR Banking', checkin: `${daysAgo(1)} 18:52:00`, paid: true },
      { code: 'SC-BK-1992', user: userIds.hoangnam, name: 'Lê Hoàng Nam', san: sanIds['Sân cầu lông C1'], hour: '17:00', date: daysAgo(2), status: 'Hoàn thành', pay: 'MoMo', checkin: `${daysAgo(2)} 16:58:00`, paid: true },
      { code: 'SC-BK-1993', user: userIds.khachhang, name: 'Bounmy Silavong', san: sanIds['Sân Pickleball D1'], hour: '18:00', date: daysAgo(2), status: 'Hoàn thành', pay: 'VNPAY', checkin: `${daysAgo(2)} 17:54:00`, paid: true },
      { code: 'SC-BK-1994', user: userIds.minhanh, name: 'Trần Minh Anh', san: sanIds['Sân 5 người A2'], hour: '19:00', date: daysAgo(3), status: 'Hoàn thành', pay: 'QR Banking', checkin: `${daysAgo(3)} 18:50:00`, paid: true },
      { code: 'SC-BK-1995', user: userIds.hoangnam, name: 'Lê Hoàng Nam', san: sanIds['Sân 7 người B1'], hour: '17:00', date: daysAgo(4), status: 'Hoàn thành', pay: 'Tiền mặt', checkin: `${daysAgo(4)} 16:55:00`, paid: true },
      { code: 'SC-BK-1996', user: userIds.khachhang, name: 'Bounmy Silavong', san: sanIds['Sân 5 người A1'], hour: '20:00', date: daysAgo(5), status: 'Hoàn thành', pay: 'MoMo', checkin: `${daysAgo(5)} 19:50:00`, paid: true },
      { code: 'SC-BK-1997', user: userIds.minhanh, name: 'Trần Minh Anh', san: sanIds['Sân cầu lông C2'], hour: '18:00', date: daysAgo(6), status: 'Hoàn thành', pay: 'VNPAY', checkin: `${daysAgo(6)} 17:56:00`, paid: true },
    ];

    let invSeq = 1001;
    let activeBookingId = null;
    for (const b of seedBookings) {
      const slot = findSlot.get(b.san, b.hour, 'Ngày thường');
      if (!slot) continue;
      const coc = Math.round(slot.don_gia * 0.3);
      const qr = `QR-${b.code}`;
      const bkRes = insertBooking.run(
        b.code, b.user, b.san, slot.id_khung_gio, b.date,
        slot.don_gia, b.paid ? slot.don_gia : coc, b.pay, b.status, qr, b.checkin, `${b.date} 08:00:00`
      );
      const bkId = Number(bkRes.lastInsertRowid);
      if (b.code === 'SC-BK-2001') activeBookingId = bkId;

      if (b.paid) {
        const hdRes = insertInvoice.run(
          `HD-${invSeq++}`, bkId, null, userIds.letan1, 'Thuê sân', b.name,
          `${b.date} 09:00:00`, slot.don_gia, b.pay, 'Đã thanh toán', `Thanh toán đặt sân ${b.code}`
        );
        insertRev.run(Number(hdRes.lastInsertRowid), 'Thuê sân', b.san, slot.don_gia, b.date, `Đặt sân ${b.code}`);
      }
    }

    // Mark Sân 5 người A1 as currently in use since SC-BK-2001 is checked-in
    db.prepare("UPDATE SanBai SET trang_thai = 'Đang sử dụng' WHERE id_san = ?").run(sanIds['Sân 5 người A1']);

    // Seed Gym Membership revenue invoices
    const hdGym1 = Number(insertInvoice.run(
      `HD-${invSeq++}`, null, hv1, userIds.letan1, 'Gói Gym', 'Bounmy Silavong',
      `${daysAgo(5)} 10:15:00`, 1200000, 'VNPAY', 'Đã thanh toán', 'Đăng ký Gói Hội Viên Tiêu Chuẩn 3 Tháng'
    ).lastInsertRowid);
    insertRev.run(hdGym1, 'Gói Gym', sanIds['Phòng Gym Sport Cloud Pro'], 1200000, daysAgo(5), 'Gói Hội Viên Tiêu Chuẩn 3 Tháng');

    const hdGym2 = Number(insertInvoice.run(
      `HD-${invSeq++}`, null, hv2, userIds.quanly, 'Gói Gym', 'Trần Minh Anh',
      `${daysAgo(2)} 14:20:00`, 4200000, 'QR Banking', 'Đã thanh toán', 'Gia hạn Gói Hội Viên VIP 1 Năm'
    ).lastInsertRowid);
    insertRev.run(hdGym2, 'Gói Gym', sanIds['Phòng Gym Sport Cloud Pro'], 4200000, daysAgo(2), 'Gói Hội Viên VIP 1 Năm');

    // Seed Extra Service POS invoice
    const hdSvc1 = Number(insertInvoice.run(
      `HD-${invSeq++}`, activeBookingId, null, userIds.letan1, 'Dịch vụ', 'Bounmy Silavong',
      `${today} 08:20:00`, 105000, 'Tiền mặt', 'Đã thanh toán', 'Dịch vụ tại Sân 5 người A1'
    ).lastInsertRowid);
    insertInvItem.run(hdSvc1, dvIds['Nước bù khoáng Revive'], 4, 15000);
    insertInvItem.run(hdSvc1, dvIds['Thuê bóng đá số 5 chuẩn'], 1, 30000);
    insertInvItem.run(hdSvc1, dvIds['Khăn lạnh thể thao'], 3, 5000);
    insertRev.run(hdSvc1, 'Dịch vụ', sanIds['Sân 5 người A1'], 105000, today, 'Hóa đơn dịch vụ phát sinh Sân A1');

    const hdSvc2 = Number(insertInvoice.run(
      `HD-${invSeq++}`, null, null, userIds.letan2, 'Dịch vụ', 'Khách lẻ',
      `${daysAgo(1)} 19:30:00`, 275000, 'MoMo', 'Đã thanh toán', 'Khách mua cầu lông và nước uống'
    ).lastInsertRowid);
    insertInvItem.run(hdSvc2, dvIds['Ống cầu lông Thành Công (12 quả)'], 1, 195000);
    insertInvItem.run(hdSvc2, dvIds['Thuê vợt cầu lông Yonex'], 2, 40000);
    insertRev.run(hdSvc2, 'Dịch vụ', null, 275000, daysAgo(1), 'Bán ống cầu và thuê vợt');

    // Seed notification
    db.prepare('INSERT INTO ThongBao (id_user, tieu_de, noi_dung, thoi_gian) VALUES (?, ?, ?, ?)').run(
      userIds.khachhang,
      'Đặt sân thành công SC-BK-2004',
      `Lịch đặt Sân cầu lông C1 ngày ${today} khung 17:00 - 18:00 đã được xác nhận. Xuất trình mã QR khi check-in.`,
      nowStr
    );

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function seedEnhancementsIfNeeded(db) {
  const now = new Date();
  const nowStr = formatDateTime(now);
  const daysLater = (n) => {
    const d = new Date(now);
    d.setDate(d.getDate() + n);
    return formatDateYMD(d);
  };
  const daysAgo = (n) => {
    const d = new Date(now);
    d.setDate(d.getDate() - n);
    return formatDateYMD(d);
  };

  // Backfill venue photography paths per sport type
  const imgMap = {
    'Bóng đá': '/images/court-football.jpg',
    'Cầu lông': '/images/court-badminton.jpg',
    'Pickleball': '/images/court-pickleball.jpg',
    'Gym': '/images/court-gym.jpg',
  };
  const courts = db.prepare(`
    SELECT s.id_san, s.hinh_anh, ls.mon_the_thao
    FROM SanBai s JOIN LoaiSan ls ON ls.id_loai_san = s.id_loai_san
  `).all();
  const updImg = db.prepare('UPDATE SanBai SET hinh_anh = ? WHERE id_san = ?');
  for (const c of courts) {
    if (!c.hinh_anh || c.hinh_anh.endsWith('.png')) {
      updImg.run(imgMap[c.mon_the_thao] || '/images/court-football.jpg', c.id_san);
    }
  }

  // Seed DanhGia (Reviews) if empty
  const reviewCount = db.prepare('SELECT COUNT(*) AS c FROM DanhGia').get().c;
  if (reviewCount === 0) {
    const uBounmy = db.prepare("SELECT id_user FROM User WHERE email = 'bounmy@sportcloud.vn'").get()?.id_user || 4;
    const uMinhAnh = db.prepare("SELECT id_user FROM User WHERE email = 'minhanh@gmail.com'").get()?.id_user || 5;
    const uNam = db.prepare("SELECT id_user FROM User WHERE email = 'hoangnam@gmail.com'").get()?.id_user || 6;

    const reviews = [
      [1, uBounmy, 5, 'Mặt cỏ êm, đèn LED buổi tối cực sáng không bị chói mắt. Đặt sân giữ ca 5 phút rất tiện lợi!', `${daysAgo(2)} 20:15:00`],
      [1, uMinhAnh, 5, 'Lễ tân check-in mã QR nhanh trong 5 giây, có sẵn nước Revive mát lạnh và bãi giữ xe rộng.', `${daysAgo(1)} 19:40:00`],
      [2, uNam, 5, 'Sân A2 mới thay cỏ 2026 đá rất bám giày, phòng tắm nóng lạnh sạch sẽ.', `${daysAgo(3)} 21:05:00`],
      [3, uMinhAnh, 5, 'Sân 7 người B1 rộng rãi chuẩn thi đấu phong trào, có bảng tỷ số điện tử quá xịn!', `${daysAgo(1)} 20:30:00`],
      [3, uBounmy, 4, 'Sân đẹp, thoát nước nhanh sau mưa. Cuối tuần nên đặt sớm để giữ giờ vàng.', `${daysAgo(4)} 18:10:00`],
      [4, uBounmy, 5, 'Thảm Yonex xanh chuẩn, trần cao không bị gió tạt cầu. Đèn chống chói đánh cực sướng.', `${daysAgo(2)} 18:45:00`],
      [5, uMinhAnh, 5, 'Nhà thi đấu mát mẻ, sạch sẽ, nhân viên nhiệt tình hỗ trợ thuê vợt.', `${daysAgo(5)} 19:20:00`],
      [6, uMinhAnh, 5, 'Sân Pickleball có mái che đánh sáng hay chiều đều thoải mái, vợt Carbon cho thuê chất lượng.', `${daysAgo(2)} 17:30:00`],
      [7, uBounmy, 5, 'Phòng Gym máy Technogym mới tinh, có phòng xông hơi và thẻ hội viên QR quét cực nhanh.', `${daysAgo(1)} 08:20:00`],
    ];
    const insRev = db.prepare('INSERT INTO DanhGia (id_san, id_user, so_sao, noi_dung, thoi_gian) VALUES (?, ?, ?, ?, ?)');
    for (const r of reviews) {
      if (courts.some((c) => c.id_san === r[0])) insRev.run(...r);
    }
  }

  // Seed MaGiamGia (Vouchers) if empty
  const voucherCount = db.prepare('SELECT COUNT(*) AS c FROM MaGiamGia').get().c;
  if (voucherCount === 0) {
    const vouchers = [
      ['SPORTCLOUD10', 'Giảm 10% cho mọi đơn đặt sân thể thao', 'percent', 10, 80000, 100000, 200, 14, daysLater(60)],
      ['KHAIXUAN50K', 'Giảm ngay 50.000đ cho đơn đặt sân từ 250.000đ', 'fixed', 50000, 250000, 50000, 100, 8, daysLater(45)],
      ['PICKLE20', 'Ưu đãi 20% trải nghiệm sân Pickleball & Cầu lông', 'percent', 20, 80000, 80000, 80, 5, daysLater(30)],
    ];
    const insV = db.prepare(`
      INSERT INTO MaGiamGia (ma_code, mo_ta, loai_giam, gia_tri, don_toi_thieu, giam_toi_da, so_luot_toi_da, da_dung, het_han)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const v of vouchers) insV.run(...v);
  }

  // Seed initial NhatKyHoatDong if empty
  const logCount = db.prepare('SELECT COUNT(*) AS c FROM NhatKyHoatDong').get().c;
  if (logCount === 0) {
    const insLog = db.prepare(`
      INSERT INTO NhatKyHoatDong (id_user, ten_nguoi_thuc_hien, vai_tro, hanh_dong, doi_tuong, chi_tiet, thoi_gian)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insLog.run(2, 'Mai Huy Vương', 'Nhân viên', 'Check-in sân', 'SC-BK-2001', 'Khách Bounmy Silavong nhận Sân 5 người A1 (08:00 - 09:00)', `${formatDateYMD(now)} 07:55:00`);
    insLog.run(2, 'Mai Huy Vương', 'Nhân viên', 'Hóa đơn dịch vụ', 'Sân 5 người A1', 'Tạo hóa đơn 105.000đ (4 Revive, 1 bóng đá, 3 khăn lạnh) và trừ kho', `${formatDateYMD(now)} 08:20:00`);
    insLog.run(1, 'Nguyễn Văn Huy', 'Quản lý', 'Gia hạn hội viên', 'SC-GYM-1002', 'Gia hạn Gói Hội Viên VIP 1 Năm cho Trần Minh Anh (+4.200.000đ)', `${daysAgo(2)} 14:20:00`);
    insLog.run(4, 'Bounmy Silavong', 'Khách hàng', 'Đặt sân & Thanh toán', 'SC-BK-2004', 'Thanh toán QR Banking thành công Sân cầu lông C1 (17:00 - 18:00)', nowStr);
  }

  // Seed initial weekly shift schedule (PhanCaTuan) if empty
  const shiftCount = db.prepare('SELECT COUNT(*) AS c FROM PhanCaTuan').get().c;
  if (shiftCount === 0) {
    const staffRows = db.prepare("SELECT id_user, role FROM User WHERE role IN ('Nhân viên', 'Quản lý') ORDER BY id_user ASC").all();
    const mgr = staffRows.find((s) => s.role === 'Quản lý');
    const st1 = staffRows.filter((s) => s.role === 'Nhân viên')[0];
    const st2 = staffRows.filter((s) => s.role === 'Nhân viên')[1] || st1;
    const dow = now.getDay();
    const mondayOffset = dow === 0 ? -6 : 1 - dow;
    const monday = new Date(now);
    monday.setDate(now.getDate() + mondayOffset);
    const insShift = db.prepare('INSERT OR IGNORE INTO PhanCaTuan (ngay, ca_lam, id_user) VALUES (?, ?, ?)');
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const ymd = formatDateYMD(d);
      if (st1) insShift.run(ymd, i % 2 === 0 ? 'morning' : 'afternoon', st1.id_user);
      if (st2) insShift.run(ymd, i % 2 === 0 ? 'afternoon' : 'morning', st2.id_user);
      if (mgr && (i === 5 || i === 6)) insShift.run(ymd, 'evening', mgr.id_user);
    }
  }

  // Seed 1 sample favorite for khachhang if empty
  const favCount = db.prepare('SELECT COUNT(*) AS c FROM SanYeuThich').get().c;
  if (favCount === 0) {
    const uBounmy = db.prepare("SELECT id_user FROM User WHERE email = 'bounmy@sportcloud.vn'").get();
    if (uBounmy && courts.length > 0) {
      db.prepare('INSERT OR IGNORE INTO SanYeuThich (id_user, id_san, created_at) VALUES (?, ?, ?)').run(
        uBounmy.id_user, courts[0].id_san, nowStr
      );
    }
  }
}

function logActivity(db, user, action, target, detail) {
  try {
    db.prepare(`
      INSERT INTO NhatKyHoatDong (id_user, ten_nguoi_thuc_hien, vai_tro, hanh_dong, doi_tuong, chi_tiet, thoi_gian)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      user ? user.id_user : null,
      user ? user.ho_ten : 'Hệ thống',
      user ? user.role : 'Hệ thống',
      action,
      target || '',
      detail || '',
      formatDateTime(new Date())
    );
  } catch {
    // Non-blocking audit log
  }
}

function purgeExpiredHolds(db) {
  const nowStr = formatDateTime(new Date());
  const res = db.prepare(`
    UPDATE LichDat
    SET trang_thai = 'Đã hủy', ly_do_huy = 'Hết thời hạn giữ ca 5 phút (chưa hoàn tất thanh toán)'
    WHERE trang_thai IN ('Tạm khóa', 'Chờ thanh toán')
      AND hold_expires_at IS NOT NULL
      AND hold_expires_at < ?
  `).run(nowStr);
  return res.changes || 0;
}

module.exports = {
  getDb,
  syncCourtTimeSlots,
  purgeExpiredHolds,
  roundToThousand,
  logActivity,
};
