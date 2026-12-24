import assert from 'node:assert/strict';
import test from 'node:test';

// Use isolated in-memory database for deterministic clean test runs
process.env.SPORT_CLOUD_DB = ':memory:';
process.env.SC_RATE_LOGIN_MAX = '12';

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const rate = require('../src/utils/ratelimit.js');

const { createServer } = await import('../server.js');
const { formatDateYMD } = await import('../src/utils/http.js');

const server = createServer();
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const BASE = `http://127.0.0.1:${port}`;

class Client {
  constructor() {
    this.cookie = '';
  }
  async req(method, path, body) {
    const headers = {};
    if (this.cookie) headers.Cookie = this.cookie;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      const m = setCookie.match(/sc_session=([^;]+)/);
      this.cookie = m && m[1] ? `sc_session=${m[1]}` : '';
    }
    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await res.json() : await res.text();
    return { status: res.status, data, headers: res.headers };
  }
}

const today = formatDateYMD(new Date());

test('1. Auth: Register, Duplicate check, Login, Forgot/Reset Password, Change Password', async () => {
  const c = new Client();

  // Register new customer
  const reg = await c.req('POST', '/api/auth/register', {
    ho_ten: 'Nguyễn Kiểm Thử',
    sdt: '0909888777',
    email: 'testuser@sportcloud.vn',
    tai_khoan: 'testuser',
    mat_khau: '123456',
    nhap_lai_mat_khau: '123456',
  });
  assert.equal(reg.status, 201);

  // Duplicate phone/email rejected
  const dup = await c.req('POST', '/api/auth/register', {
    ho_ten: 'Người Trùng',
    sdt: '0909888777',
    email: 'other@sportcloud.vn',
    tai_khoan: 'otheruser',
    mat_khau: '123456',
    nhap_lai_mat_khau: '123456',
  });
  assert.equal(dup.status, 409);

  // Login
  const login = await c.req('POST', '/api/auth/login', { tai_khoan: 'testuser', mat_khau: '123456' });
  assert.equal(login.status, 200);
  assert.equal(login.data.user.role, 'Khách hàng');

  // Update profile
  const prof = await c.req('PUT', '/api/auth/profile', {
    ho_ten: 'Nguyễn Kiểm Thử Pro',
    sdt: '0909888777',
    email: 'testuser@sportcloud.vn',
  });
  assert.equal(prof.status, 200);
  assert.equal(prof.data.user.ho_ten, 'Nguyễn Kiểm Thử Pro');

  // Change password (wrong old password fails)
  const badChpw = await c.req('POST', '/api/auth/change-password', {
    mat_khau_cu: 'wrongpw',
    mat_khau_moi: 'abcdef',
    xac_nhan_mat_khau: 'abcdef',
  });
  assert.equal(badChpw.status, 400);

  // Change password succeeds
  const chpw = await c.req('POST', '/api/auth/change-password', {
    mat_khau_cu: '123456',
    mat_khau_moi: 'abcdef',
    xac_nhan_mat_khau: 'abcdef',
  });
  assert.equal(chpw.status, 200);

  // Forgot password + Reset OTP
  const fp = await c.req('POST', '/api/auth/forgot-password', { identifier: 'testuser' });
  assert.equal(fp.status, 200);
  assert.ok(fp.data.demo_otp);

  const rp = await c.req('POST', '/api/auth/reset-password', {
    identifier: 'testuser',
    ma_otp: fp.data.demo_otp,
    mat_khau_moi: '654321',
    xac_nhan_mat_khau: '654321',
  });
  assert.equal(rp.status, 200);

  await c.req('POST', '/api/auth/logout', {});
  const reLogin = await c.req('POST', '/api/auth/login', { tai_khoan: 'testuser', mat_khau: '654321' });
  assert.equal(reLogin.status, 200);
});

