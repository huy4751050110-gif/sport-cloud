import { api } from '../../api.js';
import { escapeHtml, formatMoney, formatDateVN, showToast, openModal, closeModal, statusBadge, printHtml } from '../../utils.js';
import { renderQrSvg } from '../../qr.js';
import { icon } from '../../icons.js';
import { openGroupSplitModal } from './modals.js';

export function openBookingPaymentModal(bookings, { ctx, state, onCompleted, onReleased }) {
  let step = bookings.every((b) => b.trang_thai === 'Chờ thanh toán') ? 'pay' : 'confirm';
  let payType = 'full';
  let method = 'VNPAY';
  let note = '';
  let voucherCode = '';
  let discountState = null;
  let paidBookings = [];
  let vnpayPreview = null;

  const rawSubtotal = bookings.reduce((s, b) => s + Number(b.tong_tien), 0);

  const refreshDiscount = async (code) => {
    try {
      const res = await api.post('/api/vouchers/validate', { subtotal: rawSubtotal, ma_code: code || '' });
      discountState = res.discount;
      voucherCode = code || '';
      return true;
    } catch (err) {
      showToast(err.message, 'error');
      return false;
    }
  };

  const renderModal = () => {
    const finalTotal = discountState ? discountState.final_total : rawSubtotal;
    const deposit = Math.round(finalTotal * 0.3);
    const amountNow = method === 'Tiền mặt' ? 0 : (payType === 'deposit' ? deposit : finalTotal);
    const activeVouchers = state.summary?.active_vouchers || [];

    const stepperHtml = `
      <div class="stepper">
        <span class="step-pill ${step === 'confirm' ? 'active' : 'done'}">1. Xác nhận & Ưu đãi</span>
        <span>→</span>
        <span class="step-pill ${step === 'pay' ? 'active' : step === 'done' ? 'done' : ''}">2. Thanh toán</span>
        <span>→</span>
        <span class="step-pill ${step === 'done' ? 'active' : ''}">3. Vé QR Check-in</span>
      </div>
    `;

    const bkSummary = `
      <div class="table-wrap" style="margin-bottom:14px;max-height:190px;overflow-y:auto">
        <table class="data-table">
          <thead><tr><th>Sân</th><th>Ngày</th><th>Khung giờ</th><th class="text-right">Đơn giá</th></tr></thead>
          <tbody>
            ${bookings.map((b) => `
              <tr>
                <td><strong>${escapeHtml(b.ten_san)}</strong><div class="text-muted font-mono" style="font-size:0.75rem">${escapeHtml(b.ma_dat_san)}</div></td>
                <td>${formatDateVN(b.ngay_dat)}</td>
                <td>${escapeHtml(b.gio_bat_dau)} - ${escapeHtml(b.gio_ket_thuc)}</td>
                <td class="text-right font-bold num">${formatMoney(b.tong_tien)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    `;

    if (step === 'confirm') {
      openModal({
        title: 'Xác nhận đặt sân & Áp dụng ưu đãi',
        size: 'lg',
        bodyHtml: `
          ${stepperHtml}
          <div class="alert alert-warn" style="margin-bottom:12px">
            <span>${icon('clock', 15)} Đang tạm khóa <strong>${bookings.length} khung giờ</strong> trong 5 phút cho riêng bạn.</span>
          </div>
          ${bkSummary}
          <div class="card" style="padding:12px 14px;margin-bottom:12px;background:var(--bg-subtle)">
            <div style="display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap">
              <div class="field" style="flex:1;min-width:180px">
                <label for="vc-input">${icon('tag', 13)} Mã giảm giá / Voucher</label>
                <input id="vc-input" class="input font-mono" value="${escapeHtml(voucherCode)}" placeholder="VD: SPORTCLOUD10, KHAIXUAN50K" />
              </div>
              <button type="button" class="btn btn-primary" id="btn-apply-vc">Áp dụng mã</button>
            </div>
            ${activeVouchers.length > 0 ? `
              <div class="chip-group" style="margin-top:8px">
                ${activeVouchers.map((v) => `
                  <button type="button" class="chip ${voucherCode.toUpperCase() === v.ma_code ? 'active' : ''}" style="font-size:0.75rem;padding:3px 10px" data-quick-vc="${escapeHtml(v.ma_code)}">
                    ${escapeHtml(v.ma_code)} (${v.loai_giam === 'percent' ? `-${v.gia_tri}%` : `-${formatMoney(v.gia_tri)}`})
                  </button>`).join('')}
              </div>` : ''}
          </div>
          <div class="card" style="padding:14px;margin-bottom:12px;display:flex;flex-direction:column;gap:6px;font-size:0.9rem">
            <div style="display:flex;justify-content:space-between"><span class="text-secondary">Tạm tính (${bookings.length} ca):</span><strong class="num">${formatMoney(rawSubtotal)}</strong></div>
            ${discountState?.member_discount > 0 ? `<div style="display:flex;justify-content:space-between;color:var(--brand-emerald)"><span>${icon('sparkles', 14)} ${escapeHtml(discountState.member_perk_label)}:</span><strong class="num">-${formatMoney(discountState.member_discount)}</strong></div>` : ''}
            ${discountState?.voucher_discount > 0 ? `<div style="display:flex;justify-content:space-between;color:var(--brand-emerald)"><span>${icon('tag', 14)} Voucher ${escapeHtml(discountState.voucher.ma_code)}:</span><strong class="num">-${formatMoney(discountState.voucher_discount)}</strong></div>` : ''}
            <div style="display:flex;justify-content:space-between;padding-top:8px;border-top:1px solid var(--border-default);font-size:1.05rem">
              <strong>Tổng cần thanh toán:</strong>
              <strong class="num" style="color:var(--brand-emerald);font-size:1.2rem">${formatMoney(finalTotal)}</strong>
            </div>
          </div>
          <div class="field"><label for="bk-note">Ghi chú cho lễ tân</label><input id="bk-note" class="input" value="${escapeHtml(note)}" placeholder="VD: Cần chuẩn bị thêm bóng, áo bib..." /></div>
        `,
        footerHtml: `
          <button type="button" class="btn btn-danger" id="btn-cancel-hold">Hủy bỏ (mở lại ca)</button>
          <button type="button" class="btn btn-primary" id="btn-confirm-hold">Tiếp tục thanh toán ${icon('arrowRight', 15)}</button>
        `,
        onMount: (root) => {
          root.querySelector('#btn-apply-vc').addEventListener('click', async () => {
            const val = root.querySelector('#vc-input').value.trim().toUpperCase();
            if (await refreshDiscount(val)) { if (val) showToast(`Đã áp dụng mã ${val}!`, 'success'); renderModal(); }
          });
          root.querySelectorAll('[data-quick-vc]').forEach((b) => b.addEventListener('click', async () => {
            if (await refreshDiscount(b.dataset.quickVc)) { showToast(`Đã áp dụng mã ${b.dataset.quickVc}`, 'success'); renderModal(); }
          }));
          root.querySelector('#btn-cancel-hold').addEventListener('click', async () => {
            await api.post('/api/bookings/release', { booking_ids: bookings.map((b) => b.id_lich_dat) });
            closeModal(); showToast('Đã hủy giữ chỗ và mở lại khung giờ trống', 'info');
            onReleased();
          });
          root.querySelector('#btn-confirm-hold').addEventListener('click', async () => {
            note = root.querySelector('#bk-note').value.trim();
            try {
              const res = await api.post('/api/bookings/confirm', { booking_ids: bookings.map((b) => b.id_lich_dat), ghi_chu: note });
              bookings = res.bookings; step = 'pay'; renderModal();
            } catch (err) { showToast(err.message, 'error'); }
          });
        },
      });
      return;
    }

    if (step === 'pay') {
      const payMethods = [
        ['VNPAY', 'VNPAY QR / Cổng Sandbox HMAC-SHA512'],
        ['MoMo', 'Ví điện tử MoMo xác nhận tức thì'],
        ['QR Banking', 'Chuyển khoản VietQR 24/7'],
        ['Tiền mặt', 'Đặt giữ sân & thanh toán tại quầy (chờ duyệt)'],
      ];
      const qrContent = vnpayPreview?.payment_url || `SPORTCLOUD|${method}|${bookings.map((b) => b.ma_dat_san).join(',')}|${amountNow}`;

      openModal({
        title: 'Thanh toán lịch đặt sân',
        size: 'lg',
        bodyHtml: `
          ${stepperHtml}
          ${method !== 'Tiền mặt' ? `
            <div class="field" style="margin-bottom:10px">
              <label>Hình thức thanh toán</label>
              <div class="chip-group">
                <button type="button" class="chip ${payType === 'full' ? 'active' : ''}" data-pay-type="full">Thanh toán 100% (${formatMoney(finalTotal)})</button>
                <button type="button" class="chip ${payType === 'deposit' ? 'active' : ''}" data-pay-type="deposit">Đặt cọc 30% (${formatMoney(deposit)})</button>
              </div>
            </div>` : ''}
          <div class="pay-methods">
            ${payMethods.map(([id, desc]) => `
              <button type="button" class="pay-method-btn ${method === id ? 'active' : ''}" data-pay-method="${id}">
                <strong>${id}</strong><span class="text-secondary" style="font-size:0.8rem">${desc}</span>
              </button>`).join('')}
          </div>
          ${method !== 'Tiền mặt' ? `
            <div class="qr-box" style="margin-top:10px">
              ${renderQrSvg(qrContent, 142)}
              <div style="font-size:0.88rem;text-align:center">
                Quét mã thực tế (chuẩn ISO QR) qua <strong>${escapeHtml(method)}</strong> · <strong class="num" style="color:var(--brand-emerald)">${formatMoney(amountNow)}</strong>
                <div class="text-muted" style="font-size:0.76rem">Nội dung: <code class="font-mono">${escapeHtml(bookings[0].ma_dat_san)}</code></div>
              </div>
              ${method === 'VNPAY' ? `<button type="button" class="btn btn-sm" id="btn-vnpay-hmac">${icon('shield', 13)} Tạo URL VNPAY chữ ký HMAC-SHA512 & Xác thực IPN</button>` : ''}
            </div>` : `<div class="alert alert-info" style="margin-top:10px"><span>Đơn thanh toán tại sân sẽ chuyển sang <strong>Chờ duyệt</strong> để lễ tân xác nhận.</span></div>`}
          <div id="pay-err" class="alert alert-danger" style="display:none;margin-top:10px"></div>
        `,
        footerHtml: `
          <button type="button" class="btn btn-ghost btn-sm" id="btn-sim-fail">Mô phỏng lỗi cổng TT</button>
          <button type="button" class="btn" data-modal-close>Để sau</button>
          <button type="button" class="btn btn-primary" id="btn-submit-pay">${icon('checkCircle', 15)} ${method === 'Tiền mặt' ? 'Gửi yêu cầu đặt sân' : `Xác nhận thanh toán (${formatMoney(amountNow)})`}</button>
        `,
        onMount: (root) => {
          root.querySelectorAll('[data-pay-type]').forEach((b) => b.addEventListener('click', () => { payType = b.dataset.payType; renderModal(); }));
          root.querySelectorAll('[data-pay-method]').forEach((b) => b.addEventListener('click', () => { method = b.dataset.payMethod; vnpayPreview = null; renderModal(); }));
          const executePay = async (simulateFail) => {
            const errBox = root.querySelector('#pay-err');
            errBox.style.display = 'none';
            try {
              const res = await api.post('/api/payments/bookings', {
                booking_ids: bookings.map((b) => b.id_lich_dat),
                phuong_thuc: method, hinh_thuc: payType, ma_giam_gia: voucherCode, simulate_fail: simulateFail,
              });
              paidBookings = res.bookings || []; step = 'done';
              showToast(res.message, 'success'); ctx.refreshUser(); renderModal();
            } catch (err) { errBox.textContent = err.message; errBox.style.display = 'flex'; }
          };
          root.querySelector('#btn-submit-pay').addEventListener('click', () => executePay(false));
          root.querySelector('#btn-sim-fail').addEventListener('click', () => executePay(true));
          root.querySelector('#btn-vnpay-hmac')?.addEventListener('click', async () => {
            try {
              vnpayPreview = await api.post('/api/payments/vnpay/create-url', {
                booking_ids: bookings.map((b) => b.id_lich_dat), hinh_thuc: payType, ma_giam_gia: voucherCode,
              });
              if (vnpayPreview.mode === 'vnpay_sandbox') { window.open(vnpayPreview.payment_url, '_blank'); return; }
              const ipnRes = await api.get(vnpayPreview.signed_ipn_url);
              if (ipnRes.RspCode === '00') {
                const my = await api.get('/api/bookings/my?limit=20');
                const idSet = new Set(bookings.map((b) => b.id_lich_dat));
                paidBookings = (my.bookings || []).filter((b) => idSet.has(b.id_lich_dat));
                step = 'done'; showToast('Xác thực chữ ký VNPAY HMAC-SHA512 IPN thành công!', 'success');
                ctx.refreshUser(); renderModal();
              }
            } catch (err) { showToast(err.message, 'error'); }
          });
        },
      });
      return;
    }

    const ticketsHtml = paidBookings.map((b) => `
      <div class="eticket">
        <div class="eticket-head">
          <div><div style="font-size:0.72rem;opacity:0.8">SPORT CLOUD E-TICKET</div><strong style="font-size:1.05rem">${escapeHtml(b.ten_san)}</strong></div>
          ${statusBadge(b.trang_thai)}
        </div>
        <div class="eticket-body">
          <div style="padding:6px;border:1px solid var(--border-default);border-radius:8px;background:#fff">${renderQrSvg(b.ma_qr, 118)}</div>
          <div style="flex:1;min-width:190px;display:grid;gap:6px;font-size:0.87rem">
            <div><strong>Ngày chơi:</strong> ${formatDateVN(b.ngay_dat)} · <strong>${escapeHtml(b.gio_bat_dau)} – ${escapeHtml(b.gio_ket_thuc)}</strong></div>
            <div><strong>Mã QR Check-in:</strong> <code class="font-mono font-bold" style="color:var(--brand-emerald)">${escapeHtml(b.ma_qr)}</code></div>
            <div><strong>Đã thanh toán:</strong> <strong class="num">${formatMoney(b.tien_coc)}</strong> / ${formatMoney(b.tong_tien)} (${escapeHtml(b.phuong_thuc_tt)})</div>
          </div>
        </div>
      </div>`).join('');

    openModal({
      title: 'Đặt sân thành công — Vé điện tử QR',
      size: 'lg',
      bodyHtml: `${stepperHtml}<div class="alert alert-success" style="margin-bottom:14px"><span>${icon('checkCircle', 16)} Mã QR chuẩn ISO — quét trực tiếp được bằng Camera điện thoại / Zalo hoặc máy quét lễ tân.</span></div><div style="display:grid;gap:12px">${ticketsHtml}</div>`,
      footerHtml: `
        ${paidBookings[0] ? `<button type="button" class="btn btn-gold" id="btn-eticket-split">${icon('share', 15)} Chia tiền cùng đội</button>` : ''}
        <button type="button" class="btn" id="btn-print-eticket">${icon('printer', 15)} In / Lưu vé</button>
        <button type="button" class="btn btn-primary" id="btn-go-history">Xem lịch sử đặt sân</button>
      `,
      onMount: (root) => {
        root.querySelector('#btn-print-eticket').addEventListener('click', () => printHtml(`<div class="receipt-doc">${ticketsHtml}</div>`));
        root.querySelector('#btn-eticket-split')?.addEventListener('click', () => openGroupSplitModal(paidBookings[0].id_lich_dat, 10));
        root.querySelector('#btn-go-history').addEventListener('click', () => { closeModal(); onCompleted(); });
      },
    });
  };

  refreshDiscount('').then(() => renderModal());
}
