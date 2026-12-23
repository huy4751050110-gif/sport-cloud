'use strict';

const { getDb, purgeExpiredHolds } = require('../../database/db');
const { generateCode } = require('../utils/crypto');
const { readJsonBody, sendJson, sendError, formatDateYMD, formatDateTime, getDayType, parsePaging, pagedMeta } = require('../utils/http');
const { requireAuth, addNotification } = require('../utils/auth');

function enrichBookingQuery(whereClause = '1=1') {
  return `
    SELECT ld.*,
           s.ten_san, s.vi_tri, s.trang_thai AS san_trang_thai,
           ls.ten_loai_san, ls.mon_the_thao,
           kg.gio_bat_dau, kg.gio_ket_thuc, kg.loai_khung, kg.loai_ngay,
           u.ho_ten AS user_ho_ten, u.sdt AS user_sdt, u.email AS user_email
    FROM LichDat ld
    JOIN SanBai s ON s.id_san = ld.id_san
    JOIN LoaiSan ls ON ls.id_loai_san = s.id_loai_san
    JOIN KhungGio_Gia kg ON kg.id_khung_gio = ld.id_khung_gio
    JOIN User u ON u.id_user = ld.id_user
    WHERE ${whereClause}
  `;
}

// DieuKhienDatSan.tamKhoaKhungGio (5-minute atomic hold)
async function holdSlots(req, res) {
  const user = requireAuth(req, res);
  if (!user) return;

  const body = await readJsonBody(req);
  const id_san = Number(body.id_san || 0);
  const ngay_dat = String(body.ngay_dat || '').trim();
  const slot_ids = Array.isArray(body.slot_ids) ? body.slot_ids.map(Number) : [];

  if (!id_san || !ngay_dat || slot_ids.length === 0) {
    return sendError(res, 400, 'Vui lòng chọn sân, ngày chơi và ít nhất 1 khung giờ trống');
  }

  const db = getDb();
  purgeExpiredHolds(db);

  const court = db.prepare('SELECT * FROM SanBai WHERE id_san = ?').get(id_san);
  if (!court) return sendError(res, 404, 'Không tìm thấy sân');
  if (court.trang_thai === 'Đang bảo trì') {
    return sendError(res, 409, 'Sân này hiện đang trong thời gian bảo trì, không thể đặt lịch');
  }

  const now = new Date();
  const nowStr = formatDateTime(now);
  const expiresAt = formatDateTime(new Date(now.getTime() + 5 * 60 * 1000));

  const createdIds = [];
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const slotId of slot_ids) {
      const slot = db.prepare('SELECT * FROM KhungGio_Gia WHERE id_khung_gio = ? AND id_san = ?').get(slotId, id_san);
      if (!slot) throw new Error('Khung giờ không hợp lệ cho sân đã chọn');

      const conflict = db.prepare(`
        SELECT id_lich_dat, id_user, trang_thai FROM LichDat
        WHERE id_san = ? AND id_khung_gio = ? AND ngay_dat = ? AND trang_thai != 'Đã hủy'
      `).get(id_san, slotId, ngay_dat);

      if (conflict) {
        if (conflict.id_user === user.id_user && (conflict.trang_thai === 'Tạm khóa' || conflict.trang_thai === 'Chờ thanh toán')) {
          // Refresh user's own hold
          db.prepare('UPDATE LichDat SET hold_expires_at = ?, trang_thai = ? WHERE id_lich_dat = ?').run(
            expiresAt, 'Tạm khóa', conflict.id_lich_dat
          );
          createdIds.push(conflict.id_lich_dat);
          continue;
        }
        throw new Error('CONFLICT');
      }

      const maDat = generateCode('SC-BK');
      const maQr = `QR-${maDat}`;
      const tienCoc = Math.round(slot.don_gia * 0.3);
      const r = db.prepare(`
        INSERT INTO LichDat (ma_dat_san, id_user, id_san, id_khung_gio, ngay_dat, tong_tien, tien_coc, trang_thai, ma_qr, hold_expires_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'Tạm khóa', ?, ?, ?)
      `).run(maDat, user.id_user, id_san, slotId, ngay_dat, slot.don_gia, tienCoc, maQr, expiresAt, nowStr);

      createdIds.push(Number(r.lastInsertRowid));
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    if (err.message === 'CONFLICT') {
      return sendError(res, 409, 'Khung giờ này vừa được khách hàng khác chọn, vui lòng chọn ca khác');
    }
    return sendError(res, 400, err.message);
  }

  const placeholders = createdIds.map(() => '?').join(',');
  const bookings = db.prepare(enrichBookingQuery(`ld.id_lich_dat IN (${placeholders})`)).all(...createdIds);
  const total = bookings.reduce((sum, b) => sum + Number(b.tong_tien), 0);
  const deposit = bookings.reduce((sum, b) => sum + Number(b.tien_coc), 0);

  return sendJson(res, 201, {
    ok: true,
    message: 'Đã tạm giữ khung giờ trong 5 phút. Vui lòng xác nhận và thanh toán.',
    hold_expires_at: expiresAt,
    total_amount: total,
    deposit_amount: deposit,
    bookings,
  });
}

