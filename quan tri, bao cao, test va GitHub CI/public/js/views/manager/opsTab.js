import { api } from '../../api.js';
import { escapeHtml, formatMoney, formatDateVN, showToast, confirmDialog, statusBadge } from '../../utils.js';
import { icon } from '../../icons.js';
import { t } from '../../i18n.js';
import { openVoucherModal } from './modals.js';

export function renderOpsTab(state) {
  return `
    <section class="section-block">
      <div class="section-head">
        <div><h2>Quản lý Mã giảm giá / Voucher</h2><p class="text-secondary" style="font-size:0.84rem">Khách hàng áp dụng mã khi thanh toán đặt sân (kết hợp tự động với ưu đãi Hội viên Gym).</p></div>
        <button type="button" class="btn btn-gold" id="btn-add-voucher">${icon('plus', 15)} Tạo mã giảm giá</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Mã Voucher</th><th>Mô tả</th><th>Mức giảm</th><th>Đơn tối thiểu</th><th class="text-center">Đã dùng</th><th>Hết hạn</th><th>Trạng thái</th><th class="text-right">Thao tác</th></tr></thead>
          <tbody>
            ${state.vouchers.map((v) => `
              <tr>
                <td class="font-mono font-bold" style="color:var(--brand-emerald)">${escapeHtml(v.ma_code)}</td>
                <td>${escapeHtml(v.mo_ta)}</td>
                <td class="font-bold num">${v.loai_giam === 'percent' ? `-${v.gia_tri}% (tối đa ${formatMoney(v.giam_toi_da)})` : `-${formatMoney(v.gia_tri)}`}</td>
                <td class="num">${formatMoney(v.don_toi_thieu)}</td>
                <td class="text-center num">${v.da_dung} / ${v.so_luot_toi_da}</td>
                <td>${formatDateVN(v.het_han)}</td>
                <td>${statusBadge(v.trang_thai === 'Đang mở' ? 'Đang hoạt động' : 'Tạm ngưng')}</td>
                <td class="text-right"><div style="display:inline-flex;gap:5px"><button type="button" class="btn btn-sm" data-toggle-vc="${v.id_ma}">${v.trang_thai === 'Đang mở' ? 'Tạm dừng' : 'Mở lại'}</button><button type="button" class="btn btn-danger btn-sm" data-del-vc="${v.id_ma}">Xóa</button></div></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </section>

    <section class="card section-block">
      <div class="card-header">
        <div><h2>Nhật ký hoạt động hệ thống (${state.auditLogs.length} / ${state.auditMeta.total || state.auditLogs.length} sự kiện)</h2><p class="text-secondary" style="font-size:0.82rem">Ghi nhận tự động mọi thao tác đặt sân, check-in, xuất hóa đơn POS, phân ca và khuyến mãi.</p></div>
        <button type="button" class="btn btn-sm" id="btn-refresh-audit">${icon('refresh', 14)} Làm mới</button>
      </div>
      <div>
        ${state.auditLogs.length === 0 ? `<div class="empty-state">Chưa có nhật ký nào</div>` : state.auditLogs.map((log) => `
          <div class="audit-item">
            <div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <strong>${escapeHtml(log.hanh_dong)}</strong>
                ${log.doi_tuong ? `<code class="font-mono" style="font-size:0.78rem;padding:1px 6px;border-radius:4px;background:var(--bg-subtle)">${escapeHtml(log.doi_tuong)}</code>` : ''}
                <span class="badge ${log.vai_tro === 'Quản lý' ? 'badge-gold' : log.vai_tro === 'Nhân viên' ? 'badge-info' : 'badge-neutral'}">${escapeHtml(log.ten_nguoi_thuc_hien)} · ${escapeHtml(log.vai_tro)}</span>
              </div>
              <div class="text-secondary" style="font-size:0.84rem;margin-top:3px">${escapeHtml(log.chi_tiet)}</div>
            </div>
            <span class="text-muted font-mono" style="font-size:0.76rem;white-space:nowrap">${escapeHtml(log.thoi_gian)}</span>
          </div>`).join('')}
        ${state.auditMeta.has_more ? `<div class="load-more-bar"><span class="text-muted" style="font-size:0.78rem">Đang hiển thị ${state.auditLogs.length} / ${state.auditMeta.total} sự kiện</span><button type="button" class="btn btn-sm" id="btn-more-audit">${t('cust.loadMore')}</button></div>` : ''}
      </div>
    </section>
  `;
}

export function bindOpsTabEvents(container, state, { reload, loadMoreAudit }) {
  container.querySelector('#btn-add-voucher')?.addEventListener('click', () => openVoucherModal(reload));
  container.querySelectorAll('[data-toggle-vc]').forEach((b) => b.addEventListener('click', async () => {
    const v = state.vouchers.find((x) => x.id_ma === Number(b.dataset.toggleVc)); if (!v) return;
    try { const res = await api.put(`/api/vouchers/${v.id_ma}`, { trang_thai: v.trang_thai === 'Đang mở' ? 'Tạm dừng' : 'Đang mở' }); showToast(res.message, 'success'); reload(); }
    catch (err) { showToast(err.message, 'error'); }
  }));
  container.querySelectorAll('[data-del-vc]').forEach((b) => b.addEventListener('click', () => {
    const v = state.vouchers.find((x) => x.id_ma === Number(b.dataset.delVc));
    confirmDialog({
      title: `Xóa mã ${v?.ma_code || ''}`, message: 'Bạn chắc chắn muốn xóa mã giảm giá này?', confirmLabel: 'Xóa', danger: true,
      onConfirm: async () => { const res = await api.del(`/api/vouchers/${v.id_ma}`); showToast(res.message, 'success'); reload(); },
    });
  }));
  container.querySelector('#btn-refresh-audit')?.addEventListener('click', reload);
  container.querySelector('#btn-more-audit')?.addEventListener('click', loadMoreAudit);
}
