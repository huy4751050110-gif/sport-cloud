'use strict';

const { getDb, purgeExpiredHolds, logActivity } = require('../../database/db');
const { readJsonBody, sendJson, sendError, formatDateYMD, formatDateTime, parsePaging, pagedMeta } = require('../utils/http');
const { requireAuth, getSessionUser } = require('../utils/auth');

// Live summary for Hero strip + Staff Shift HUD
async function liveSummary(req, res) {
  const db = getDb();
  purgeExpiredHolds(db);

  const today = formatDateYMD(new Date());
  const courts = db.prepare('SELECT id_san, trang_thai FROM SanBai').all();
  const totalCourts = courts.length;
  const activeCourts = courts.filter((c) => c.trang_thai !== 'Đang bảo trì');
  const readyCourts = courts.filter((c) => c.trang_thai === 'Sẵn sàng').length;
  const inUseCourts = courts.filter((c) => c.trang_thai === 'Đang sử dụng').length;

  const bookedToday = db.prepare(`
    SELECT COUNT(*) AS c FROM LichDat
    WHERE ngay_dat = ? AND trang_thai != 'Đã hủy'
  `).get(today).c;

  const totalSlotsToday = activeCourts.length * 16;
  const freeSlotsToday = Math.max(0, totalSlotsToday - bookedToday);

  const activeVouchers = db.prepare(`
    SELECT ma_code, mo_ta, loai_giam, gia_tri, don_toi_thieu, giam_toi_da, het_han
    FROM MaGiamGia
    WHERE trang_thai = 'Đang mở' AND het_han >= ? AND da_dung < so_luot_toi_da
    ORDER BY id_ma ASC
  `).all(today);

  const avgRatingRow = db.prepare('SELECT AVG(so_sao) AS avg_star, COUNT(*) AS cnt FROM DanhGia').get();
  const payload = {
    ok: true,
    today,
    public: {
      total_courts: totalCourts,
      ready_courts: readyCourts,
      in_use_courts: inUseCourts,
      free_slots_today: freeSlotsToday,
      total_slots_today: totalSlotsToday,
      avg_rating: avgRatingRow.cnt > 0 ? Math.round(avgRatingRow.avg_star * 10) / 10 : 5.0,
      total_reviews: avgRatingRow.cnt || 0,
      active_vouchers: activeVouchers,
    },
  };

  const user = getSessionUser(req);
  if (user && (user.role === 'Nhân viên' || user.role === 'Quản lý')) {
    const pendingApprovals = db.prepare("SELECT COUNT(*) AS c FROM LichDat WHERE trang_thai = 'Chờ duyệt'").get().c;
    const todayConfirmed = db.prepare("SELECT COUNT(*) AS c FROM LichDat WHERE ngay_dat = ? AND trang_thai = 'Đã xác nhận'").get(today).c;
    const todayCheckedIn = db.prepare("SELECT COUNT(*) AS c FROM LichDat WHERE ngay_dat = ? AND trang_thai = 'Đã check-in'").get(today).c;
    const todayRev = db.prepare('SELECT COALESCE(SUM(tong_tien), 0) AS s FROM DoanhThu WHERE ngay_tinh = ?').get(today).s;
    const lowStock = db.prepare("SELECT COUNT(*) AS c FROM DichVu WHERE so_luong_ton <= 15 AND trang_thai = 'Đang bán'").get().c;
    payload.staff_hud = {
      pending_approvals: pendingApprovals,
      today_confirmed: todayConfirmed,
      today_checked_in: todayCheckedIn,
      today_revenue: todayRev,
      low_stock_count: lowStock,
    };
  }

  return sendJson(res, 200, payload);
}

// Court Reviews (DanhGia)
async function listCourtReviews(req, res, courtId) {
  const db = getDb();
  const idSan = Number(courtId);
  const reviews = db.prepare(`
    SELECT dg.*, u.ho_ten, u.role
    FROM DanhGia dg
    JOIN User u ON u.id_user = dg.id_user
    WHERE dg.id_san = ?
    ORDER BY dg.id_danh_gia DESC LIMIT 40
  `).all(idSan);

  const avg = reviews.length > 0
    ? Math.round((reviews.reduce((s, r) => s + Number(r.so_sao), 0) / reviews.length) * 10) / 10
    : 5.0;

  return sendJson(res, 200, { ok: true, avg_rating: avg, count: reviews.length, reviews });
}