// DieuKhienDatSan.xacNhanDatSan (Tạm khóa -> Chờ thanh toán)
async function confirmHold(req, res) {
  const user = requireAuth(req, res);
  if (!user) return;

  const body = await readJsonBody(req);
  const ids = Array.isArray(body.booking_ids) ? body.booking_ids.map(Number) : [];
  const ghi_chu = String(body.ghi_chu || '').trim();
  if (ids.length === 0) return sendError(res, 400, 'Không có đơn đặt nào để xác nhận');

  const db = getDb();
  purgeExpiredHolds(db);

  const nowStr = formatDateTime(new Date());
  const placeholders = ids.map(() => '?').join(',');
  const rows = db.prepare(`SELECT * FROM LichDat WHERE id_lich_dat IN (${placeholders}) AND id_user = ?`).all(...ids, user.id_user);

  if (rows.length !== ids.length) {
    return sendError(res, 400, 'Một hoặc nhiều khung giờ không hợp lệ hoặc đã hết thời gian giữ chỗ 5 phút');
  }

  for (const r of rows) {
    if (r.trang_thai === 'Đã hủy' || (r.hold_expires_at && r.hold_expires_at < nowStr)) {
      return sendError(res, 410, 'Đã hết thời gian giữ chỗ 5 phút, vui lòng chọn lại khung giờ trống');
    }
  }

  db.prepare(`UPDATE LichDat SET trang_thai = 'Chờ thanh toán', ghi_chu = ? WHERE id_lich_dat IN (${placeholders})`).run(
    ghi_chu, ...ids
  );

  const updated = db.prepare(enrichBookingQuery(`ld.id_lich_dat IN (${placeholders})`)).all(...ids);
  return sendJson(res, 200, {
    ok: true,
    message: 'Đặt lịch thành công! Vui lòng chọn phương thức thanh toán để hoàn tất.',
    bookings: updated,
  });
}

// Release hold (Hủy bỏ tạm giữ)
async function releaseHold(req, res) {
  const user = requireAuth(req, res);
  if (!user) return;

  const body = await readJsonBody(req);
  const ids = Array.isArray(body.booking_ids) ? body.booking_ids.map(Number) : [];
  if (ids.length === 0) return sendJson(res, 200, { ok: true });

  const db = getDb();
  const placeholders = ids.map(() => '?').join(',');
  db.prepare(`
    UPDATE LichDat
    SET trang_thai = 'Đã hủy', ly_do_huy = 'Khách hàng hủy giữ chỗ'
    WHERE id_lich_dat IN (${placeholders}) AND id_user = ? AND trang_thai IN ('Tạm khóa', 'Chờ thanh toán')
  `).run(...ids, user.id_user);

  return sendJson(res, 200, { ok: true, message: 'Đã hủy giữ chỗ và mở lại khung giờ trống' });
}

