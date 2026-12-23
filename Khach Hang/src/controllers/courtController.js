'use strict';

const { getDb, syncCourtTimeSlots, purgeExpiredHolds, logActivity } = require('../../database/db');
const { readJsonBody, sendJson, sendError, formatDateYMD, getDayType } = require('../utils/http');
const { requireAuth, getSessionUser } = require('../utils/auth');

// LoaiSan list
async function listSportTypes(req, res) {
  const db = getDb();
  const types = db.prepare('SELECT * FROM LoaiSan ORDER BY id_loai_san ASC').all();
  return sendJson(res, 200, { ok: true, sport_types: types });
}

// DieuKhienDatSan.timKiemSan / DieuKhienSanBai.layDanhSachSan
async function listCourts(req, res, urlObj) {
  const db = getDb();
  purgeExpiredHolds(db);
  const mon = (urlObj.searchParams.get('mon') || '').trim();
  const idLoai = urlObj.searchParams.get('id_loai_san');
  const trangThai = (urlObj.searchParams.get('trang_thai') || '').trim();
  const viTri = (urlObj.searchParams.get('vi_tri') || '').trim().toLowerCase();
  const q = (urlObj.searchParams.get('q') || '').trim().toLowerCase();
  const minPrice = Number(urlObj.searchParams.get('min_price') || 0);
  const maxPrice = Number(urlObj.searchParams.get('max_price') || 0);
  const minCap = Number(urlObj.searchParams.get('suc_chua') || 0);
  const onlyFav = urlObj.searchParams.get('only_favorites') === '1';
  const dateParam = (urlObj.searchParams.get('date') || formatDateYMD(new Date())).trim();
  const currentUser = getSessionUser(req);
  const favSet = new Set(
    currentUser
      ? db.prepare('SELECT id_san FROM SanYeuThich WHERE id_user = ?').all(currentUser.id_user).map((r) => r.id_san)
      : []
  );
  const dayType = getDayType(dateParam);
  const todayStr = formatDateYMD(new Date());
  const minHourStr = dateParam === todayStr ? `${String(new Date().getHours()).padStart(2, '0')}:00` : '00:00';
  const nextSlotStmt = db.prepare(`
    SELECT kg.id_khung_gio, kg.gio_bat_dau, kg.gio_ket_thuc, kg.don_gia
    FROM KhungGio_Gia kg
    WHERE kg.id_san = ? AND kg.loai_ngay = ? AND kg.gio_bat_dau >= ?
      AND NOT EXISTS (
        SELECT 1 FROM LichDat ld
        WHERE ld.id_san = kg.id_san AND ld.id_khung_gio = kg.id_khung_gio
          AND ld.ngay_dat = ? AND ld.trang_thai != 'Đã hủy'
      )
    ORDER BY kg.gio_bat_dau ASC LIMIT 1
  `);

  let sql = `
    SELECT s.*, ls.ten_loai_san, ls.mon_the_thao, ls.mo_ta AS mo_ta_loai,
           COALESCE((SELECT ROUND(AVG(dg.so_sao), 1) FROM DanhGia dg WHERE dg.id_san = s.id_san), 5.0) AS avg_rating,
           (SELECT COUNT(*) FROM DanhGia dg WHERE dg.id_san = s.id_san) AS review_count,
           (SELECT COUNT(*) FROM LichDat ld WHERE ld.id_san = s.id_san AND ld.ngay_dat = ? AND ld.trang_thai != 'Đã hủy') AS booked_on_date
    FROM SanBai s
    JOIN LoaiSan ls ON ls.id_loai_san = s.id_loai_san
    WHERE 1=1
  `;
  const params = [dateParam];

  if (mon && mon !== 'Tất cả') {
    sql += ' AND ls.mon_the_thao = ?';
    params.push(mon);
  }
  if (idLoai) {
    sql += ' AND s.id_loai_san = ?';
    params.push(Number(idLoai));
  }
  if (trangThai && trangThai !== 'Tất cả') {
    sql += ' AND s.trang_thai = ?';
    params.push(trangThai);
  }
  if (minPrice > 0) {
    sql += ' AND s.gia_thuong >= ?';
    params.push(minPrice);
  }
  if (maxPrice > 0) {
    sql += ' AND s.gia_thuong <= ?';
    params.push(maxPrice);
  }
  if (minCap > 0) {
    sql += ' AND s.suc_chua >= ?';
    params.push(minCap);
  }

  sql += ' ORDER BY s.id_san ASC';
  let courts = db.prepare(sql).all(...params).map((c) => {
    const isMaint = c.trang_thai === 'Đang bảo trì';
    return {
      ...c,
      is_favorite: favSet.has(c.id_san),
      free_slots_on_date: isMaint ? 0 : Math.max(0, 16 - (c.booked_on_date || 0)),
      nearest_free_slot: isMaint ? null : (nextSlotStmt.get(c.id_san, dayType, minHourStr, dateParam) || null),
    };
  });

  if (onlyFav) {
    courts = courts.filter((c) => c.is_favorite);
  }

  if (viTri) {
    courts = courts.filter((c) => (c.vi_tri || '').toLowerCase().includes(viTri));
  }
  if (q) {
    courts = courts.filter((c) =>
      `${c.ten_san} ${c.ten_loai_san} ${c.mon_the_thao} ${c.vi_tri} ${c.tien_ich}`.toLowerCase().includes(q)
    );
  }

  return sendJson(res, 200, { ok: true, courts, date: dateParam });
}

