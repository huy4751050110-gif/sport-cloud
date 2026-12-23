import { api } from '../api.js';
import { escapeHtml, openModal, closeModal, showToast } from '../utils.js';

export function openAuthModal({ initialTab = 'login', onSuccess }) {
  let tab = initialTab;
  let demoOtp = '';
  let resetIdentifier = '';

  const render = () => {
    const titleMap = {
      login: 'Đăng nhập Sport Cloud',
      register: 'Đăng ký tài khoản khách hàng',
      forgot: 'Khôi phục mật khẩu',
    };

    const tabBar = `
      <div class="subtabs" style="margin-bottom:16px">
        <button type="button" class="subtab ${tab === 'login' ? 'active' : ''}" data-auth-tab="login">Đăng nhập</button>
        <button type="button" class="subtab ${tab === 'register' ? 'active' : ''}" data-auth-tab="register">Đăng ký</button>
        <button type="button" class="subtab ${tab === 'forgot' ? 'active' : ''}" data-auth-tab="forgot">Quên mật khẩu</button>
      </div>
    `;

    let formHtml = '';
    if (tab === 'login') {
      formHtml = `
        <form id="auth-login-form" class="field" style="gap:12px">
          <div class="field">
            <label for="login-id">Tên đăng nhập / SĐT / Email</label>
            <input id="login-id" name="tai_khoan" class="input" placeholder="VD: khachhang, letan1, quanly hoặc SĐT" autocomplete="username" required />
          </div>
          <div class="field">
            <label for="login-pw">Mật khẩu</label>
            <input id="login-pw" name="mat_khau" type="password" class="input" placeholder="Nhập mật khẩu" autocomplete="current-password" required />
          </div>
          <div id="auth-err" class="alert alert-danger" style="display:none"></div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-ghost btn-sm" data-auth-tab="forgot">Quên mật khẩu?</button>
            <button type="submit" class="btn btn-primary">Đăng nhập</button>
          </div>
        </form>
        <div class="demo-box">
          <div style="font-size:0.8rem;font-weight:700;color:var(--text-secondary)">Tài khoản mẫu test nhanh (mật khẩu: <code class="font-mono">123456</code>)</div>
          <div class="demo-pills">
            <button type="button" class="btn btn-sm" data-demo-login="khachhang">Khách hàng (Bounmy)</button>
            <button type="button" class="btn btn-sm" data-demo-login="letan1">Lễ tân (Mai Huy Vương)</button>
            <button type="button" class="btn btn-sm" data-demo-login="quanly">Quản lý (Nguyễn Văn Huy)</button>
          </div>
        </div>
      `;
    } else if (tab === 'register') {
      formHtml = `
        <form id="auth-reg-form" class="field" style="gap:10px">
          <div class="field"><label for="reg-name">Họ và tên *</label><input id="reg-name" name="ho_ten" class="input" placeholder="VD: Nguyễn Minh Khoa" required /></div>
          <div class="form-row-2">
            <div class="field"><label for="reg-phone">Số điện thoại *</label><input id="reg-phone" name="sdt" class="input" placeholder="09xxxxxxxx" required /></div>
            <div class="field"><label for="reg-email">Email *</label><input id="reg-email" name="email" type="email" class="input" placeholder="email@domain.com" required /></div>
          </div>
          <div class="field"><label for="reg-user">Tên đăng nhập *</label><input id="reg-user" name="tai_khoan" class="input" placeholder="Viết liền không dấu, tối thiểu 3 ký tự" required /></div>
          <div class="form-row-2">
            <div class="field"><label for="reg-pw">Mật khẩu *</label><input id="reg-pw" name="mat_khau" type="password" class="input" placeholder="Tối thiểu 6 ký tự" required /></div>
            <div class="field"><label for="reg-pw2">Nhập lại mật khẩu *</label><input id="reg-pw2" name="nhap_lai_mat_khau" type="password" class="input" placeholder="Nhập lại mật khẩu" required /></div>
          </div>
          <div id="auth-err" class="alert alert-danger" style="display:none"></div>
          <div style="display:flex;justify-content:flex-end;margin-top:4px"><button type="submit" class="btn btn-primary">Đăng ký tài khoản</button></div>
        </form>
      `;
    } else {
      formHtml = `
        <form id="auth-forgot-form" class="field" style="gap:12px">
          <div class="field">
            <label for="fp-id">Email, SĐT hoặc Tên đăng nhập đã đăng ký</label>
            <div style="display:flex;gap:8px">
              <input id="fp-id" name="identifier" class="input" value="${escapeHtml(resetIdentifier)}" placeholder="VD: khachhang hoặc 0912345678" required />
              <button type="button" class="btn btn-gold" id="btn-send-otp" style="white-space:nowrap">Gửi mã OTP</button>
            </div>
          </div>
          ${demoOtp ? `<div class="alert alert-info">Mã OTP xác thực (demo cục bộ): <strong class="font-mono">${escapeHtml(demoOtp)}</strong></div>` : ''}
          <div class="field"><label for="fp-otp">Mã OTP (6 chữ số)</label><input id="fp-otp" name="ma_otp" class="input font-mono" value="${escapeHtml(demoOtp)}" placeholder="Nhập mã OTP" required /></div>
          <div class="form-row-2">
            <div class="field"><label for="fp-pw">Mật khẩu mới</label><input id="fp-pw" name="mat_khau_moi" type="password" class="input" placeholder="Tối thiểu 6 ký tự" required /></div>
            <div class="field"><label for="fp-pw2">Xác nhận mật khẩu mới</label><input id="fp-pw2" name="xac_nhan_mat_khau" type="password" class="input" required /></div>
          </div>
          <div id="auth-err" class="alert alert-danger" style="display:none"></div>
          <div style="display:flex;justify-content:flex-end"><button type="submit" class="btn btn-primary">Đặt lại mật khẩu</button></div>
        </form>
      `;
    }

    openModal({
      title: titleMap[tab],
      bodyHtml: tabBar + formHtml,
      onMount: (root) => {
        root.querySelectorAll('[data-auth-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.authTab; render(); }));

        const showErr = (msg, details) => {
          const box = root.querySelector('#auth-err');
          if (!box) return;
          const extra = details && typeof details === 'object'
            ? '<ul style="margin:6px 0 0 18px;padding:0">' + Object.values(details).map((v) => `<li>${escapeHtml(v)}</li>`).join('') + '</ul>'
            : '';
          box.innerHTML = `<div>${escapeHtml(msg)}${extra}</div>`;
          box.style.display = 'flex';
        };

        root.querySelectorAll('[data-demo-login]').forEach((btn) => btn.addEventListener('click', async () => {
          try {
            const res = await api.post('/api/auth/login', { tai_khoan: btn.dataset.demoLogin, mat_khau: '123456' });
            closeModal(); showToast(`Xin chào ${res.user.ho_ten} (${res.user.role})!`, 'success');
            if (onSuccess) onSuccess(res.user);
          } catch (err) { showErr(err.message); }
        }));

        root.querySelector('#auth-login-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            const res = await api.post('/api/auth/login', { tai_khoan: fd.get('tai_khoan'), mat_khau: fd.get('mat_khau') });
            closeModal(); showToast(res.message || 'Đăng nhập thành công', 'success');
            if (onSuccess) onSuccess(res.user);
          } catch (err) { showErr(err.message); }
        });

        root.querySelector('#auth-reg-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            const res = await api.post('/api/auth/register', Object.fromEntries(new FormData(e.target).entries()));
            showToast(res.message, 'success'); tab = 'login'; render();
          } catch (err) { showErr(err.message, err.details); }
        });

        root.querySelector('#btn-send-otp')?.addEventListener('click', async () => {
          const idVal = root.querySelector('#fp-id').value.trim();
          if (!idVal) { showErr('Vui lòng nhập Email, SĐT hoặc Tên đăng nhập'); return; }
          try {
            const res = await api.post('/api/auth/forgot-password', { identifier: idVal });
            resetIdentifier = idVal; demoOtp = res.demo_otp || '';
            showToast(res.message, 'success'); render();
          } catch (err) { showErr(err.message); }
        });

        root.querySelector('#auth-forgot-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            const res = await api.post('/api/auth/reset-password', Object.fromEntries(new FormData(e.target).entries()));
            showToast(res.message, 'success'); demoOtp = ''; tab = 'login'; render();
          } catch (err) { showErr(err.message); }
        });
      },
    });
  };

  render();
}