// Customer's booking history
async function myBookings(req, res, urlObj) {
  const user = requireAuth(req, res);
  if (!user) return;

  const db = getDb();
  purgeExpiredHolds(db);

  const { page, limit, offset } = parsePaging(urlObj, 20);
  const status = (urlObj.searchParams.get('trang_thai') || '').trim();
  let where = 'ld.id_user = ?';
  const params = [user.id_user];
  if (status && status !== 'Tất cả') {
    where += ' AND ld.trang_thai = ?';
    params.push(status);
  }
  const total = db.prepare(`SELECT COUNT(*) AS c FROM LichDat ld WHERE ${where}`).get(...params).c;
  const bookings = db.prepare(
    enrichBookingQuery(where) + ' ORDER BY ld.ngay_dat DESC, kg.gio_bat_dau DESC, ld.id_lich_dat DESC LIMIT ? OFFSET ?'
  ).all(...params, limit, offset);

  return sendJson(res, 200, { ok: true, bookings, ...pagedMeta(page, limit, total) });
}

// Cancel booking (Customer cancels own booking or Staff/Manager cancels any booking)
async function cancelBooking(req, res, id) {
  const user = requireAuth(req, res);
  if (!user) return;

  const bookingId = Number(id);
  const body = await readJsonBody(req);
  const ly_do = String(body.ly_do || 'Khách hàng yêu cầu hủy lịch').trim();

  const db = getDb();
  const bk = db.prepare('SELECT * FROM LichDat WHERE id_lich_dat = ?').get(bookingId);
  if (!bk) return sendError(res, 404, 'Không tìm thấy lịch đặt');

  const isStaff = user.role === 'Nhân viên' || user.role === 'Quản lý';
  if (!isStaff && bk.id_user !== user.id_user) {
    return sendError(res, 403, 'Bạn chỉ có thể hủy lịch đặt của chính mình');
  }
  if (bk.trang_thai === 'Đã hủy') {
    return sendError(res, 400, 'Lịch đặt này đã bị hủy trước đó');
  }
  if (bk.trang_thai === 'Hoàn thành' || bk.trang_thai === 'Đã check-in') {
    return sendError(res, 400, 'Không thể hủy lịch đặt đã check-in hoặc đã hoàn thành');
  }

  db.prepare("UPDATE LichDat SET trang_thai = 'Đã hủy', ly_do_huy = ? WHERE id_lich_dat = ?").run(ly_do, bookingId);
  addNotification(db, bk.id_user, `Lịch đặt ${bk.ma_dat_san} đã được hủy`, `Lý do: ${ly_do}. Khung giờ đã được giải phóng.`);

  return sendJson(res, 200, { ok: true, message: 'Đã hủy lịch đặt và giải phóng khung giờ trống' });
}

// Staff/Manager booking matrix (Day or Week view)
async function staffMatrix(req, res, urlObj) {
  const user = requireAuth(req, res, ['Nhân viên', 'Quản lý']);
  if (!user) return;

  const db = getDb();
  purgeExpiredHolds(db);

  const date = urlObj.searchParams.get('date') || formatDateYMD(new Date());
  const mode = urlObj.searchParams.get('mode') === 'week' ? 'week' : 'day';

  const courts = db.prepare(`
    SELECT s.*, ls.ten_loai_san, ls.mon_the_thao
    FROM SanBai s JOIN LoaiSan ls ON ls.id_loai_san = s.id_loai_san
    ORDER BY s.id_san ASC
  `).all();

  const hours = [];
  for (let h = 6; h <= 21; h++) {
    hours.push(`${String(h).padStart(2, '0')}:00`);
  }

  if (mode === 'day') {
    const dayType = getDayType(date);
    const bookings = db.prepare(
      enrichBookingQuery("ld.ngay_dat = ? AND ld.trang_thai != 'Đã hủy'") + ' ORDER BY kg.gio_bat_dau ASC'
    ).all(date);

    const slots = db.prepare('SELECT * FROM KhungGio_Gia WHERE loai_ngay = ?').all(dayType);
    const slotMap = {};
    for (const sl of slots) {
      slotMap[`${sl.id_san}_${sl.gio_bat_dau}`] = sl;
    }

    const bookingMap = {};
    for (const b of bookings) {
      bookingMap[`${b.id_san}_${b.gio_bat_dau}`] = b;
    }

    return sendJson(res, 200, {
      ok: true,
      mode: 'day',
      date,
      day_type: dayType,
      hours,
      courts,
      slot_map: slotMap,
      booking_map: bookingMap,
      bookings,
    });
  }

  // Week mode: 7 days starting from Monday of the week containing `date`
  const baseDate = new Date(`${date}T00:00:00`);
  const dow = baseDate.getDay();
  const mondayOffset = dow === 0 ? -6 : 1 - dow;
  const start = new Date(baseDate);
  start.setDate(start.getDate() + mondayOffset);

  const dates = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    dates.push(formatDateYMD(d));
  }

  const bookings = db.prepare(
    enrichBookingQuery("ld.ngay_dat >= ? AND ld.ngay_dat <= ? AND ld.trang_thai != 'Đã hủy'") +
      ' ORDER BY ld.ngay_dat ASC, kg.gio_bat_dau ASC'
  ).all(dates[0], dates[6]);

  return sendJson(res, 200, {
    ok: true,
    mode: 'week',
    dates,
    courts,
    bookings,
  });
}

