'use strict';

const { getDb, logActivity } = require('../../database/db');
const { readJsonBody, sendJson, sendError, formatDateYMD } = require('../utils/http');
const { requireAuth } = require('../utils/auth');

const SHIFTS = [
  { id: 'morning', label: 'Ca sáng (06:00 - 14:00)', short: 'Ca sáng' },
  { id: 'afternoon', label: 'Ca chiều (14:00 - 22:00)', short: 'Ca chiều' },
  { id: 'evening', label: 'Ca tối tăng cường (17:00 - 22:00)', short: 'Ca tối' },
];

function getWeekDates(anchorYmd) {
  const base = new Date(`${anchorYmd}T00:00:00`);
  const dow = base.getDay();
  const mondayOffset = dow === 0 ? -6 : 1 - dow;
  const monday = new Date(base);
  monday.setDate(base.getDate() + mondayOffset);
  const dates = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    dates.push(formatDateYMD(d));
  }
  return dates;
}

async function getWeekSchedule(req, res, urlObj) {
  const user = requireAuth(req, res, ['Quản lý', 'Nhân viên']);
  if (!user) return;

  const anchor = (urlObj.searchParams.get('date') || formatDateYMD(new Date())).trim();
  const dates = getWeekDates(anchor);
  const db = getDb();

  const staff = db.prepare(`
    SELECT u.id_user, u.ho_ten, u.role, u.chuc_vu, u.ca_lam_viec, u.dang_truc_ca
    FROM User u
    WHERE u.role IN ('Nhân viên', 'Quản lý')
    ORDER BY CASE WHEN u.role = 'Quản lý' THEN 0 ELSE 1 END, u.id_user ASC
  `).all();

  const assignments = db.prepare(`
    SELECT pc.*, u.ho_ten, u.role
    FROM PhanCaTuan pc
    JOIN User u ON u.id_user = pc.id_user
    WHERE pc.ngay >= ? AND pc.ngay <= ?
    ORDER BY pc.ngay ASC, pc.id_phan_ca ASC
  `).all(dates[0], dates[6]);

  return sendJson(res, 200, {
    ok: true,
    dates,
    shifts: SHIFTS,
    staff,
    assignments,
  });
}

async function updateShiftAssignment(req, res) {
  const manager = requireAuth(req, res, ['Quản lý']);
  if (!manager) return;

  const body = await readJsonBody(req);
  const action = String(body.action || 'add'); // add | remove | move
  const ngay = String(body.ngay || '').trim();
  const ca_lam = String(body.ca_lam || '').trim();
  const id_user = Number(body.id_user || 0);

  if (!ngay || !ca_lam || !id_user) {
    return sendError(res, 400, 'Thiếu thông tin ngày, ca làm hoặc nhân viên');
  }

  const db = getDb();
  const emp = db.prepare('SELECT id_user, ho_ten, ca_lam_viec FROM User WHERE id_user = ?').get(id_user);
  if (!emp) return sendError(res, 404, 'Không tìm thấy nhân viên');

  const shiftMeta = SHIFTS.find((s) => s.id === ca_lam || s.label === ca_lam) || { id: ca_lam, label: ca_lam };
  const shiftKey = shiftMeta.id;

  db.exec('BEGIN TRANSACTION');
  try {
    if (action === 'remove') {
      db.prepare('DELETE FROM PhanCaTuan WHERE ngay = ? AND ca_lam = ? AND id_user = ?').run(ngay, shiftKey, id_user);
    } else {
      if (action === 'move' && body.from_ngay && body.from_ca) {
        db.prepare('DELETE FROM PhanCaTuan WHERE ngay = ? AND ca_lam = ? AND id_user = ?').run(
          String(body.from_ngay), String(body.from_ca), id_user
        );
      }
      db.prepare('INSERT OR IGNORE INTO PhanCaTuan (ngay, ca_lam, id_user) VALUES (?, ?, ?)').run(
        ngay, shiftKey, id_user
      );
      db.prepare('UPDATE User SET ca_lam_viec = ? WHERE id_user = ?').run(shiftMeta.label, id_user);
    }
    logActivity(
      db,
      manager,
      action === 'remove' ? 'Gỡ ca trực' : 'Phân ca tuần',
      emp.ho_ten,
      `${ngay} · ${shiftMeta.label}`
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return sendError(res, 500, 'Không thể cập nhật ca trực: ' + err.message);
  }

  return sendJson(res, 200, { ok: true, message: `Đã cập nhật ca trực cho ${emp.ho_ten}` });
}

module.exports = {
  SHIFTS,
  getWeekDates,
  getWeekSchedule,
  updateShiftAssignment,
};
