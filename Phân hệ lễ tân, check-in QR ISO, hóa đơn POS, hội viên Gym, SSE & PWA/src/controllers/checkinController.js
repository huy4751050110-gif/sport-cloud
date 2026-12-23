'use strict';

const { getDb, purgeExpiredHolds, logActivity } = require('../../database/db');
const { generateCode } = require('../utils/crypto');
const { readJsonBody, sendJson, sendError, formatDateYMD, formatDateTime } = require('../utils/http');
const { requireAuth, addNotification } = require('../utils/auth');

// DieuKhienNhanSan.timKiemLichDat (by QR, booking code, phone, customer name + Gym Member card lookup)
async function searchCheckin(req, res, urlObj) {
  const staff = requireAuth(req, res, ['Nhân viên', 'Quản lý']);
  if (!staff) return;

  const db = getDb();
  purgeExpiredHolds(db);

  const q = (urlObj.searchParams.get('q') || '').trim();
  const today = formatDateYMD(new Date());

  // Auto-update expired memberships
  db.prepare(`
    UPDATE HoiVien SET trang_thai = 'Hết hạn'
    WHERE trang_thai = 'Đang hoạt động' AND ngay_het_han < ?
  `).run(today);

  let bookings;
  if (!q) {
    // Return today's active/upcoming bookings by default
    bookings = db.prepare(`
      SELECT ld.*, s.ten_san, ls.mon_the_thao, kg.gio_bat_dau, kg.gio_ket_thuc,
             u.ho_ten AS user_ho_ten, u.sdt AS user_sdt
      FROM LichDat ld
      JOIN SanBai s ON s.id_san = ld.id_san
      JOIN LoaiSan ls ON ls.id_loai_san = s.id_loai_san
      JOIN KhungGio_Gia kg ON kg.id_khung_gio = ld.id_khung_gio
      JOIN User u ON u.id_user = ld.id_user
      WHERE ld.ngay_dat = ? AND ld.trang_thai IN ('Chờ duyệt', 'Đã xác nhận', 'Đã check-in', 'Hoàn thành')
      ORDER BY kg.gio_bat_dau ASC
    `).all(today);
  } else {
    const like = `%${q}%`;
    bookings = db.prepare(`
      SELECT ld.*, s.ten_san, ls.mon_the_thao, kg.gio_bat_dau, kg.gio_ket_thuc,
             u.ho_ten AS user_ho_ten, u.sdt AS user_sdt
      FROM LichDat ld
      JOIN SanBai s ON s.id_san = ld.id_san
      JOIN LoaiSan ls ON ls.id_loai_san = s.id_loai_san
      JOIN KhungGio_Gia kg ON kg.id_khung_gio = ld.id_khung_gio
      JOIN User u ON u.id_user = ld.id_user
      WHERE ld.ma_qr LIKE ? OR ld.ma_dat_san LIKE ? OR u.sdt LIKE ? OR u.ho_ten LIKE ?
            OR ld.ten_khach_le LIKE ? OR ld.sdt_khach_le LIKE ?
      ORDER BY ld.ngay_dat DESC, kg.gio_bat_dau ASC
      LIMIT 30
    `).all(like, like, like, like, like, like);
  }

  let members = [];
  if (q) {
    const like = `%${q}%`;
    members = db.prepare(`
      SELECT hv.*, u.ho_ten, u.sdt, u.email
      FROM HoiVien hv
      JOIN User u ON u.id_user = hv.id_user
      WHERE hv.ma_the LIKE ? OR u.sdt LIKE ? OR u.ho_ten LIKE ?
      ORDER BY hv.id_hoi_vien DESC
    `).all(like, like, like);
  } else {
    members = db.prepare(`
      SELECT hv.*, u.ho_ten, u.sdt, u.email
      FROM HoiVien hv
      JOIN User u ON u.id_user = hv.id_user
      ORDER BY hv.id_hoi_vien DESC LIMIT 10
    `).all();
  }

  return sendJson(res, 200, { ok: true, bookings, members, today });
}