async function createCourtReview(req, res, courtId) {
  const user = requireAuth(req, res);
  if (!user) return;

  const idSan = Number(courtId);
  const body = await readJsonBody(req);
  const so_sao = Math.min(5, Math.max(1, Math.round(Number(body.so_sao || 5))));
  const noi_dung = String(body.noi_dung || '').trim();

  if (!noi_dung || noi_dung.length < 4) {
    return sendError(res, 400, 'Vui lòng nhập nhận xét ngắn (tối thiểu 4 ký tự)');
  }

  const db = getDb();
  const court = db.prepare('SELECT id_san, ten_san FROM SanBai WHERE id_san = ?').get(idSan);
  if (!court) return sendError(res, 404, 'Không tìm thấy sân');

  const nowStr = formatDateTime(new Date());
  const r = db.prepare(
    'INSERT INTO DanhGia (id_san, id_user, so_sao, noi_dung, thoi_gian) VALUES (?, ?, ?, ?, ?)'
  ).run(idSan, user.id_user, so_sao, noi_dung, nowStr);

  logActivity(db, user, 'Đánh giá sân', court.ten_san, `${so_sao} sao — "${noi_dung.slice(0, 60)}"`);

  const created = db.prepare(`
    SELECT dg.*, u.ho_ten, u.role FROM DanhGia dg JOIN User u ON u.id_user = dg.id_user WHERE dg.id_danh_gia = ?
  `).get(Number(r.lastInsertRowid));

  return sendJson(res, 201, { ok: true, message: 'Cảm ơn bạn đã gửi đánh giá!', review: created });
}

// Promo Vouchers (MaGiamGia) + Auto Gym Member Discount calculation
function computeDiscount(db, user, subtotal, voucherCode) {
  const today = formatDateYMD(new Date());
  let memberDiscount = 0;
  let memberPerkLabel = '';

  if (user) {
    const hv = db.prepare(`
      SELECT hv.*, g.thoi_han_thang
      FROM HoiVien hv LEFT JOIN GoiTap g ON g.id_goi = hv.id_goi
      WHERE hv.id_user = ? AND hv.trang_thai = 'Đang hoạt động' AND hv.ngay_het_han >= ?
    `).get(user.id_user, today);

    if (hv) {
      const pct = (hv.thoi_han_thang || 1) >= 12 ? 15 : (hv.thoi_han_thang || 1) >= 3 ? 10 : 0;
      if (pct > 0) {
        memberDiscount = Math.round((subtotal * pct) / 100);
        memberPerkLabel = `Ưu đãi Hội viên Gym (-${pct}%)`;
      }
    }
  }

  let voucherDiscount = 0;
  let voucherRow = null;
  let voucherError = null;

  const code = String(voucherCode || '').trim().toUpperCase();
  if (code) {
    const v = db.prepare('SELECT * FROM MaGiamGia WHERE upper(ma_code) = ?').get(code);
    if (!v || v.trang_thai !== 'Đang mở') {
      voucherError = 'Mã giảm giá không tồn tại hoặc đã tạm dừng';
    } else if (v.het_han < today) {
      voucherError = 'Mã giảm giá đã hết hạn sử dụng';
    } else if (v.da_dung >= v.so_luot_toi_da) {
      voucherError = 'Mã giảm giá đã hết lượt sử dụng';
    } else if (subtotal < v.don_toi_thieu) {
      voucherError = `Đơn tối thiểu ${Number(v.don_toi_thieu).toLocaleString('vi-VN')}đ mới áp dụng được mã ${code}`;
    } else {
      voucherRow = v;
      if (v.loai_giam === 'percent') {
        voucherDiscount = Math.min(v.giam_toi_da || 9999999, Math.round((subtotal * v.gia_tri) / 100));
      } else {
        voucherDiscount = Math.min(subtotal, Number(v.gia_tri));
      }
    }
  }

  // Apply the best available discount cleanly (or voucher + member capped at 35%)
  const rawTotal = memberDiscount + voucherDiscount;
  const maxAllowed = Math.round(subtotal * 0.35);
  const totalDiscount = Math.min(subtotal, Math.min(rawTotal, maxAllowed));

  return {
    subtotal,
    member_discount: memberDiscount,
    member_perk_label: memberPerkLabel,
    voucher_discount: voucherDiscount,
    voucher: voucherRow,
    voucher_error: voucherError,
    total_discount: totalDiscount,
    final_total: Math.max(0, subtotal - totalDiscount),
  };
}

