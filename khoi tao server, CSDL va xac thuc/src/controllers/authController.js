'use strict';

const { getDb } = require('../../database/db');
const { hashPassword, verifyPassword, generateSessionId, generateOtp } = require('../utils/crypto');
const {
  readJsonBody,
  sendJson,
  sendError,
  sendCookieHeader,
  isValidEmail,
  isValidPhone,
  formatDateTime,
  formatDateYMD,
} = require('../utils/http');
const { getSessionUser, requireAuth } = require('../utils/auth');
const rate = require('../utils/ratelimit');

// OTP is returned in the response only in demo/dev mode (never when NODE_ENV=production unless SC_DEMO=1).
const isDemoMode = () => process.env.SC_DEMO === '1' || process.env.NODE_ENV !== 'production';

function buildUserPayload(db, u) {
  // Auto-refresh expired membership status
  const today = formatDateYMD(new Date());
  db.prepare(`
    UPDATE HoiVien SET trang_thai = 'Hết hạn'
    WHERE id_user = ? AND trang_thai = 'Đang hoạt động' AND ngay_het_han < ?
  `).run(u.id_user, today);

  const membership = db.prepare('SELECT * FROM HoiVien WHERE id_user = ?').get(u.id_user) || null;
  const unread = db.prepare('SELECT COUNT(*) AS c FROM ThongBao WHERE id_user = ? AND da_doc = 0').get(u.id_user)?.c || 0;

  return {
    id_user: u.id_user,
    id_tai_khoan: u.id_tai_khoan,
    tai_khoan: u.tai_khoan,
    ho_ten: u.ho_ten,
    role: u.role,
    sdt: u.sdt,
    email: u.email,
    avatar: u.avatar || '',
    chuc_vu: u.chuc_vu || '',
    ca_lam_viec: u.ca_lam_viec || '',
    dang_truc_ca: Boolean(u.dang_truc_ca),
    membership,
    unread_notifications: unread,
  };
}

