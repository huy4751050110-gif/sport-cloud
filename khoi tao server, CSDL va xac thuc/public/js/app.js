import { api } from './api.js';
import { escapeHtml, formatMoney, showToast, confirmDialog, openModal, closeModal, statusBadge, withViewTransition } from './utils.js';
import { icon } from './icons.js';
import { openAuthModal, openProfileModal, openChangePasswordModal, openNotificationsModal } from './components.js';
import { startRealtime, onRealtimeUpdate, onRealtimeStatus, isRealtimeConnected } from './realtime.js';
import { getLang, toggleLang, onLangChange, t } from './i18n.js';
import { openPublicSplitModal } from './views/customer/modals.js';
import { createCustomerView } from './views/customer.js';
import { createStaffView } from './views/staff.js';
import { createManagerView } from './views/manager.js';

const appState = {
  user: null,
  area: 'customer',
  theme: localStorage.getItem('sc_theme') || 'light',
  activeView: null,
  installPrompt: null,
  online: typeof navigator !== 'undefined' ? navigator.onLine : true,
};

function applyTheme() {
  if (appState.theme === 'dark') document.documentElement.dataset.theme = 'dark';
  else delete document.documentElement.dataset.theme;
  localStorage.setItem('sc_theme', appState.theme);
}
applyTheme();

const ctx = {
  getUser: () => appState.user,
  getMainEl: () => document.getElementById('main-content'),
  openLogin: (initialTab = 'login') => {
    openAuthModal({
      initialTab,
      onSuccess: (user) => {
        appState.user = user;
        if (user.role === 'Quản lý') appState.area = 'manager';
        else if (user.role === 'Nhân viên') appState.area = 'staff';
        else appState.area = 'customer';
        renderApp();
      },
    });
  },
  refreshUser: async () => {
    try {
      const res = await api.get('/api/auth/me');
      appState.user = res.user;
      renderHeader();
    } catch { /* ignore */ }
  },
};

const customerView = createCustomerView(ctx);
const staffView = createStaffView(ctx);
const managerView = createManagerView(ctx);

function getInitials(name) {
  const parts = String(name || 'U').trim().split(/\s+/);
  return parts.length === 1 ? parts[0].slice(0, 2).toUpperCase() : (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function openCommandPalette() {
  let timer = null;
  openModal({
    title: 'Tìm kiếm nhanh toàn hệ thống (Ctrl+K)',
    bodyHtml: `
      <div class="field"><input id="cmd-input" class="input" placeholder="Gõ tên sân, mã đặt SC-BK..., SĐT, mã thẻ Gym SC-GYM... hoặc dịch vụ" autocomplete="off" /></div>
      <div id="cmd-results" class="cmd-list"><div class="text-muted" style="font-size:0.84rem;padding:12px 4px">Nhập từ khóa để tìm sân, lịch đặt, hội viên hoặc dịch vụ ngay lập tức...</div></div>
    `,
    onMount: (root) => {
      const input = root.querySelector('#cmd-input');
      const box = root.querySelector('#cmd-results');
      const runSearch = async (q) => {
        try {
          const res = await api.get(`/api/search/global?q=${encodeURIComponent(q)}`);
          const parts = [];
          if (res.courts?.length) {
            parts.push(`<div class="text-muted" style="font-size:0.74rem;font-weight:700;text-transform:uppercase;padding:6px 4px 2px">Sân thể thao</div>`);
            parts.push(...res.courts.map((c) => `<button type="button" class="cmd-item" data-cmd-court="${c.id_san}"><span><strong>${escapeHtml(c.ten_san)}</strong> <span class="text-muted">· ${escapeHtml(c.mon_the_thao)}</span></span><span style="display:inline-flex;align-items:center;gap:8px"><span class="num">${formatMoney(c.gia_thuong)}/h</span> ${statusBadge(c.trang_thai)}</span></button>`));
          }
          if (res.bookings?.length) {
            parts.push(`<div class="text-muted" style="font-size:0.74rem;font-weight:700;text-transform:uppercase;padding:8px 4px 2px">Đơn đặt sân</div>`);
            parts.push(...res.bookings.map((b) => `<button type="button" class="cmd-item" data-cmd-booking="${escapeHtml(b.ma_dat_san)}"><span><code class="font-mono font-bold">${escapeHtml(b.ma_dat_san)}</code> · <strong>${escapeHtml(b.ten_khach)}</strong> <span class="text-muted">(${escapeHtml(b.ten_san)} ${escapeHtml(b.gio_bat_dau)})</span></span>${statusBadge(b.trang_thai)}</button>`));
          }
          if (res.members?.length) {
            parts.push(`<div class="text-muted" style="font-size:0.74rem;font-weight:700;text-transform:uppercase;padding:8px 4px 2px">Hội viên Gym</div>`);
            parts.push(...res.members.map((m) => `<button type="button" class="cmd-item" data-cmd-member="${escapeHtml(m.ma_the)}"><span><code class="font-mono font-bold">${escapeHtml(m.ma_the)}</code> · <strong>${escapeHtml(m.ho_ten)}</strong> <span class="text-muted">(${escapeHtml(m.sdt)})</span></span>${statusBadge(m.trang_thai)}</button>`));
          }
          box.innerHTML = parts.length > 0 ? parts.join('') : `<div class="empty-state" style="padding:20px">Không tìm thấy kết quả phù hợp</div>`;
          box.querySelectorAll('[data-cmd-court]').forEach((b) => b.addEventListener('click', () => { closeModal(); appState.area = 'customer'; customerView.selectCourtFromExternal(Number(b.dataset.cmdCourt)); renderApp(); }));
          box.querySelectorAll('[data-cmd-booking]').forEach((b) => b.addEventListener('click', () => { closeModal(); appState.area = 'staff'; staffView.jumpToCheckin(b.dataset.cmdBooking); renderApp(); }));
          box.querySelectorAll('[data-cmd-member]').forEach((b) => b.addEventListener('click', () => { closeModal(); appState.area = 'staff'; staffView.jumpToCheckin(b.dataset.cmdMember); renderApp(); }));
        } catch { /* ignore */ }
      };
      runSearch('');
      input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => runSearch(input.value.trim()), 180); });
    },
  });
}

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openCommandPalette(); }
});

