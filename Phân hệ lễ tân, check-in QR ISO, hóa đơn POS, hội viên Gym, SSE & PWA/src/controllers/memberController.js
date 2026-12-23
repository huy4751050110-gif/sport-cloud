'use strict';

const { getDb } = require('../../database/db');
const { generateCode } = require('../utils/crypto');
const { readJsonBody, sendJson, sendError, formatDateYMD, formatDateTime } = require('../utils/http');
const { requireAuth, addNotification } = require('../utils/auth');

function addMonths(ymd, months) {
  const d = new Date(`${ymd}T00:00:00`);
  d.setMonth(d.getMonth() + Number(months));
  return formatDateYMD(d);
}

function addDays(ymd, days) {
  const d = new Date(`${ymd}T00:00:00`);
  d.setDate(d.getDate() + Number(days));
  return formatDateYMD(d);
}

// Gym Packages CRUD
async function listPackages(req, res) {
  const db = getDb();
  const packages = db.prepare('SELECT * FROM GoiTap ORDER BY thoi_han_thang ASC, id_goi ASC').all();
  return sendJson(res, 200, { ok: true, packages });
}

async function createPackage(req, res) {
  const user = requireAuth(req, res, ['Quản lý']);
  if (!user) return;

  const body = await readJsonBody(req);
  const ten_goi = String(body.ten_goi || '').trim();
  const thoi_han_thang = Number(body.thoi_han_thang || 0);
  const gia_goi = Number(body.gia_goi || 0);
  const mo_ta = String(body.mo_ta || '').trim();
  const quyen_loi = String(body.quyen_loi || '').trim();

  if (!ten_goi) return sendError(res, 400, 'Tên gói tập không được để trống');
  if (thoi_han_thang <= 0) return sendError(res, 400, 'Thời hạn gói (tháng) phải lớn hơn 0');
  if (gia_goi <= 0) return sendError(res, 400, 'Giá gói tập phải lớn hơn 0');

  const db = getDb();
  const dup = db.prepare('SELECT id_goi FROM GoiTap WHERE lower(ten_goi) = lower(?)').get(ten_goi);
  if (dup) return sendError(res, 409, 'Tên gói tập này đã tồn tại');

  const r = db.prepare(`
    INSERT INTO GoiTap (ten_goi, thoi_han_thang, gia_goi, mo_ta, quyen_loi, trang_thai)
    VALUES (?, ?, ?, ?, ?, 'Đang mở')
  `).run(ten_goi, thoi_han_thang, gia_goi, mo_ta, quyen_loi);

  const created = db.prepare('SELECT * FROM GoiTap WHERE id_goi = ?').get(Number(r.lastInsertRowid));
  return sendJson(res, 201, { ok: true, message: 'Thêm gói tập Gym thành công', package: created });
}

async function updatePackage(req, res, id) {
  const user = requireAuth(req, res, ['Quản lý']);
  if (!user) return;

  const idGoi = Number(id);
  const db = getDb();
  const existing = db.prepare('SELECT * FROM GoiTap WHERE id_goi = ?').get(idGoi);
  if (!existing) return sendError(res, 404, 'Không tìm thấy gói tập');

  const body = await readJsonBody(req);
  const ten_goi = body.ten_goi !== undefined ? String(body.ten_goi).trim() : existing.ten_goi;
  const thoi_han_thang = body.thoi_han_thang !== undefined ? Number(body.thoi_han_thang) : existing.thoi_han_thang;
  const gia_goi = body.gia_goi !== undefined ? Number(body.gia_goi) : existing.gia_goi;
  const mo_ta = body.mo_ta !== undefined ? String(body.mo_ta).trim() : existing.mo_ta;
  const quyen_loi = body.quyen_loi !== undefined ? String(body.quyen_loi).trim() : existing.quyen_loi;
  const trang_thai = body.trang_thai !== undefined ? String(body.trang_thai).trim() : existing.trang_thai;

  if (!ten_goi || thoi_han_thang <= 0 || gia_goi <= 0) {
    return sendError(res, 400, 'Thông tin tên gói, thời hạn và giá phải hợp lệ');
  }

  db.prepare(`
    UPDATE GoiTap SET ten_goi = ?, thoi_han_thang = ?, gia_goi = ?, mo_ta = ?, quyen_loi = ?, trang_thai = ?
    WHERE id_goi = ?
  `).run(ten_goi, thoi_han_thang, gia_goi, mo_ta, quyen_loi, trang_thai, idGoi);

  const updated = db.prepare('SELECT * FROM GoiTap WHERE id_goi = ?').get(idGoi);
  return sendJson(res, 200, { ok: true, message: 'Cập nhật gói tập thành công', package: updated });
}

