'use strict';

const { getDb, purgeExpiredHolds, logActivity } = require('../../database/db');
const { generateCode } = require('../utils/crypto');
const { readJsonBody, sendJson, sendError, formatDateYMD, formatDateTime, getDayType } = require('../utils/http');
const { requireAuth } = require('../utils/auth');

function addDaysYMD(ymd, days) {
  const d = new Date(`${ymd}T00:00:00`);
  d.setDate(d.getDate() + days);
  return formatDateYMD(d);
}

// ===== Favorites (SanYeuThich) =====
async function listFavorites(req, res) {
  const user = requireAuth(req, res);
  if (!user) return;
  const db = getDb();
  const rows = db.prepare(`
    SELECT f.id_san, f.created_at, s.ten_san, s.gia_thuong, s.gia_cao_diem, s.trang_thai, s.vi_tri, s.hinh_anh,
           ls.ten_loai_san, ls.mon_the_thao
    FROM SanYeuThich f
    JOIN SanBai s ON s.id_san = f.id_san
    JOIN LoaiSan ls ON ls.id_loai_san = s.id_loai_san
    WHERE f.id_user = ?
    ORDER BY f.created_at DESC
  `).all(user.id_user);
  return sendJson(res, 200, { ok: true, favorites: rows, court_ids: rows.map((r) => r.id_san) });
}

async function toggleFavorite(req, res, courtId) {
  const user = requireAuth(req, res);
  if (!user) return;
  const idSan = Number(courtId);
  const db = getDb();
  const court = db.prepare('SELECT id_san, ten_san FROM SanBai WHERE id_san = ?').get(idSan);
  if (!court) return sendError(res, 404, 'Không tìm thấy sân');

  const existing = db.prepare('SELECT 1 FROM SanYeuThich WHERE id_user = ? AND id_san = ?').get(user.id_user, idSan);
  if (existing) {
    db.prepare('DELETE FROM SanYeuThich WHERE id_user = ? AND id_san = ?').run(user.id_user, idSan);
    return sendJson(res, 200, { ok: true, is_favorite: false, message: `Đã bỏ "${court.ten_san}" khỏi danh sách yêu thích` });
  }
  db.prepare('INSERT INTO SanYeuThich (id_user, id_san, created_at) VALUES (?, ?, ?)').run(
    user.id_user, idSan, formatDateTime(new Date())
  );
  return sendJson(res, 200, { ok: true, is_favorite: true, message: `Đã lưu "${court.ten_san}" vào sân yêu thích` });
}