async function listVouchers(req, res) {
  const db = getDb();
  const user = getSessionUser(req);
  const today = formatDateYMD(new Date());

  if (user && user.role === 'Quản lý') {
    const vouchers = db.prepare('SELECT * FROM MaGiamGia ORDER BY id_ma DESC').all();
    return sendJson(res, 200, { ok: true, vouchers });
  }
  const vouchers = db.prepare(`
    SELECT * FROM MaGiamGia WHERE trang_thai = 'Đang mở' AND het_han >= ? AND da_dung < so_luot_toi_da ORDER BY id_ma ASC
  `).all(today);
  return sendJson(res, 200, { ok: true, vouchers });
}

async function validateVoucher(req, res) {
  const user = getSessionUser(req);
  const body = await readJsonBody(req);
  const subtotal = Number(body.subtotal || 0);
  const ma_code = String(body.ma_code || '').trim();

  const db = getDb();
  const calc = computeDiscount(db, user, subtotal, ma_code);
  if (ma_code && calc.voucher_error) {
    return sendError(res, 400, calc.voucher_error);
  }
  return sendJson(res, 200, { ok: true, discount: calc });
}

async function createVoucher(req, res) {
  const manager = requireAuth(req, res, ['Quản lý']);
  if (!manager) return;

  const body = await readJsonBody(req);
  const ma_code = String(body.ma_code || '').trim().toUpperCase().replace(/\s+/g, '');
  const mo_ta = String(body.mo_ta || '').trim();
  const loai_giam = body.loai_giam === 'fixed' ? 'fixed' : 'percent';
  const gia_tri = Number(body.gia_tri || 0);
  const don_toi_thieu = Number(body.don_toi_thieu || 0);
  const giam_toi_da = Number(body.giam_toi_da || (loai_giam === 'fixed' ? gia_tri : 150000));
  const so_luot_toi_da = Number(body.so_luot_toi_da || 100);
  const het_han = String(body.het_han || '').trim();

  if (!ma_code || ma_code.length < 3) return sendError(res, 400, 'Mã giảm giá tối thiểu 3 ký tự');
  if (gia_tri <= 0) return sendError(res, 400, 'Giá trị giảm phải lớn hơn 0');
  if (loai_giam === 'percent' && gia_tri > 50) return sendError(res, 400, 'Phần trăm giảm tối đa 50%');
  if (!het_han) return sendError(res, 400, 'Vui lòng chọn ngày hết hạn');

  const db = getDb();
  const dup = db.prepare('SELECT id_ma FROM MaGiamGia WHERE upper(ma_code) = ?').get(ma_code);
  if (dup) return sendError(res, 409, 'Mã giảm giá này đã tồn tại');

  const r = db.prepare(`
    INSERT INTO MaGiamGia (ma_code, mo_ta, loai_giam, gia_tri, don_toi_thieu, giam_toi_da, so_luot_toi_da, het_han, trang_thai)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Đang mở')
  `).run(ma_code, mo_ta || `Ưu đãi mã ${ma_code}`, loai_giam, gia_tri, don_toi_thieu, giam_toi_da, so_luot_toi_da, het_han);

  logActivity(db, manager, 'Tạo mã giảm giá', ma_code, mo_ta || `${gia_tri}${loai_giam === 'percent' ? '%' : 'đ'}`);
  const created = db.prepare('SELECT * FROM MaGiamGia WHERE id_ma = ?').get(Number(r.lastInsertRowid));
  return sendJson(res, 201, { ok: true, message: `Đã tạo mã ưu đãi ${ma_code}`, voucher: created });
}

async function updateVoucher(req, res, id) {
  const manager = requireAuth(req, res, ['Quản lý']);
  if (!manager) return;

  const db = getDb();
  const existing = db.prepare('SELECT * FROM MaGiamGia WHERE id_ma = ?').get(Number(id));
  if (!existing) return sendError(res, 404, 'Không tìm thấy mã giảm giá');

  const body = await readJsonBody(req);
  const trang_thai = body.trang_thai !== undefined ? String(body.trang_thai) : existing.trang_thai;
  const het_han = body.het_han !== undefined ? String(body.het_han) : existing.het_han;
  const so_luot_toi_da = body.so_luot_toi_da !== undefined ? Number(body.so_luot_toi_da) : existing.so_luot_toi_da;

  db.prepare('UPDATE MaGiamGia SET trang_thai = ?, het_han = ?, so_luot_toi_da = ? WHERE id_ma = ?').run(
    trang_thai, het_han, so_luot_toi_da, existing.id_ma
  );
  logActivity(db, manager, 'Cập nhật voucher', existing.ma_code, `Trạng thái: ${trang_thai}`);
  return sendJson(res, 200, { ok: true, message: 'Cập nhật mã giảm giá thành công' });
}

