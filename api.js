// Thư viện gọi API cho giao diện sport-cloud.html.
// Đặt file này cùng thư mục với api.php, thêm <script src="api.js"></script> trước thẻ <script> chính.
// Để tránh lỗi CORS, hãy mở giao diện qua cùng máy chủ với api.php (ví dụ http://localhost/sport-cloud/).

async function api(action, { method = 'GET', params = {}, data } = {}) {
  const qs = new URLSearchParams({ action, ...params }).toString();
  const res = await fetch('api.php?' + qs, {
    method,
    credentials: 'same-origin',
    headers: data ? { 'Content-Type': 'application/json' } : {},
    body: data ? JSON.stringify(data) : undefined,
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); }
  catch { throw new Error('Máy chủ trả về dữ liệu không hợp lệ (thường do lỗi PHP hoặc MySQL). Mở api.php?action=' + action + ' trên trình duyệt để xem lỗi chi tiết.'); }
  if (!res.ok) throw new Error(json.error || 'Có lỗi xảy ra.');
  return json;
}

const API = {
  // chung
  login: (username, password) => api('login', { method: 'POST', data: { username, password } }),
  logout: () => api('logout', { method: 'POST' }),
  courts: () => api('courts'),

  // khách hàng
  availability: (cid, date) => api('availability', { params: { cid, date } }),       // -> [giờ đã đặt]
  book: (cid, date, hours, name, phone, method) =>
    api('book', { method: 'POST', data: { cid, date, hours, name, phone, method } }), // -> {ma_don, tong_tien}
  myBookings: (phone) => api('my_bookings', { params: { phone } }),
  cancel: (id, phone) => api('cancel', { method: 'POST', data: { id, phone } }),

  // lễ tân
  day: (date) => api('day', { params: { date } }),
  counterBook: (cid, date, hour, name, phone) =>
    api('book', { method: 'POST', data: { counter: true, cid, date, hours: [hour], name, phone } }),
  checkin: (id) => api('checkin', { method: 'POST', data: { id } }),

  // quản lý
  stats: () => api('stats'),
  saveCourt: (court) => api('court_save', { method: 'POST', data: court }),          // có id = sửa, không id = thêm
  deleteCourt: (id) => api('court_delete', { method: 'POST', data: { id } }),
};

/* Ví dụ thay cho A.pay trong giao diện:
   try {
     const r = await API.book(ui.cid, ui.date, ui.sel, name, phone, method);
     toast('Đã xác nhận đơn ' + r.ma_don);
   } catch (e) { toast(e.message); }   // lỗi trùng giờ (409) cũng hiện ở đây
*/