// Staff/Manager list bookings with filters
async function staffListBookings(req, res, urlObj) {
  const user = requireAuth(req, res, ['Nhân viên', 'Quản lý']);
  if (!user) return;

  const db = getDb();
  purgeExpiredHolds(db);

  const { page, limit, offset } = parsePaging(urlObj, 30);
  const status = (urlObj.searchParams.get('trang_thai') || '').trim();
  const date = (urlObj.searchParams.get('date') || '').trim();
  const q = (urlObj.searchParams.get('q') || '').trim();

  let where = '1=1';
  const params = [];
  if (status && status !== 'Tất cả') {
    where += ' AND ld.trang_thai = ?';
    params.push(status);
  }
  if (date) {
    where += ' AND ld.ngay_dat = ?';
    params.push(date);
  }
  if (q) {
    const like = `%${q}%`;
    where += ` AND (ld.ma_dat_san LIKE ? OR ld.ma_qr LIKE ? OR s.ten_san LIKE ? OR u.ho_ten LIKE ? OR u.sdt LIKE ?
                OR ld.ten_khach_le LIKE ? OR ld.sdt_khach_le LIKE ?)`;
    params.push(like, like, like, like, like, like, like);
  }

  const total = db.prepare(enrichBookingQuery(where).replace(/SELECT ld\.\*,[\s\S]*?FROM LichDat ld/, 'SELECT COUNT(*) AS c FROM LichDat ld')).get(...params).c;
  const rows = db.prepare(
    enrichBookingQuery(where) + ' ORDER BY ld.ngay_dat DESC, kg.gio_bat_dau ASC, ld.id_lich_dat DESC LIMIT ? OFFSET ?'
  ).all(...params, limit, offset);

  return sendJson(res, 200, { ok: true, bookings: rows, ...pagedMeta(page, limit, total) });
}