// DieuKhienDangNhap.dangKyTaiKhoan
async function register(req, res) {
  const body = await readJsonBody(req);
  const ho_ten = String(body.ho_ten || '').trim();
  const sdt = String(body.sdt || '').replace(/[\s.-]/g, '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const tai_khoan = String(body.tai_khoan || '').trim().toLowerCase() || sdt;
  const mat_khau = String(body.mat_khau || '');
  const nhap_lai_mat_khau = String(body.nhap_lai_mat_khau || mat_khau);

  const errors = {};
  if (!ho_ten || ho_ten.length < 2) errors.ho_ten = 'Vui lòng nhập họ tên hợp lệ (tối thiểu 2 ký tự)';
  if (!isValidPhone(sdt)) errors.sdt = 'Số điện thoại không đúng định dạng Việt Nam (10-11 chữ số)';
  if (!isValidEmail(email)) errors.email = 'Địa chỉ email không đúng định dạng';
  if (!tai_khoan || tai_khoan.length < 3) errors.tai_khoan = 'Tên đăng nhập phải có ít nhất 3 ký tự';
  if (mat_khau.length < 6) errors.mat_khau = 'Mật khẩu phải có ít nhất 6 ký tự';
  if (mat_khau !== nhap_lai_mat_khau) errors.nhap_lai_mat_khau = 'Mật khẩu nhập lại không khớp';

  if (Object.keys(errors).length > 0) {
    return sendError(res, 400, 'Thông tin đăng ký chưa hợp lệ', errors);
  }

  const db = getDb();
  const dupUser = db.prepare('SELECT id_user FROM User WHERE sdt = ? OR lower(email) = ?').get(sdt, email);
  if (dupUser) {
    return sendError(res, 409, 'Số điện thoại hoặc Email này đã được sử dụng');
  }
  const dupAccount = db.prepare('SELECT id_tai_khoan FROM TaiKhoan WHERE lower(tai_khoan) = ?').get(tai_khoan);
  if (dupAccount) {
    return sendError(res, 409, 'Tên đăng nhập này đã tồn tại, vui lòng chọn tên khác');
  }

  const nowStr = formatDateTime(new Date());
  db.exec('BEGIN TRANSACTION');
  try {
    const userRes = db.prepare(`
      INSERT INTO User (ho_ten, role, sdt, email, created_at)
      VALUES (?, 'Khách hàng', ?, ?, ?)
    `).run(ho_ten, sdt, email, nowStr);
    const idUser = Number(userRes.lastInsertRowid);
    db.prepare('INSERT INTO TaiKhoan (tai_khoan, mat_khau, id_user) VALUES (?, ?, ?)').run(
      tai_khoan, hashPassword(mat_khau), idUser
    );
    db.exec('COMMIT');
    return sendJson(res, 201, {
      ok: true,
      message: 'Đăng ký thành công! Vui lòng đăng nhập để sử dụng hệ thống.',
      tai_khoan,
    });
  } catch (err) {
    db.exec('ROLLBACK');
    return sendError(res, 500, 'Không thể tạo tài khoản: ' + err.message);
  }
}

// DieuKhienDangNhap.dangNhap / xacThucNhanVien
async function login(req, res) {
  const body = await readJsonBody(req);
  const identifier = String(body.tai_khoan || body.identifier || '').trim();
  const mat_khau = String(body.mat_khau || '');

  const ipKey = `login:${rate.clientIp(req)}`;
  if (rate.peek(ipKey, rate.LIMITS.loginFailMax, rate.LIMITS.loginWindowMs)) {
    return sendError(res, 429, 'Quá nhiều lần đăng nhập sai từ thiết bị này, vui lòng thử lại sau ít phút');
  }

  if (!identifier || !mat_khau) {
    return sendError(res, 400, 'Vui lòng nhập đầy đủ thông tin đăng nhập');
  }

  const db = getDb();
  const cleanPhone = identifier.replace(/[\s.-]/g, '');
  const account = db.prepare(`
    SELECT tk.*, u.ho_ten, u.role, u.sdt, u.email, u.avatar, u.chuc_vu, u.ca_lam_viec, u.dang_truc_ca
    FROM TaiKhoan tk
    JOIN User u ON u.id_user = tk.id_user
    WHERE lower(tk.tai_khoan) = lower(?) OR u.sdt = ? OR lower(u.email) = lower(?)
  `).get(identifier, cleanPhone, identifier);

  if (!account) {
    rate.hit(ipKey, rate.LIMITS.loginFailMax, rate.LIMITS.loginWindowMs);
    return sendError(res, 401, 'Tài khoản hoặc mật khẩu không chính xác');
  }

  const now = new Date();
  const nowStr = formatDateTime(now);
  if (account.khoa_den && account.khoa_den > nowStr) {
    return sendError(
      res,
      423,
      'Tài khoản tạm thời bị khóa do nhập sai quá nhiều lần, vui lòng liên hệ Quản lý',
      { khoa_den: account.khoa_den }
    );
  }

  if (!verifyPassword(mat_khau, account.mat_khau)) {
    rate.hit(ipKey, rate.LIMITS.loginFailMax, rate.LIMITS.loginWindowMs);
    const newFails = (account.so_lan_sai || 0) + 1;
    if (newFails >= 5) {
      const lockUntil = new Date(now.getTime() + 30 * 60 * 1000);
      const lockStr = formatDateTime(lockUntil);
      db.prepare('UPDATE TaiKhoan SET so_lan_sai = ?, khoa_den = ? WHERE id_tai_khoan = ?').run(
        newFails, lockStr, account.id_tai_khoan
      );
      return sendError(
        res,
        423,
        'Tài khoản tạm thời bị khóa do nhập sai quá nhiều lần, vui lòng liên hệ Quản lý',
        { khoa_den: lockStr }
      );
    }
    db.prepare('UPDATE TaiKhoan SET so_lan_sai = ? WHERE id_tai_khoan = ?').run(newFails, account.id_tai_khoan);
    const remaining = 5 - newFails;
    return sendError(
      res,
      401,
      account.role === 'Nhân viên'
        ? `Tên đăng nhập hoặc mật khẩu không đúng (còn ${remaining} lần thử trước khi tạm khóa 30 phút)`
        : 'Tài khoản hoặc mật khẩu không chính xác'
    );
  }

  // Success: reset fail count, create HeThongSession
  db.prepare('UPDATE TaiKhoan SET so_lan_sai = 0, khoa_den = NULL WHERE id_tai_khoan = ?').run(account.id_tai_khoan);
  const sessionId = generateSessionId();
  db.prepare('INSERT INTO HeThongSession (session_id, user_id, login_time) VALUES (?, ?, ?)').run(
    sessionId, account.id_tai_khoan, nowStr
  );

  const userPayload = buildUserPayload(db, account);
  return sendJson(
    res,
    200,
    { ok: true, message: 'Đăng nhập thành công', session_id: sessionId, user: userPayload },
    { 'Set-Cookie': sendCookieHeader('sc_session', sessionId) }
  );
}

// DieuKhienDangNhap.dangXuat
async function logout(req, res) {
  const user = getSessionUser(req);
  if (user) {
    const db = getDb();
    db.prepare('UPDATE HeThongSession SET logout_time = ? WHERE session_id = ?').run(
      formatDateTime(new Date()), user.session_id
    );
  }
  return sendJson(
    res,
    200,
    { ok: true, message: 'Đã đăng xuất khỏi hệ thống' },
    { 'Set-Cookie': sendCookieHeader('sc_session', '', 0) }
  );
}

async function me(req, res) {
  const user = getSessionUser(req);
  if (!user) {
    return sendJson(res, 200, { ok: true, user: null });
  }
  const db = getDb();
  return sendJson(res, 200, { ok: true, user: buildUserPayload(db, user) });
}

async function updateProfile(req, res) {
  const user = requireAuth(req, res);
  if (!user) return;

  const body = await readJsonBody(req);
  const ho_ten = String(body.ho_ten || '').trim();
  const sdt = String(body.sdt || '').replace(/[\s.-]/g, '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const avatar = String(body.avatar || '').trim().slice(0, 300);

  if (!ho_ten || ho_ten.length < 2) return sendError(res, 400, 'Họ tên không được để trống');
  if (!isValidPhone(sdt)) return sendError(res, 400, 'Số điện thoại không hợp lệ');
  if (!isValidEmail(email)) return sendError(res, 400, 'Email không hợp lệ');

  const db = getDb();
  const dup = db.prepare(
    'SELECT id_user FROM User WHERE (sdt = ? OR lower(email) = ?) AND id_user != ?'
  ).get(sdt, email, user.id_user);
  if (dup) return sendError(res, 409, 'Số điện thoại hoặc Email đã thuộc tài khoản khác');

  db.prepare('UPDATE User SET ho_ten = ?, sdt = ?, email = ?, avatar = ? WHERE id_user = ?').run(
    ho_ten, sdt, email, avatar, user.id_user
  );

  const updated = db.prepare(`
    SELECT tk.id_tai_khoan, tk.tai_khoan, u.*
    FROM User u JOIN TaiKhoan tk ON tk.id_user = u.id_user
    WHERE u.id_user = ?
  `).get(user.id_user);

  return sendJson(res, 200, {
    ok: true,
    message: 'Cập nhật thông tin cá nhân thành công',
    user: buildUserPayload(db, updated),
  });
}

// DieuKhienDoiMatKhau.doiMatKhau
async function changePassword(req, res) {
  const user = requireAuth(req, res);
  if (!user) return;

  const body = await readJsonBody(req);
  const mk_cu = String(body.mat_khau_cu || '');
  const mk_moi = String(body.mat_khau_moi || '');
  const xac_nhan = String(body.xac_nhan_mat_khau || '');

  if (!mk_cu || !mk_moi) return sendError(res, 400, 'Vui lòng nhập đầy đủ mật khẩu cũ và mật khẩu mới');
  if (mk_moi.length < 6) return sendError(res, 400, 'Mật khẩu mới phải có tối thiểu 6 ký tự');
  if (mk_moi !== xac_nhan) return sendError(res, 400, 'Xác nhận mật khẩu mới không khớp');

  const db = getDb();
  const tk = db.prepare('SELECT * FROM TaiKhoan WHERE id_tai_khoan = ?').get(user.id_tai_khoan);
  if (!verifyPassword(mk_cu, tk.mat_khau)) {
    return sendError(res, 400, 'Mật khẩu cũ không đúng');
  }

  db.prepare('UPDATE TaiKhoan SET mat_khau = ? WHERE id_tai_khoan = ?').run(
    hashPassword(mk_moi), user.id_tai_khoan
  );
  return sendJson(res, 200, { ok: true, message: 'Đổi mật khẩu thành công' });
}

// Forgot password flow (OTP generation & reset)
async function forgotPassword(req, res) {
  const body = await readJsonBody(req);
  const identifier = String(body.identifier || '').trim();
  if (!identifier) return sendError(res, 400, 'Vui lòng nhập Email hoặc Số điện thoại đã đăng ký');
  if (!rate.hit(`otp:${rate.clientIp(req)}`, rate.LIMITS.otpMax, rate.LIMITS.otpWindowMs).allowed) {
    return sendError(res, 429, 'Bạn đã yêu cầu mã OTP quá nhiều lần, vui lòng thử lại sau 10 phút');
  }

  const db = getDb();
  const cleanPhone = identifier.replace(/[\s.-]/g, '');
  const acc = db.prepare(`
    SELECT tk.id_tai_khoan, u.ho_ten, u.email, u.sdt
    FROM TaiKhoan tk JOIN User u ON u.id_user = tk.id_user
    WHERE lower(u.email) = lower(?) OR u.sdt = ? OR lower(tk.tai_khoan) = lower(?)
  `).get(identifier, cleanPhone, identifier);

  if (!acc) return sendError(res, 404, 'Không tìm thấy tài khoản tương ứng với thông tin đã nhập');

  const otp = generateOtp();
  const exp = formatDateTime(new Date(Date.now() + 10 * 60 * 1000));
  db.prepare('INSERT INTO MaKhoiPhuc (id_tai_khoan, ma_otp, het_han) VALUES (?, ?, ?)').run(
    acc.id_tai_khoan, otp, exp
  );

  // No SMTP/SMS gateway is wired: the code is written to the server log as the "delivery channel".
  console.log(`[OTP simulated delivery] ${acc.email} / ${acc.sdt}: ${otp}`);
  const payload = { ok: true, message: `Đã gửi mã xác thực OTP tới ${acc.email} / ${acc.sdt} (hiệu lực 10 phút).` };
  if (isDemoMode()) payload.demo_otp = otp;
  return sendJson(res, 200, payload);
}

async function resetPassword(req, res) {
  const body = await readJsonBody(req);
  const identifier = String(body.identifier || '').trim();
  const ma_otp = String(body.ma_otp || '').trim();
  const mat_khau_moi = String(body.mat_khau_moi || '');
  const xac_nhan = String(body.xac_nhan_mat_khau || mat_khau_moi);

  if (!rate.hit(`otpv:${rate.clientIp(req)}`, 10, rate.LIMITS.otpWindowMs).allowed) {
    return sendError(res, 429, 'Quá nhiều lần thử mã OTP, vui lòng thử lại sau 10 phút');
  }

  if (!identifier || !ma_otp || !mat_khau_moi) {
    return sendError(res, 400, 'Vui lòng nhập đầy đủ thông tin khôi phục');
  }
  if (mat_khau_moi.length < 6) return sendError(res, 400, 'Mật khẩu mới phải có ít nhất 6 ký tự');
  if (mat_khau_moi !== xac_nhan) return sendError(res, 400, 'Xác nhận mật khẩu không khớp');

  const db = getDb();
  const cleanPhone = identifier.replace(/[\s.-]/g, '');
  const acc = db.prepare(`
    SELECT tk.id_tai_khoan
    FROM TaiKhoan tk JOIN User u ON u.id_user = tk.id_user
    WHERE lower(u.email) = lower(?) OR u.sdt = ? OR lower(tk.tai_khoan) = lower(?)
  `).get(identifier, cleanPhone, identifier);
  if (!acc) return sendError(res, 404, 'Tài khoản không tồn tại');

  const nowStr = formatDateTime(new Date());
  const otpRow = db.prepare(`
    SELECT * FROM MaKhoiPhuc
    WHERE id_tai_khoan = ? AND ma_otp = ? AND da_dung = 0 AND het_han >= ?
    ORDER BY id DESC LIMIT 1
  `).get(acc.id_tai_khoan, ma_otp, nowStr);

  if (!otpRow) return sendError(res, 400, 'Mã OTP không chính xác hoặc đã hết hạn');

  db.prepare('UPDATE MaKhoiPhuc SET da_dung = 1 WHERE id = ?').run(otpRow.id);
  db.prepare('UPDATE TaiKhoan SET mat_khau = ?, so_lan_sai = 0, khoa_den = NULL WHERE id_tai_khoan = ?').run(
    hashPassword(mat_khau_moi), acc.id_tai_khoan
  );

  return sendJson(res, 200, { ok: true, message: 'Khôi phục mật khẩu thành công! Bạn có thể đăng nhập ngay.' });
}

async function listNotifications(req, res) {
  const user = requireAuth(req, res);
  if (!user) return;
  const db = getDb();
  const rows = db.prepare('SELECT * FROM ThongBao WHERE id_user = ? ORDER BY id_thong_bao DESC LIMIT 30').all(user.id_user);
  return sendJson(res, 200, { ok: true, notifications: rows });
}

async function markAllNotificationsRead(req, res) {
  const user = requireAuth(req, res);
  if (!user) return;
  const db = getDb();
  db.prepare('UPDATE ThongBao SET da_doc = 1 WHERE id_user = ?').run(user.id_user);
  return sendJson(res, 200, { ok: true });
}

module.exports = {
  register,
  login,
  logout,
  me,
  updateProfile,
  changePassword,
  forgotPassword,
  resetPassword,
  listNotifications,
  markAllNotificationsRead,
};