function renderHeader() {
  const topbar = document.getElementById('topbar');
  const u = appState.user;
  const canStaff = u && (u.role === 'Nhân viên' || u.role === 'Quản lý');
  const canManager = u && u.role === 'Quản lý';
  const liveOk = appState.online && isRealtimeConnected();
  const langUpper = getLang().toUpperCase();

  const tabsHtml = `
    <nav class="role-tabs" aria-label="Phân hệ chính">
      <button type="button" class="role-tab ${appState.area === 'customer' ? 'active' : ''}" data-area="customer">${icon('calendar', 14)} ${t('nav.tab.book')}</button>
      ${canStaff
        ? `<button type="button" class="role-tab ${appState.area === 'staff' ? 'active' : ''}" data-area="staff">${icon('qr', 14)} ${t('nav.tab.staff')}</button>`
        : (!u ? `<button type="button" class="role-tab" id="btn-tab-staff-login">${icon('shield', 14)} ${t('nav.tab.staffLogin')}</button>` : '')}
      ${canManager ? `<button type="button" class="role-tab ${appState.area === 'manager' ? 'active' : ''}" data-area="manager">${icon('trending', 14)} ${t('nav.tab.manager')}</button>` : ''}
    </nav>
  `;

  const commonControls = `
    <span class="live-sync-badge ${liveOk ? '' : 'offline'} cmd-label" title="${liveOk ? 'SSE Realtime Connected' : 'Offline / Reconnecting'}">
      <span class="pulse-dot"></span> ${liveOk ? t('nav.live') : t('nav.offline')}
    </span>
    <button type="button" class="cmd-trigger" id="btn-cmd-k" title="Ctrl+K">
      ${icon('search', 14)} <span class="cmd-label">${t('nav.search')}</span> <span class="kbd">Ctrl K</span>
    </button>
    <button type="button" class="nav-icon-btn lang-pill" id="btn-lang-toggle" title="Switch Language VI / EN" aria-label="Switch Language">${langUpper}</button>
    <button type="button" class="nav-icon-btn square" id="btn-theme-toggle" title="Sáng / Tối" aria-label="Đổi giao diện Sáng / Tối">
      ${appState.theme === 'dark' ? icon('sun', 16) : icon('moon', 16)}
    </button>
    ${appState.installPrompt ? `<button type="button" class="btn btn-gold btn-sm cmd-label" id="btn-pwa-install">${icon('download', 13)} ${t('nav.install')}</button>` : ''}
  `;

  const actionsHtml = u
    ? `${commonControls}
       <button type="button" class="nav-icon-btn" id="btn-notif" aria-label="Thông báo" title="Thông báo">${icon('bell', 15)}${u.unread_notifications > 0 ? `<span class="notif-dot">${u.unread_notifications}</span>` : ''}</button>
       <button type="button" class="user-pill" id="btn-profile" title="${escapeHtml(u.role)}"><span class="user-avatar">${escapeHtml(getInitials(u.ho_ten))}</span><span class="user-name-text">${escapeHtml(u.ho_ten)}</span></button>
       <button type="button" class="nav-icon-btn square" id="btn-chpw" title="Đổi mật khẩu" aria-label="Đổi mật khẩu">${icon('lock', 15)}</button>
       <button type="button" class="nav-icon-btn square" id="btn-logout" title="${t('nav.logout')}" aria-label="${t('nav.logout')}">${icon('logout', 15)}</button>`
    : `${commonControls}
       <button type="button" class="btn btn-sm" id="btn-open-register">${t('nav.register')}</button>
       <button type="button" class="btn btn-primary btn-sm" id="btn-open-login">${t('nav.login')}</button>`;

  topbar.innerHTML = `
    <div class="container">
      <div class="topbar-inner">
        <button type="button" class="brand" id="btn-brand-home">
          <span class="brand-icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2"><rect x="2" y="4" width="20" height="16" rx="2.5"/><line x1="12" y1="4" x2="12" y2="20"/><circle cx="12" cy="12" r="3.5"/></svg></span>
          <span class="brand-text"><span class="brand-name">Sport<span>Cloud</span></span><span class="brand-sub">${t(`nav.sub.${appState.area}`)}</span></span>
        </button>
        ${tabsHtml}
        <div class="topbar-actions">${actionsHtml}</div>
      </div>
    </div>
  `;

  const footerNote = document.querySelector('.footer-note');
  if (footerNote) footerNote.textContent = t(`footer.${appState.area}`);

  const bind = (sel, fn) => topbar.querySelector(sel)?.addEventListener('click', fn);
  bind('#btn-brand-home', () => withViewTransition(() => { appState.area = 'customer'; renderApp(); }));
  bind('#btn-cmd-k', openCommandPalette);
  bind('#btn-lang-toggle', () => withViewTransition(() => toggleLang()));
  bind('#btn-theme-toggle', () => { appState.theme = appState.theme === 'dark' ? 'light' : 'dark'; applyTheme(); renderHeader(); });
  bind('#btn-pwa-install', async () => {
    if (!appState.installPrompt) return;
    appState.installPrompt.prompt();
    appState.installPrompt = null;
    renderHeader();
  });
  topbar.querySelectorAll('[data-area]').forEach((b) => b.addEventListener('click', () => withViewTransition(() => { appState.area = b.dataset.area; renderApp(); })));
  bind('#btn-tab-staff-login', () => ctx.openLogin('login'));
  bind('#btn-open-login', () => ctx.openLogin('login'));
  bind('#btn-open-register', () => ctx.openLogin('register'));
  bind('#btn-notif', () => openNotificationsModal(() => ctx.refreshUser()));
  bind('#btn-profile', () => openProfileModal(appState.user, (updated) => { appState.user = updated; renderHeader(); }));
  bind('#btn-chpw', () => openChangePasswordModal());
  bind('#btn-logout', () => confirmDialog({
    title: 'Xác nhận đăng xuất', message: 'Bạn có chắc chắn muốn đăng xuất và kết thúc phiên làm việc hiện tại?',
    confirmLabel: t('nav.logout'), danger: true,
    onConfirm: async () => { await api.post('/api/auth/logout', {}); appState.user = null; appState.area = 'customer'; showToast('Đã đăng xuất thành công', 'info'); renderApp(); },
  }));
}

