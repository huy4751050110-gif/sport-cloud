'use strict';

const { getDb, purgeExpiredHolds, logActivity } = require('../../database/db');
const { computeDiscount } = require('./extraController');
const vnpay = require('../utils/vnpay');
const rate = require('../utils/ratelimit');
const { generateCode } = require('../utils/crypto');
const { readJsonBody, sendJson, sendError, formatDateYMD, formatDateTime, parsePaging, pagedMeta } = require('../utils/http');
const { requireAuth, addNotification } = require('../utils/auth');

// DieuKhienHoaDon.xuLyThanhToan (Customer pays for held/pending bookings)
async function payBookings(req, res) {
  const user = requireAuth(req, res);
  if (!user) return;

  const body = await readJsonBody(req);
  const bookingIds = Array.isArray(body.booking_ids) ? body.booking_ids.map(Number) : [];
  const phuong_thuc = String(body.phuong_thuc || 'VNPAY').trim();
  const hinh_thuc = body.hinh_thuc === 'deposit' ? 'deposit' : 'full'; // full 100% or deposit 30%
  const ma_giam_gia = String(body.ma_giam_gia || '').trim();
  const simulate_fail = Boolean(body.simulate_fail);

  if (bookingIds.length === 0) {
    return sendError(res, 400, 'Không có đơn đặt nào để thanh toán');
  }

  const db = getDb();
  purgeExpiredHolds(db);

  const placeholders = bookingIds.map(() => '?').join(',');
  const rows = db.prepare(`
    SELECT ld.*, s.ten_san, kg.gio_bat_dau, kg.gio_ket_thuc
    FROM LichDat ld
    JOIN SanBai s ON s.id_san = ld.id_san
    JOIN KhungGio_Gia kg ON kg.id_khung_gio = ld.id_khung_gio
    WHERE ld.id_lich_dat IN (${placeholders})
  `).all(...bookingIds);

  if (rows.length !== bookingIds.length) {
    return sendError(res, 404, 'Một số đơn đặt không tồn tại');
  }

  const isStaff = user.role === 'Nhân viên' || user.role === 'Quản lý';
  const nowStr = formatDateTime(new Date());
  for (const r of rows) {
    if (!isStaff && r.id_user !== user.id_user) {
      return sendError(res, 403, 'Bạn không có quyền thanh toán đơn này');
    }
    if (r.trang_thai === 'Đã hủy' || (r.hold_expires_at && r.hold_expires_at < nowStr && r.trang_thai !== 'Đã xác nhận')) {
      return sendError(res, 410, 'Thanh toán thất bại / Hết hạn giữ ca 5 phút. Khung giờ đã được giải phóng.');
    }
  }

  if (simulate_fail) {
    return sendError(res, 402, 'Giao dịch qua cổng thanh toán thất bại (mô phỏng lỗi). Vui lòng chọn lại phương thức hoặc thử lại.');
  }

  const today = formatDateYMD(new Date());
  const isCashCounter = phuong_thuc === 'Tiền mặt';
  const newStatus = isCashCounter ? 'Chờ duyệt' : 'Đã xác nhận';
  const invoiceIds = [];

  const subtotalAll = rows.reduce((s, r) => s + Number(r.tong_tien), 0);
  const discountInfo = computeDiscount(db, user, subtotalAll, ma_giam_gia);
  if (ma_giam_gia && discountInfo.voucher_error) {
    return sendError(res, 400, discountInfo.voucher_error);
  }
  const discountRatio = subtotalAll > 0 ? discountInfo.total_discount / subtotalAll : 0;

  db.exec('BEGIN TRANSACTION');
  try {
    if (discountInfo.voucher) {
      db.prepare('UPDATE MaGiamGia SET da_dung = da_dung + 1 WHERE id_ma = ?').run(discountInfo.voucher.id_ma);
    }
    for (const r of rows) {
      const discountedPrice = Math.max(0, Math.round(Number(r.tong_tien) * (1 - discountRatio)));
      const amountNow = isCashCounter
        ? 0
        : hinh_thuc === 'deposit'
          ? Math.round(discountedPrice * 0.3)
          : discountedPrice;

      db.prepare(`
        UPDATE LichDat
        SET trang_thai = ?, phuong_thuc_tt = ?, tong_tien = ?, tien_coc = ?, hold_expires_at = NULL
        WHERE id_lich_dat = ?
      `).run(newStatus, phuong_thuc, discountedPrice, amountNow, r.id_lich_dat);

      const maHd = generateCode('HD');
      const hdStatus = isCashCounter ? 'Chưa thanh toán' : 'Đã thanh toán';
      const discountTag = discountInfo.total_discount > 0
        ? ` [Giảm ${discountInfo.total_discount.toLocaleString('vi-VN')}đ${discountInfo.voucher ? ' mã ' + discountInfo.voucher.ma_code : ''}${discountInfo.member_perk_label ? ' ' + discountInfo.member_perk_label : ''}]`
        : '';
      const hdRes = db.prepare(`
        INSERT INTO HoaDon (ma_hoa_don, id_lich_dat, id_nhan_vien, loai_hoa_don, ten_khach, thoi_gian_tao, tong_tien, phuong_thuc_tt, trang_thai, ghi_chu)
        VALUES (?, ?, ?, 'Thuê sân', ?, ?, ?, ?, ?, ?)
      `).run(
        maHd,
        r.id_lich_dat,
        isStaff ? user.id_user : null,
        r.ten_khach_le || user.ho_ten,
        nowStr,
        isCashCounter ? discountedPrice : amountNow,
        phuong_thuc,
        hdStatus,
        `${hinh_thuc === 'deposit' ? 'Đặt cọc 30%' : 'Thanh toán đủ'} lịch ${r.ma_dat_san} (${r.ten_san})${discountTag}`
      );
      const idHd = Number(hdRes.lastInsertRowid);
      invoiceIds.push(idHd);

      if (!isCashCounter && amountNow > 0) {
        db.prepare(`
          INSERT INTO DoanhThu (id_hoa_don, nguon_thu, id_san, tong_tien, ngay_tinh, ghi_chu)
          VALUES (?, 'Thuê sân', ?, ?, ?, ?)
        `).run(idHd, r.id_san, amountNow, today, `Thanh toán ${phuong_thuc} - ${r.ma_dat_san}${discountTag}`);
      }

      addNotification(
        db,
        r.id_user,
        isCashCounter ? `Đơn ${r.ma_dat_san} đang chờ lễ tân duyệt` : `Thanh toán thành công ${r.ma_dat_san}`,
        isCashCounter
          ? `${r.ten_san} ngày ${r.ngay_dat} (${r.gio_bat_dau}-${r.gio_ket_thuc}) - thanh toán tại sân.`
          : `${r.ten_san} ngày ${r.ngay_dat} (${r.gio_bat_dau}-${r.gio_ket_thuc}) đã xác nhận. Mã QR check-in: ${r.ma_qr}`
      );
      logActivity(
        db,
        user,
        isCashCounter ? 'Đặt sân chờ duyệt' : 'Thanh toán đặt sân',
        r.ma_dat_san,
        `${r.ten_san} (${r.ngay_dat} ${r.gio_bat_dau}) · ${phuong_thuc} · ${amountNow.toLocaleString('vi-VN')}đ`
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return sendError(res, 500, 'Lỗi xử lý thanh toán: ' + err.message);
  }

  const updatedBookings = db.prepare(`
    SELECT ld.*, s.ten_san, s.vi_tri, kg.gio_bat_dau, kg.gio_ket_thuc
    FROM LichDat ld
    JOIN SanBai s ON s.id_san = ld.id_san
    JOIN KhungGio_Gia kg ON kg.id_khung_gio = ld.id_khung_gio
    WHERE ld.id_lich_dat IN (${placeholders})
  `).all(...bookingIds);

  return sendJson(res, 200, {
    ok: true,
    message: isCashCounter
      ? 'Đã gửi yêu cầu đặt sân (thanh toán tại sân). Lễ tân sẽ duyệt trong ít phút!'
      : 'Thanh toán thành công! Mã QR check-in đã sẵn sàng.',
    bookings: updatedBookings,
    invoice_ids: invoiceIds,
  });
}

// DieuKhienHoaDon.themDichVuVaoHoaDon (Staff POS extra service invoice + inventory deduction)
async function createServiceInvoice(req, res) {
  const staff = requireAuth(req, res, ['Nhân viên', 'Quản lý']);
  if (!staff) return;

  const body = await readJsonBody(req);
  const id_lich_dat = body.id_lich_dat ? Number(body.id_lich_dat) : null;
  const ten_khach_input = String(body.ten_khach || '').trim();
  const phuong_thuc_tt = String(body.phuong_thuc_tt || 'Tiền mặt').trim();
  const ghi_chu = String(body.ghi_chu || '').trim();
  const items = Array.isArray(body.items) ? body.items : [];

  if (items.length === 0) {
    return sendError(res, 400, 'Vui lòng chọn ít nhất 1 dịch vụ hoặc đồ uống');
  }

  const db = getDb();
  let idSan = null;
  let guestName = ten_khach_input || 'Khách lẻ';
  let noteSuffix = 'Khách lẻ tại quầy';

  if (id_lich_dat) {
    const bk = db.prepare(`
      SELECT ld.*, s.ten_san, u.ho_ten
      FROM LichDat ld
      JOIN SanBai s ON s.id_san = ld.id_san
      JOIN User u ON u.id_user = ld.id_user
      WHERE ld.id_lich_dat = ?
    `).get(id_lich_dat);
    if (!bk) return sendError(res, 404, 'Không tìm thấy sân/lịch đặt được chọn');
    idSan = bk.id_san;
    guestName = bk.ten_khach_le || bk.ho_ten;
    noteSuffix = `${bk.ten_san} (${bk.ma_dat_san})`;
  }

  const nowStr = formatDateTime(new Date());
  const today = formatDateYMD(new Date());
  let totalAmount = 0;
  const resolvedItems = [];

  db.exec('BEGIN IMMEDIATE');
  try {
    for (const item of items) {
      const idDv = Number(item.id_dich_vu);
      const qty = Number(item.so_luong);
      if (!idDv || !Number.isInteger(qty) || qty <= 0) {
        throw new Error('Số lượng dịch vụ phải là số nguyên dương');
      }
      const dv = db.prepare('SELECT * FROM DichVu WHERE id_dich_vu = ?').get(idDv);
      if (!dv) throw new Error(`Dịch vụ #${idDv} không tồn tại`);
      if (dv.so_luong_ton < qty) {
        throw new Error(`"${dv.ten_dich_vu}" không đủ tồn kho (còn ${dv.so_luong_ton} ${dv.don_vi_tinh})`);
      }
      totalAmount += Number(dv.don_gia) * qty;
      resolvedItems.push({ dv, qty });
    }

    const maHd = generateCode('HD-DV');
    const hdRes = db.prepare(`
      INSERT INTO HoaDon (ma_hoa_don, id_lich_dat, id_nhan_vien, loai_hoa_don, ten_khach, thoi_gian_tao, tong_tien, phuong_thuc_tt, trang_thai, ghi_chu)
      VALUES (?, ?, ?, 'Dịch vụ', ?, ?, ?, ?, 'Đã thanh toán', ?)
    `).run(maHd, id_lich_dat, staff.id_user, guestName, nowStr, totalAmount, phuong_thuc_tt, ghi_chu || `Dịch vụ phát sinh - ${noteSuffix}`);
    const idHoaDon = Number(hdRes.lastInsertRowid);

    const insertDetail = db.prepare(
      'INSERT INTO ChiTietHoaDonDichVu (id_hoa_don, id_dich_vu, so_luong, don_gia) VALUES (?, ?, ?, ?)'
    );
    const deductStock = db.prepare('UPDATE DichVu SET so_luong_ton = so_luong_ton - ? WHERE id_dich_vu = ?');

    for (const { dv, qty } of resolvedItems) {
      insertDetail.run(idHoaDon, dv.id_dich_vu, qty, dv.don_gia);
      deductStock.run(qty, dv.id_dich_vu);
    }

    db.prepare(`
      INSERT INTO DoanhThu (id_hoa_don, nguon_thu, id_san, tong_tien, ngay_tinh, ghi_chu)
      VALUES (?, 'Dịch vụ', ?, ?, ?, ?)
    `).run(idHoaDon, idSan, totalAmount, today, `Hóa đơn ${maHd} - ${noteSuffix}`);

    logActivity(db, staff, 'Hóa đơn dịch vụ POS', maHd, `${guestName} · ${totalAmount.toLocaleString('vi-VN')}đ (${resolvedItems.length} món)`);

    db.exec('COMMIT');

    const invoice = getInvoiceWithItems(db, idHoaDon);
    return sendJson(res, 201, {
      ok: true,
      message: 'Thanh toán & tạo hóa đơn dịch vụ thành công! Đã tự động trừ tồn kho.',
      invoice,
    });
  } catch (err) {
    db.exec('ROLLBACK');
    return sendError(res, 400, err.message);
  }
}

function getInvoiceWithItems(db, idHoaDon) {
  const hd = db.prepare(`
    SELECT hd.*, u.ho_ten AS ten_nhan_vien, ld.ma_dat_san, s.ten_san
    FROM HoaDon hd
    LEFT JOIN User u ON u.id_user = hd.id_nhan_vien
    LEFT JOIN LichDat ld ON ld.id_lich_dat = hd.id_lich_dat
    LEFT JOIN SanBai s ON s.id_san = ld.id_san
    WHERE hd.id_hoa_don = ?
  `).get(idHoaDon);
  if (!hd) return null;

  const items = db.prepare(`
    SELECT ct.*, dv.ten_dich_vu, dv.don_vi_tinh, dv.loai_dich_vu
    FROM ChiTietHoaDonDichVu ct
    JOIN DichVu dv ON dv.id_dich_vu = ct.id_dich_vu
    WHERE ct.id_hoa_don = ?
  `).all(idHoaDon);

  return { ...hd, items };
}

async function listInvoices(req, res, urlObj) {
  const user = requireAuth(req, res);
  if (!user) return;

  const db = getDb();
  const isStaff = user.role === 'Nhân viên' || user.role === 'Quản lý';
  const loai = (urlObj.searchParams.get('loai') || '').trim();

  const { page, limit, offset } = parsePaging(urlObj, 30);
  let from = `
    FROM HoaDon hd
    LEFT JOIN User u ON u.id_user = hd.id_nhan_vien
    LEFT JOIN LichDat ld ON ld.id_lich_dat = hd.id_lich_dat
    LEFT JOIN SanBai s ON s.id_san = ld.id_san
    LEFT JOIN HoiVien hv ON hv.id_hoi_vien = hd.id_hoi_vien
    WHERE 1=1
  `;
  const params = [];

  if (!isStaff) {
    from += ' AND (ld.id_user = ? OR hv.id_user = ?)';
    params.push(user.id_user, user.id_user);
  }
  if (loai && loai !== 'Tất cả') {
    from += ' AND hd.loai_hoa_don = ?';
    params.push(loai);
  }

  const total = db.prepare(`SELECT COUNT(*) AS c ${from}`).get(...params).c;
  const invoices = db.prepare(
    `SELECT hd.*, u.ho_ten AS ten_nhan_vien, ld.ma_dat_san, s.ten_san ${from} ORDER BY hd.id_hoa_don DESC LIMIT ? OFFSET ?`
  ).all(...params, limit, offset);
  return sendJson(res, 200, { ok: true, invoices, ...pagedMeta(page, limit, total) });
}

async function getInvoiceDetail(req, res, id) {
  const user = requireAuth(req, res);
  if (!user) return;

  const db = getDb();
  const inv = getInvoiceWithItems(db, Number(id));
  if (!inv) return sendError(res, 404, 'Không tìm thấy hóa đơn');
  return sendJson(res, 200, { ok: true, invoice: inv });
}

// VNPAY HMAC-SHA512 Payment URL creation + IPN webhook verification
async function createVnpayUrl(req, res) {
  const user = requireAuth(req, res);
  if (!user) return;

  const body = await readJsonBody(req);
  const bookingIds = Array.isArray(body.booking_ids) ? body.booking_ids.map(Number) : [];
  const hinh_thuc = body.hinh_thuc === 'deposit' ? 'deposit' : 'full';
  const ma_giam_gia = String(body.ma_giam_gia || '').trim();
  const locale = body.locale === 'en' ? 'en' : 'vn';

  if (bookingIds.length === 0) return sendError(res, 400, 'Không có đơn đặt nào để khởi tạo VNPAY');

  const db = getDb();
  purgeExpiredHolds(db);
  const ph = bookingIds.map(() => '?').join(',');
  const rows = db.prepare(`SELECT * FROM LichDat WHERE id_lich_dat IN (${ph})`).all(...bookingIds);
  if (rows.length !== bookingIds.length) return sendError(res, 404, 'Đơn đặt không tồn tại');

  const subtotal = rows.reduce((s, r) => s + Number(r.tong_tien), 0);
  const disc = computeDiscount(db, user, subtotal, ma_giam_gia);
  if (ma_giam_gia && disc.voucher_error) return sendError(res, 400, disc.voucher_error);

  const amount = hinh_thuc === 'deposit' ? Math.round(disc.final_total * 0.3) : disc.final_total;
  const txnRef = `SCVNP_${bookingIds.join('-')}_${hinh_thuc}_${Date.now()}`;
  const host = req.headers.host || 'localhost:3000';
  const returnUrl = `http://${host}/?vnpay_return=1`;

  const built = vnpay.buildPaymentUrl({
    txnRef,
    amountVnd: amount,
    orderInfo: `Thanh toan Sport Cloud ${rows[0].ma_dat_san}`,
    ipAddr: rate.clientIp(req),
    returnUrl,
    locale,
  });

  // Also return a signed IPN test URL so sandbox mode can verify cryptographic IPN end-to-end
  const signedIpn = vnpay.signArbitraryParams({
    ...built.params,
    vnp_SecureHash: undefined,
    vnp_ResponseCode: '00',
    vnp_TransactionStatus: '00',
    vnp_TransactionNo: String(Date.now()).slice(-8),
  });

  return sendJson(res, 200, {
    ok: true,
    mode: built.mode,
    txn_ref: txnRef,
    amount_vnd: amount,
    payment_url: built.payment_url,
    signed_ipn_url: `/api/payments/vnpay/ipn?${signedIpn}`,
  });
}

async function vnpayIpn(req, res, urlObj) {
  const queryObj = Object.fromEntries(urlObj.searchParams.entries());
  if (!vnpay.verifyIpnSignature(queryObj)) {
    return sendJson(res, 200, { RspCode: '97', Message: 'Invalid Checksum' });
  }

  const txnRef = String(queryObj.vnp_TxnRef || '');
  const parts = txnRef.split('_');
  if (parts.length < 3 || parts[0] !== 'SCVNP') {
    return sendJson(res, 200, { RspCode: '01', Message: 'Order Not Found' });
  }

  const bookingIds = parts[1].split('-').map(Number).filter(Boolean);
  if (bookingIds.length === 0) return sendJson(res, 200, { RspCode: '01', Message: 'Order Not Found' });

  const db = getDb();
  const ph = bookingIds.map(() => '?').join(',');
  const rows = db.prepare(`SELECT * FROM LichDat WHERE id_lich_dat IN (${ph})`).all(...bookingIds);
  if (rows.length !== bookingIds.length) {
    return sendJson(res, 200, { RspCode: '01', Message: 'Order Not Found' });
  }

  if (rows.every((r) => r.trang_thai === 'Đã xác nhận' || r.trang_thai === 'Hoàn thành')) {
    return sendJson(res, 200, { RspCode: '02', Message: 'Order already confirmed' });
  }

  const rspCode = String(queryObj.vnp_ResponseCode || '');
  const txStatus = String(queryObj.vnp_TransactionStatus || rspCode);
  if (rspCode !== '00' || txStatus !== '00') {
    db.prepare(`UPDATE LichDat SET trang_thai = 'Đã hủy', ly_do_huy = 'VNPAY giao dịch không thành công' WHERE id_lich_dat IN (${ph})`).run(...bookingIds);
    return sendJson(res, 200, { RspCode: '00', Message: 'Confirm Failed Transaction' });
  }

  const paidTotal = Math.round(Number(queryObj.vnp_Amount || 0) / 100);
  const perBooking = Math.round(paidTotal / rows.length);
  const nowStr = formatDateTime(new Date());
  const today = formatDateYMD(new Date());

  db.exec('BEGIN TRANSACTION');
  try {
    for (const r of rows) {
      db.prepare(`
        UPDATE LichDat SET trang_thai = 'Đã xác nhận', phuong_thuc_tt = 'VNPAY', tien_coc = ?, hold_expires_at = NULL
        WHERE id_lich_dat = ?
      `).run(perBooking, r.id_lich_dat);
      const maHd = generateCode('HD-VNP');
      const hdRes = db.prepare(`
        INSERT INTO HoaDon (ma_hoa_don, id_lich_dat, loai_hoa_don, ten_khach, thoi_gian_tao, tong_tien, phuong_thuc_tt, trang_thai, ghi_chu)
        VALUES (?, ?, 'Thuê sân', 'VNPAY IPN', ?, ?, 'VNPAY', 'Đã thanh toán', ?)
      `).run(maHd, r.id_lich_dat, nowStr, perBooking, `VNPAY IPN ${txnRef}`);
      db.prepare(`
        INSERT INTO DoanhThu (id_hoa_don, nguon_thu, id_san, tong_tien, ngay_tinh, ghi_chu)
        VALUES (?, 'Thuê sân', ?, ?, ?, ?)
      `).run(Number(hdRes.lastInsertRowid), r.id_san, perBooking, today, `VNPAY IPN ${r.ma_dat_san}`);
    }
    db.exec('COMMIT');
  } catch {
    db.exec('ROLLBACK');
    return sendJson(res, 200, { RspCode: '99', Message: 'Unknown error' });
  }

  return sendJson(res, 200, { RspCode: '00', Message: 'Confirm Success' });
}

module.exports = {
  payBookings,
  createServiceInvoice,
  listInvoices,
  getInvoiceDetail,
  createVnpayUrl,
  vnpayIpn,
};