// DieuKhienSanBai.layChiTietSan
async function getCourtDetail(req, res, id) {
  const db = getDb();
  const court = db.prepare(`
    SELECT s.*, ls.ten_loai_san, ls.mon_the_thao, ls.mo_ta AS mo_ta_loai
    FROM SanBai s
    JOIN LoaiSan ls ON ls.id_loai_san = s.id_loai_san
    WHERE s.id_san = ?
  `).get(Number(id));

  if (!court) return sendError(res, 404, 'Không tìm thấy sân thể thao');

  const pricing = db.prepare(`
    SELECT * FROM KhungGio_Gia WHERE id_san = ? ORDER BY loai_ngay ASC, gio_bat_dau ASC
  `).all(Number(id));

  return sendJson(res, 200, { ok: true, court, pricing });
}

// DieuKhienDatSan.traCuuSoDoCaTrong
async function getCourtSlots(req, res, id, urlObj) {
  const db = getDb();
  purgeExpiredHolds(db);

  const courtId = Number(id);
  const date = urlObj.searchParams.get('date') || formatDateYMD(new Date());
  const court = db.prepare(`
    SELECT s.*, ls.ten_loai_san, ls.mon_the_thao
    FROM SanBai s JOIN LoaiSan ls ON ls.id_loai_san = s.id_loai_san
    WHERE s.id_san = ?
  `).get(courtId);
  if (!court) return sendError(res, 404, 'Không tìm thấy sân');

  const dayType = getDayType(date);
  const currentUser = getSessionUser(req);

  const slots = db.prepare(`
    SELECT * FROM KhungGio_Gia
    WHERE id_san = ? AND loai_ngay = ?
    ORDER BY gio_bat_dau ASC
  `).all(courtId, dayType);

  const bookings = db.prepare(`
    SELECT ld.*, u.ho_ten AS ten_khach_user, u.sdt AS sdt_user
    FROM LichDat ld
    JOIN User u ON u.id_user = ld.id_user
    WHERE ld.id_san = ? AND ld.ngay_dat = ? AND ld.trang_thai != 'Đã hủy'
  `).all(courtId, date);

  const bookingBySlot = new Map();
  for (const b of bookings) {
    bookingBySlot.set(b.id_khung_gio, b);
  }

  const isMaintenance = court.trang_thai === 'Đang bảo trì';
  const resultSlots = slots.map((slot) => {
    const b = bookingBySlot.get(slot.id_khung_gio);
    let status = 'Trống';
    let bookingInfo = null;
    let isOwnHold = false;

    if (isMaintenance) {
      status = 'Bảo trì';
    } else if (b) {
      status = b.trang_thai;
      isOwnHold = Boolean(currentUser && b.id_user === currentUser.id_user && (b.trang_thai === 'Tạm khóa' || b.trang_thai === 'Chờ thanh toán'));
      bookingInfo = {
        id_lich_dat: b.id_lich_dat,
        ma_dat_san: b.ma_dat_san,
        trang_thai: b.trang_thai,
        hold_expires_at: b.hold_expires_at,
        ten_khach: b.ten_khach_le || b.ten_khach_user,
        sdt: b.sdt_khach_le || b.sdt_user,
      };
    }

    return {
      ...slot,
      status,
      is_own_hold: isOwnHold,
      booking: bookingInfo,
    };
  });

  return sendJson(res, 200, {
    ok: true,
    court,
    date,
    day_type: dayType,
    slots: resultSlots,
  });
}