// Staff creates walk-in / phone booking directly from counter
async function staffCreateBooking(req, res) {
  const staff = requireAuth(req, res, ['Nhân viên', 'Quản lý']);
  if (!staff) return;

  const body = await readJsonBody(req);
  const id_san = Number(body.id_san || 0);
  const ngay_dat = String(body.ngay_dat || formatDateYMD(new Date())).trim();
  const gio_bat_dau = String(body.gio_bat_dau || '').trim();
  const ten_khach = String(body.ten_khach || '').trim();
  const sdt_khach = String(body.sdt_khach || '').replace(/[\s.-]/g, '').trim();
  const phuong_thuc_tt = String(body.phuong_thuc_tt || 'Tiền mặt').trim();
  const da_thanh_toan = body.da_thanh_toan !== false;
  const ghi_chu = String(body.ghi_chu || 'Đặt trực tiếp tại quầy lễ tân').trim();

  if (!id_san || !ngay_dat || !gio_bat_dau || !ten_khach || !sdt_khach) {
    return sendError(res, 400, 'Vui lòng nhập đầy đủ Sân, Ngày, Giờ, Tên khách và Số điện thoại');
  }

  const db = getDb();
  purgeExpiredHolds(db);

  const court = db.prepare('SELECT * FROM SanBai WHERE id_san = ?').get(id_san);
  if (!court) return sendError(res, 404, 'Không tìm thấy sân');
  if (court.trang_thai === 'Đang bảo trì') {
    return sendError(res, 409, 'Sân đang trong trạng thái bảo trì');
  }

  const dayType = getDayType(ngay_dat);
  const slot = db.prepare(
    'SELECT * FROM KhungGio_Gia WHERE id_san = ? AND gio_bat_dau = ? AND loai_ngay = ?'
  ).get(id_san, gio_bat_dau, dayType);
  if (!slot) return sendError(res, 404, 'Không tìm thấy khung giờ tương ứng');

  const conflict = db.prepare(`
    SELECT id_lich_dat FROM LichDat
    WHERE id_san = ? AND id_khung_gio = ? AND ngay_dat = ? AND trang_thai != 'Đã hủy'
  `).get(id_san, slot.id_khung_gio, ngay_dat);
  if (conflict) {
    return sendError(res, 409, 'Khung giờ này đã có người đặt trước');
  }

  // Link to existing customer if phone matches, otherwise record under staff with walk-in guest info
  const existingCustomer = db.prepare('SELECT id_user FROM User WHERE sdt = ?').get(sdt_khach);
  const bookingUserId = existingCustomer ? existingCustomer.id_user : staff.id_user;

  const nowStr = formatDateTime(new Date());
  const maDat = generateCode('SC-BK');
  const maQr = `QR-${maDat}`;
  const coc = da_thanh_toan ? slot.don_gia : Math.round(slot.don_gia * 0.3);

  db.exec('BEGIN TRANSACTION');
  try {
    const r = db.prepare(`
      INSERT INTO LichDat (ma_dat_san, id_user, ten_khach_le, sdt_khach_le, id_san, id_khung_gio, ngay_dat, tong_tien, tien_coc, phuong_thuc_tt, trang_thai, ma_qr, ghi_chu, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Đã xác nhận', ?, ?, ?)
    `).run(maDat, bookingUserId, ten_khach, sdt_khach, id_san, slot.id_khung_gio, ngay_dat, slot.don_gia, coc, phuong_thuc_tt, maQr, ghi_chu, nowStr);
    const idLichDat = Number(r.lastInsertRowid);

    if (da_thanh_toan) {
      const maHd = generateCode('HD');
      const hdRes = db.prepare(`
        INSERT INTO HoaDon (ma_hoa_don, id_lich_dat, id_nhan_vien, loai_hoa_don, ten_khach, thoi_gian_tao, tong_tien, phuong_thuc_tt, trang_thai, ghi_chu)
        VALUES (?, ?, ?, 'Thuê sân', ?, ?, ?, ?, 'Đã thanh toán', ?)
      `).run(maHd, idLichDat, staff.id_user, ten_khach, nowStr, slot.don_gia, phuong_thuc_tt, `Đặt tại quầy ${maDat}`);
      db.prepare(`
        INSERT INTO DoanhThu (id_hoa_don, nguon_thu, id_san, tong_tien, ngay_tinh, ghi_chu)
        VALUES (?, 'Thuê sân', ?, ?, ?, ?)
      `).run(Number(hdRes.lastInsertRowid), id_san, slot.don_gia, formatDateYMD(new Date()), `Đặt tại quầy ${maDat}`);
    }

    if (existingCustomer) {
      addNotification(
        db,
        existingCustomer.id_user,
        `Lễ tân đã tạo lịch đặt ${maDat}`,
        `${court.ten_san} ngày ${ngay_dat} (${slot.gio_bat_dau}-${slot.gio_ket_thuc}). Mã QR: ${maQr}`
      );
    }

    db.exec('COMMIT');
    const created = db.prepare(enrichBookingQuery('ld.id_lich_dat = ?')).get(idLichDat);
    return sendJson(res, 201, { ok: true, message: 'Tạo lịch đặt tại quầy thành công', booking: created });
  } catch (err) {
    db.exec('ROLLBACK');
    return sendError(res, 500, 'Lỗi tạo lịch tại quầy: ' + err.message);
  }
}

