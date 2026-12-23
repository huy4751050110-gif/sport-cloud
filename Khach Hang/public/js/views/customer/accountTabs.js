import { api } from '../../api.js';
import { escapeHtml, formatMoney, todayYMD, formatDateVN, showToast, openModal, closeModal, statusBadge } from '../../utils.js';
import { renderQrSvg } from '../../qr.js';
import { icon } from '../../icons.js';
import { t } from '../../i18n.js';
import { openQrTicketModal, openInvoiceModal } from '../../components.js';
import { openGroupSplitModal, openCancelBookingModal } from './splitModal.js';

export function openSubscribeModal(pkg, { ctx, onSubscribed }) {
  if (!ctx.getUser()) { showToast('Vui lòng đăng nhập để đăng ký gói tập Gym', 'info'); ctx.openLogin(); return; }
  const startDate = todayYMD();
  openModal({
    title: `Đăng ký ${pkg.ten_goi}`,
    bodyHtml: `
      <form id="gym-sub-form" class="field" style="gap:12px">
        <div class="alert alert-info"><div><strong>${escapeHtml(pkg.ten_goi)}</strong> (${pkg.thoi_han_thang} tháng)<div class="num" style="font-size:1.15rem;font-weight:800;color:var(--brand-emerald);margin-top:2px">${formatMoney(pkg.gia_goi)}</div></div></div>
        <div class="field"><label for="gym-start">Ngày bắt đầu kích hoạt thẻ</label><input id="gym-start" name="ngay_bat_dau" type="date" class="input" value="${startDate}" min="${todayYMD()}" required /></div>
        <div class="field"><label for="gym-method">Phương thức thanh toán</label><select id="gym-method" name="phuong_thuc" class="select"><option value="VNPAY">VNPAY QR</option><option value="MoMo">Ví MoMo</option><option value="QR Banking">Chuyển khoản VietQR</option><option value="Tiền mặt">Tiền mặt tại quầy</option></select></div>
        <div class="qr-box">${renderQrSvg(`SPORTCLOUD-GYM|${pkg.id_goi}|${pkg.gia_goi}`, 126)}<span class="text-secondary" style="font-size:0.82rem">Quét mã QR chuẩn ISO và nhấn Xác nhận để kích hoạt thẻ ngay</span></div>
        <div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn" data-modal-close>Hủy</button><button type="submit" class="btn btn-primary">${icon('checkCircle', 15)} Thanh toán & Kích hoạt (${formatMoney(pkg.gia_goi)})</button></div>
      </form>
    `,
    onMount: (root) => {
      root.querySelector('#gym-sub-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const res = await api.post('/api/members/subscribe', {
            id_goi: pkg.id_goi, ngay_bat_dau: fd.get('ngay_bat_dau'), phuong_thuc: fd.get('phuong_thuc'),
          });
          closeModal(); showToast(res.message, 'success');
          await ctx.refreshUser();
          onSubscribed();
        } catch (err) { showToast(err.message, 'error'); }
      });
    },
  });
}

