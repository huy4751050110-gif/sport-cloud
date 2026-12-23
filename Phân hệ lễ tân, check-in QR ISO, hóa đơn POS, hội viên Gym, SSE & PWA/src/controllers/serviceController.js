'use strict';

const { getDb } = require('../../database/db');
const { readJsonBody, sendJson, sendError } = require('../utils/http');
const { requireAuth } = require('../utils/auth');

// DieuKhienDichVu.layDanhSachDichVu
async function listServices(req, res, urlObj) {
  const db = getDb();
  const loai = (urlObj.searchParams.get('loai') || '').trim();
  const onlyActive = urlObj.searchParams.get('active') === '1';

  let sql = 'SELECT * FROM DichVu WHERE 1=1';
  const params = [];
  if (loai && loai !== 'Tất cả') {
    sql += ' AND loai_dich_vu = ?';
    params.push(loai);
  }
  if (onlyActive) {
    sql += " AND trang_thai = 'Đang bán'";
  }
  sql += ' ORDER BY loai_dich_vu ASC, ten_dich_vu ASC';
  const services = db.prepare(sql).all(...params);
  return sendJson(res, 200, { ok: true, services });
}

// DieuKhienDichVu.themDichVu
async function createService(req, res) {
  const user = requireAuth(req, res, ['Quản lý']);
  if (!user) return;

  const body = await readJsonBody(req);
  const ten_dich_vu = String(body.ten_dich_vu || '').trim();
  const loai_dich_vu = String(body.loai_dich_vu || 'Nước uống').trim();
  const don_vi_tinh = String(body.don_vi_tinh || 'Chai').trim();
  const don_gia = Number(body.don_gia || 0);
  const so_luong_ton = Number(body.so_luong_ton ?? 0);

  if (!ten_dich_vu) return sendError(res, 400, 'Tên dịch vụ không được để trống');
  if (don_gia <= 0) return sendError(res, 400, 'Đơn giá dịch vụ phải lớn hơn 0');
  if (so_luong_ton < 0) return sendError(res, 400, 'Số lượng tồn kho không được âm');

  const db = getDb();
  const dup = db.prepare('SELECT id_dich_vu FROM DichVu WHERE lower(ten_dich_vu) = lower(?)').get(ten_dich_vu);
  if (dup) return sendError(res, 409, 'Tên dịch vụ này đã tồn tại');

  const r = db.prepare(`
    INSERT INTO DichVu (ten_dich_vu, loai_dich_vu, don_vi_tinh, don_gia, so_luong_ton, trang_thai)
    VALUES (?, ?, ?, ?, ?, 'Đang bán')
  `).run(ten_dich_vu, loai_dich_vu, don_vi_tinh, don_gia, so_luong_ton);

  const created = db.prepare('SELECT * FROM DichVu WHERE id_dich_vu = ?').get(Number(r.lastInsertRowid));
  return sendJson(res, 201, { ok: true, message: 'Thêm dịch vụ mới thành công', service: created });
}

// DieuKhienDichVu.capNhatDichVu
async function updateService(req, res, id) {
  const user = requireAuth(req, res, ['Quản lý']);
  if (!user) return;

  const idDv = Number(id);
  const db = getDb();
  const existing = db.prepare('SELECT * FROM DichVu WHERE id_dich_vu = ?').get(idDv);
  if (!existing) return sendError(res, 404, 'Không tìm thấy dịch vụ');

  const body = await readJsonBody(req);
  const ten_dich_vu = body.ten_dich_vu !== undefined ? String(body.ten_dich_vu).trim() : existing.ten_dich_vu;
  const loai_dich_vu = body.loai_dich_vu !== undefined ? String(body.loai_dich_vu).trim() : existing.loai_dich_vu;
  const don_vi_tinh = body.don_vi_tinh !== undefined ? String(body.don_vi_tinh).trim() : existing.don_vi_tinh;
  const don_gia = body.don_gia !== undefined ? Number(body.don_gia) : existing.don_gia;
  const add_stock = Number(body.nhap_them || 0);
  const so_luong_ton =
    body.so_luong_ton !== undefined
      ? Number(body.so_luong_ton)
      : existing.so_luong_ton + add_stock;
  const trang_thai = body.trang_thai !== undefined ? String(body.trang_thai).trim() : existing.trang_thai;

  if (!ten_dich_vu) return sendError(res, 400, 'Tên dịch vụ không được trống');
  if (don_gia <= 0) return sendError(res, 400, 'Đơn giá phải lớn hơn 0');
  if (so_luong_ton < 0) return sendError(res, 400, 'Tồn kho không được âm');

  const dup = db.prepare('SELECT id_dich_vu FROM DichVu WHERE lower(ten_dich_vu) = lower(?) AND id_dich_vu != ?').get(ten_dich_vu, idDv);
  if (dup) return sendError(res, 409, 'Tên dịch vụ đã trùng với mục khác');

  db.prepare(`
    UPDATE DichVu
    SET ten_dich_vu = ?, loai_dich_vu = ?, don_vi_tinh = ?, don_gia = ?, so_luong_ton = ?, trang_thai = ?
    WHERE id_dich_vu = ?
  `).run(ten_dich_vu, loai_dich_vu, don_vi_tinh, don_gia, so_luong_ton, trang_thai, idDv);

  const updated = db.prepare('SELECT * FROM DichVu WHERE id_dich_vu = ?').get(idDv);
  return sendJson(res, 200, { ok: true, message: 'Cập nhật dịch vụ & kho hàng thành công', service: updated });
}

// DieuKhienDichVu.xoaDichVu
async function deleteService(req, res, id) {
  const user = requireAuth(req, res, ['Quản lý']);
  if (!user) return;

  const idDv = Number(id);
  const db = getDb();
  const existing = db.prepare('SELECT * FROM DichVu WHERE id_dich_vu = ?').get(idDv);
  if (!existing) return sendError(res, 404, 'Không tìm thấy dịch vụ');

  const usedCount = db.prepare('SELECT COUNT(*) AS c FROM ChiTietHoaDonDichVu WHERE id_dich_vu = ?').get(idDv).c;
  if (usedCount > 0) {
    db.prepare("UPDATE DichVu SET trang_thai = 'Ngừng bán' WHERE id_dich_vu = ?").run(idDv);
    return sendJson(res, 200, {
      ok: true,
      soft_archived: true,
      message: 'Dịch vụ đã phát sinh hóa đơn nên được chuyển sang Ngừng bán để bảo toàn lịch sử doanh thu',
    });
  }

  db.prepare('DELETE FROM DichVu WHERE id_dich_vu = ?').run(idDv);
  return sendJson(res, 200, { ok: true, message: 'Xóa dịch vụ thành công' });
}

module.exports = {
  listServices,
  createService,
  updateService,
  deleteService,
};
