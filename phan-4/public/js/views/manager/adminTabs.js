import { api } from '../../api.js';
import { escapeHtml, formatMoney, formatDateVN, showToast, confirmDialog, statusBadge } from '../../utils.js';
import { icon } from '../../icons.js';
import { openEditCourtModal, openPackageModal, openServiceModal, openRestockModal } from './modals.js';
import { openMemberDetailModal, openRenewMemberModal, openSuspendMemberModal } from './memberModals.js';

export function renderCourtsTab(state) {
  return `
    <section class="card section-block">
      <div class="card-header"><div><h2>Quản lý sân và giá theo khung giờ</h2><p class="text-secondary" style="font-size:0.84rem">Sửa nhanh giá giờ thường/cao điểm hoặc cấu hình chi tiết khung giờ ngày thường, cuối tuần, ngày lễ.</p></div></div>
      <div>
        ${state.courts.map((c) => {
          const isMaint = c.trang_thai === 'Đang bảo trì';
          return `
            <div class="court-admin-row" data-court-row="${c.id_san}">
              <div>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><strong>${escapeHtml(c.ten_san)}</strong>${statusBadge(c.trang_thai)}</div>
                <div class="text-secondary" style="font-size:0.82rem">${escapeHtml(c.mon_the_thao)} · ${escapeHtml(c.ten_loai_san)} · ${c.suc_chua} người</div>
                <div class="text-muted" style="font-size:0.76rem">Cuối tuần ×${c.he_so_cuoi_tuan} · Ngày lễ ×${c.he_so_ngay_le}</div>
              </div>
              <div class="field"><label>Giá thường (06h-17h)</label><input type="number" step="5000" min="1000" class="input num" data-in-normal="${c.id_san}" value="${c.gia_thuong}" /></div>
              <div class="field"><label>Giá cao điểm (17h-22h)</label><input type="number" step="5000" min="1000" class="input num" data-in-peak="${c.id_san}" value="${c.gia_cao_diem}" /></div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">
                <button type="button" class="btn btn-primary btn-sm" data-save-price="${c.id_san}">Lưu giá</button>
                <button type="button" class="btn btn-sm" data-edit-court="${c.id_san}">Chi tiết & Ca</button>
                <button type="button" class="btn btn-sm ${isMaint ? 'btn-gold' : ''}" data-toggle-maint="${c.id_san}">${isMaint ? 'Mở lại sân' : 'Bảo trì'}</button>
                <button type="button" class="btn btn-danger btn-sm" data-del-court="${c.id_san}">Xóa</button>
              </div>
            </div>`;
        }).join('')}
      </div>
    </section>

    <section class="card section-block">
      <div class="card-header"><h2>Thêm sân mới</h2></div>
      <div class="card-body">
        <form id="add-court-form" class="form-grid" style="align-items:end">
          <div class="field"><label for="nc-name">Tên sân *</label><input id="nc-name" name="ten_san" class="input" placeholder="VD: Sân 5 người A3" required /></div>
          <div class="field"><label for="nc-type">Loại sân *</label><select id="nc-type" name="id_loai_san" class="select">${state.sportTypes.map((st) => `<option value="${st.id_loai_san}">${escapeHtml(st.ten_loai_san)} (${escapeHtml(st.mon_the_thao)})</option>`).join('')}</select></div>
          <div class="field"><label for="nc-cap">Sức chứa</label><input id="nc-cap" name="suc_chua" type="number" min="2" class="input" value="10" required /></div>
          <div class="field"><label for="nc-normal">Giá thường *</label><input id="nc-normal" name="gia_thuong" type="number" step="5000" min="1000" class="input" value="250000" required /></div>
          <div class="field"><label for="nc-peak">Giá cao điểm *</label><input id="nc-peak" name="gia_cao_diem" type="number" step="5000" min="1000" class="input" value="350000" required /></div>
          <div class="field"><label for="nc-loc">Vị trí</label><input id="nc-loc" name="vi_tri" class="input" value="Khu A - Sport Cloud Quy Nhơn" /></div>
          <div><button type="submit" class="btn btn-gold" style="width:100%">${icon('plus', 15)} Thêm sân</button></div>
        </form>
      </div>
    </section>

    <section class="card section-block">
      <div class="card-header"><h2>Thiết lập gói tập Gym / Hội viên</h2><button type="button" class="btn btn-gold btn-sm" id="btn-add-pkg">${icon('plus', 14)} Thêm gói tập</button></div>
      <div class="table-wrap" style="border:none;border-radius:0">
        <table class="data-table">
          <thead><tr><th>Tên gói tập</th><th>Thời hạn</th><th class="text-right">Giá gói</th><th>Quyền lợi</th><th>Trạng thái</th><th class="text-right">Sửa</th></tr></thead>
          <tbody>
            ${state.packages.map((p) => `
              <tr>
                <td><strong>${escapeHtml(p.ten_goi)}</strong></td><td>${p.thoi_han_thang} tháng</td>
                <td class="text-right font-bold num" style="color:var(--brand-emerald)">${formatMoney(p.gia_goi)}</td>
                <td class="text-secondary" style="font-size:0.82rem;max-width:300px">${escapeHtml(p.quyen_loi)}</td>
                <td>${statusBadge(p.trang_thai === 'Đang mở' ? 'Đang hoạt động' : 'Tạm ngưng')}</td>
                <td class="text-right"><button type="button" class="btn btn-sm" data-edit-pkg="${p.id_goi}">Cấu hình</button></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

export function renderServicesTab(state) {
  return `
    <section class="section-block">
      <div class="section-head">
        <div><h2>Quản lý dịch vụ đi kèm & Kho dụng cụ</h2><p class="text-secondary" style="font-size:0.84rem">Quản lý giá bán, giá cho thuê và tồn kho tự động trừ khi lễ tân lập hóa đơn.</p></div>
        <button type="button" class="btn btn-gold" id="btn-add-service">${icon('plus', 15)} Thêm dịch vụ mới</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Tên dịch vụ / Dụng cụ</th><th>Loại</th><th>Đơn vị</th><th class="text-right">Đơn giá</th><th class="text-center">Tồn kho</th><th>Trạng thái</th><th class="text-right">Thao tác</th></tr></thead>
          <tbody>
            ${state.services.map((sv) => `
              <tr>
                <td><strong>${escapeHtml(sv.ten_dich_vu)}</strong></td>
                <td><span class="badge badge-neutral">${escapeHtml(sv.loai_dich_vu)}</span></td>
                <td>${escapeHtml(sv.don_vi_tinh)}</td>
                <td class="text-right font-bold num">${formatMoney(sv.don_gia)}</td>
                <td class="text-center"><span class="badge ${sv.so_luong_ton <= 15 ? 'badge-warn' : 'badge-success'} num">${sv.so_luong_ton}</span></td>
                <td>${statusBadge(sv.trang_thai)}</td>
                <td class="text-right">
                  <div style="display:inline-flex;gap:5px;flex-wrap:wrap;justify-content:flex-end">
                    <button type="button" class="btn btn-sm" data-restock-sv="${sv.id_dich_vu}">+ Nhập</button>
                    <button type="button" class="btn btn-sm" data-edit-sv="${sv.id_dich_vu}">Sửa</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del-sv="${sv.id_dich_vu}">Xóa</button>
                  </div>
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

export function renderMembersTab(state) {
  const statuses = ['Tất cả', 'Đang hoạt động', 'Tạm ngưng', 'Hết hạn'];
  return `
    <section class="section-block">
      <div class="filter-bar">
        <div class="field" style="flex:1;min-width:220px"><label for="mem-search">${icon('search', 13)} Tìm hội viên theo SĐT, Mã thẻ, Họ tên</label><input id="mem-search" class="input" value="${escapeHtml(state.memberSearch)}" placeholder="VD: SC-GYM-1001, 0912..." /></div>
        <button type="button" class="btn btn-primary" id="btn-mem-search">Tìm kiếm</button>
      </div>
      <div class="chip-group" style="margin-bottom:14px">${statuses.map((st) => `<button type="button" class="chip ${state.memberFilter === st ? 'active' : ''}" data-mem-filter="${st}">${st}</button>`).join('')}</div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Mã thẻ</th><th>Hội viên</th><th>Gói đang dùng</th><th>Thời hạn</th><th class="text-center">Số buổi</th><th>Trạng thái</th><th class="text-right">Thao tác</th></tr></thead>
          <tbody>
            ${state.members.length === 0
              ? `<tr><td colspan="7" class="text-center text-muted">Không tìm thấy hội viên nào</td></tr>`
              : state.members.map((m) => `
                <tr>
                  <td class="font-mono font-bold">${escapeHtml(m.ma_the)}</td>
                  <td><strong>${escapeHtml(m.ho_ten)}</strong><div class="text-muted font-mono" style="font-size:0.78rem">${escapeHtml(m.sdt)}</div></td>
                  <td>${escapeHtml(m.ten_goi)}</td>
                  <td><div>${formatDateVN(m.ngay_bat_dau)} → <strong>${formatDateVN(m.ngay_het_han)}</strong></div>${m.ly_do_tam_ngung ? `<div class="text-muted" style="font-size:0.74rem">Lý do: ${escapeHtml(m.ly_do_tam_ngung)}</div>` : ''}</td>
                  <td class="text-center font-bold num">${m.so_buoi_tap}</td>
                  <td>${statusBadge(m.trang_thai)}</td>
                  <td class="text-right">
                    <div style="display:inline-flex;gap:5px;flex-wrap:wrap;justify-content:flex-end">
                      <button type="button" class="btn btn-sm" data-mem-detail="${m.id_hoi_vien}">Chi tiết</button>
                      <button type="button" class="btn btn-primary btn-sm" data-mem-renew="${m.id_hoi_vien}">Gia hạn</button>
                      ${m.trang_thai === 'Đang hoạt động' ? `<button type="button" class="btn btn-danger btn-sm" data-mem-suspend="${m.id_hoi_vien}">Tạm ngưng</button>` : m.trang_thai === 'Tạm ngưng' ? `<button type="button" class="btn btn-gold btn-sm" data-mem-reactivate="${m.id_hoi_vien}">Mở lại</button>` : ''}
                    </div>
                  </td>
                </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

export function bindAdminTabEvents(container, state, { reload }) {
  container.querySelectorAll('[data-save-price]').forEach((b) => b.addEventListener('click', async () => {
    const id = Number(b.dataset.savePrice);
    const normal = Number(container.querySelector(`[data-in-normal="${id}"]`).value);
    const peak = Number(container.querySelector(`[data-in-peak="${id}"]`).value);
    try { const res = await api.put(`/api/courts/${id}`, { gia_thuong: normal, gia_cao_diem: peak }); showToast(res.message, 'success'); reload(); }
    catch (err) { showToast(err.message, 'error'); }
  }));
  container.querySelectorAll('[data-edit-court]').forEach((b) => b.addEventListener('click', () => openEditCourtModal(Number(b.dataset.editCourt), state.sportTypes, reload)));
  container.querySelectorAll('[data-toggle-maint]').forEach((b) => b.addEventListener('click', async () => {
    const c = state.courts.find((x) => x.id_san === Number(b.dataset.toggleMaint));
    if (!c) return;
    try { const res = await api.put(`/api/courts/${c.id_san}`, { trang_thai: c.trang_thai === 'Đang bảo trì' ? 'Sẵn sàng' : 'Đang bảo trì' }); showToast(res.message, 'success'); reload(); }
    catch (err) { showToast(err.message, 'error'); }
  }));
  container.querySelectorAll('[data-del-court]').forEach((b) => b.addEventListener('click', () => {
    const c = state.courts.find((x) => x.id_san === Number(b.dataset.delCourt));
    confirmDialog({
      title: `Xóa ${c?.ten_san || 'sân'}`, message: 'Hệ thống sẽ kiểm tra ràng buộc lịch đặt đang chờ trước khi xóa. Bạn chắc chắn muốn tiếp tục?',
      confirmLabel: 'Xóa sân', danger: true,
      onConfirm: async () => { const res = await api.del(`/api/courts/${c.id_san}`); showToast(res.message, 'success'); reload(); },
    });
  }));
  container.querySelector('#add-court-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { const res = await api.post('/api/courts', Object.fromEntries(new FormData(e.target).entries())); showToast(res.message, 'success'); reload(); }
    catch (err) { showToast(err.message, 'error'); }
  });
  container.querySelector('#btn-add-pkg')?.addEventListener('click', () => openPackageModal(null, reload));
  container.querySelectorAll('[data-edit-pkg]').forEach((b) => b.addEventListener('click', () => {
    const pkg = state.packages.find((p) => p.id_goi === Number(b.dataset.editPkg)); if (pkg) openPackageModal(pkg, reload);
  }));

  container.querySelector('#btn-add-service')?.addEventListener('click', () => openServiceModal(null, reload));
  container.querySelectorAll('[data-edit-sv]').forEach((b) => b.addEventListener('click', () => { const sv = state.services.find((s) => s.id_dich_vu === Number(b.dataset.editSv)); if (sv) openServiceModal(sv, reload); }));
  container.querySelectorAll('[data-restock-sv]').forEach((b) => b.addEventListener('click', () => { const sv = state.services.find((s) => s.id_dich_vu === Number(b.dataset.restockSv)); if (sv) openRestockModal(sv, reload); }));
  container.querySelectorAll('[data-del-sv]').forEach((b) => b.addEventListener('click', () => {
    const sv = state.services.find((s) => s.id_dich_vu === Number(b.dataset.delSv));
    confirmDialog({
      title: `Xóa dịch vụ ${sv?.ten_dich_vu || ''}`, message: 'Bạn có chắc muốn xóa dịch vụ này khỏi danh mục?', confirmLabel: 'Xóa', danger: true,
      onConfirm: async () => { const res = await api.del(`/api/services/${sv.id_dich_vu}`); showToast(res.message, 'success'); reload(); },
    });
  }));

  const memSearchInput = container.querySelector('#mem-search');
  if (memSearchInput) {
    const doSearch = () => { state.memberSearch = memSearchInput.value; reload(); };
    container.querySelector('#btn-mem-search')?.addEventListener('click', doSearch);
    memSearchInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch(); });
  }
  container.querySelectorAll('[data-mem-filter]').forEach((b) => b.addEventListener('click', () => { state.memberFilter = b.dataset.memFilter; reload(); }));
  container.querySelectorAll('[data-mem-detail]').forEach((b) => b.addEventListener('click', () => openMemberDetailModal(Number(b.dataset.memDetail))));
  container.querySelectorAll('[data-mem-renew]').forEach((b) => b.addEventListener('click', () => { const m = state.members.find((x) => x.id_hoi_vien === Number(b.dataset.memRenew)); if (m) openRenewMemberModal(m, state.packages, reload); }));
  container.querySelectorAll('[data-mem-suspend]').forEach((b) => b.addEventListener('click', () => { const m = state.members.find((x) => x.id_hoi_vien === Number(b.dataset.memSuspend)); if (m) openSuspendMemberModal(m, reload); }));
  container.querySelectorAll('[data-mem-reactivate]').forEach((b) => b.addEventListener('click', async () => {
    try { const res = await api.post(`/api/members/${b.dataset.memReactivate}/reactivate`, {}); showToast(res.message, 'success'); reload(); }
    catch (err) { showToast(err.message, 'error'); }
  }));
}