// Customer buys / extends Gym Membership package
async function subscribePackage(req, res) {
  const user = requireAuth(req, res);
  if (!user) return;

  const body = await readJsonBody(req);
  const id_goi = Number(body.id_goi || 0);
  const ngay_bat_dau = String(body.ngay_bat_dau || formatDateYMD(new Date())).trim();
  const phuong_thuc = String(body.phuong_thuc || 'VNPAY').trim();

  if (!id_goi) return sendError(res, 400, 'Vui lòng chọn gói tập Gym / Hội viên');

  const db = getDb();
  const pkg = db.prepare('SELECT * FROM GoiTap WHERE id_goi = ?').get(id_goi);
  if (!pkg || pkg.trang_thai !== 'Đang mở') {
    return sendError(res, 404, 'Gói tập không khả dụng');
  }

  const nowStr = formatDateTime(new Date());
  const today = formatDateYMD(new Date());
  const gymCourt = db.prepare(`
    SELECT s.id_san FROM SanBai s JOIN LoaiSan ls ON ls.id_loai_san = s.id_loai_san
    WHERE ls.mon_the_thao = 'Gym' LIMIT 1
  `).get();

  db.exec('BEGIN TRANSACTION');
  try {
    const existing = db.prepare('SELECT * FROM HoiVien WHERE id_user = ?').get(user.id_user);
    let idHoiVien;
    let maThe;
    let newExpiry;

    if (existing) {
      const baseDate = existing.ngay_het_han > ngay_bat_dau ? existing.ngay_het_han : ngay_bat_dau;
      newExpiry = addMonths(baseDate, pkg.thoi_han_thang);
      db.prepare(`
        UPDATE HoiVien
        SET id_goi = ?, ten_goi = ?, ngay_het_han = ?, trang_thai = 'Đang hoạt động', ly_do_tam_ngung = '', tam_ngung_den = NULL
        WHERE id_hoi_vien = ?
      `).run(pkg.id_goi, pkg.ten_goi, newExpiry, existing.id_hoi_vien);
      idHoiVien = existing.id_hoi_vien;
      maThe = existing.ma_the;
    } else {
      maThe = generateCode('SC-GYM');
      newExpiry = addMonths(ngay_bat_dau, pkg.thoi_han_thang);
      const r = db.prepare(`
        INSERT INTO HoiVien (id_user, ma_the, id_goi, ten_goi, ngay_bat_dau, ngay_het_han, trang_thai, so_buoi_tap)
        VALUES (?, ?, ?, ?, ?, ?, 'Đang hoạt động', 0)
      `).run(user.id_user, maThe, pkg.id_goi, pkg.ten_goi, ngay_bat_dau, newExpiry);
      idHoiVien = Number(r.lastInsertRowid);
    }

    const maHd = generateCode('HD-GYM');
    const hdRes = db.prepare(`
      INSERT INTO HoaDon (ma_hoa_don, id_hoi_vien, loai_hoa_don, ten_khach, thoi_gian_tao, tong_tien, phuong_thuc_tt, trang_thai, ghi_chu)
      VALUES (?, ?, 'Gói Gym', ?, ?, ?, ?, 'Đã thanh toán', ?)
    `).run(maHd, idHoiVien, user.ho_ten, nowStr, pkg.gia_goi, phuong_thuc, `Mua ${pkg.ten_goi} (${maThe})`);
    const idHoaDon = Number(hdRes.lastInsertRowid);

    db.prepare(`
      INSERT INTO DoanhThu (id_hoa_don, nguon_thu, id_san, tong_tien, ngay_tinh, ghi_chu)
      VALUES (?, 'Gói Gym', ?, ?, ?, ?)
    `).run(idHoaDon, gymCourt ? gymCourt.id_san : null, pkg.gia_goi, today, `Đăng ký ${pkg.ten_goi} - ${user.ho_ten}`);

    addNotification(
      db,
      user.id_user,
      `Kích hoạt ${pkg.ten_goi} thành công`,
      `Mã thẻ hội viên: ${maThe}. Hiệu lực đến ngày ${newExpiry}.`
    );

    db.exec('COMMIT');
    const membership = db.prepare('SELECT * FROM HoiVien WHERE id_hoi_vien = ?').get(idHoiVien);
    return sendJson(res, 201, {
      ok: true,
      message: `Đăng ký ${pkg.ten_goi} thành công! Thẻ hội viên ${maThe} có hiệu lực đến ${newExpiry}.`,
      membership,
      id_hoa_don: idHoaDon,
    });
  } catch (err) {
    db.exec('ROLLBACK');
    return sendError(res, 500, 'Lỗi đăng ký gói tập: ' + err.message);
  }
}