// DieuKhienDatSan.xuLyYeuCauDuyet (Staff approves pending booking)
async function approveBooking(req, res, id) {
  const staff = requireAuth(req, res, ['Nhân viên', 'Quản lý']);
  if (!staff) return;

  const bookingId = Number(id);
  const db = getDb();
  const bk = db.prepare(enrichBookingQuery('ld.id_lich_dat = ?')).get(bookingId);
  if (!bk) return sendError(res, 404, 'Không tìm thấy đơn đặt lịch');
  if (bk.trang_thai !== 'Chờ duyệt' && bk.trang_thai !== 'Chờ thanh toán') {
    return sendError(res, 400, `Đơn đặt đang ở trạng thái "${bk.trang_thai}", không cần duyệt`);
  }

  db.prepare("UPDATE LichDat SET trang_thai = 'Đã xác nhận', hold_expires_at = NULL WHERE id_lich_dat = ?").run(bookingId);
  addNotification(
    db,
    bk.id_user,
    `Đơn đặt sân ${bk.ma_dat_san} đã được duyệt`,
    `${bk.ten_san} ngày ${bk.ngay_dat} (${bk.gio_bat_dau}-${bk.gio_ket_thuc}) đã được lễ tân xác nhận.`
  );

  const updated = db.prepare(enrichBookingQuery('ld.id_lich_dat = ?')).get(bookingId);
  return sendJson(res, 200, { ok: true, message: 'Đã duyệt đơn đặt lịch thành công', booking: updated });
}

// Staff reschedules booking (change court / date / time slot)
async function rescheduleBooking(req, res, id) {
  const staff = requireAuth(req, res, ['Nhân viên', 'Quản lý']);
  if (!staff) return;

  const bookingId = Number(id);
  const body = await readJsonBody(req);
  const id_san = Number(body.id_san || 0);
  const ngay_dat = String(body.ngay_dat || '').trim();
  const gio_bat_dau = String(body.gio_bat_dau || '').trim();

  if (!id_san || !ngay_dat || !gio_bat_dau) {
    return sendError(res, 400, 'Vui lòng chọn Sân mới, Ngày mới và Khung giờ mới');
  }

  const db = getDb();
  purgeExpiredHolds(db);

  const bk = db.prepare('SELECT * FROM LichDat WHERE id_lich_dat = ?').get(bookingId);
  if (!bk) return sendError(res, 404, 'Không tìm thấy lịch đặt');
  if (bk.trang_thai === 'Hoàn thành' || bk.trang_thai === 'Đã hủy') {
    return sendError(res, 400, 'Không thể đổi khung giờ cho lịch đặt đã hoàn thành hoặc đã hủy');
  }

  const court = db.prepare('SELECT * FROM SanBai WHERE id_san = ?').get(id_san);
  if (!court) return sendError(res, 404, 'Không tìm thấy sân mới');
  if (court.trang_thai === 'Đang bảo trì') return sendError(res, 409, 'Sân mới đang bảo trì');

  const dayType = getDayType(ngay_dat);
  const slot = db.prepare(
    'SELECT * FROM KhungGio_Gia WHERE id_san = ? AND gio_bat_dau = ? AND loai_ngay = ?'
  ).get(id_san, gio_bat_dau, dayType);
  if (!slot) return sendError(res, 404, 'Không tìm thấy khung giờ');

  const conflict = db.prepare(`
    SELECT id_lich_dat FROM LichDat
    WHERE id_san = ? AND id_khung_gio = ? AND ngay_dat = ? AND trang_thai != 'Đã hủy' AND id_lich_dat != ?
  `).get(id_san, slot.id_khung_gio, ngay_dat, bookingId);
  if (conflict) return sendError(res, 409, 'Khung giờ đích đã có người đặt trước');

  db.prepare(`
    UPDATE LichDat
    SET id_san = ?, id_khung_gio = ?, ngay_dat = ?, tong_tien = ?
    WHERE id_lich_dat = ?
  `).run(id_san, slot.id_khung_gio, ngay_dat, slot.don_gia, bookingId);

  addNotification(
    db,
    bk.id_user,
    `Lịch đặt ${bk.ma_dat_san} đã được đổi lịch`,
    `Lịch mới: ${court.ten_san} ngày ${ngay_dat} (${slot.gio_bat_dau}-${slot.gio_ket_thuc}).`
  );

  const updated = db.prepare(enrichBookingQuery('ld.id_lich_dat = ?')).get(bookingId);
  return sendJson(res, 200, { ok: true, message: 'Đổi sân / khung giờ thành công', booking: updated });
}

module.exports = {
  holdSlots,
  confirmHold,
  releaseHold,
  myBookings,
  cancelBooking,
  staffMatrix,
  staffListBookings,
  staffCreateBooking,
  approveBooking,
  rescheduleBooking,
};