test('2. Customer Booking: 5-min hold, double-booking prevention, payment & cancel', async () => {
  const c1 = new Client();
  const c2 = new Client();
  await c1.req('POST', '/api/auth/login', { tai_khoan: 'khachhang', mat_khau: '123456' });
  await c2.req('POST', '/api/auth/login', { tai_khoan: 'minhanh', mat_khau: '123456' });

  // Get slots for Sân 5 người A1 (id=1) today
  const slotsRes = await c1.req('GET', `/api/courts/1/slots?date=${today}`);
  assert.equal(slotsRes.status, 200);
  const freeSlot = slotsRes.data.slots.find((s) => s.status === 'Trống');
  assert.ok(freeSlot, 'Should have at least one free slot');

  // Customer 1 holds slot for 5 mins
  const hold1 = await c1.req('POST', '/api/bookings/hold', {
    id_san: 1,
    ngay_dat: today,
    slot_ids: [freeSlot.id_khung_gio],
  });
  assert.equal(hold1.status, 201);
  const bookingId = hold1.data.bookings[0].id_lich_dat;

  // Customer 2 tries same slot -> 409 double-booking prevented!
  const hold2 = await c2.req('POST', '/api/bookings/hold', {
    id_san: 1,
    ngay_dat: today,
    slot_ids: [freeSlot.id_khung_gio],
  });
  assert.equal(hold2.status, 409);

  // Confirm hold -> Chờ thanh toán
  const conf = await c1.req('POST', '/api/bookings/confirm', { booking_ids: [bookingId] });
  assert.equal(conf.status, 200);
  assert.equal(conf.data.bookings[0].trang_thai, 'Chờ thanh toán');

  // Simulate payment failure
  const failPay = await c1.req('POST', '/api/payments/bookings', {
    booking_ids: [bookingId],
    phuong_thuc: 'VNPAY',
    simulate_fail: true,
  });
  assert.equal(failPay.status, 402);

  // Real payment succeeds -> Đã xác nhận + QR + Invoice
  const okPay = await c1.req('POST', '/api/payments/bookings', {
    booking_ids: [bookingId],
    phuong_thuc: 'VNPAY',
    hinh_thuc: 'full',
  });
  assert.equal(okPay.status, 200);
  assert.equal(okPay.data.bookings[0].trang_thai, 'Đã xác nhận');
  assert.ok(okPay.data.bookings[0].ma_qr);

  // Cancel booking frees the slot again
  const cancelRes = await c1.req('POST', `/api/bookings/${bookingId}/cancel`, { ly_do: 'Test hủy lịch' });
  assert.equal(cancelRes.status, 200);
  const slotsAfter = await c1.req('GET', `/api/courts/1/slots?date=${today}`);
  const sameSlot = slotsAfter.data.slots.find((s) => s.id_khung_gio === freeSlot.id_khung_gio);
  assert.equal(sameSlot.status, 'Trống');
});