// DieuKhienHoiVien.layDanhSachHoiVien (Manager / Staff)
async function listMembers(req, res, urlObj) {
  const user = requireAuth(req, res, ['Quản lý', 'Nhân viên']);
  if (!user) return;

  const db = getDb();
  const today = formatDateYMD(new Date());
  db.prepare(`
    UPDATE HoiVien SET trang_thai = 'Hết hạn'
    WHERE trang_thai = 'Đang hoạt động' AND ngay_het_han < ?
  `).run(today);

  const q = (urlObj.searchParams.get('q') || '').trim().toLowerCase();
  const status = (urlObj.searchParams.get('trang_thai') || '').trim();

  let rows = db.prepare(`
    SELECT hv.*, u.ho_ten, u.sdt, u.email, g.thoi_han_thang, g.gia_goi
    FROM HoiVien hv
    JOIN User u ON u.id_user = hv.id_user
    LEFT JOIN GoiTap g ON g.id_goi = hv.id_goi
    ORDER BY hv.id_hoi_vien DESC
  `).all();

  if (status && status !== 'Tất cả') {
    rows = rows.filter((m) => m.trang_thai === status);
  }
  if (q) {
    rows = rows.filter((m) =>
      `${m.ma_the} ${m.ho_ten} ${m.sdt} ${m.email} ${m.ten_goi}`.toLowerCase().includes(q)
    );
  }

  return sendJson(res, 200, { ok: true, members: rows });
}

// Member detail + Gym check-in history
async function getMemberDetail(req, res, id) {
  const user = requireAuth(req, res, ['Quản lý', 'Nhân viên']);
  if (!user) return;

  const db = getDb();
  const member = db.prepare(`
    SELECT hv.*, u.ho_ten, u.sdt, u.email
    FROM HoiVien hv JOIN User u ON u.id_user = hv.id_user
    WHERE hv.id_hoi_vien = ?
  `).get(Number(id));
  if (!member) return sendError(res, 404, 'Không tìm thấy hội viên');

  const history = db.prepare(`
    SELECT ls.*, u.ho_ten AS ten_nhan_vien
    FROM LichSuTapGym ls
    LEFT JOIN User u ON u.id_user = ls.id_nhan_vien
    WHERE ls.id_hoi_vien = ?
    ORDER BY ls.id_tap DESC LIMIT 30
  `).all(member.id_hoi_vien);

  const invoices = db.prepare(`
    SELECT * FROM HoaDon WHERE id_hoi_vien = ? ORDER BY id_hoa_don DESC
  `).all(member.id_hoi_vien);

  return sendJson(res, 200, { ok: true, member, history, invoices });
}

// DieuKhienHoiVien.giaHanTheHoiVien (Manager renews member card + creates HoaDon & DoanhThu)
async function renewMember(req, res, id) {
  const manager = requireAuth(req, res, ['Quản lý']);
  if (!manager) return;

  const body = await readJsonBody(req);
  const id_goi = Number(body.id_goi || 0);
  const phuong_thuc = String(body.phuong_thuc || 'Tiền mặt').trim();

  const db = getDb();
  const member = db.prepare(`
    SELECT hv.*, u.ho_ten FROM HoiVien hv JOIN User u ON u.id_user = hv.id_user WHERE hv.id_hoi_vien = ?
  `).get(Number(id));
  if (!member) return sendError(res, 404, 'Không tìm thấy thẻ hội viên');

  const pkg = db.prepare('SELECT * FROM GoiTap WHERE id_goi = ?').get(id_goi || member.id_goi);
  if (!pkg) return sendError(res, 404, 'Không tìm thấy gói gia hạn');

  const today = formatDateYMD(new Date());
  const nowStr = formatDateTime(new Date());
  const baseDate = member.ngay_het_han > today ? member.ngay_het_han : today;
  const newExpiry = addMonths(baseDate, pkg.thoi_han_thang);

  const gymCourt = db.prepare(`
    SELECT s.id_san FROM SanBai s JOIN LoaiSan ls ON ls.id_loai_san = s.id_loai_san
    WHERE ls.mon_the_thao = 'Gym' LIMIT 1
  `).get();

  db.exec('BEGIN TRANSACTION');
  try {
    db.prepare(`
      UPDATE HoiVien
      SET id_goi = ?, ten_goi = ?, ngay_het_han = ?, trang_thai = 'Đang hoạt động', ly_do_tam_ngung = '', tam_ngung_den = NULL
      WHERE id_hoi_vien = ?
    `).run(pkg.id_goi, pkg.ten_goi, newExpiry, member.id_hoi_vien);

    const maHd = generateCode('HD-GH');
    const hdRes = db.prepare(`
      INSERT INTO HoaDon (ma_hoa_don, id_hoi_vien, id_nhan_vien, loai_hoa_don, ten_khach, thoi_gian_tao, tong_tien, phuong_thuc_tt, trang_thai, ghi_chu)
      VALUES (?, ?, ?, 'Gói Gym', ?, ?, ?, ?, 'Đã thanh toán', ?)
    `).run(maHd, member.id_hoi_vien, manager.id_user, member.ho_ten, nowStr, pkg.gia_goi, phuong_thuc, `Gia hạn ${pkg.ten_goi} (${member.ma_the})`);
    const idHoaDon = Number(hdRes.lastInsertRowid);

    db.prepare(`
      INSERT INTO DoanhThu (id_hoa_don, nguon_thu, id_san, tong_tien, ngay_tinh, ghi_chu)
      VALUES (?, 'Gói Gym', ?, ?, ?, ?)
    `).run(idHoaDon, gymCourt ? gymCourt.id_san : null, pkg.gia_goi, today, `Gia hạn thẻ ${member.ma_the} - ${member.ho_ten}`);

    addNotification(
      db,
      member.id_user,
      `Gia hạn thẻ hội viên ${member.ma_the} thành công`,
      `Gói ${pkg.ten_goi} đã được gia hạn đến ngày ${newExpiry}.`
    );

    db.exec('COMMIT');
    const updated = db.prepare('SELECT * FROM HoiVien WHERE id_hoi_vien = ?').get(member.id_hoi_vien);
    return sendJson(res, 200, {
      ok: true,
      message: `Gia hạn thẻ thành công đến ngày ${newExpiry}!`,
      member: updated,
      id_hoa_don: idHoaDon,
    });
  } catch (err) {
    db.exec('ROLLBACK');
    return sendError(res, 500, 'Lỗi gia hạn thẻ: ' + err.message);
  }
}

