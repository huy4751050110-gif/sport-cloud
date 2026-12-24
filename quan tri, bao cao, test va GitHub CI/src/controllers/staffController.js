'use strict';

const { getDb } = require('../../database/db');
const { hashPassword } = require('../utils/crypto');
const { readJsonBody, sendJson, sendError, isValidEmail, isValidPhone, formatDateTime } = require('../utils/http');
const { requireAuth } = require('../utils/auth');

// DieuKhienNhanVien.layDanhSachNhanVien
async function listStaff(req, res) {
  const manager = requireAuth(req, res, ['Quản lý']);
  if (!manager) return;

  const db = getDb();
  const nowStr = formatDateTime(new Date());
  const rows = db.prepare(`
    SELECT u.id_user, u.ho_ten, u.role, u.sdt, u.email, u.chuc_vu, u.ca_lam_viec, u.dang_truc_ca, u.created_at,
           tk.id_tai_khoan, tk.tai_khoan, tk.so_lan_sai, tk.khoa_den, tk.trang_thai AS tk_trang_thai,
           (SELECT COUNT(*) FROM HoaDon hd WHERE hd.id_nhan_vien = u.id_user) AS so_hoa_don
    FROM User u
    JOIN TaiKhoan tk ON tk.id_user = u.id_user
    WHERE u.role IN ('Nhân viên', 'Quản lý')
    ORDER BY CASE WHEN u.role = 'Quản lý' THEN 0 ELSE 1 END, u.id_user ASC
  `).all();

  const staff = rows.map((r) => ({
    ...r,
    dang_truc_ca: Boolean(r.dang_truc_ca),
    dang_bi_khoa: Boolean(r.khoa_den && r.khoa_den > nowStr),
  }));

  return sendJson(res, 200, { ok: true, staff });
}