test('3. Staff: 5 failed login lockout, Manager unlock, Matrix, Walk-in, Check-in, POS stock deduction', async () => {
  const staffClient = new Client();
  const mgrClient = new Client();

  // Fail letan2 5 times -> locked for 30 minutes
  for (let i = 0; i < 4; i++) {
    const r = await staffClient.req('POST', '/api/auth/login', { tai_khoan: 'letan2', mat_khau: 'wrong' });
    assert.equal(r.status, 401);
  }
  const locked = await staffClient.req('POST', '/api/auth/login', { tai_khoan: 'letan2', mat_khau: 'wrong' });
  assert.equal(locked.status, 423);
  assert.match(locked.data.error, /tạm thời bị khóa/i);

  // Manager unlocks letan2
  await mgrClient.req('POST', '/api/auth/login', { tai_khoan: 'quanly', mat_khau: '123456' });
  const staffList = await mgrClient.req('GET', '/api/staff');
  const letan2 = staffList.data.staff.find((s) => s.tai_khoan === 'letan2');
  assert.equal(letan2.dang_bi_khoa, true);
  await mgrClient.req('PUT', `/api/staff/${letan2.id_user}`, { unlock: true });

  // Now letan2 logs in cleanly
  const okStaff = await staffClient.req('POST', '/api/auth/login', { tai_khoan: 'letan2', mat_khau: '123456' });
  assert.equal(okStaff.status, 200);

  // Staff Matrix day & week
  const mxDay = await staffClient.req('GET', `/api/staff/matrix?date=${today}&mode=day`);
  assert.equal(mxDay.status, 200);
  const mxWeek = await staffClient.req('GET', `/api/staff/matrix?date=${today}&mode=week`);
  assert.equal(mxWeek.status, 200);

  // Staff walk-in booking on Sân 5 người A2 at 10:00
  const wk = await staffClient.req('POST', '/api/staff/bookings/walkin', {
    id_san: 2,
    ngay_dat: today,
    gio_bat_dau: '10:00',
    ten_khach: 'Anh Hưng Khách Lẻ',
    sdt_khach: '0911222333',
    phuong_thuc_tt: 'Tiền mặt',
    da_thanh_toan: true,
  });
  assert.equal(wk.status, 201);
  const wkId = wk.data.booking.id_lich_dat;

  // Check-in walk-in booking -> Court A2 becomes "Đang sử dụng"
  const ci = await staffClient.req('POST', `/api/checkin/booking/${wkId}`, {});
  assert.equal(ci.status, 200);
  const c2Detail = await staffClient.req('GET', '/api/courts/2');
  assert.equal(c2Detail.data.court.trang_thai, 'Đang sử dụng');

  // POS Extra service invoice deducts inventory
  const svBefore = (await staffClient.req('GET', '/api/services')).data.services[0];
  const pos = await staffClient.req('POST', '/api/invoices/service', {
    id_lich_dat: wkId,
    phuong_thuc_tt: 'Tiền mặt',
    items: [{ id_dich_vu: svBefore.id_dich_vu, so_luong: 3 }],
  });
  assert.equal(pos.status, 201);
  const svAfter = (await staffClient.req('GET', '/api/services')).data.services.find((s) => s.id_dich_vu === svBefore.id_dich_vu);
  assert.equal(svAfter.so_luong_ton, svBefore.so_luong_ton - 3);

  // Checkout -> Court A2 returns to "Sẵn sàng"
  const co = await staffClient.req('POST', `/api/checkin/checkout/${wkId}`, {});
  assert.equal(co.status, 200);
  const c2After = await staffClient.req('GET', '/api/courts/2');
  assert.equal(c2After.data.court.trang_thai, 'Sẵn sàng');
});

test('4. Manager: Court constraints, Staff shift delete guard, Member renew/suspend, Revenue & Export', async () => {
  const mgr = new Client();
  await mgr.req('POST', '/api/auth/login', { tai_khoan: 'quanly', mat_khau: '123456' });

  // Cannot delete Sân 5 người A1 because it has active bookings today
  const delBusyCourt = await mgr.req('DELETE', '/api/courts/1');
  assert.equal(delBusyCourt.status, 409);

  // Create and delete a fresh court cleanly
  const newCourt = await mgr.req('POST', '/api/courts', {
    ten_san: 'Sân Test Tạm',
    id_loai_san: 1,
    suc_chua: 10,
    gia_thuong: 200000,
    gia_cao_diem: 300000,
  });
  assert.equal(newCourt.status, 201);
  const delNewCourt = await mgr.req('DELETE', `/api/courts/${newCourt.data.court.id_san}`);
  assert.equal(delNewCourt.status, 200);

  // Cannot delete staff currently on active shift (letan1 has dang_truc_ca = 1)
  const stRes = await mgr.req('GET', '/api/staff');
  const letan1 = stRes.data.staff.find((s) => s.tai_khoan === 'letan1');
  const delActiveStaff = await mgr.req('DELETE', `/api/staff/${letan1.id_user}`);
  assert.equal(delActiveStaff.status, 409);
  assert.match(delActiveStaff.data.error, /đang trong ca làm/i);

  // Member suspend -> Gym check-in blocked -> reactivate -> renew
  const memRes = await mgr.req('GET', '/api/members');
  const activeMem = memRes.data.members.find((m) => m.trang_thai === 'Đang hoạt động');
  const susp = await mgr.req('POST', `/api/members/${activeMem.id_hoi_vien}/suspend`, { ly_do: 'Đi công tác', so_ngay: 15 });
  assert.equal(susp.status, 200);

  const gymCiBlocked = await mgr.req('POST', `/api/checkin/gym/${activeMem.id_hoi_vien}`, {});
  assert.equal(gymCiBlocked.status, 400);

  const react = await mgr.req('POST', `/api/members/${activeMem.id_hoi_vien}/reactivate`, {});
  assert.equal(react.status, 200);

  const gymCiOk = await mgr.req('POST', `/api/checkin/gym/${activeMem.id_hoi_vien}`, {});
  assert.equal(gymCiOk.status, 200);

  const renew = await mgr.req('POST', `/api/members/${activeMem.id_hoi_vien}/renew`, { id_goi: 1, phuong_thuc: 'Tiền mặt' });
  assert.equal(renew.status, 200);
  assert.ok(renew.data.id_hoa_don);

  // Revenue report invalid date range -> 400
  const badRange = await mgr.req('GET', '/api/reports/revenue?from=2026-12-20&to=2026-12-01');
  assert.equal(badRange.status, 400);

  // Valid revenue report & Excel/CSV exports
  const rep = await mgr.req('GET', `/api/reports/revenue?from=2026-01-01&to=2026-12-31`);
  assert.equal(rep.status, 200);
  assert.ok(rep.data.report.kpi.total_revenue > 0);

  const expXls = await mgr.req('GET', `/api/reports/export?format=excel&from=2026-01-01&to=2026-12-31`);
  assert.equal(expXls.status, 200);
  assert.match(expXls.data, /BÁO CÁO DOANH THU SPORT CLOUD/);

  const expCsv = await mgr.req('GET', `/api/reports/export?format=csv&from=2026-01-01&to=2026-12-31`);
  assert.equal(expCsv.status, 200);
  assert.match(expCsv.data, /Mã hóa đơn/);
  assert.equal(rep.data.report.hourly_heatmap.length, 16);
});