export function renderGymTab(state, ctx) {
  const user = ctx.getUser();
  const mem = user && user.membership;

  const myCardHtml = mem
    ? `<div class="wallet-card">
        <div style="display:flex;align-items:center;gap:20px;flex-wrap:wrap;position:relative;z-index:2">
          <div class="wallet-qr-wrap">${renderQrSvg(mem.ma_the, 102)}</div>
          <div>
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap">
              <span style="font-size:0.74rem;letter-spacing:0.08em;text-transform:uppercase;color:#ffe07d;font-weight:700">SPORT CLOUD MEMBER PASS</span>
              ${statusBadge(mem.trang_thai)}
            </div>
            <h2 style="color:#ffffff;font-size:1.3rem">${escapeHtml(mem.ten_goi)}</h2>
            <div class="font-mono" style="margin-top:4px;font-size:1rem;font-weight:800;color:#ffe07d">${escapeHtml(mem.ma_the)}</div>
            <div style="font-size:0.86rem;color:#c8dfd2;margin-top:6px">Hội viên: <strong>${escapeHtml(user.ho_ten)}</strong> · Hiệu lực: ${formatDateVN(mem.ngay_bat_dau)} → <strong>${formatDateVN(mem.ngay_het_han)}</strong></div>
            <div style="font-size:0.82rem;color:#9cc2ad;margin-top:3px">Đã tập <strong>${mem.so_buoi_tap} buổi</strong> · Tự động giảm 10–15% khi đặt sân</div>
          </div>
        </div>
        <button type="button" class="btn btn-gold" id="btn-show-gym-qr" style="position:relative;z-index:2">${icon('qr', 15)} Phóng to thẻ QR</button>
      </div>`
    : '';

  return `
    ${myCardHtml}
    <div class="section-head"><div><h2>Gói tập Gym & Đặc quyền Hội viên Sport Cloud</h2><p class="text-secondary" style="font-size:0.86rem">Hội viên gói 3 tháng trở lên được <strong>tự động giảm 10% – 15%</strong> khi thanh toán đặt sân thể thao!</p></div></div>
    <div class="package-grid">
      ${state.packages.filter((p) => p.trang_thai === 'Đang mở').map((pkg, idx) => `
        <div class="package-card ${idx === 1 ? 'featured' : ''}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
            <span class="badge ${idx === 1 ? 'badge-gold' : 'badge-neutral'}">${pkg.thoi_han_thang} tháng</span>
            ${idx === 1 ? `<span class="badge badge-success">${icon('sparkles', 12)} Phổ biến nhất</span>` : ''}
          </div>
          <h3>${escapeHtml(pkg.ten_goi)}</h3>
          <div class="package-price">${formatMoney(pkg.gia_goi)}</div>
          <p class="text-secondary" style="font-size:0.85rem">${escapeHtml(pkg.mo_ta)}</p>
          <ul class="perk-list">${String(pkg.quyen_loi || '').split(',').filter(Boolean).map((q) => `<li>${escapeHtml(q.trim())}</li>`).join('')}</ul>
          <button type="button" class="btn ${idx === 1 ? 'btn-primary' : 'btn-gold'}" style="margin-top:auto" data-buy-pkg="${pkg.id_goi}">
            ${mem ? 'Gia hạn / Nâng cấp gói này' : 'Đăng ký gói tập ngay'}
          </button>
        </div>`).join('')}
    </div>
  `;
}

