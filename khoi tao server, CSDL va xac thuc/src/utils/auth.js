'use strict';

const { getDb } = require('../../database/db');
const { parseCookies, sendError } = require('./http');

function getSessionUser(req) {
  const cookies = parseCookies(req);
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const sessionId = bearer || cookies.sc_session;
  if (!sessionId) return null;

  const db = getDb();
  const row = db.prepare(`
    SELECT s.session_id, s.login_time, tk.id_tai_khoan, tk.tai_khoan, tk.trang_thai AS tk_trang_thai,
           u.id_user, u.ho_ten, u.role, u.sdt, u.email, u.avatar, u.chuc_vu, u.ca_lam_viec, u.dang_truc_ca
    FROM HeThongSession s
    JOIN TaiKhoan tk ON tk.id_tai_khoan = s.user_id
    JOIN User u ON u.id_user = tk.id_user
    WHERE s.session_id = ? AND s.logout_time IS NULL
  `).get(sessionId);

  return row || null;
}

function requireAuth(req, res, allowedRoles = null) {
  const user = getSessionUser(req);
  if (!user) {
    sendError(res, 401, 'Vui lòng đăng nhập để tiếp tục');
    return null;
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    sendError(res, 403, 'Bạn không có quyền truy cập chức năng này');
    return null;
  }
  return user;
}

function addNotification(db, userId, title, content) {
  const { formatDateTime } = require('./http');
  db.prepare(
    'INSERT INTO ThongBao (id_user, tieu_de, noi_dung, thoi_gian) VALUES (?, ?, ?, ?)'
  ).run(userId, title, content, formatDateTime(new Date()));
}

module.exports = {
  getSessionUser,
  requireAuth,
  addNotification,
};
