import { api } from '../api.js';
import { escapeHtml, openModal, closeModal, showToast } from '../utils.js';

export function openChangePasswordModal() {
  openModal({
    title: 'Đổi mật khẩu tài khoản',
    size: 'sm',
    bodyHtml: `
      <form id="change-pw-form" class="field" style="gap:12px">
        <div class="field"><label for="cp-old">Mật khẩu hiện tại</label><input id="cp-old" name="mat_khau_cu" type="password" class="input" required /></div>
        <div class="field"><label for="cp-new">Mật khẩu mới (tối thiểu 6 ký tự)</label><input id="cp-new" name="mat_khau_moi" type="password" class="input" required /></div>
        <div class="field"><label for="cp-confirm">Xác nhận mật khẩu mới</label><input id="cp-confirm" name="xac_nhan_mat_khau" type="password" class="input" required /></div>
        <div id="cp-err" class="alert alert-danger" style="display:none"></div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px">
          <button type="button" class="btn" data-modal-close>Hủy</button>
          <button type="submit" class="btn btn-primary">Xác nhận đổi</button>
        </div>
      </form>
    `,
    onMount: (root) => {
      root.querySelector('#change-pw-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const res = await api.post('/api/auth/change-password', Object.fromEntries(new FormData(e.target).entries()));
          closeModal(); showToast(res.message, 'success');
        } catch (err) {
          const box = root.querySelector('#cp-err');
          box.textContent = err.message; box.style.display = 'flex';
        }
      });
    },
  });
}

export function openProfileModal(user, onUpdated) {
  openModal({
    title: 'Thông tin cá nhân',
    bodyHtml: `
      <form id="profile-form" class="field" style="gap:12px">
        <div class="alert alert-info">
          <div>
            <strong>${escapeHtml(user.ho_ten)}</strong> · Vai trò: <strong>${escapeHtml(user.role)}</strong>
            <div class="text-secondary" style="font-size:0.82rem">Tài khoản: <code class="font-mono">${escapeHtml(user.tai_khoan)}</code></div>
          </div>
          <button type="button" class="btn btn-sm" id="btn-open-chpw">Đổi mật khẩu</button>
        </div>
        <div class="field"><label for="pf-name">Họ và tên</label><input id="pf-name" name="ho_ten" class="input" value="${escapeHtml(user.ho_ten)}" required /></div>
        <div class="form-row-2">
          <div class="field"><label for="pf-phone">Số điện thoại</label><input id="pf-phone" name="sdt" class="input" value="${escapeHtml(user.sdt)}" required /></div>
          <div class="field"><label for="pf-email">Email</label><input id="pf-email" name="email" type="email" class="input" value="${escapeHtml(user.email)}" required /></div>
        </div>
        <div class="field"><label for="pf-avatar">Liên kết ảnh đại diện (Avatar URL - tùy chọn)</label><input id="pf-avatar" name="avatar" class="input" value="${escapeHtml(user.avatar || '')}" placeholder="https://..." /></div>
        <div id="pf-err" class="alert alert-danger" style="display:none"></div>
        <div style="display:flex;justify-content:flex-end;gap:8px">
          <button type="button" class="btn" data-modal-close>Đóng</button>
          <button type="submit" class="btn btn-primary">Lưu thông tin</button>
        </div>
      </form>
    `,
    onMount: (root) => {
      root.querySelector('#btn-open-chpw').addEventListener('click', () => openChangePasswordModal());
      root.querySelector('#profile-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const res = await api.put('/api/auth/profile', Object.fromEntries(new FormData(e.target).entries()));
          closeModal(); showToast(res.message, 'success');
          if (onUpdated) onUpdated(res.user);
        } catch (err) {
          const box = root.querySelector('#pf-err');
          box.textContent = err.message; box.style.display = 'flex';
        }
      });
    },
  });
}

export async function openNotificationsModal(onRead) {
  try {
    const res = await api.get('/api/notifications');
    const list = res.notifications || [];
    openModal({
      title: 'Thông báo hệ thống',
      bodyHtml: list.length === 0
        ? `<div class="empty-state"><h3>Chưa có thông báo</h3><p>Các cập nhật đặt sân và thanh toán sẽ hiển thị tại đây.</p></div>`
        : `<div style="display:flex;flex-direction:column;gap:10px">
            ${list.map((n) => `
              <div class="card" style="padding:12px 14px;${n.da_doc ? '' : 'border-left:3.5px solid var(--brand-emerald);background:var(--brand-emerald-soft)'}">
                <div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline">
                  <strong>${escapeHtml(n.tieu_de)}</strong>
                  <span class="text-muted" style="font-size:0.75rem">${escapeHtml(n.thoi_gian)}</span>
                </div>
                <p class="text-secondary" style="font-size:0.86rem;margin-top:4px">${escapeHtml(n.noi_dung)}</p>
              </div>`).join('')}
          </div>`,
      footerHtml: list.length > 0 ? `<button type="button" class="btn btn-primary btn-sm" id="btn-read-all">Đánh dấu đã đọc tất cả</button>` : '',
      onMount: (root) => {
        root.querySelector('#btn-read-all')?.addEventListener('click', async () => {
          await api.post('/api/notifications/read-all', {});
          closeModal(); if (onRead) onRead();
        });
      },
    });
  } catch (err) { showToast(err.message, 'error'); }
}