export function renderHistoryTab(state, ctx) {
  if (!ctx.getUser()) {
    return `<div class="card empty-state"><h3>Đăng nhập để xem lịch đặt sân của bạn</h3><p style="margin-bottom:14px">Theo dõi trạng thái xác nhận, lấy mã QR check-in, chia tiền nhóm và hủy lịch.</p><button type="button" class="btn btn-primary" id="btn-login-prompt">${t('nav.login')}</button></div>`;
  }
  const statuses = ['Tất cả', 'Chờ thanh toán', 'Chờ duyệt', 'Đã xác nhận', 'Đã check-in', 'Hoàn thành', 'Đã hủy'];

  return `
    <div class="chip-group" style="margin-bottom:14px">
      ${statuses.map((st) => `<button type="button" class="chip ${state.historyFilter === st ? 'active' : ''}" data-hist-filter="${st}">${st}</button>`).join('')}
    </div>
    ${state.myBookings.length === 0
      ? `<div class="card empty-state"><h3>Chưa có lịch đặt nào</h3></div>`
      : `<div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Mã đặt</th><th>Sân & Môn</th><th>Ngày & Giờ</th><th class="text-right">Giá / Đã trả</th><th>Trạng thái</th><th class="text-right">Thao tác</th></tr></thead>
            <tbody>
              ${state.myBookings.map((b) => {
                const canCancel = ['Chờ thanh toán', 'Chờ duyệt', 'Đã xác nhận'].includes(b.trang_thai);
                const canPay = b.trang_thai === 'Chờ thanh toán' || b.trang_thai === 'Tạm khóa';
                return `
                  <tr>
                    <td><div class="font-mono font-bold">${escapeHtml(b.ma_dat_san)}</div><div class="text-muted" style="font-size:0.75rem">${escapeHtml(b.phuong_thuc_tt || 'Chưa chọn')}</div></td>
                    <td><strong>${escapeHtml(b.ten_san)}</strong><div class="text-muted" style="font-size:0.78rem">${escapeHtml(b.mon_the_thao)}</div></td>
                    <td><div>${formatDateVN(b.ngay_dat)}</div><div class="text-secondary" style="font-size:0.82rem">${escapeHtml(b.gio_bat_dau)} - ${escapeHtml(b.gio_ket_thuc)}</div></td>
                    <td class="text-right num"><div class="font-bold">${formatMoney(b.tong_tien)}</div><div class="text-muted" style="font-size:0.78rem">Đã trả: ${formatMoney(b.tien_coc)}</div></td>
                    <td>${statusBadge(b.trang_thai)}${b.ly_do_huy ? `<div class="text-muted" style="font-size:0.74rem;margin-top:3px">${escapeHtml(b.ly_do_huy)}</div>` : ''}</td>
                    <td class="text-right">
                      <div style="display:inline-flex;gap:5px;flex-wrap:wrap;justify-content:flex-end">
                        ${canPay ? `<button type="button" class="btn btn-gold btn-sm" data-pay-bk="${b.id_lich_dat}">Thanh toán</button>` : ''}
                        ${b.trang_thai !== 'Đã hủy' ? `<button type="button" class="btn btn-sm" data-split-bk="${b.id_lich_dat}" title="${t('cust.splitBtn')}">${icon('share', 13)} Chia tiền</button>` : ''}
                        ${b.trang_thai !== 'Đã hủy' ? `<button type="button" class="btn btn-sm" data-qr-bk="${b.id_lich_dat}">${icon('qr', 13)} QR</button>` : ''}
                        ${canCancel ? `<button type="button" class="btn btn-danger btn-sm" data-cancel-bk="${b.id_lich_dat}">Hủy</button>` : ''}
                      </div>
                    </td>
                  </tr>`;
              }).join('')}
            </tbody>
          </table>
          ${state.historyMeta.has_more ? `<div class="load-more-bar"><span class="text-muted" style="font-size:0.78rem">Đang hiển thị ${state.myBookings.length} / ${state.historyMeta.total} đơn</span><button type="button" class="btn btn-sm" id="btn-more-history">${t('cust.loadMore')}</button></div>` : ''}
        </div>`}
  `;
}