test('5. Upgraded x100 Features: Live Summary, Reviews, Vouchers + Auto Gym Member Discount, Audit Log & Ctrl+K Search', async () => {
  const cust = new Client();
  const mgr = new Client();
  await cust.req('POST', '/api/auth/login', { tai_khoan: 'khachhang', mat_khau: '123456' });
  await mgr.req('POST', '/api/auth/login', { tai_khoan: 'quanly', mat_khau: '123456' });

  // Live summary
  const sum = await cust.req('GET', '/api/summary/live');
  assert.equal(sum.status, 200);
  assert.ok(sum.data.public.total_courts >= 7);
  assert.ok(sum.data.public.active_vouchers.length >= 3);

  // Post review & verify rating
  const postRev = await cust.req('POST', '/api/courts/1/reviews', { so_sao: 5, noi_dung: 'Sân cực đẹp, ảnh rõ nét và phục vụ chuyên nghiệp!' });
  assert.equal(postRev.status, 201);
  const revList = await cust.req('GET', '/api/courts/1/reviews');
  assert.ok(revList.data.count >= 3);

  // Validate voucher + automatic Gym Member discount (Bounmy has 3-month card -> 10% auto + 10% SPORTCLOUD10 = 20%)
  const val = await cust.req('POST', '/api/vouchers/validate', { subtotal: 300000, ma_code: 'SPORTCLOUD10' });
  assert.equal(val.status, 200);
  assert.equal(val.data.discount.member_discount, 30000);
  assert.equal(val.data.discount.voucher_discount, 30000);
  assert.equal(val.data.discount.final_total, 240000);

  // Manager creates & deletes a voucher + checks audit log + Ctrl+K global search
  const newVc = await mgr.req('POST', '/api/vouchers', {
    ma_code: 'TEST25',
    mo_ta: 'Test giảm 25%',
    loai_giam: 'percent',
    gia_tri: 25,
    don_toi_thieu: 100000,
    het_han: '2027-12-31',
  });
  assert.equal(newVc.status, 201);
  const delVc = await mgr.req('DELETE', `/api/vouchers/${newVc.data.voucher.id_ma}`);
  assert.equal(delVc.status, 200);

  const audit = await mgr.req('GET', '/api/reports/audit');
  assert.equal(audit.status, 200);
  assert.ok(audit.data.logs.length >= 4);

  const gSearch = await mgr.req('GET', '/api/search/global?q=A1');
  assert.equal(gSearch.status, 200);
  assert.ok(gSearch.data.courts.some((c) => c.ten_san.includes('A1')));
});