// DieuKhienHoiVien.tamNgungTheHoiVien
async function suspendMember(req, res, id) {
  const manager = requireAuth(req, res, ['Quản lý']);
  if (!manager) return;

  const body = await readJsonBody(req);
  const ly_do = String(body.ly_do || '').trim();
  const so_ngay = Number(body.so_ngay || 30);

  if (!ly_do) return sendError(res, 400, 'Vui lòng nhập lý do tạm ngưng thẻ hội viên');
  if (so_ngay <= 0) return sendError(res, 400, 'Thời gian tạm ngưng phải lớn hơn 0 ngày');

  const db = getDb();
  const member = db.prepare('SELECT * FROM HoiVien WHERE id_hoi_vien = ?').get(Number(id));
  if (!member) return sendError(res, 404, 'Không tìm thấy thẻ hội viên');

  // Sequence diagram condition: kiemTraDieuKienTamNgung
  if (member.trang_thai === 'Tạm ngưng') {
    return sendError(res, 400, 'Thẻ hội viên đã bị tạm ngưng trước đó, không đủ điều kiện thao tác');
  }
  if (member.trang_thai === 'Hết hạn') {
    return sendError(res, 400, 'Thẻ hội viên đã hết hạn, không đủ điều kiện tạm ngưng');
  }

  const untilDate = addDays(formatDateYMD(new Date()), so_ngay);
  db.prepare(`
    UPDATE HoiVien SET trang_thai = 'Tạm ngưng', ly_do_tam_ngung = ?, tam_ngung_den = ?
    WHERE id_hoi_vien = ?
  `).run(ly_do, untilDate, member.id_hoi_vien);

  addNotification(
    db,
    member.id_user,
    `Thẻ hội viên ${member.ma_the} đã tạm ngưng`,
    `Lý do: ${ly_do}. Thời hạn bảo lưu đến ${untilDate}.`
  );

  return sendJson(res, 200, { ok: true, message: `Tạm ngưng thẻ thành công (đến ${untilDate})` });
}

// Reactivate suspended member card
async function reactivateMember(req, res, id) {
  const manager = requireAuth(req, res, ['Quản lý']);
  if (!manager) return;

  const db = getDb();
  const member = db.prepare('SELECT * FROM HoiVien WHERE id_hoi_vien = ?').get(Number(id));
  if (!member) return sendError(res, 404, 'Không tìm thấy thẻ hội viên');
  if (member.trang_thai !== 'Tạm ngưng') {
    return sendError(res, 400, 'Thẻ hội viên không ở trạng thái tạm ngưng');
  }

  db.prepare(`
    UPDATE HoiVien SET trang_thai = 'Đang hoạt động', ly_do_tam_ngung = '', tam_ngung_den = NULL
    WHERE id_hoi_vien = ?
  `).run(member.id_hoi_vien);

  return sendJson(res, 200, { ok: true, message: 'Đã kích hoạt lại thẻ hội viên thành công' });
}

module.exports = {
  listPackages,
  createPackage,
  updatePackage,
  subscribePackage,
  listMembers,
  getMemberDetail,
  renewMember,
  suspendMember,
  reactivateMember,
};