export function renderInvoicesTab(state, ctx) {
  if (!ctx.getUser()) {
    return `<div class="card empty-state"><h3>Đăng nhập để xem lịch sử hóa đơn giao dịch</h3><button type="button" class="btn btn-primary" id="btn-login-prompt" style="margin-top:10px">${t('nav.login')}</button></div>`;
  }
  if (state.myInvoices.length === 0) return `<div class="card empty-state"><h3>Chưa có hóa đơn giao dịch nào</h3></div>`;
  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>Mã HĐ</th><th>Loại</th><th>Thời gian</th><th>Phương thức</th><th class="text-right">Tổng tiền</th><th>Trạng thái</th><th class="text-right">Biên lai</th></tr></thead>
        <tbody>
          ${state.myInvoices.map((inv) => `
            <tr>
              <td class="font-mono font-bold">${escapeHtml(inv.ma_hoa_don)}</td>
              <td>${escapeHtml(inv.loai_hoa_don)}</td>
              <td>${escapeHtml(inv.thoi_gian_tao)}</td>
              <td>${escapeHtml(inv.phuong_thuc_tt)}</td>
              <td class="text-right font-bold num">${formatMoney(inv.tong_tien)}</td>
              <td>${statusBadge(inv.trang_thai)}</td>
              <td class="text-right"><button type="button" class="btn btn-sm" data-view-inv="${inv.id_hoa_don}">${icon('printer', 13)} Xem / In</button></td>
            </tr>`).join('')}
        </tbody>
      </table>
      ${state.invoicesMeta.has_more ? `<div class="load-more-bar"><span class="text-muted" style="font-size:0.78rem">Đang hiển thị ${state.myInvoices.length} / ${state.invoicesMeta.total} hóa đơn</span><button type="button" class="btn btn-sm" id="btn-more-invoices">${t('cust.loadMore')}</button></div>` : ''}
    </div>
  `;
}

export function bindAccountTabEvents(container, state, ctx, { reloadAll, renderBody, loadHistoryPage, loadInvoicesPage, openCheckout }) {
  container.querySelector('#btn-show-gym-qr')?.addEventListener('click', () => {
    const u = ctx.getUser(); const mem = u.membership;
    openQrTicketModal({
      title: 'Thẻ Hội Viên Gym Sport Cloud', code: mem.ma_the, subtitle: 'Quét mã tại quầy lễ tân khi vào phòng tập Gym', status: mem.trang_thai,
      details: [['Hội viên', u.ho_ten], ['Gói tập', mem.ten_goi], ['Hiệu lực đến', formatDateVN(mem.ngay_het_han)], ['Số buổi đã tập', `${mem.so_buoi_tap} buổi`]],
    });
  });
  container.querySelectorAll('[data-buy-pkg]').forEach((b) => b.addEventListener('click', () => {
    const pkg = state.packages.find((p) => p.id_goi === Number(b.dataset.buyPkg));
    if (pkg) openSubscribeModal(pkg, { ctx, onSubscribed: reloadAll });
  }));
  container.querySelectorAll('[data-hist-filter]').forEach((b) => b.addEventListener('click', async () => {
    state.historyFilter = b.dataset.histFilter; await loadHistoryPage(1, false); renderBody();
  }));
  container.querySelector('#btn-more-history')?.addEventListener('click', async () => {
    await loadHistoryPage(state.historyMeta.page + 1, true); renderBody();
  });
  container.querySelector('#btn-more-invoices')?.addEventListener('click', async () => {
    await loadInvoicesPage(state.invoicesMeta.page + 1, true); renderBody();
  });
  container.querySelectorAll('[data-qr-bk]').forEach((b) => b.addEventListener('click', () => {
    const bk = state.myBookings.find((x) => x.id_lich_dat === Number(b.dataset.qrBk));
    if (bk) openQrTicketModal({
      title: `Phiếu Check-in ${bk.ma_dat_san}`, code: bk.ma_qr, subtitle: 'Mã QR chuẩn ISO — quét tại quầy lễ tân', status: bk.trang_thai,
      details: [['Sân', bk.ten_san], ['Ngày', formatDateVN(bk.ngay_dat)], ['Giờ', `${bk.gio_bat_dau} - ${bk.gio_ket_thuc}`], ['Tổng tiền', formatMoney(bk.tong_tien)]],
    });
  }));
  container.querySelectorAll('[data-split-bk]').forEach((b) => b.addEventListener('click', () => openGroupSplitModal(Number(b.dataset.splitBk), 10)));
  container.querySelectorAll('[data-pay-bk]').forEach((b) => b.addEventListener('click', () => {
    const bk = state.myBookings.find((x) => x.id_lich_dat === Number(b.dataset.payBk));
    if (bk) openCheckout([bk]);
  }));
  container.querySelectorAll('[data-cancel-bk]').forEach((b) => b.addEventListener('click', () => {
    const bk = state.myBookings.find((x) => x.id_lich_dat === Number(b.dataset.cancelBk));
    if (bk) openCancelBookingModal(bk, reloadAll);
  }));
  container.querySelectorAll('[data-view-inv]').forEach((b) => b.addEventListener('click', () => openInvoiceModal(Number(b.dataset.viewInv))));
}