// ===== Weekly Recurring Bookings (LichLap) =====
async function createRecurringHold(req, res) {
  const user = requireAuth(req, res);
  if (!user) return;

  const body = await readJsonBody(req);
  const id_san = Number(body.id_san || 0);
  const ngay_bat_dau = String(body.ngay_bat_dau || '').trim();
  const so_tuan = Math.min(12, Math.max(2, Number(body.so_tuan || 4)));
  const hours = Array.isArray(body.hours) ? body.hours.map((h) => String(h).trim()).filter(Boolean) : [];
  const allow_partial = Boolean(body.allow_partial);

  if (!id_san || !ngay_bat_dau || hours.length === 0) {
    return sendError(res, 400, 'Vui lòng chọn sân, ngày bắt đầu, số tuần lặp và ít nhất 1 khung giờ');
  }

  const db = getDb();
  purgeExpiredHolds(db);

  const court = db.prepare('SELECT * FROM SanBai WHERE id_san = ?').get(id_san);
  if (!court) return sendError(res, 404, 'Không tìm thấy sân');
  if (court.trang_thai === 'Đang bảo trì') {
    return sendError(res, 409, 'Sân đang trong trạng thái bảo trì, không thể đặt lịch lặp');
  }

  const plan = [];
  const conflicts = [];

  for (let w = 0; w < so_tuan; w++) {
    const targetDate = addDaysYMD(ngay_bat_dau, w * 7);
    const dayType = getDayType(targetDate);
    for (const gio of hours) {
      const slot = db.prepare(
        'SELECT * FROM KhungGio_Gia WHERE id_san = ? AND gio_bat_dau = ? AND loai_ngay = ?'
      ).get(id_san, gio, dayType);
      if (!slot) {
        conflicts.push({ week: w + 1, ngay_dat: targetDate, gio_bat_dau: gio, reason: 'Không tìm thấy cấu hình khung giờ' });
        continue;
      }
      const busy = db.prepare(`
        SELECT id_lich_dat, ma_dat_san, trang_thai FROM LichDat
        WHERE id_san = ? AND id_khung_gio = ? AND ngay_dat = ? AND trang_thai != 'Đã hủy'
      `).get(id_san, slot.id_khung_gio, targetDate);

      if (busy) {
        conflicts.push({ week: w + 1, ngay_dat: targetDate, gio_bat_dau: gio, reason: `Trùng lịch (${busy.trang_thai})` });
      } else {
        plan.push({ week: w + 1, ngay_dat: targetDate, slot });
      }
    }
  }

  if (conflicts.length > 0 && !allow_partial) {
    return sendJson(res, 409, {
      ok: false,
      error: `Có ${conflicts.length} buổi bị trùng lịch trong chuỗi ${so_tuan} tuần`,
      conflicts,
      available_count: plan.length,
    });
  }

  if (plan.length === 0) {
    return sendError(res, 409, 'Tất cả các tuần trong chuỗi đặt lặp đều đã kín lịch');
  }

  const now = new Date();
  const nowStr = formatDateTime(now);
  const expiresAt = formatDateTime(new Date(now.getTime() + 5 * 60 * 1000));
  const maLap = generateCode('SC-REC');
  const createdIds = [];

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`
      INSERT INTO LichLap (ma_lap, id_user, id_san, khung_gio_csv, ngay_bat_dau, so_tuan, trang_thai, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'Hoạt động', ?)
    `).run(maLap, user.id_user, id_san, hours.join(','), ngay_bat_dau, so_tuan, nowStr);

    for (const item of plan) {
      const maDat = generateCode('SC-BK');
      const maQr = `QR-${maDat}`;
      const coc = Math.round(item.slot.don_gia * 0.3);
      const r = db.prepare(`
        INSERT INTO LichDat (ma_dat_san, id_user, id_san, id_khung_gio, ngay_dat, tong_tien, tien_coc, trang_thai, ma_qr, hold_expires_at, ghi_chu, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'Tạm khóa', ?, ?, ?, ?)
      `).run(
        maDat, user.id_user, id_san, item.slot.id_khung_gio, item.ngay_dat,
        item.slot.don_gia, coc, maQr, expiresAt, `Lịch cố định ${maLap} (Tuần ${item.week}/${so_tuan})`, nowStr
      );
      createdIds.push(Number(r.lastInsertRowid));
    }
    logActivity(db, user, 'Đặt lịch lặp tuần', maLap, `${court.ten_san} · ${plan.length} buổi (${so_tuan} tuần)`);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return sendError(res, 500, 'Không thể khởi tạo lịch lặp: ' + err.message);
  }

  const ph = createdIds.map(() => '?').join(',');
  const bookings = db.prepare(`
    SELECT ld.*, s.ten_san, s.vi_tri, ls.mon_the_thao, kg.gio_bat_dau, kg.gio_ket_thuc
    FROM LichDat ld
    JOIN SanBai s ON s.id_san = ld.id_san
    JOIN LoaiSan ls ON ls.id_loai_san = s.id_loai_san
    JOIN KhungGio_Gia kg ON kg.id_khung_gio = ld.id_khung_gio
    WHERE ld.id_lich_dat IN (${ph})
    ORDER BY ld.ngay_dat ASC, kg.gio_bat_dau ASC
  `).all(...createdIds);

  const total = bookings.reduce((s, b) => s + Number(b.tong_tien), 0);
  const deposit = bookings.reduce((s, b) => s + Number(b.tien_coc), 0);

  return sendJson(res, 201, {
    ok: true,
    ma_lap: maLap,
    message: `Đã giữ chỗ ${bookings.length} buổi liên tiếp (${so_tuan} tuần) trong 5 phút!`,
    hold_expires_at: expiresAt,
    total_amount: total,
    deposit_amount: deposit,
    skipped_conflicts: conflicts,
    bookings,
  });
}

