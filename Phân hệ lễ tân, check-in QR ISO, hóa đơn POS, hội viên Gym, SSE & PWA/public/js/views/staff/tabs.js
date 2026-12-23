import { escapeHtml, formatMoney, todayYMD, formatDateVN, statusBadge } from '../../utils.js';
import { icon } from '../../icons.js';
import { t } from '../../i18n.js';

export function renderShiftHud(state, user) {
  const h = state.hud || { pending_approvals: 0, today_confirmed: 0, today_checked_in: 0, today_revenue: 0 };
  const dateLabel = new Date().toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
  return `
    <section class="shift-hud" aria-label="Bảng điều khiển ca trực">
      <div class="hud-clock-card">
        <div style="display:flex;align-items:center;gap:6px;font-size:0.76rem;color:#b8d4c5"><span class="live-dot"></span><span>${escapeHtml(user?.ca_lam_viec || 'Ca trực lễ tân')}</span></div>
        <div class="hud-time" id="staff-live-clock">--:--:--</div>
        <div style="font-size:0.78rem;color:#c9dfd3;text-transform:capitalize">${escapeHtml(dateLabel)}</div>
      </div>
      <button type="button" class="hud-stat-btn" data-hud-jump="pending"><span class="hud-stat-val num" style="color:${h.pending_approvals > 0 ? 'var(--status-info-text)' : 'var(--text-primary)'}">${h.pending_approvals}</span><span class="hud-stat-lbl">${t('staff.hud.pending')}</span></button>
      <button type="button" class="hud-stat-btn" data-hud-jump="checkin"><span class="hud-stat-val num" style="color:var(--brand-gold-text)">${h.today_checked_in}</span><span class="hud-stat-lbl">${t('staff.hud.inUse')}</span></button>
      <button type="button" class="hud-stat-btn" data-hud-jump="matrix"><span class="hud-stat-val num" style="color:var(--brand-emerald)">${h.today_confirmed}</span><span class="hud-stat-lbl">${t('staff.hud.confirmed')}</span></button>
      <button type="button" class="hud-stat-btn" data-hud-jump="pos"><span class="hud-stat-val num" style="color:var(--brand-emerald)">${formatMoney(h.today_revenue)}</span><span class="hud-stat-lbl">${t('staff.hud.revenue')}</span></button>
    </section>
  `;
}

