import { api } from '../../api.js';
import { escapeHtml, offsetYMD, showToast, openModal, closeModal } from '../../utils.js';

export function openVoucherModal(onDone) {
  openModal({
    title: 'Tạo mã giảm giá / Voucher mới',
    size: 'sm',
    bodyHtml: `
      <form id="vc-form" class="field" style="gap:11px">
        <div class="field"><label>Mã Code (viết liền không dấu) *</label><input name="ma_code" class="input font-mono" placeholder="VD: SUMMER20" required /></div>
        <div class="field"><label>Mô tả ưu đãi *</label><input name="mo_ta" class="input" placeholder="VD: Giảm 20% đặt sân khung giờ sáng" required /></div>
        <div class="form-row-2">
          <div class="field"><label>Loại giảm</label><select name="loai_giam" class="select"><option value="percent">Theo phần trăm (%)</option><option value="fixed">Số tiền cố định (VNĐ)</option></select></div>
          <div class="field"><label>Giá trị giảm *</label><input name="gia_tri" type="number" min="1" class="input" value="15" required /></div>
        </div>
        <div class="form-row-2">
          <div class="field"><label>Đơn tối thiểu (VNĐ)</label><input name="don_toi_thieu" type="number" step="10000" min="0" class="input" value="100000" /></div>
          <div class="field"><label>Giảm tối đa (VNĐ)</label><input name="giam_toi_da" type="number" step="10000" min="0" class="input" value="100000" /></div>
        </div>
        <div class="form-row-2">
          <div class="field"><label>Số lượt tối đa</label><input name="so_luot_toi_da" type="number" min="1" class="input" value="100" required /></div>
          <div class="field"><label>Ngày hết hạn *</label><input name="het_han" type="date" class="input" value="${offsetYMD(30)}" required /></div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn" data-modal-close>Hủy</button><button type="submit" class="btn btn-primary">Tạo mã ngay</button></div>
      </form>
    `,
    onMount: (root) => {
      root.querySelector('#vc-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const res = await api.post('/api/vouchers', Object.fromEntries(new FormData(e.target).entries()));
          closeModal(); showToast(res.message, 'success'); onDone();
        } catch (err) { showToast(err.message, 'error'); }
      });
    },
  });
}