// ===== Group Bill Split (ChiaTienNhom) =====
async function createOrUpdateSplit(req, res, bookingId) {
  const user = requireAuth(req, res);
  if (!user) return;

  const idLichDat = Number(bookingId);
  const body = await readJsonBody(req);
  const so_nguoi = Math.min(40, Math.max(2, Math.round(Number(body.so_nguoi || 10))));
  const ghi_chu = String(body.ghi_chu || 'Chia tiền sân cùng đội').trim().slice(0, 240);

  const db = getDb();
  const bk = db.prepare('SELECT * FROM LichDat WHERE id_lich_dat = ?').get(idLichDat);
  if (!bk) return sendError(res, 404, 'Không tìm thấy lịch đặt');
  if (bk.id_user !== user.id_user && user.role === 'Khách hàng') {
    return sendError(res, 403, 'Bạn chỉ có thể tạo link chia tiền cho lịch đặt của mình');
  }

  const existing = db.prepare('SELECT * FROM ChiaTienNhom WHERE id_lich_dat = ?').get(idLichDat);
  let maChia;
  if (existing) {
    maChia = existing.ma_chia;
    db.prepare('UPDATE ChiaTienNhom SET so_nguoi = ?, ghi_chu = ? WHERE id_chia = ?').run(
      so_nguoi, ghi_chu, existing.id_chia
    );
  } else {
    maChia = generateCode('SC-SPLIT');
    const hostEntry = JSON.stringify([{ ten: `${user.ho_ten} (Chủ sân)`, da_dong: true, luc: formatDateTime(new Date()) }]);
    db.prepare(`
      INSERT INTO ChiaTienNhom (ma_chia, id_lich_dat, id_user, so_nguoi, ghi_chu, danh_sach_dong, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(maChia, idLichDat, user.id_user, so_nguoi, ghi_chu, hostEntry, formatDateTime(new Date()));
  }

  return getSplitByCode(req, res, maChia);
}

function buildSplitPayload(db, code) {
  const row = db.prepare(`
    SELECT ct.*, ld.ma_dat_san, ld.ngay_dat, ld.tong_tien, ld.trang_thai AS bk_trang_thai,
           s.ten_san, s.vi_tri, ls.mon_the_thao, kg.gio_bat_dau, kg.gio_ket_thuc,
           u.ho_ten AS chu_san, u.sdt AS sdt_chu_san
    FROM ChiaTienNhom ct
    JOIN LichDat ld ON ld.id_lich_dat = ct.id_lich_dat
    JOIN SanBai s ON s.id_san = ld.id_san
    JOIN LoaiSan ls ON ls.id_loai_san = s.id_loai_san
    JOIN KhungGio_Gia kg ON kg.id_khung_gio = ld.id_khung_gio
    JOIN User u ON u.id_user = ct.id_user
    WHERE ct.ma_chia = ?
  `).get(code);
  if (!row) return null;

  let participants = [];
  try { participants = JSON.parse(row.danh_sach_dong || '[]'); } catch { participants = []; }
  const perPerson = Math.ceil(Number(row.tong_tien) / Math.max(1, row.so_nguoi) / 1000) * 1000;

  return {
    ma_chia: row.ma_chia,
    id_lich_dat: row.id_lich_dat,
    ma_dat_san: row.ma_dat_san,
    ten_san: row.ten_san,
    mon_the_thao: row.mon_the_thao,
    vi_tri: row.vi_tri,
    ngay_dat: row.ngay_dat,
    gio_bat_dau: row.gio_bat_dau,
    gio_ket_thuc: row.gio_ket_thuc,
    tong_tien: Number(row.tong_tien),
    so_nguoi: row.so_nguoi,
    moi_nguoi: perPerson,
    ghi_chu: row.ghi_chu,
    chu_san: row.chu_san,
    sdt_chu_san: row.sdt_chu_san,
    qr_payload: `SPORTCLOUD-SPLIT|${row.ma_chia}|${perPerson}|${row.sdt_chu_san}`,
    participants,
    paid_count: participants.filter((p) => p.da_dong).length,
  };
}

async function getSplitByCode(req, res, code) {
  const db = getDb();
  const split = buildSplitPayload(db, String(code || '').trim());
  if (!split) return sendError(res, 404, 'Không tìm thấy link chia tiền nhóm');
  return sendJson(res, 200, { ok: true, split });
}

async function contributeSplit(req, res, code) {
  const db = getDb();
  const cleanCode = String(code || '').trim();
  const row = db.prepare('SELECT * FROM ChiaTienNhom WHERE ma_chia = ?').get(cleanCode);
  if (!row) return sendError(res, 404, 'Không tìm thấy nhóm chia tiền');

  const body = await readJsonBody(req);
  const ten = String(body.ten || '').trim().slice(0, 60);
  if (!ten || ten.length < 2) return sendError(res, 400, 'Vui lòng nhập tên thành viên');

  let participants = [];
  try { participants = JSON.parse(row.danh_sach_dong || '[]'); } catch { participants = []; }
  const idx = participants.findIndex((p) => p.ten.toLowerCase() === ten.toLowerCase());
  const nowStr = formatDateTime(new Date());
  if (idx >= 0) {
    participants[idx].da_dong = true;
    participants[idx].luc = nowStr;
  } else {
    participants.push({ ten, da_dong: true, luc: nowStr });
  }

  db.prepare('UPDATE ChiaTienNhom SET danh_sach_dong = ? WHERE id_chia = ?').run(
    JSON.stringify(participants), row.id_chia
  );
  return sendJson(res, 200, {
    ok: true,
    message: `Đã xác nhận phần đóng góp của ${ten}!`,
    split: buildSplitPayload(db, cleanCode),
  });
}

module.exports = {
  listFavorites,
  toggleFavorite,
  createRecurringHold,
  createOrUpdateSplit,
  getSplitByCode,
  contributeSplit,
};
