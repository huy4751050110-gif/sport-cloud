import { api } from '../../api.js';
import { escapeHtml, formatMoney, formatDateVN, showToast, openModal, closeModal, statusBadge } from '../../utils.js';
import { openInvoiceModal } from '../../components.js';

export async function openMemberDetailModal(idHoiVien) {
  try {
    const { member, history, invoices } = await api.get(`/api/members/${idHoiVien}`);
    openModal({
      title: `Hồ sơ hội viên ${member.ma_the}`,
      size: 'lg',
      bodyHtml: `
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:14px">
          <div>
            <h3>${escapeHtml(member.ho_ten)}</h3>
            <div class="text-secondary" style="font-size:0.86rem">${escapeHtml(member.sdt)} · ${escapeHtml(member.email)}</div>
            <div style="font-size:0.86rem;margin-top:4px">Gói: <strong>${escapeHtml(member.ten_goi)}</strong> · Hạn: <strong>${formatDateVN(member.ngay_het_han)}</strong></div>
          </div>
          ${statusBadge(member.trang_thai)}
        </div>
        <h3 style="margin-bottom:6px">Lịch sử check-in tập luyện (${history.length} lần gần nhất)</h3>
        <div class="table-wrap" style="margin-bottom:14px;max-height:180px;overflow-y:auto">
          <table class="data-table">
            <thead><tr><th>Thời gian vào</th><th>Lễ tân xác thực</th><th>Ghi chú</th></tr></thead>
            <tbody>
              ${history.length === 0 ? `<tr><td colspan="3" class="text-center text-muted">Chưa có lịch sử check-in</td></tr>` : history.map((h) => `<tr><td class="font-mono">${escapeHtml(h.thoi_gian_vao)}</td><td>${escapeHtml(h.ten_nhan_vien || '—')}</td><td>${escapeHtml(h.ghi_chu)}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
        <h3 style="margin-bottom:6px">Lịch sử hóa đơn gói tập (${invoices.length})</h3>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Mã HĐ</th><th>Thời gian</th><th>Phương thức</th><th class="text-right">Số tiền</th><th class="text-right">Biên lai</th></tr></thead>
            <tbody>
              ${invoices.length === 0 ? `<tr><td colspan="5" class="text-center text-muted">Chưa có hóa đơn</td></tr>` : invoices.map((inv) => `<tr><td class="font-mono font-bold">${escapeHtml(inv.ma_hoa_don)}</td><td>${escapeHtml(inv.thoi_gian_tao)}</td><td>${escapeHtml(inv.phuong_thuc_tt)}</td><td class="text-right font-bold num">${formatMoney(inv.tong_tien)}</td><td class="text-right"><button type="button" class="btn btn-sm" data-open-inv="${inv.id_hoa_don}">In</button></td></tr>`).join('')}
            </tbody>
          </table>
        </div>
      `,
      onMount: (root) => {
        root.querySelectorAll('[data-open-inv]').forEach((b) => b.addEventListener('click', () => openInvoiceModal(Number(b.dataset.openInv))));
      },
    });
  } catch (err) { showToast(err.message, 'error'); }
}

export function openRenewMemberModal(member, packages, onDone) {
  openModal({
    title: `Gia hạn thẻ hội viên ${member.ma_the}`,
    size: 'sm',
    bodyHtml: `
      <form id="renew-form" class="field" style="gap:12px">
        <div class="alert alert-info"><div><strong>${escapeHtml(member.ho_ten)}</strong> · Hạn hiện tại: <strong>${formatDateVN(member.ngay_het_han)}</strong></div></div>
        <div class="field"><label for="rn-pkg">Chọn gói gia hạn</label><select id="rn-pkg" name="id_goi" class="select">${packages.map((p) => `<option value="${p.id_goi}" ${p.id_goi === member.id_goi ? 'selected' : ''}>${escapeHtml(p.ten_goi)} (${p.thoi_han_thang} tháng — ${formatMoney(p.gia_goi)})</option>`).join('')}</select></div>
        <div class="field"><label for="rn-pay">Phương thức</label><select id="rn-pay" name="phuong_thuc" class="select"><option value="Tiền mặt">Tiền mặt</option><option value="QR Banking">Chuyển khoản QR</option><option value="VNPAY">VNPAY</option><option value="MoMo">MoMo</option></select></div>
        <div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn" data-modal-close>Hủy</button><button type="submit" class="btn btn-primary">Gia hạn & Lập HĐ</button></div>
      </form>
    `,
    onMount: (root) => {
      root.querySelector('#renew-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const res = await api.post(`/api/members/${member.id_hoi_vien}/renew`, { id_goi: Number(fd.get('id_goi')), phuong_thuc: fd.get('phuong_thuc') });
          closeModal(); showToast(res.message, 'success');
          if (res.id_hoa_don) openInvoiceModal(res.id_hoa_don);
          onDone();
        } catch (err) { showToast(err.message, 'error'); }
      });
    },
  });
}

export function openSuspendMemberModal(member, onDone) {
  openModal({
    title: `Tạm ngưng thẻ ${member.ma_the}`,
    size: 'sm',
    bodyHtml: `
      <form id="suspend-form" class="field" style="gap:12px">
        <div style="font-size:0.88rem">Hội viên: <strong>${escapeHtml(member.ho_ten)}</strong></div>
        <div class="field"><label for="sp-days">Thời gian tạm ngưng (ngày)</label><input id="sp-days" name="so_ngay" type="number" min="1" max="180" class="input" value="30" required /></div>
        <div class="field"><label for="sp-reason">Lý do tạm ngưng *</label><textarea id="sp-reason" name="ly_do" class="textarea" placeholder="VD: Hội viên xin bảo lưu đi công tác / chấn thương..." required></textarea></div>
        <div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn" data-modal-close>Hủy</button><button type="submit" class="btn btn-danger">Xác nhận tạm ngưng</button></div>
      </form>
    `,
    onMount: (root) => {
      root.querySelector('#suspend-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const res = await api.post(`/api/members/${member.id_hoi_vien}/suspend`, { so_ngay: Number(fd.get('so_ngay')), ly_do: fd.get('ly_do') });
          closeModal(); showToast(res.message, 'success'); onDone();
        } catch (err) { showToast(err.message, 'error'); }
      });
    },
  });
}