// DieuKhienNhanSan.xacNhanCheckIn (Booking check-in -> "Đã check-in", Court -> "Đang sử dụng")
async function checkinBooking(req, res, id) {
  const staff = requireAuth(req, res, ['Nhân viên', 'Quản lý']);
  if (!staff) return;

  const bookingId = Number(id);
  const db = getDb();
  const bk = db.prepare(`
    SELECT ld.*, s.ten_san, kg.gio_bat_dau, kg.gio_ket_thuc
    FROM LichDat ld
    JOIN SanBai s ON s.id_san = ld.id_san
    JOIN KhungGio_Gia kg ON kg.id_khung_gio = ld.id_khung_gio
    WHERE ld.id_lich_dat = ?
  `).get(bookingId);

  if (!bk) {
    return sendError(res, 404, 'Mã check-in không hợp lệ hoặc không tìm thấy lịch đặt');
  }
  if (bk.trang_thai === 'Đã hủy' || bk.trang_thai === 'Tạm khóa') {
    return sendError(res, 400, 'Mã check-in không hợp lệ (lịch đã hủy hoặc chưa hoàn tất)');
  }
  if (bk.trang_thai === 'Đã check-in') {
    return sendError(res, 400, 'Lịch đặt này đã được check-in trước đó');
  }
  if (bk.trang_thai === 'Hoàn thành') {
    return sendError(res, 400, 'Lịch đặt này đã hoàn thành');
  }

  const today = formatDateYMD(new Date());
  if (bk.ngay_dat !== today) {
    return sendError(
      res,
      400,
      `Mã check-in không hợp lệ hoặc chưa đến giờ nhận sân (Ngày chơi của phiếu là ${bk.ngay_dat}, hôm nay là ${today})`
    );
  }

  const nowStr = formatDateTime(new Date());
  db.exec('BEGIN TRANSACTION');
  try {
    db.prepare("UPDATE LichDat SET trang_thai = 'Đã check-in', checkin_time = ? WHERE id_lich_dat = ?").run(
      nowStr, bookingId
    );
    db.prepare("UPDATE SanBai SET trang_thai = 'Đang sử dụng' WHERE id_san = ? AND trang_thai != 'Đang bảo trì'").run(
      bk.id_san
    );
    addNotification(
      db,
      bk.id_user,
      `Check-in thành công - ${bk.ten_san}`,
      `Chúc bạn có buổi tập luyện vui vẻ tại ${bk.ten_san} (${bk.gio_bat_dau}-${bk.gio_ket_thuc}).`
    );
    logActivity(db, staff, 'Check-in sân', bk.ma_dat_san, `${bk.ten_san} (${bk.gio_bat_dau}-${bk.gio_ket_thuc}) chuyển sang Đang sử dụng`);
    db.exec('COMMIT');
    return sendJson(res, 200, {
      ok: true,
      message: `Check-in thành công! ${bk.ten_san} đã chuyển sang trạng thái Đang sử dụng.`,
      checkin_time: nowStr,
    });
  } catch (err) {
    db.exec('ROLLBACK');
    return sendError(res, 500, 'Lỗi check-in: ' + err.message);
  }
}

// Checkout / Complete court session (collect remaining balance if only deposit paid, reset court to Sẵn sàng)
async function checkoutBooking(req, res, id) {
  const staff = requireAuth(req, res, ['Nhân viên', 'Quản lý']);
  if (!staff) return;

  const bookingId = Number(id);
  const body = await readJsonBody(req);
  const phuong_thuc_tt = String(body.phuong_thuc_tt || 'Tiền mặt').trim();

  const db = getDb();
  const bk = db.prepare(`
    SELECT ld.*, s.ten_san, u.ho_ten AS user_ho_ten
    FROM LichDat ld
    JOIN SanBai s ON s.id_san = ld.id_san
    JOIN User u ON u.id_user = ld.id_user
    WHERE ld.id_lich_dat = ?
  `).get(bookingId);

  if (!bk) return sendError(res, 404, 'Không tìm thấy lịch đặt');
  if (bk.trang_thai !== 'Đã check-in' && bk.trang_thai !== 'Đã xác nhận') {
    return sendError(res, 400, 'Chỉ có thể trả sân cho lịch đã check-in hoặc đã xác nhận');
  }

  const nowStr = formatDateTime(new Date());
  const today = formatDateYMD(new Date());
  const remaining = Math.max(0, Number(bk.tong_tien) - Number(bk.tien_coc || 0));

  db.exec('BEGIN TRANSACTION');
  try {
    db.prepare("UPDATE LichDat SET trang_thai = 'Hoàn thành', checkout_time = ?, tien_coc = tong_tien WHERE id_lich_dat = ?").run(
      nowStr, bookingId
    );

    let invoiceId = null;
    if (remaining > 0) {
      const maHd = generateCode('HD');
      const guestName = bk.ten_khach_le || bk.user_ho_ten;
      const hdRes = db.prepare(`
        INSERT INTO HoaDon (ma_hoa_don, id_lich_dat, id_nhan_vien, loai_hoa_don, ten_khach, thoi_gian_tao, tong_tien, phuong_thuc_tt, trang_thai, ghi_chu)
        VALUES (?, ?, ?, 'Thuê sân', ?, ?, ?, ?, 'Đã thanh toán', ?)
      `).run(maHd, bookingId, staff.id_user, guestName, nowStr, remaining, phuong_thuc_tt, `Thu phần còn lại khi trả sân ${bk.ma_dat_san}`);
      invoiceId = Number(hdRes.lastInsertRowid);

      db.prepare(`
        INSERT INTO DoanhThu (id_hoa_don, nguon_thu, id_san, tong_tien, ngay_tinh, ghi_chu)
        VALUES (?, 'Thuê sân', ?, ?, ?, ?)
      `).run(invoiceId, bk.id_san, remaining, today, `Tất toán thuê sân ${bk.ma_dat_san}`);
    }

    // Check if any other booking on this court is still checked-in
    const otherActive = db.prepare(
      "SELECT COUNT(*) AS c FROM LichDat WHERE id_san = ? AND trang_thai = 'Đã check-in' AND id_lich_dat != ?"
    ).get(bk.id_san, bookingId).c;
    if (otherActive === 0) {
      db.prepare("UPDATE SanBai SET trang_thai = 'Sẵn sàng' WHERE id_san = ? AND trang_thai = 'Đang sử dụng'").run(bk.id_san);
    }

    db.exec('COMMIT');
    return sendJson(res, 200, {
      ok: true,
      message: remaining > 0
        ? `Hoàn thành & thu thêm ${remaining.toLocaleString('vi-VN')}đ phần còn lại. Sân đã sẵn sàng!`
        : 'Hoàn thành ca chơi! Sân đã chuyển về trạng thái Sẵn sàng.',
      remaining_collected: remaining,
      id_hoa_don: invoiceId,
    });
  } catch (err) {
    db.exec('ROLLBACK');
    return sendError(res, 500, 'Lỗi trả sân: ' + err.message);
  }
}