async function deleteVoucher(req, res, id) {
  const manager = requireAuth(req, res, ['Quản lý']);
  if (!manager) return;
  const db = getDb();
  const existing = db.prepare('SELECT * FROM MaGiamGia WHERE id_ma = ?').get(Number(id));
  if (!existing) return sendError(res, 404, 'Không tìm thấy mã giảm giá');
  db.prepare('DELETE FROM MaGiamGia WHERE id_ma = ?').run(existing.id_ma);
  logActivity(db, manager, 'Xóa voucher', existing.ma_code, 'Xóa khỏi danh mục khuyến mãi');
  return sendJson(res, 200, { ok: true, message: 'Đã xóa mã giảm giá' });
}

// Audit log (Manager)
async function listAuditLog(req, res, urlObj) {
  const manager = requireAuth(req, res, ['Quản lý']);
  if (!manager) return;
  const db = getDb();
  const { page, limit, offset } = parsePaging(urlObj, 30);
  const total = db.prepare('SELECT COUNT(*) AS c FROM NhatKyHoatDong').get().c;
  const logs = db.prepare('SELECT * FROM NhatKyHoatDong ORDER BY id_log DESC LIMIT ? OFFSET ?').all(limit, offset);
  return sendJson(res, 200, { ok: true, logs, ...pagedMeta(page, limit, total) });
}

// Global Command Palette Search (Ctrl+K)
async function globalSearch(req, res, urlObj) {
  const db = getDb();
  const q = (urlObj.searchParams.get('q') || '').trim();
  const user = getSessionUser(req);
  const like = `%${q}%`;

  const courts = db.prepare(`
    SELECT s.id_san, s.ten_san, s.trang_thai, s.gia_thuong, ls.mon_the_thao
    FROM SanBai s JOIN LoaiSan ls ON ls.id_loai_san = s.id_loai_san
    WHERE s.ten_san LIKE ? OR ls.mon_the_thao LIKE ? OR s.vi_tri LIKE ?
    LIMIT 6
  `).all(like, like, like);

  let bookings = [];
  let members = [];
  let services = [];

  if (user && (user.role === 'Nhân viên' || user.role === 'Quản lý')) {
    bookings = db.prepare(`
      SELECT ld.id_lich_dat, ld.ma_dat_san, ld.ngay_dat, ld.trang_thai, s.ten_san, kg.gio_bat_dau,
             COALESCE(NULLIF(ld.ten_khach_le, ''), u.ho_ten) AS ten_khach
      FROM LichDat ld
      JOIN SanBai s ON s.id_san = ld.id_san
      JOIN KhungGio_Gia kg ON kg.id_khung_gio = ld.id_khung_gio
      JOIN User u ON u.id_user = ld.id_user
      WHERE ld.ma_dat_san LIKE ? OR ld.ma_qr LIKE ? OR u.ho_ten LIKE ? OR u.sdt LIKE ? OR ld.ten_khach_le LIKE ?
      ORDER BY ld.id_lich_dat DESC LIMIT 6
    `).all(like, like, like, like, like);

    members = db.prepare(`
      SELECT hv.id_hoi_vien, hv.ma_the, hv.ten_goi, hv.trang_thai, u.ho_ten, u.sdt
      FROM HoiVien hv JOIN User u ON u.id_user = hv.id_user
      WHERE hv.ma_the LIKE ? OR u.ho_ten LIKE ? OR u.sdt LIKE ?
      LIMIT 5
    `).all(like, like, like);

    services = db.prepare(`
      SELECT id_dich_vu, ten_dich_vu, don_gia, so_luong_ton, loai_dich_vu
      FROM DichVu WHERE ten_dich_vu LIKE ? LIMIT 5
    `).all(like);
  }

  return sendJson(res, 200, { ok: true, courts, bookings, members, services });
}

module.exports = {
  liveSummary,
  listCourtReviews,
  createCourtReview,
  computeDiscount,
  listVouchers,
  validateVoucher,
  createVoucher,
  updateVoucher,
  deleteVoucher,
  listAuditLog,
  globalSearch,
};