// DieuKhienSanBai.themSanBai (Manager only)
async function createCourt(req, res) {
  const user = requireAuth(req, res, ['Quản lý']);
  if (!user) return;

  const body = await readJsonBody(req);
  const ten_san = String(body.ten_san || '').trim();
  const id_loai_san = Number(body.id_loai_san || 0);
  const suc_chua = Number(body.suc_chua || 10);
  const gia_thuong = Number(body.gia_thuong || 0);
  const gia_cao_diem = Number(body.gia_cao_diem || 0);
  const he_so_cuoi_tuan = Number(body.he_so_cuoi_tuan || 1.15);
  const he_so_ngay_le = Number(body.he_so_ngay_le || 1.3);
  const vi_tri = String(body.vi_tri || 'Khu thể thao Sport Cloud').trim();
  const tien_ich = String(body.tien_ich || 'Đèn LED, Nước uống, Bãi giữ xe').trim();
  const quy_dinh = String(body.quy_dinh || 'Đến nhận sân trước 10 phút. Giữ vệ sinh chung.').trim();

  if (!ten_san) return sendError(res, 400, 'Tên sân không được để trống');
  if (!id_loai_san) return sendError(res, 400, 'Vui lòng chọn loại sân');
  if (gia_thuong <= 0 || gia_cao_diem <= 0) return sendError(res, 400, 'Đơn giá phải lớn hơn 0');
  if (suc_chua <= 0) return sendError(res, 400, 'Sức chứa phải lớn hơn 0');

  const db = getDb();
  const dup = db.prepare('SELECT id_san FROM SanBai WHERE lower(ten_san) = lower(?)').get(ten_san);
  if (dup) return sendError(res, 409, 'Tên sân này đã tồn tại trong hệ thống');

  const loaiRow = db.prepare('SELECT mon_the_thao FROM LoaiSan WHERE id_loai_san = ?').get(id_loai_san);
  const imgBySport = {
    'Bóng đá': '/images/court-football.jpg',
    'Cầu lông': '/images/court-badminton.jpg',
    'Pickleball': '/images/court-pickleball.jpg',
    'Gym': '/images/court-gym.jpg',
  };
  const hinh_anh = imgBySport[loaiRow?.mon_the_thao] || '/images/court-football.jpg';

  db.exec('BEGIN TRANSACTION');
  try {
    const r = db.prepare(`
      INSERT INTO SanBai (id_loai_san, ten_san, suc_chua, trang_thai, vi_tri, tien_ich, quy_dinh, gia_thuong, gia_cao_diem, he_so_cuoi_tuan, he_so_ngay_le, hinh_anh)
      VALUES (?, ?, ?, 'Sẵn sàng', ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id_loai_san, ten_san, suc_chua, vi_tri, tien_ich, quy_dinh, gia_thuong, gia_cao_diem, he_so_cuoi_tuan, he_so_ngay_le, hinh_anh);
    const idSan = Number(r.lastInsertRowid);
    syncCourtTimeSlots(db, idSan, gia_thuong, gia_cao_diem, he_so_cuoi_tuan, he_so_ngay_le);
    logActivity(db, user, 'Thêm sân mới', ten_san, `Giá thường ${gia_thuong}đ / Cao điểm ${gia_cao_diem}đ`);
    db.exec('COMMIT');

    const created = db.prepare(`
      SELECT s.*, ls.ten_loai_san, ls.mon_the_thao FROM SanBai s JOIN LoaiSan ls ON ls.id_loai_san = s.id_loai_san WHERE s.id_san = ?
    `).get(idSan);
    return sendJson(res, 201, { ok: true, message: 'Thêm sân mới thành công', court: created });
  } catch (err) {
    db.exec('ROLLBACK');
    return sendError(res, 500, 'Không thể thêm sân: ' + err.message);
  }
}

// DieuKhienSanBai.capNhatSanBai (Manager only)
async function updateCourt(req, res, id) {
  const user = requireAuth(req, res, ['Quản lý']);
  if (!user) return;

  const courtId = Number(id);
  const db = getDb();
  const existing = db.prepare('SELECT * FROM SanBai WHERE id_san = ?').get(courtId);
  if (!existing) return sendError(res, 404, 'Không tìm thấy sân');

  const body = await readJsonBody(req);
  const ten_san = body.ten_san !== undefined ? String(body.ten_san).trim() : existing.ten_san;
  const id_loai_san = body.id_loai_san !== undefined ? Number(body.id_loai_san) : existing.id_loai_san;
  const suc_chua = body.suc_chua !== undefined ? Number(body.suc_chua) : existing.suc_chua;
  const trang_thai = body.trang_thai !== undefined ? String(body.trang_thai).trim() : existing.trang_thai;
  const gia_thuong = body.gia_thuong !== undefined ? Number(body.gia_thuong) : existing.gia_thuong;
  const gia_cao_diem = body.gia_cao_diem !== undefined ? Number(body.gia_cao_diem) : existing.gia_cao_diem;
  const he_so_cuoi_tuan = body.he_so_cuoi_tuan !== undefined ? Number(body.he_so_cuoi_tuan) : existing.he_so_cuoi_tuan;
  const he_so_ngay_le = body.he_so_ngay_le !== undefined ? Number(body.he_so_ngay_le) : existing.he_so_ngay_le;
  const vi_tri = body.vi_tri !== undefined ? String(body.vi_tri).trim() : existing.vi_tri;
  const tien_ich = body.tien_ich !== undefined ? String(body.tien_ich).trim() : existing.tien_ich;
  const quy_dinh = body.quy_dinh !== undefined ? String(body.quy_dinh).trim() : existing.quy_dinh;

  if (!ten_san) return sendError(res, 400, 'Tên sân không được rỗng');
  if (gia_thuong <= 0 || gia_cao_diem <= 0) return sendError(res, 400, 'Đơn giá phải lớn hơn 0');

  const dup = db.prepare('SELECT id_san FROM SanBai WHERE lower(ten_san) = lower(?) AND id_san != ?').get(ten_san, courtId);
  if (dup) return sendError(res, 409, 'Tên sân đã bị trùng với sân khác');

  db.exec('BEGIN TRANSACTION');
  try {
    db.prepare(`
      UPDATE SanBai
      SET id_loai_san = ?, ten_san = ?, suc_chua = ?, trang_thai = ?, vi_tri = ?, tien_ich = ?, quy_dinh = ?,
          gia_thuong = ?, gia_cao_diem = ?, he_so_cuoi_tuan = ?, he_so_ngay_le = ?
      WHERE id_san = ?
    `).run(id_loai_san, ten_san, suc_chua, trang_thai, vi_tri, tien_ich, quy_dinh, gia_thuong, gia_cao_diem, he_so_cuoi_tuan, he_so_ngay_le, courtId);

    const priceChanged =
      gia_thuong !== existing.gia_thuong ||
      gia_cao_diem !== existing.gia_cao_diem ||
      he_so_cuoi_tuan !== existing.he_so_cuoi_tuan ||
      he_so_ngay_le !== existing.he_so_ngay_le;

    if (priceChanged) {
      syncCourtTimeSlots(db, courtId, gia_thuong, gia_cao_diem, he_so_cuoi_tuan, he_so_ngay_le);
    }
    db.exec('COMMIT');

    const updated = db.prepare(`
      SELECT s.*, ls.ten_loai_san, ls.mon_the_thao FROM SanBai s JOIN LoaiSan ls ON ls.id_loai_san = s.id_loai_san WHERE s.id_san = ?
    `).get(courtId);

    const msg =
      trang_thai === 'Đang bảo trì' && existing.trang_thai !== 'Đang bảo trì'
        ? 'Đã chuyển sân sang trạng thái Bảo trì và tự động khóa toàn bộ khung giờ trống'
        : 'Cập nhật sân và bảng giá thành công';

    return sendJson(res, 200, { ok: true, message: msg, court: updated });
  } catch (err) {
    db.exec('ROLLBACK');
    return sendError(res, 500, 'Lỗi cập nhật sân: ' + err.message);
  }
}

// Update custom pricing per individual time slot
async function updateCourtSlotPricing(req, res, id) {
  const user = requireAuth(req, res, ['Quản lý']);
  if (!user) return;

  const courtId = Number(id);
  const body = await readJsonBody(req);
  const updates = Array.isArray(body.slots) ? body.slots : [];
  if (updates.length === 0) return sendError(res, 400, 'Không có dữ liệu khung giờ cần cập nhật');

  const db = getDb();
  const stmt = db.prepare('UPDATE KhungGio_Gia SET don_gia = ?, loai_khung = ? WHERE id_khung_gio = ? AND id_san = ?');

  db.exec('BEGIN TRANSACTION');
  try {
    for (const s of updates) {
      const price = Number(s.don_gia);
      if (price <= 0) throw new Error('Đơn giá từng khung giờ phải lớn hơn 0');
      const slotType = s.loai_khung === 'Giờ cao điểm' ? 'Giờ cao điểm' : 'Giờ thường';
      stmt.run(price, slotType, Number(s.id_khung_gio), courtId);
    }
    db.exec('COMMIT');
    return sendJson(res, 200, { ok: true, message: 'Cập nhật bảng giá khung giờ chi tiết thành công' });
  } catch (err) {
    db.exec('ROLLBACK');
    return sendError(res, 400, err.message);
  }
}

// DieuKhienSanBai.xoaSanBai (checks kiemTraLichDatDangCho per sequence diagram)
async function deleteCourt(req, res, id) {
  const user = requireAuth(req, res, ['Quản lý']);
  if (!user) return;

  const courtId = Number(id);
  const db = getDb();
  purgeExpiredHolds(db);

  const court = db.prepare('SELECT * FROM SanBai WHERE id_san = ?').get(courtId);
  if (!court) return sendError(res, 404, 'Không tìm thấy sân');

  const activeBookings = db.prepare(`
    SELECT COUNT(*) AS c FROM LichDat
    WHERE id_san = ? AND trang_thai IN ('Tạm khóa', 'Chờ thanh toán', 'Chờ duyệt', 'Đã xác nhận', 'Đã check-in')
  `).get(courtId).c;

  if (activeBookings > 0) {
    return sendError(res, 409, `Sân đang có ${activeBookings} lịch đặt hoạt động hoặc chờ xử lý, không thể xóa`);
  }

  const pastBookings = db.prepare('SELECT COUNT(*) AS c FROM LichDat WHERE id_san = ?').get(courtId).c;
  if (pastBookings > 0) {
    // Keep historical referential integrity by marking maintenance if it has historical bookings, or delete if none
    db.prepare("UPDATE SanBai SET trang_thai = 'Đang bảo trì' WHERE id_san = ?").run(courtId);
    return sendJson(res, 200, {
      ok: true,
      soft_archived: true,
      message: 'Sân đã có dữ liệu lịch sử doanh thu nên được chuyển sang Ngừng khai thác / Bảo trì để bảo toàn báo cáo',
    });
  }

  db.prepare('DELETE FROM SanBai WHERE id_san = ?').run(courtId);
  return sendJson(res, 200, { ok: true, message: 'Xóa sân bãi thành công' });
}

module.exports = {
  listSportTypes,
  listCourts,
  getCourtDetail,
  getCourtSlots,
  createCourt,
  updateCourt,
  updateCourtSlotPricing,
  deleteCourt,
};