export async function openEditCourtModal(courtId, sportTypes, onDone) {
  try {
    const res = await api.get(`/api/courts/${courtId}`);
    const c = res.court;
    const normalSlots = res.pricing.filter((p) => p.loai_ngay === 'Ngày thường');

    openModal({
      title: `Cấu hình sân & bảng giá — ${c.ten_san}`,
      size: 'lg',
      bodyHtml: `
        <form id="edit-court-form" class="field" style="gap:12px">
          <div class="form-row-2">
            <div class="field"><label>Tên sân *</label><input name="ten_san" class="input" value="${escapeHtml(c.ten_san)}" required /></div>
            <div class="field"><label>Loại sân</label><select name="id_loai_san" class="select">${sportTypes.map((st) => `<option value="${st.id_loai_san}" ${st.id_loai_san === c.id_loai_san ? 'selected' : ''}>${escapeHtml(st.ten_loai_san)}</option>`).join('')}</select></div>
          </div>
          <div class="form-grid">
            <div class="field"><label>Sức chứa</label><input name="suc_chua" type="number" class="input" value="${c.suc_chua}" required /></div>
            <div class="field"><label>Giá thường (VNĐ)</label><input name="gia_thuong" type="number" step="5000" class="input" value="${c.gia_thuong}" required /></div>
            <div class="field"><label>Giá cao điểm (VNĐ)</label><input name="gia_cao_diem" type="number" step="5000" class="input" value="${c.gia_cao_diem}" required /></div>
            <div class="field"><label>Hệ số Cuối tuần</label><input name="he_so_cuoi_tuan" type="number" step="0.05" class="input" value="${c.he_so_cuoi_tuan}" required /></div>
            <div class="field"><label>Hệ số Ngày lễ</label><input name="he_so_ngay_le" type="number" step="0.05" class="input" value="${c.he_so_ngay_le}" required /></div>
            <div class="field"><label>Trạng thái</label><select name="trang_thai" class="select">${['Sẵn sàng', 'Đang bảo trì', 'Đang sử dụng'].map((st) => `<option value="${st}" ${c.trang_thai === st ? 'selected' : ''}>${st}</option>`).join('')}</select></div>
          </div>
          <div class="field"><label>Vị trí</label><input name="vi_tri" class="input" value="${escapeHtml(c.vi_tri)}" /></div>
          <div class="field"><label>Tiện ích</label><input name="tien_ich" class="input" value="${escapeHtml(c.tien_ich)}" /></div>
          <div class="field"><label>Quy định sân</label><textarea name="quy_dinh" class="textarea">${escapeHtml(c.quy_dinh)}</textarea></div>
          <div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn" data-modal-close>Hủy</button><button type="submit" class="btn btn-primary">Lưu thông tin sân</button></div>
        </form>
        <hr style="border:none;border-top:1px solid var(--border-default);margin:18px 0" />
        <h3 style="margin-bottom:8px">Bảng giá khung giờ (Ngày thường) — tùy chỉnh lẻ từng ca</h3>
        <div class="table-wrap" style="max-height:220px;overflow-y:auto">
          <table class="data-table">
            <thead><tr><th>Khung giờ</th><th>Phân loại</th><th class="text-right">Đơn giá (VNĐ)</th></tr></thead>
            <tbody>
              ${normalSlots.map((sl) => `
                <tr data-slot-edit="${sl.id_khung_gio}">
                  <td class="font-mono font-bold">${escapeHtml(sl.gio_bat_dau)} - ${escapeHtml(sl.gio_ket_thuc)}</td>
                  <td><select class="select" style="padding:4px 8px;font-size:0.82rem" data-slot-type><option value="Giờ thường" ${sl.loai_khung === 'Giờ thường' ? 'selected' : ''}>Giờ thường</option><option value="Giờ cao điểm" ${sl.loai_khung === 'Giờ cao điểm' ? 'selected' : ''}>Giờ cao điểm</option></select></td>
                  <td class="text-right"><input type="number" step="5000" class="input num" style="width:120px;padding:4px 8px;text-align:right;margin-left:auto" data-slot-price value="${sl.don_gia}" /></td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
        <div style="display:flex;justify-content:flex-end;margin-top:10px"><button type="button" class="btn btn-gold btn-sm" id="btn-save-slot-table">Lưu tùy chỉnh từng khung giờ</button></div>
      `,
      onMount: (root) => {
        root.querySelector('#edit-court-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          try { const r = await api.put(`/api/courts/${c.id_san}`, Object.fromEntries(new FormData(e.target).entries())); closeModal(); showToast(r.message, 'success'); onDone(); }
          catch (err) { showToast(err.message, 'error'); }
        });
        root.querySelector('#btn-save-slot-table').addEventListener('click', async () => {
          const slots = Array.from(root.querySelectorAll('[data-slot-edit]')).map((tr) => ({
            id_khung_gio: Number(tr.dataset.slotEdit),
            loai_khung: tr.querySelector('[data-slot-type]').value,
            don_gia: Number(tr.querySelector('[data-slot-price]').value),
          }));
          try { const r = await api.put(`/api/courts/${c.id_san}/slots`, { slots }); showToast(r.message, 'success'); closeModal(); onDone(); }
          catch (err) { showToast(err.message, 'error'); }
        });
      },
    });
  } catch (err) { showToast(err.message, 'error'); }
}

export function openPackageModal(pkg, onDone) {
  const isEdit = Boolean(pkg);
  openModal({
    title: isEdit ? `Cấu hình ${pkg.ten_goi}` : 'Thêm gói tập Gym mới',
    bodyHtml: `
      <form id="pkg-form" class="field" style="gap:12px">
        <div class="field"><label>Tên gói tập *</label><input name="ten_goi" class="input" value="${escapeHtml(pkg?.ten_goi || '')}" required /></div>
        <div class="form-row-2">
          <div class="field"><label>Thời hạn (tháng) *</label><input name="thoi_han_thang" type="number" min="1" class="input" value="${pkg?.thoi_han_thang || 1}" required /></div>
          <div class="field"><label>Giá gói (VNĐ) *</label><input name="gia_goi" type="number" step="10000" min="1000" class="input" value="${pkg?.gia_goi || 450000}" required /></div>
        </div>
        <div class="field"><label>Mô tả ngắn</label><input name="mo_ta" class="input" value="${escapeHtml(pkg?.mo_ta || '')}" /></div>
        <div class="field"><label>Quyền lợi</label><textarea name="quyen_loi" class="textarea">${escapeHtml(pkg?.quyen_loi || '')}</textarea></div>
        ${isEdit ? `<div class="field"><label>Trạng thái</label><select name="trang_thai" class="select"><option value="Đang mở" ${pkg.trang_thai === 'Đang mở' ? 'selected' : ''}>Đang mở</option><option value="Tạm dừng" ${pkg.trang_thai !== 'Đang mở' ? 'selected' : ''}>Tạm dừng</option></select></div>` : ''}
        <div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn" data-modal-close>Hủy</button><button type="submit" class="btn btn-primary">Lưu gói tập</button></div>
      </form>
    `,
    onMount: (root) => {
      root.querySelector('#pkg-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.target).entries());
        try {
          const res = isEdit ? await api.put(`/api/packages/${pkg.id_goi}`, data) : await api.post('/api/packages', data);
          closeModal(); showToast(res.message, 'success'); onDone();
        } catch (err) { showToast(err.message, 'error'); }
      });
    },
  });
}

export function openServiceModal(sv, onDone) {
  const isEdit = Boolean(sv);
  openModal({
    title: isEdit ? `Chỉnh sửa dịch vụ — ${sv.ten_dich_vu}` : 'Thêm dịch vụ / dụng cụ mới',
    bodyHtml: `
      <form id="sv-form" class="field" style="gap:12px">
        <div class="field"><label>Tên dịch vụ / vật phẩm *</label><input name="ten_dich_vu" class="input" value="${escapeHtml(sv?.ten_dich_vu || '')}" required /></div>
        <div class="form-row-2">
          <div class="field"><label>Loại</label><select name="loai_dich_vu" class="select">${['Nước uống', 'Cho thuê', 'Đồ ăn'].map((l) => `<option value="${l}" ${sv?.loai_dich_vu === l ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
          <div class="field"><label>Đơn vị tính *</label><input name="don_vi_tinh" class="input" value="${escapeHtml(sv?.don_vi_tinh || 'Chai')}" required /></div>
        </div>
        <div class="form-row-2">
          <div class="field"><label>Đơn giá (VNĐ) *</label><input name="don_gia" type="number" step="1000" min="1000" class="input" value="${sv?.don_gia || 15000}" required /></div>
          <div class="field"><label>Số lượng tồn kho *</label><input name="so_luong_ton" type="number" min="0" class="input" value="${sv?.so_luong_ton ?? 50}" required /></div>
        </div>
        ${isEdit ? `<div class="field"><label>Trạng thái</label><select name="trang_thai" class="select"><option value="Đang bán" ${sv.trang_thai === 'Đang bán' ? 'selected' : ''}>Đang bán</option><option value="Ngừng bán" ${sv.trang_thai === 'Ngừng bán' ? 'selected' : ''}>Ngừng bán</option></select></div>` : ''}
        <div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn" data-modal-close>Hủy</button><button type="submit" class="btn btn-primary">Lưu dịch vụ</button></div>
      </form>
    `,
    onMount: (root) => {
      root.querySelector('#sv-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.target).entries());
        try {
          const res = isEdit ? await api.put(`/api/services/${sv.id_dich_vu}`, data) : await api.post('/api/services', data);
          closeModal(); showToast(res.message, 'success'); onDone();
        } catch (err) { showToast(err.message, 'error'); }
      });
    },
  });
}

export function openRestockModal(sv, onDone) {
  openModal({
    title: `Nhập kho — ${sv.ten_dich_vu}`,
    size: 'sm',
    bodyHtml: `<form id="restock-form" class="field" style="gap:12px"><div class="text-secondary">Tồn kho hiện tại: <strong>${sv.so_luong_ton} ${escapeHtml(sv.don_vi_tinh)}</strong></div><div class="field"><label for="rs-qty">Số lượng nhập thêm</label><input id="rs-qty" type="number" min="1" class="input" value="20" required /></div><div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn" data-modal-close>Hủy</button><button type="submit" class="btn btn-primary">Xác nhận</button></div></form>`,
    onMount: (root) => {
      root.querySelector('#restock-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        try { const res = await api.put(`/api/services/${sv.id_dich_vu}`, { nhap_them: Number(root.querySelector('#rs-qty').value) }); closeModal(); showToast(res.message, 'success'); onDone(); }
        catch (err) { showToast(err.message, 'error'); }
      });
    },
  });
}

export function openStaffModal(st, onDone) {
  const isEdit = Boolean(st);
  const shifts = ['Ca sáng (06:00 - 14:00)', 'Ca chiều (14:00 - 22:00)', 'Ca tối tăng cường (17:00 - 22:00)', 'Hành chính (08:00 - 17:00)'];
  openModal({
    title: isEdit ? `Cập nhật nhân viên — ${st.ho_ten}` : 'Thêm tài khoản nhân viên lễ tân',
    bodyHtml: `
      <form id="staff-form" class="field" style="gap:12px">
        <div class="form-row-2">
          <div class="field"><label>Họ và tên *</label><input name="ho_ten" class="input" value="${escapeHtml(st?.ho_ten || '')}" required /></div>
          <div class="field"><label>Tên đăng nhập *</label><input name="tai_khoan" class="input" value="${escapeHtml(st?.tai_khoan || '')}" required /></div>
        </div>
        <div class="form-row-2">
          <div class="field"><label>Số điện thoại *</label><input name="sdt" class="input" value="${escapeHtml(st?.sdt || '')}" required /></div>
          <div class="field"><label>Email *</label><input name="email" type="email" class="input" value="${escapeHtml(st?.email || '')}" required /></div>
        </div>
        <div class="form-row-2">
          <div class="field"><label>Vai trò</label><select name="role" class="select"><option value="Nhân viên" ${(!st || st.role === 'Nhân viên') ? 'selected' : ''}>Nhân viên lễ tân</option><option value="Quản lý" ${st?.role === 'Quản lý' ? 'selected' : ''}>Quản lý</option></select></div>
          <div class="field"><label>Chức vụ</label><input name="chuc_vu" class="input" value="${escapeHtml(st?.chuc_vu || 'Nhân viên lễ tân')}" /></div>
        </div>
        <div class="field"><label>Phân ca làm việc</label><select name="ca_lam_viec" class="select">${shifts.map((sh) => `<option value="${sh}" ${st?.ca_lam_viec === sh ? 'selected' : ''}>${sh}</option>`).join('')}</select></div>
        <div class="field"><label>${isEdit ? 'Đặt lại mật khẩu mới (để trống nếu giữ nguyên)' : 'Mật khẩu khởi tạo *'}</label><input name="${isEdit ? 'mat_khau_moi' : 'mat_khau'}" type="password" class="input" ${isEdit ? '' : 'required'} /></div>
        <div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn" data-modal-close>Hủy</button><button type="submit" class="btn btn-primary">${isEdit ? 'Lưu thay đổi' : 'Tạo nhân viên'}</button></div>
      </form>
    `,
    onMount: (root) => {
      root.querySelector('#staff-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(e.target).entries());
        try {
          const res = isEdit ? await api.put(`/api/staff/${st.id_user}`, data) : await api.post('/api/staff', data);
          closeModal(); showToast(res.message, 'success'); onDone();
        } catch (err) { showToast(err.message, 'error'); }
      });
    },
  });
}