// DieuKhienNhanVien.themNhanVien
async function createStaff(req, res) {
  const manager = requireAuth(req, res, ['Quản lý']);
  if (!manager) return;

  const body = await readJsonBody(req);
  const ho_ten = String(body.ho_ten || '').trim();
  const sdt = String(body.sdt || '').replace(/[\s.-]/g, '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const tai_khoan = String(body.tai_khoan || '').trim().toLowerCase();
  const mat_khau = String(body.mat_khau || '');
  const role = body.role === 'Quản lý' ? 'Quản lý' : 'Nhân viên';
  const chuc_vu = String(body.chuc_vu || 'Nhân viên lễ tân').trim();
  const ca_lam_viec = String(body.ca_lam_viec || 'Ca sáng (06:00 - 14:00)').trim();
  const dang_truc_ca = body.dang_truc_ca ? 1 : 0;

  if (!ho_ten || !tai_khoan || !mat_khau) {
    return sendError(res, 400, 'Vui lòng nhập đầy đủ Họ tên, Tài khoản và Mật khẩu');
  }
  if (!isValidPhone(sdt)) return sendError(res, 400, 'Số điện thoại nhân viên không hợp lệ');
  if (!isValidEmail(email)) return sendError(res, 400, 'Email nhân viên không hợp lệ');
  if (mat_khau.length < 6) return sendError(res, 400, 'Mật khẩu phải có tối thiểu 6 ký tự');

  const db = getDb();
  const dupTk = db.prepare('SELECT id_tai_khoan FROM TaiKhoan WHERE lower(tai_khoan) = lower(?)').get(tai_khoan);
  if (dupTk) return sendError(res, 409, 'Tên tài khoản nhân viên đã tồn tại');

  const dupUser = db.prepare('SELECT id_user FROM User WHERE sdt = ? OR lower(email) = ?').get(sdt, email);
  if (dupUser) return sendError(res, 409, 'Số điện thoại hoặc Email này đã được sử dụng');

  const nowStr = formatDateTime(new Date());
  db.exec('BEGIN TRANSACTION');
  try {
    const r = db.prepare(`
      INSERT INTO User (ho_ten, role, sdt, email, chuc_vu, ca_lam_viec, dang_truc_ca, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(ho_ten, role, sdt, email, chuc_vu, ca_lam_viec, dang_truc_ca, nowStr);
    const idUser = Number(r.lastInsertRowid);
    db.prepare('INSERT INTO TaiKhoan (tai_khoan, mat_khau, id_user) VALUES (?, ?, ?)').run(
      tai_khoan, hashPassword(mat_khau), idUser
    );
    db.exec('COMMIT');
    return sendJson(res, 201, { ok: true, message: 'Thêm nhân viên thành công', id_user: idUser });
  } catch (err) {
    db.exec('ROLLBACK');
    return sendError(res, 500, 'Lỗi thêm nhân viên: ' + err.message);
  }
}

// DieuKhienNhanVien.capNhatNhanVien
async function updateStaff(req, res, id) {
  const manager = requireAuth(req, res, ['Quản lý']);
  if (!manager) return;

  const idUser = Number(id);
  const db = getDb();
  const existing = db.prepare(`
    SELECT u.*, tk.id_tai_khoan, tk.tai_khoan
    FROM User u JOIN TaiKhoan tk ON tk.id_user = u.id_user
    WHERE u.id_user = ?
  `).get(idUser);
  if (!existing) return sendError(res, 404, 'Không tìm thấy nhân viên');

  const body = await readJsonBody(req);
  const ho_ten = body.ho_ten !== undefined ? String(body.ho_ten).trim() : existing.ho_ten;
  const sdt = body.sdt !== undefined ? String(body.sdt).replace(/[\s.-]/g, '').trim() : existing.sdt;
  const email = body.email !== undefined ? String(body.email).trim().toLowerCase() : existing.email;
  const chuc_vu = body.chuc_vu !== undefined ? String(body.chuc_vu).trim() : existing.chuc_vu;
  const ca_lam_viec = body.ca_lam_viec !== undefined ? String(body.ca_lam_viec).trim() : existing.ca_lam_viec;
  const dang_truc_ca = body.dang_truc_ca !== undefined ? (body.dang_truc_ca ? 1 : 0) : existing.dang_truc_ca;
  const role = body.role !== undefined ? (body.role === 'Quản lý' ? 'Quản lý' : 'Nhân viên') : existing.role;
  const tai_khoan = body.tai_khoan !== undefined ? String(body.tai_khoan).trim().toLowerCase() : existing.tai_khoan;

  if (!ho_ten) return sendError(res, 400, 'Họ tên không được trống');
  if (!isValidPhone(sdt)) return sendError(res, 400, 'Số điện thoại không hợp lệ');
  if (!isValidEmail(email)) return sendError(res, 400, 'Email không hợp lệ');

  const dupTk = db.prepare('SELECT id_tai_khoan FROM TaiKhoan WHERE lower(tai_khoan) = lower(?) AND id_user != ?').get(tai_khoan, idUser);
  if (dupTk) return sendError(res, 409, 'Tên đăng nhập bị trùng với tài khoản khác');

  db.exec('BEGIN TRANSACTION');
  try {
    db.prepare(`
      UPDATE User SET ho_ten = ?, role = ?, sdt = ?, email = ?, chuc_vu = ?, ca_lam_viec = ?, dang_truc_ca = ?
      WHERE id_user = ?
    `).run(ho_ten, role, sdt, email, chuc_vu, ca_lam_viec, dang_truc_ca, idUser);

    db.prepare('UPDATE TaiKhoan SET tai_khoan = ? WHERE id_user = ?').run(tai_khoan, idUser);

    if (body.unlock) {
      db.prepare('UPDATE TaiKhoan SET so_lan_sai = 0, khoa_den = NULL WHERE id_user = ?').run(idUser);
    }
    if (body.mat_khau_moi && String(body.mat_khau_moi).length >= 6) {
      db.prepare('UPDATE TaiKhoan SET mat_khau = ?, so_lan_sai = 0, khoa_den = NULL WHERE id_user = ?').run(
        hashPassword(String(body.mat_khau_moi)), idUser
      );
    }
    db.exec('COMMIT');
    return sendJson(res, 200, { ok: true, message: 'Cập nhật thông tin nhân viên thành công' });
  } catch (err) {
    db.exec('ROLLBACK');
    return sendError(res, 500, 'Lỗi cập nhật nhân viên: ' + err.message);
  }
}

// DieuKhienNhanVien.xoaNhanVien (checks active shift & unfinished invoices per report!)
async function deleteStaff(req, res, id) {
  const manager = requireAuth(req, res, ['Quản lý']);
  if (!manager) return;

  const idUser = Number(id);
  if (idUser === manager.id_user) {
    return sendError(res, 400, 'Không thể tự xóa tài khoản Quản lý đang đăng nhập');
  }

  const db = getDb();
  const target = db.prepare('SELECT * FROM User WHERE id_user = ?').get(idUser);
  if (!target) return sendError(res, 404, 'Không tìm thấy nhân viên');

  if (target.dang_truc_ca) {
    return sendError(res, 409, 'Không thể xóa nhân viên đang trong ca làm');
  }

  const pendingInv = db.prepare(
    "SELECT COUNT(*) AS c FROM HoaDon WHERE id_nhan_vien = ? AND trang_thai = 'Chưa thanh toán'"
  ).get(idUser).c;
  if (pendingInv > 0) {
    return sendError(res, 409, `Không thể xóa nhân viên đang có ${pendingInv} hóa đơn chưa hoàn tất`);
  }

  db.prepare('DELETE FROM User WHERE id_user = ?').run(idUser);
  return sendJson(res, 200, { ok: true, message: 'Xóa nhân viên thành công' });
}

module.exports = {
  listStaff,
  createStaff,
  updateStaff,
  deleteStaff,
};