// Verify & Check-in Gym Membership Card
async function checkinGymMember(req, res, idHoiVien) {
  const staff = requireAuth(req, res, ['Nhân viên', 'Quản lý']);
  if (!staff) return;

  const db = getDb();
  const today = formatDateYMD(new Date());
  const body = await readJsonBody(req);
  const ghi_chu = String(body.ghi_chu || 'Check-in tập Gym tại quầy').trim();

  const hv = db.prepare(`
    SELECT hv.*, u.ho_ten, u.sdt
    FROM HoiVien hv JOIN User u ON u.id_user = hv.id_user
    WHERE hv.id_hoi_vien = ?
  `).get(Number(idHoiVien));

  if (!hv) return sendError(res, 404, 'Không tìm thấy thẻ hội viên');

  if (hv.trang_thai === 'Tạm ngưng') {
    return sendError(res, 400, `Thẻ hội viên ${hv.ma_the} đang bị Tạm ngưng (${hv.ly_do_tam_ngung || 'chưa mở lại'})`);
  }
  if (hv.ngay_het_han < today || hv.trang_thai === 'Hết hạn') {
    db.prepare("UPDATE HoiVien SET trang_thai = 'Hết hạn' WHERE id_hoi_vien = ?").run(hv.id_hoi_vien);
    return sendError(res, 400, `Thẻ hội viên ${hv.ma_the} đã hết hạn vào ngày ${hv.ngay_het_han}. Vui lòng gia hạn.`);
  }

  const nowStr = formatDateTime(new Date());
  db.exec('BEGIN TRANSACTION');
  try {
    db.prepare('INSERT INTO LichSuTapGym (id_hoi_vien, id_nhan_vien, thoi_gian_vao, ghi_chu) VALUES (?, ?, ?, ?)').run(
      hv.id_hoi_vien, staff.id_user, nowStr, ghi_chu
    );
    db.prepare('UPDATE HoiVien SET so_buoi_tap = so_buoi_tap + 1 WHERE id_hoi_vien = ?').run(hv.id_hoi_vien);
    db.exec('COMMIT');

    return sendJson(res, 200, {
      ok: true,
      message: `Xác thực thẻ ${hv.ma_the} (${hv.ho_ten}) thành công! Tổng số buổi tập: ${hv.so_buoi_tap + 1}.`,
      checkin_time: nowStr,
    });
  } catch (err) {
    db.exec('ROLLBACK');
    return sendError(res, 500, 'Lỗi check-in hội viên: ' + err.message);
  }
}

module.exports = {
  searchCheckin,
  checkinBooking,
  checkoutBooking,
  checkinGymMember,
};