export function renderMatrixTab(state) {
  const md = state.matrixData;
  if (!md) return '<div class="empty-state">Đang tải ma trận lịch...</div>';
  const curHour = state.date === todayYMD() ? `${String(new Date().getHours()).padStart(2, '0')}:00` : '';
  const toolbar = `
    <div class="section-head">
      <div style="display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap">
        <div class="field" style="width:170px"><label for="staff-date">${icon('calendar', 13)} Ngày</label><input id="staff-date" type="date" class="input" value="${state.date}" /></div>
        <div class="chip-group">
          <button type="button" class="chip ${state.matrixMode === 'day' ? 'active' : ''}" data-mx-mode="day">${t('staff.mx.day')}</button>
          <button type="button" class="chip ${state.matrixMode === 'week' ? 'active' : ''}" data-mx-mode="week">${t('staff.mx.week')}</button>
        </div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn btn-sm" id="btn-mx-today">${t('staff.today')}</button>
        <button type="button" class="btn btn-sm" id="btn-mx-refresh">${icon('refresh', 14)} ${t('staff.refresh')}</button>
      </div>
    </div>
  `;

  if (md.mode === 'week') {
    const dayNames = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
    return `
      ${toolbar}
      <div class="matrix-wrap">
        <table class="data-table">
          <thead><tr><th>Sân thể thao</th>${md.dates.map((d, idx) => `<th class="text-center"><button type="button" class="btn btn-ghost btn-sm" data-jump-day="${d}">${dayNames[idx]} (${formatDateVN(d).slice(0, 5)})</button></th>`).join('')}</tr></thead>
          <tbody>
            ${md.courts.map((c) => `
              <tr>
                <td><strong>${escapeHtml(c.ten_san)}</strong><div class="text-muted" style="font-size:0.76rem">${escapeHtml(c.mon_the_thao)}</div></td>
                ${md.dates.map((d) => {
                  const dayBookings = md.bookings.filter((b) => b.id_san === c.id_san && b.ngay_dat === d);
                  if (c.trang_thai === 'Đang bảo trì') return `<td class="text-center text-muted" style="font-size:0.78rem">Bảo trì</td>`;
                  return `<td style="vertical-align:top">${dayBookings.length === 0 ? `<div class="text-center text-muted" style="font-size:0.78rem">Trống</div>` : `<div style="display:flex;flex-direction:column;gap:4px">${dayBookings.map((b) => `<button type="button" class="btn btn-sm" style="justify-content:flex-start;padding:3px 6px;font-size:0.74rem;background:${b.trang_thai === 'Đã check-in' ? 'var(--brand-gold-soft)' : 'var(--brand-emerald-soft)'}" data-open-bk="${b.id_lich_dat}">${escapeHtml(b.gio_bat_dau)} · ${escapeHtml((b.ten_khach_le || b.user_ho_ten).split(' ').slice(-1)[0])}</button>`).join('')}</div>`}</td>`;
                }).join('')}
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  return `
    ${toolbar}
    <div class="matrix-wrap">
      <table class="matrix-table">
        <thead><tr><th>Sân (${escapeHtml(md.day_type)})</th>${md.hours.map((h) => `<th class="${h === curHour ? 'now-hour' : ''}">${Number(h.slice(0, 2))}h</th>`).join('')}</tr></thead>
        <tbody>
          ${md.courts.map((c) => {
            const isMaint = c.trang_thai === 'Đang bảo trì';
            return `
              <tr>
                <td class="matrix-court-name">${escapeHtml(c.ten_san)}${isMaint ? '<div class="text-muted" style="font-size:0.72rem;font-weight:500">Đang bảo trì</div>' : ''}</td>
                ${md.hours.map((h) => {
                  const b = md.booking_map[`${c.id_san}_${h}`];
                  if (isMaint) return `<td><button type="button" class="matrix-cell-btn cell-maintenance" disabled>—</button></td>`;
                  if (!b) return `<td><button type="button" class="matrix-cell-btn" data-walkin-court="${c.id_san}" data-walkin-hour="${h}" title="Đặt tại quầy: ${escapeHtml(c.ten_san)} ${h}">+</button></td>`;
                  let cls = 'cell-confirmed';
                  if (b.trang_thai === 'Đã check-in') cls = 'cell-checkedin';
                  else if (b.trang_thai === 'Chờ duyệt' || b.trang_thai === 'Chờ thanh toán') cls = 'cell-pending';
                  else if (b.trang_thai === 'Tạm khóa') cls = 'cell-held';
                  else if (b.trang_thai === 'Hoàn thành') cls = 'cell-done';
                  const shortName = (b.ten_khach_le || b.user_ho_ten).trim().split(' ').slice(-1)[0];
                  return `<td><button type="button" class="matrix-cell-btn ${cls}" data-open-bk="${b.id_lich_dat}" title="${escapeHtml(b.ma_dat_san)} · ${escapeHtml(b.ten_khach_le || b.user_ho_ten)} (${escapeHtml(b.trang_thai)})">${escapeHtml(shortName)}</button></td>`;
                }).join('')}
              </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
    <div class="matrix-legend">
      <span class="legend-item"><span class="legend-swatch" style="background:var(--brand-emerald)"></span> Đã xác nhận</span>
      <span class="legend-item"><span class="legend-swatch" style="background:var(--brand-gold)"></span> Đã check-in</span>
      <span class="legend-item"><span class="legend-swatch" style="background:var(--status-info-bg)"></span> Chờ duyệt</span>
      <span class="legend-item"><span class="legend-swatch" style="background:var(--bg-surface)"></span> Dấu +: đặt tại quầy</span>
    </div>
  `;
}

export function renderBookingsTab(state) {
  const statuses = ['Tất cả', 'Chờ duyệt', 'Chờ thanh toán', 'Đã xác nhận', 'Đã check-in', 'Hoàn thành', 'Đã hủy'];
  return `
    <div class="filter-bar">
      <div class="field" style="flex:1;min-width:220px"><label for="sb-search">${icon('search', 13)} Tìm mã đặt, mã QR, tên khách, SĐT</label><input id="sb-search" class="input" value="${escapeHtml(state.bookingsSearch)}" placeholder="Nhập từ khóa và nhấn Enter..." /></div>
      <button type="button" class="btn btn-primary" id="btn-sb-search">Tìm kiếm</button>
    </div>
    <div class="chip-group" style="margin-bottom:14px">${statuses.map((st) => `<button type="button" class="chip ${state.bookingsFilter === st ? 'active' : ''}" data-sb-filter="${st}">${st}</button>`).join('')}</div>
    ${state.bookingsList.length === 0
      ? `<div class="card empty-state"><h3>Không có đơn đặt nào khớp bộ lọc</h3></div>`
      : `<div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Mã đơn</th><th>Khách hàng</th><th>Sân & Ca</th><th class="text-right">Tiền / Cọc</th><th>Trạng thái</th><th class="text-right">Xử lý</th></tr></thead>
            <tbody>
              ${state.bookingsList.map((b) => `
                <tr>
                  <td><div class="font-mono font-bold">${escapeHtml(b.ma_dat_san)}</div><div class="text-muted" style="font-size:0.75rem">${escapeHtml(b.phuong_thuc_tt || '—')}</div></td>
                  <td><strong>${escapeHtml(b.ten_khach_le || b.user_ho_ten)}</strong><div class="text-muted font-mono" style="font-size:0.78rem">${escapeHtml(b.sdt_khach_le || b.user_sdt)}</div></td>
                  <td><strong>${escapeHtml(b.ten_san)}</strong><div class="text-secondary" style="font-size:0.82rem">${formatDateVN(b.ngay_dat)} · ${escapeHtml(b.gio_bat_dau)}-${escapeHtml(b.gio_ket_thuc)}</div></td>
                  <td class="text-right num"><div class="font-bold">${formatMoney(b.tong_tien)}</div><div class="text-muted" style="font-size:0.76rem">Đã trả: ${formatMoney(b.tien_coc)}</div></td>
                  <td>${statusBadge(b.trang_thai)}</td>
                  <td class="text-right"><div style="display:inline-flex;gap:6px">${(b.trang_thai === 'Chờ duyệt' || b.trang_thai === 'Chờ thanh toán') ? `<button type="button" class="btn btn-primary btn-sm" data-quick-approve="${b.id_lich_dat}">Duyệt</button>` : ''}<button type="button" class="btn btn-sm" data-open-bk="${b.id_lich_dat}">Chi tiết</button></div></td>
                </tr>`).join('')}
            </tbody>
          </table>
          ${state.bookingsMeta.has_more ? `<div class="load-more-bar"><span class="text-muted" style="font-size:0.78rem">Hiển thị ${state.bookingsList.length} / ${state.bookingsMeta.total} đơn</span><button type="button" class="btn btn-sm" id="btn-more-staff-bk">${t('cust.loadMore')}</button></div>` : ''}
        </div>`}
  `;
}

export function renderCheckinTab(state) {
  const { bookings, members } = state.checkinData;
  return `
    <div class="card section-block"><div class="card-body">
      <form id="checkin-search-form" style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">
        <div class="field" style="flex:1;min-width:240px"><label for="ci-input">${icon('qr', 13)} Quét / Nhập Mã QR Check-in, Mã thẻ Gym, SĐT hoặc Tên khách</label><input id="ci-input" class="input font-mono" value="${escapeHtml(state.checkinQuery)}" placeholder="VD: QR-SC-BK-2002, SC-GYM-1001, 0912345678..." /></div>
        <button type="submit" class="btn btn-primary">${icon('search', 14)} Tra cứu</button>
        <button type="button" class="btn btn-gold" id="btn-open-camera-qr">${icon('camera', 15)} Quét mã QR</button>
        ${state.checkinQuery ? `<button type="button" class="btn" id="btn-ci-clear">Tất cả hôm nay</button>` : ''}
      </form>
    </div></div>
    <div class="section-block">
      <div class="section-head"><h2>1. Check-in Nhận sân (${bookings.length})</h2></div>
      ${bookings.length === 0 ? `<div class="card empty-state"><h3>Không tìm thấy lịch đặt phù hợp</h3></div>` : `<div class="table-wrap"><table class="data-table"><thead><tr><th>Mã QR / Đặt sân</th><th>Khách hàng</th><th>Sân & Giờ</th><th>Trạng thái</th><th class="text-right">Thao tác</th></tr></thead><tbody>${bookings.map((b) => `<tr><td><div class="font-mono font-bold">${escapeHtml(b.ma_qr)}</div><div class="text-muted" style="font-size:0.75rem">${escapeHtml(b.ma_dat_san)}</div></td><td><strong>${escapeHtml(b.ten_khach_le || b.user_ho_ten)}</strong><div class="text-muted font-mono" style="font-size:0.78rem">${escapeHtml(b.sdt_khach_le || b.user_sdt)}</div></td><td><strong>${escapeHtml(b.ten_san)}</strong><div class="text-secondary" style="font-size:0.82rem">${formatDateVN(b.ngay_dat)} · ${escapeHtml(b.gio_bat_dau)} - ${escapeHtml(b.gio_ket_thuc)}</div></td><td>${statusBadge(b.trang_thai)}</td><td class="text-right"><div style="display:inline-flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">${(b.trang_thai === 'Đã xác nhận' || b.trang_thai === 'Chờ duyệt') ? `<button type="button" class="btn btn-gold btn-sm" data-do-checkin="${b.id_lich_dat}">${icon('checkCircle', 13)} Check-in</button>` : ''}${b.trang_thai === 'Đã check-in' ? `<button type="button" class="btn btn-primary btn-sm" data-do-checkout="${b.id_lich_dat}">Trả sân</button><button type="button" class="btn btn-sm" data-goto-pos="${b.id_lich_dat}">+ Dịch vụ</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>`}
    </div>
    <div class="section-block">
      <div class="section-head"><h2>2. Xác thực thẻ Hội viên Gym (${members.length})</h2></div>
      ${members.length === 0 ? `<div class="card empty-state"><h3>Không tìm thấy thẻ hội viên</h3></div>` : `<div class="table-wrap"><table class="data-table"><thead><tr><th>Mã thẻ</th><th>Hội viên</th><th>Gói tập</th><th>Hạn dùng</th><th class="text-center">Số buổi</th><th>Trạng thái</th><th class="text-right">Check-in</th></tr></thead><tbody>${members.map((m) => `<tr><td class="font-mono font-bold">${escapeHtml(m.ma_the)}</td><td><strong>${escapeHtml(m.ho_ten)}</strong><div class="text-muted font-mono" style="font-size:0.78rem">${escapeHtml(m.sdt)}</div></td><td>${escapeHtml(m.ten_goi)}</td><td>${formatDateVN(m.ngay_het_han)}</td><td class="text-center font-bold num">${m.so_buoi_tap}</td><td>${statusBadge(m.trang_thai)}</td><td class="text-right"><button type="button" class="btn btn-primary btn-sm" data-gym-checkin="${m.id_hoi_vien}">${icon('checkCircle', 13)} Vào tập</button></td></tr>`).join('')}</tbody></table></div>`}
    </div>
  `;
}

export function renderPosTab(state) {
  const categories = ['Tất cả', 'Nước uống', 'Cho thuê', 'Đồ ăn'];
  let filtered = state.services.filter((s) => s.trang_thai === 'Đang bán' && (state.posCategory === 'Tất cả' || s.loai_dich_vu === state.posCategory));
  if (state.posSearch.trim()) filtered = filtered.filter((s) => s.ten_dich_vu.toLowerCase().includes(state.posSearch.trim().toLowerCase()));
  const activeBookings = (state.checkinData.bookings || []).filter((b) => ['Đã check-in', 'Đã xác nhận'].includes(b.trang_thai));
  const cartTotal = state.posCart.reduce((sum, item) => sum + Number(item.service.don_gia) * item.qty, 0);
  const cashNum = Number(state.posCashGiven || 0);
  const changeAmt = cashNum >= cartTotal ? cashNum - cartTotal : null;

  return `
    <div class="pos-grid section-block">
      <div>
        <div class="section-head" style="margin-bottom:10px"><h2>Danh mục đồ uống & dụng cụ thuê</h2><input id="pos-search" class="input" style="max-width:220px;padding:6px 10px" value="${escapeHtml(state.posSearch)}" placeholder="Tìm món nhanh..." /></div>
        <div class="chip-group" style="margin-bottom:12px">${categories.map((cat) => `<button type="button" class="chip ${state.posCategory === cat ? 'active' : ''}" data-pos-cat="${cat}">${cat}</button>`).join('')}</div>
        <div class="pos-items-grid">
          ${filtered.map((sv) => {
            const out = sv.so_luong_ton <= 0;
            return `<div class="pos-item-card"><div style="display:flex;justify-content:space-between"><span class="badge badge-neutral" style="font-size:0.7rem">${escapeHtml(sv.loai_dich_vu)}</span><span class="text-muted num" style="font-size:0.76rem">Kho: <strong>${sv.so_luong_ton}</strong></span></div><strong style="font-size:0.9rem">${escapeHtml(sv.ten_dich_vu)}</strong><div class="num" style="color:var(--brand-emerald);font-weight:800">${formatMoney(sv.don_gia)} <span class="text-muted" style="font-weight:400;font-size:0.78rem">/ ${escapeHtml(sv.don_vi_tinh)}</span></div><button type="button" class="btn btn-sm ${out ? '' : 'btn-primary'}" style="margin-top:auto" data-pos-add="${sv.id_dich_vu}" ${out ? 'disabled' : ''}>${out ? 'Hết hàng' : `${icon('plus', 13)} Thêm`}</button></div>`;
          }).join('')}
        </div>
      </div>
      <aside class="card">
        <div class="card-header"><h2>Hóa đơn dịch vụ phát sinh</h2>${state.posCart.length > 0 ? `<button type="button" class="btn btn-ghost btn-sm" id="btn-pos-clear">Xóa giỏ</button>` : ''}</div>
        <div class="card-body" style="display:flex;flex-direction:column;gap:12px">
          <div class="field"><label for="pos-target">Gắn vào sân / Khách lẻ</label><select id="pos-target" class="select"><option value="">Khách lẻ mua trực tiếp tại quầy</option>${activeBookings.map((b) => `<option value="${b.id_lich_dat}" ${String(b.id_lich_dat) === state.posTargetBookingId ? 'selected' : ''}>${escapeHtml(b.ten_san)} (${escapeHtml(b.gio_bat_dau)}) — ${escapeHtml(b.ten_khach_le || b.user_ho_ten)}</option>`).join('')}</select></div>
          ${!state.posTargetBookingId ? `<div class="field"><label for="pos-guest">Tên khách lẻ</label><input id="pos-guest" class="input" value="${escapeHtml(state.posWalkinName)}" placeholder="Khách lẻ" /></div>` : ''}
          ${state.posCart.length === 0 ? `<div class="empty-state" style="padding:18px 10px"><p>Chưa chọn dịch vụ nào.</p></div>` : `<div style="display:flex;flex-direction:column;gap:8px">${state.posCart.map((it) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--border-default)"><div><div style="font-weight:600;font-size:0.86rem">${escapeHtml(it.service.ten_dich_vu)}</div><div class="text-muted num" style="font-size:0.78rem">${formatMoney(it.service.don_gia)} × ${it.qty} = <strong>${formatMoney(it.service.don_gia * it.qty)}</strong></div></div><div style="display:flex;align-items:center;gap:4px"><button type="button" class="btn btn-sm" data-pos-dec="${it.service.id_dich_vu}">−</button><span class="num" style="min-width:24px;text-align:center;font-weight:700">${it.qty}</span><button type="button" class="btn btn-sm" data-pos-inc="${it.service.id_dich_vu}">+</button></div></div>`).join('')}</div>`}
          <div class="field"><label for="pos-pay">Phương thức</label><select id="pos-pay" class="select">${['Tiền mặt', 'QR Banking', 'MoMo', 'VNPAY'].map((m) => `<option value="${m}" ${state.posPayMethod === m ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
          ${state.posPayMethod === 'Tiền mặt' && cartTotal > 0 ? `<div class="change-calc-box"><div class="field"><label for="pos-cash">Tiền khách đưa (VNĐ) — tính tiền thối</label><input id="pos-cash" type="number" step="5000" class="input num" value="${escapeHtml(state.posCashGiven)}" placeholder="VD: 100000" /></div><div class="chip-group"><button type="button" class="btn btn-sm" data-cash-preset="${cartTotal}">Đủ tiền</button><button type="button" class="btn btn-sm" data-cash-preset="50000">50k</button><button type="button" class="btn btn-sm" data-cash-preset="100000">100k</button><button type="button" class="btn btn-sm" data-cash-preset="200000">200k</button><button type="button" class="btn btn-sm" data-cash-preset="500000">500k</button></div>${changeAmt !== null ? `<div style="display:flex;justify-content:space-between;font-size:0.88rem;padding-top:4px;border-top:1px dashed var(--border-strong)"><span>Tiền thối lại khách:</span><strong class="num" style="color:var(--brand-emerald)">${formatMoney(changeAmt)}</strong></div>` : ''}</div>` : ''}
          <div style="display:flex;justify-content:space-between;align-items:center;padding-top:10px;border-top:2px solid var(--border-strong)"><strong>Tổng thanh toán</strong><strong class="num" style="font-size:1.3rem;color:var(--brand-emerald)">${formatMoney(cartTotal)}</strong></div>
          <button type="button" class="btn btn-gold btn-lg" id="btn-pos-submit" ${state.posCart.length === 0 ? 'disabled' : ''}>${icon('printer', 16)} Thanh toán & In hóa đơn</button>
        </div>
      </aside>
    </div>
    <div class="section-block">
      <h2 style="margin-bottom:12px">Hóa đơn dịch vụ gần đây</h2>
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Mã HĐ</th><th>Khách / Sân</th><th>Thời gian</th><th>Phương thức</th><th class="text-right">Tổng tiền</th><th class="text-right">In HĐ</th></tr></thead><tbody>${state.recentInvoices.map((inv) => `<tr><td class="font-mono font-bold">${escapeHtml(inv.ma_hoa_don)}</td><td><strong>${escapeHtml(inv.ten_khach)}</strong> ${inv.ten_san ? `<span class="text-muted">· ${escapeHtml(inv.ten_san)}</span>` : ''}</td><td>${escapeHtml(inv.thoi_gian_tao)}</td><td>${escapeHtml(inv.phuong_thuc_tt)}</td><td class="text-right font-bold num">${formatMoney(inv.tong_tien)}</td><td class="text-right"><button type="button" class="btn btn-sm" data-view-inv="${inv.id_hoa_don}">${icon('printer', 13)} Xem / In</button></td></tr>`).join('')}</tbody></table></div>
    </div>
  `;
}
