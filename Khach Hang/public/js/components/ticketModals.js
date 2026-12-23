import { api } from '../api.js';
import { escapeHtml, formatMoney, openModal, showToast, statusBadge, printHtml } from '../utils.js';
import { renderQrSvg } from '../qr.js';
import { icon } from '../icons.js';

export function openQrTicketModal({ title, code, subtitle, details = [], status }) {
  openModal({
    title,
    size: 'sm',
    bodyHtml: `
      <div class="qr-box">
        ${renderQrSvg(code, 176)}
        <div class="font-mono font-bold" style="font-size:1.05rem;letter-spacing:0.04em">${escapeHtml(code)}</div>
        ${status ? statusBadge(status) : ''}
        <div class="text-secondary" style="font-size:0.84rem;text-align:center">${escapeHtml(subtitle)}</div>
      </div>
      <div style="margin-top:14px;display:flex;flex-direction:column;gap:6px;font-size:0.87rem">
        ${details.map(([k, v]) => `
          <div style="display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px solid var(--border-default)">
            <span class="text-secondary">${escapeHtml(k)}</span><strong>${escapeHtml(v)}</strong>
          </div>`).join('')}
      </div>
    `,
    footerHtml: `
      <button type="button" class="btn" id="btn-copy-qr">Sao chép mã QR</button>
      <button type="button" class="btn btn-primary" data-modal-close>Đóng</button>
    `,
    onMount: (root) => {
      root.querySelector('#btn-copy-qr').addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(code);
          showToast('Đã sao chép mã QR: ' + code, 'success');
        } catch {
          showToast('Mã QR: ' + code, 'info');
        }
      });
    },
  });
}

export async function openInvoiceModal(invoiceId) {
  try {
    const res = await api.get(`/api/invoices/${invoiceId}`);
    const inv = res.invoice;
    const itemsHtml = inv.items?.length
      ? `<table class="data-table" style="margin-top:12px">
          <thead><tr><th>Dịch vụ</th><th class="text-center">SL</th><th class="text-right">Đơn giá</th><th class="text-right">Thành tiền</th></tr></thead>
          <tbody>
            ${inv.items.map((it) => `
              <tr>
                <td>${escapeHtml(it.ten_dich_vu)} <span class="text-muted">(${escapeHtml(it.don_vi_tinh)})</span></td>
                <td class="text-center">${it.so_luong}</td>
                <td class="text-right">${formatMoney(it.don_gia)}</td>
                <td class="text-right font-bold">${formatMoney(it.so_luong * it.don_gia)}</td>
              </tr>`).join('')}
          </tbody>
        </table>`
      : '';

    const receiptBody = `
      <div class="receipt-doc">
        <div class="receipt-head">
          <h2 style="font-size:1.25rem;color:#153b2b">SPORT CLOUD — HÓA ĐƠN ĐIỆN TỬ</h2>
          <p class="text-secondary" style="font-size:0.84rem">170 An Dương Vương, Quy Nhơn · Hotline: 0905 100 001</p>
        </div>
        <div class="form-row-2" style="font-size:0.87rem;margin-bottom:12px">
          <div>
            <div><strong>Mã hóa đơn:</strong> <span class="font-mono">${escapeHtml(inv.ma_hoa_don)}</span></div>
            <div><strong>Loại hóa đơn:</strong> ${escapeHtml(inv.loai_hoa_don)}</div>
            <div><strong>Khách hàng:</strong> ${escapeHtml(inv.ten_khach || 'Khách lẻ')}</div>
          </div>
          <div>
            <div><strong>Thời gian:</strong> ${escapeHtml(inv.thoi_gian_tao)}</div>
            <div><strong>Phương thức:</strong> ${escapeHtml(inv.phuong_thuc_tt || 'Tiền mặt')}</div>
            <div><strong>Trạng thái:</strong> ${statusBadge(inv.trang_thai)}</div>
          </div>
        </div>
        ${inv.ten_san ? `<div style="font-size:0.87rem;margin-bottom:8px"><strong>Sân áp dụng:</strong> ${escapeHtml(inv.ten_san)} (${escapeHtml(inv.ma_dat_san || '')})</div>` : ''}
        ${inv.ghi_chu ? `<div style="font-size:0.85rem;color:var(--text-secondary);margin-bottom:8px"><strong>Nội dung:</strong> ${escapeHtml(inv.ghi_chu)}</div>` : ''}
        ${itemsHtml}
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:16px;padding-top:12px;border-top:2px solid var(--border-strong);font-size:1.05rem">
          <strong>TỔNG THANH TOÁN</strong>
          <strong style="font-size:1.25rem;color:var(--brand-emerald)">${formatMoney(inv.tong_tien)}</strong>
        </div>
      </div>
    `;

    openModal({
      title: `Hóa đơn ${inv.ma_hoa_don}`,
      bodyHtml: receiptBody,
      footerHtml: `<button type="button" class="btn" data-modal-close>Đóng</button><button type="button" class="btn btn-gold" id="btn-print-inv">${icon('printer', 15)} In / Xuất PDF hóa đơn</button>`,
      onMount: (root) => { root.querySelector('#btn-print-inv').addEventListener('click', () => printHtml(receiptBody)); },
    });
  } catch (err) { showToast(err.message, 'error'); }
}