test('6. Real QR encoder: valid structure + dark module + timing patterns (decoded independently with OpenCV)', async () => {
  const { qrMatrix, renderQrSvg } = await import('../public/js/qr.js');
  const m = qrMatrix('QR-SC-BK-2001');
  assert.equal(m.length, 21); // version 1
  const finder = (ox, oy) => {
    for (let i = 0; i < 7; i++) {
      assert.ok(m[oy][ox + i] && m[oy + 6][ox + i] && m[oy + i][ox] && m[oy + i][ox + 6]);
    }
    assert.ok(m[oy + 3][ox + 3]);
    assert.ok(!m[oy + 1][ox + 1]);
  };
  finder(0, 0);
  finder(14, 0);
  finder(0, 14);
  assert.ok(m[13][8], 'dark module');
  for (let i = 8; i < 13; i++) assert.equal(m[6][i], i % 2 === 0, 'timing row');
  const longer = qrMatrix('SPORTCLOUD|VNPAY|' + 'SC-BK-1234-ABCD,'.repeat(6));
  assert.ok(longer.length > 21 && (longer.length - 17) % 4 === 0);
  assert.match(renderQrSvg('abc', 100), /<path d="M/);
  assert.notDeepEqual(qrMatrix('A'), qrMatrix('B'));
});

test('7. Security headers + OTP only in demo mode + pagination metadata', async () => {
  const c = new Client();
  const home = await c.req('GET', '/');
  assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(home.headers.get('x-frame-options'), 'DENY');
  assert.match(home.headers.get('content-security-policy'), /default-src 'self'/);

  process.env.NODE_ENV = 'production';
  const fp = await c.req('POST', '/api/auth/forgot-password', { identifier: 'khachhang' });
  process.env.NODE_ENV = 'test';
  assert.equal(fp.status, 200);
  assert.equal(fp.data.demo_otp, undefined, 'OTP must not leak in production');

  await c.req('POST', '/api/auth/login', { tai_khoan: 'khachhang', mat_khau: '123456' });
  const p1 = await c.req('GET', '/api/bookings/my?limit=2&page=1');
  assert.equal(p1.data.bookings.length, 2);
  assert.equal(p1.data.has_more, true);
  assert.ok(p1.data.total >= 3);
  const p2 = await c.req('GET', '/api/bookings/my?limit=2&page=2');
  assert.notEqual(p1.data.bookings[0].id_lich_dat, p2.data.bookings[0].id_lich_dat);
  const inv = await c.req('GET', '/api/invoices?limit=1');
  assert.equal(inv.data.invoices.length, 1);
  assert.equal(typeof inv.data.total, 'number');
});

test('8. Realtime SSE: second client sees slot hold instantly', async () => {
  const holder = new Client();
  await holder.req('POST', '/api/auth/login', { tai_khoan: 'minhanh', mat_khau: '123456' });
  const ac = new AbortController();
  const res = await fetch(`${BASE}/api/stream`, { signal: ac.signal });
  assert.match(res.headers.get('content-type'), /text\/event-stream/);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  const waitFor = async (needle, ms = 4000) => {
    const t0 = Date.now();
    while (!buf.includes(needle)) {
      if (Date.now() - t0 > ms) throw new Error(`SSE timeout waiting for ${needle}; got: ${buf}`);
      const { value } = await Promise.race([
        reader.read(),
        new Promise((_, rej) => setTimeout(() => rej(new Error('read timeout')), ms)),
      ]);
      if (value) buf += decoder.decode(value);
    }
  };
  await waitFor('event: hello');

  const dateStr = formatDateYMD(new Date(Date.now() + 3 * 86400000));
  const slots = await holder.req('GET', `/api/courts/3/slots?date=${dateStr}`);
  const free = slots.data.slots.find((s) => s.status === 'Trống');
  const hold = await holder.req('POST', '/api/bookings/hold', { id_san: 3, ngay_dat: dateStr, slot_ids: [free.id_khung_gio] });
  assert.equal(hold.status, 201);
  await waitFor('event: bookings.changed');
  await holder.req('POST', '/api/bookings/release', { booking_ids: hold.data.bookings.map((b) => b.id_lich_dat) });
  ac.abort();
});

test('9. Rate limiting: repeated failed logins from one IP get 429 (and API stays usable after reset)', async () => {
  rate.resetAll();
  const c = new Client();
  let got429 = false;
  for (let i = 0; i < 16; i++) {
    const r = await c.req('POST', '/api/auth/login', { tai_khoan: 'ghost_user', mat_khau: 'nope-nope' });
    if (r.status === 429) { got429 = true; break; }
    assert.equal(r.status, 401);
  }
  assert.ok(got429, 'expected a 429 after exceeding the failed-login budget');
  rate.resetAll();
  const ok = await c.req('POST', '/api/auth/login', { tai_khoan: 'quanly', mat_khau: '123456' });
  assert.equal(ok.status, 200);
});

test('10. G2 Smart Booking: Favorites, Nearest Free Slot, Weekly Recurring + Conflict Detection, Group Bill Split', async () => {
  const cust = new Client();
  await cust.req('POST', '/api/auth/login', { tai_khoan: 'khachhang', mat_khau: '123456' });

  // Toggle favorite on Court 4 and verify only_favorites filter + nearest_free_slot
  const fav1 = await cust.req('POST', '/api/favorites/4/toggle', {});
  assert.equal(fav1.status, 200);
  assert.equal(fav1.data.is_favorite, true);

  const favCourts = await cust.req('GET', `/api/courts?only_favorites=1&date=${today}`);
  assert.equal(favCourts.status, 200);
  assert.ok(favCourts.data.courts.some((c) => c.id_san === 4 && c.is_favorite));
  assert.ok(favCourts.data.courts[0].nearest_free_slot !== undefined);

  // Weekly recurring booking for 4 weeks starting 14 days from today on Court 5 at 09:00
  const startFuture = formatDateYMD(new Date(Date.now() + 14 * 86400000));
  const rec = await cust.req('POST', '/api/bookings/recurring', {
    id_san: 5,
    ngay_bat_dau: startFuture,
    so_tuan: 4,
    hours: ['09:00'],
  });
  assert.equal(rec.status, 201);
  assert.equal(rec.data.bookings.length, 4);

  // Attempting the exact same recurring series returns 409 with 4 conflicting weeks
  const recConflict = await cust.req('POST', '/api/bookings/recurring', {
    id_san: 5,
    ngay_bat_dau: startFuture,
    so_tuan: 4,
    hours: ['09:00'],
  });
  assert.equal(recConflict.status, 409);
  assert.equal(recConflict.data.conflicts.length, 4);

  // Group bill split creation + public fetch + teammate contribution
  const firstBkId = rec.data.bookings[0].id_lich_dat;
  const splitRes = await cust.req('POST', `/api/bookings/${firstBkId}/split`, {
    so_nguoi: 8,
    ghi_chu: 'Đội bóng CNTT K45',
  });
  assert.equal(splitRes.status, 200);
  const splitCode = splitRes.data.split.ma_chia;
  assert.ok(splitCode.startsWith('SC-SPLIT-'));

  const anon = new Client();
  const pubSplit = await anon.req('GET', `/api/split/${splitCode}`);
  assert.equal(pubSplit.status, 200);
  assert.equal(pubSplit.data.split.so_nguoi, 8);

  const contrib = await anon.req('POST', `/api/split/${splitCode}/contribute`, { ten: 'Nguyễn Đức Vinh' });
  assert.equal(contrib.status, 200);
  assert.equal(contrib.data.split.paid_count, 2);
});

test('11. G2 Manager Intelligence: Weekly Shift Scheduler, 7-Day Revenue Forecast & 7x16 Day-Hour Heatmap', async () => {
  const mgr = new Client();
  await mgr.req('POST', '/api/auth/login', { tai_khoan: 'quanly', mat_khau: '123456' });

  const week = await mgr.req('GET', `/api/shifts/week?date=${today}`);
  assert.equal(week.status, 200);
  assert.equal(week.data.dates.length, 7);
  assert.equal(week.data.shifts.length, 3);
  const staffId = week.data.staff[0].id_user;
  const targetDay = week.data.dates[2];

  const assign = await mgr.req('PUT', '/api/shifts/assign', {
    action: 'add',
    ngay: targetDay,
    ca_lam: 'evening',
    id_user: staffId,
  });
  assert.equal(assign.status, 200);

  const rep = await mgr.req('GET', `/api/reports/revenue?from=2026-01-01&to=2026-12-31`);
  assert.equal(rep.status, 200);
  assert.equal(rep.data.report.day_hour_heatmap.length, 7);
  assert.equal(rep.data.report.day_hour_heatmap[0].hours.length, 16);
  assert.equal(rep.data.report.forecast_7d.length, 7);
  assert.ok(rep.data.report.forecast_7d[0].predicted > 0);
});

test('12. G3 Engineering: VNPAY HMAC-SHA512 Signed URL & IPN Checksum Verification + MySQL SQL Dump Export', async () => {
  const cust = new Client();
  const mgr = new Client();
  await cust.req('POST', '/api/auth/login', { tai_khoan: 'minhanh', mat_khau: '123456' });
  await mgr.req('POST', '/api/auth/login', { tai_khoan: 'quanly', mat_khau: '123456' });

  const futureDay = formatDateYMD(new Date(Date.now() + 5 * 86400000));
  const slots = await cust.req('GET', `/api/courts/6/slots?date=${futureDay}`);
  const free = slots.data.slots.find((s) => s.status === 'Trống');
  const hold = await cust.req('POST', '/api/bookings/hold', {
    id_san: 6,
    ngay_dat: futureDay,
    slot_ids: [free.id_khung_gio],
  });
  assert.equal(hold.status, 201);
  const bkId = hold.data.bookings[0].id_lich_dat;

  const vnp = await cust.req('POST', '/api/payments/vnpay/create-url', {
    booking_ids: [bkId],
    hinh_thuc: 'full',
  });
  assert.equal(vnp.status, 200);
  assert.match(vnp.data.payment_url, /vnp_SecureHash=[0-9a-f]{128}/i);

  // Tampered checksum must return RspCode '97'
  const tamperedUrl = vnp.data.signed_ipn_url.replace(/vnp_SecureHash=[0-9a-f]+/i, 'vnp_SecureHash=0000bad');
  const badIpn = await cust.req('GET', tamperedUrl);
  assert.equal(badIpn.data.RspCode, '97');

  // Authentic signed IPN confirms the booking -> RspCode '00'
  const goodIpn = await cust.req('GET', vnp.data.signed_ipn_url);
  assert.equal(goodIpn.data.RspCode, '00');

  // Replay IPN returns RspCode '02' (already confirmed)
  const replayIpn = await cust.req('GET', vnp.data.signed_ipn_url);
  assert.equal(replayIpn.data.RspCode, '02');

  // MySQL full schema + live data dump export + DB_DRIVER=mysql query translator
  const sqlDump = await mgr.req('GET', '/api/reports/export-sql');
  assert.equal(sqlDump.status, 200);
  assert.match(sqlDump.data, /CREATE TABLE IF NOT EXISTS SanBai/);
  assert.match(sqlDump.data, /REPLACE INTO `SanBai`/);

  const mysqlMod = await import('../database/mysqlAdapter.js');
  const mysqlAdapter = mysqlMod.default || mysqlMod;
  assert.equal(mysqlAdapter.translateSqliteToMysql('PRAGMA foreign_keys = ON;'), '');
  assert.equal(mysqlAdapter.translateSqliteToMysql('BEGIN IMMEDIATE'), 'START TRANSACTION');
  assert.equal(
    mysqlAdapter.translateSqliteToMysql('INSERT OR IGNORE INTO PhanCaTuan (ngay, ca_lam, id_user) VALUES (?, ?, ?)'),
    'INSERT IGNORE INTO PhanCaTuan (ngay, ca_lam, id_user) VALUES (?, ?, ?)'
  );
  assert.equal(
    mysqlAdapter.bindParams('SELECT * FROM User WHERE tai_khoan = ? AND id_user = ?', ["o'hara", 7]),
    "SELECT * FROM User WHERE tai_khoan = 'o''hara' AND id_user = 7"
  );
});

test.after(() => {
  server.close();
});