async function renderApp() {
  const u = appState.user;
  if (appState.area === 'manager' && (!u || u.role !== 'Quản lý')) appState.area = 'customer';
  if (appState.area === 'staff' && (!u || (u.role !== 'Nhân viên' && u.role !== 'Quản lý'))) appState.area = 'customer';
  renderHeader();
  const main = document.getElementById('main-content');
  appState.activeView?.destroy?.();
  appState.activeView = appState.area === 'manager' ? managerView : appState.area === 'staff' ? staffView : customerView;
  await appState.activeView.render(main);
}

function setupPwaAndRealtime() {
  startRealtime();
  onRealtimeStatus(() => renderHeader());
  onRealtimeUpdate(async () => {
    const main = document.getElementById('main-content');
    if (appState.user) ctx.refreshUser();
    await appState.activeView?.refreshLive?.(main);
  });
  onLangChange(() => renderApp());

  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); appState.installPrompt = e; renderHeader(); });
  window.addEventListener('offline', () => { appState.online = false; renderHeader(); showToast('Đang ở chế độ ngoại tuyến (Offline) — xem dữ liệu đã lưu đệm', 'info'); });
  window.addEventListener('online', () => { appState.online = true; renderHeader(); showToast('Đã kết nối lại mạng — tự động đồng bộ dữ liệu', 'success'); renderApp(); });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').then((reg) => {
      const promptUpdate = (worker) => {
        if (document.getElementById('pwa-update-banner')) return;
        const bar = document.createElement('div');
        bar.id = 'pwa-update-banner';
        bar.className = 'pwa-banner';
        bar.innerHTML = `<span>Đã có bản cập nhật Sport Cloud mới</span><button type="button" class="btn btn-gold btn-sm" id="btn-sw-reload">Cập nhật ngay</button>`;
        document.body.appendChild(bar);
        bar.querySelector('#btn-sw-reload').addEventListener('click', () => {
          worker.postMessage({ type: 'SKIP_WAITING' });
          navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true });
        });
      };
      if (reg.waiting) promptUpdate(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw?.addEventListener('statechange', () => { if (nw.state === 'installed' && navigator.serviceWorker.controller) promptUpdate(nw); });
      });
    }).catch(() => {});
  }
}

async function bootstrap() {
  try {
    const res = await api.get('/api/auth/me');
    appState.user = res.user;
    if (res.user?.role === 'Quản lý') appState.area = 'manager';
    else if (res.user?.role === 'Nhân viên') appState.area = 'staff';
  } catch { appState.user = null; }
  setupPwaAndRealtime();
  await renderApp();
  const splitCode = new URLSearchParams(window.location.search).get('split');
  if (splitCode) openPublicSplitModal(splitCode);
}

bootstrap();
