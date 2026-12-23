import { flushDeferredRealtime } from './realtime.js';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatMoney(val) {
  const n = Math.round(Number(val) || 0);
  return n.toLocaleString('vi-VN') + 'đ';
}

export function todayYMD() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function offsetYMD(daysOffset) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDateVN(ymd) {
  if (!ymd) return '';
  const parts = String(ymd).slice(0, 10).split('-');
  if (parts.length !== 3) return ymd;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function showToast(message, type = 'info') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.setAttribute('role', 'status');
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.2s';
    setTimeout(() => el.remove(), 220);
  }, 3600);
}

let activeModalCleanup = null;

export function closeModal() {
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
  if (typeof activeModalCleanup === 'function') {
    activeModalCleanup();
    activeModalCleanup = null;
  }
  setTimeout(() => flushDeferredRealtime(), 50);
}

export function withViewTransition(fn) {
  if (typeof document !== 'undefined' && typeof document.startViewTransition === 'function') {
    return document.startViewTransition(fn);
  }
  return fn();
}

export function openModal({ title, bodyHtml, footerHtml = '', size = '', onMount = null }) {
  closeModal();
  const root = document.getElementById('modal-root');
  const sizeClass = size === 'lg' ? 'modal-lg' : size === 'sm' ? 'modal-sm' : '';
  root.innerHTML = `
    <div class="modal-backdrop" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
      <div class="modal-panel ${sizeClass}">
        <div class="modal-header">
          <h2>${escapeHtml(title)}</h2>
          <button type="button" class="btn btn-ghost btn-sm" data-modal-close aria-label="Đóng hộp thoại">✕</button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
        ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
      </div>
    </div>
  `;

  const backdrop = root.querySelector('.modal-backdrop');
  const onKeyDown = (e) => {
    if (e.key === 'Escape') closeModal();
  };
  document.addEventListener('keydown', onKeyDown);
  activeModalCleanup = () => document.removeEventListener('keydown', onKeyDown);

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop || e.target.closest('[data-modal-close]')) {
      closeModal();
    }
  });

  const firstFocus = root.querySelector('input, select, textarea, button:not([data-modal-close])') || root.querySelector('[data-modal-close]');
  if (firstFocus) firstFocus.focus();

  if (typeof onMount === 'function') {
    onMount(root);
  }
}

export function confirmDialog({ title, message, confirmLabel = 'Xác nhận', danger = false, onConfirm }) {
  openModal({
    title,
    size: 'sm',
    bodyHtml: `<p style="color:var(--text-secondary)">${escapeHtml(message)}</p>`,
    footerHtml: `
      <button type="button" class="btn" data-modal-close>Hủy bỏ</button>
      <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="confirm-ok-btn">${escapeHtml(confirmLabel)}</button>
    `,
    onMount: (root) => {
      root.querySelector('#confirm-ok-btn').addEventListener('click', async () => {
        const btn = root.querySelector('#confirm-ok-btn');
        btn.disabled = true;
        try {
          await onConfirm();
          closeModal();
        } catch (err) {
          btn.disabled = false;
          showToast(err.message || 'Thao tác thất bại', 'error');
        }
      });
    },
  });
}

export function statusBadge(status) {
  const map = {
    'Sẵn sàng': ['badge-success', '● Sẵn sàng'],
    'Đang sử dụng': ['badge-gold', '● Đang sử dụng'],
    'Đang bảo trì': ['badge-neutral', '▲ Bảo trì'],
    'Đã xác nhận': ['badge-success', '✓ Đã xác nhận'],
    'Đã check-in': ['badge-gold', '★ Đã check-in'],
    'Hoàn thành': ['badge-neutral', '✓ Hoàn thành'],
    'Chờ duyệt': ['badge-info', '◔ Chờ duyệt'],
    'Chờ thanh toán': ['badge-info', '◔ Chờ thanh toán'],
    'Tạm khóa': ['badge-warn', '⏱ Giữ chỗ 5p'],
    'Đã hủy': ['badge-danger', '✕ Đã hủy'],
    'Đang hoạt động': ['badge-success', '✓ Đang hoạt động'],
    'Tạm ngưng': ['badge-warn', '❚❚ Tạm ngưng'],
    'Hết hạn': ['badge-danger', '! Hết hạn'],
    'Đã thanh toán': ['badge-success', '✓ Đã thanh toán'],
    'Chưa thanh toán': ['badge-warn', '◔ Chưa thanh toán'],
    'Đang bán': ['badge-success', '● Đang bán'],
    'Ngừng bán': ['badge-neutral', '○ Ngừng bán'],
  };
  const [cls, label] = map[status] || ['badge-neutral', status || '—'];
  return `<span class="badge ${cls}">${escapeHtml(label)}</span>`;
}

export function courtIllustration(sport) {
  const s = String(sport || '');
  if (s === 'Bóng đá') {
    return `<svg class="court-art" viewBox="0 0 360 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="360" height="120" fill="#185936"/>
      <rect x="0" y="0" width="45" height="120" fill="#1d663f"/><rect x="90" y="0" width="45" height="120" fill="#1d663f"/>
      <rect x="180" y="0" width="45" height="120" fill="#1d663f"/><rect x="270" y="0" width="45" height="120" fill="#1d663f"/>
      <rect x="16" y="14" width="328" height="92" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="2"/>
      <line x1="180" y1="14" x2="180" y2="106" stroke="rgba(255,255,255,0.55)" stroke-width="2"/>
      <circle cx="180" cy="60" r="22" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="2"/>
      <rect x="16" y="34" width="36" height="52" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="2"/>
      <rect x="308" y="34" width="36" height="52" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="2"/>
      <rect width="360" height="120" fill="rgba(10,30,19,0.22)"/>
    </svg>`;
  }
  if (s === 'Cầu lông') {
    return `<svg class="court-art" viewBox="0 0 360 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="360" height="120" fill="#165d52"/>
      <rect x="24" y="16" width="312" height="88" fill="none" stroke="rgba(255,255,255,0.65)" stroke-width="2"/>
      <rect x="24" y="28" width="312" height="64" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="1.5"/>
      <line x1="180" y1="12" x2="180" y2="108" stroke="#e5b526" stroke-width="3" stroke-dasharray="5 3"/>
      <line x1="130" y1="16" x2="130" y2="104" stroke="rgba(255,255,255,0.5)" stroke-width="1.5"/>
      <line x1="230" y1="16" x2="230" y2="104" stroke="rgba(255,255,255,0.5)" stroke-width="1.5"/>
      <rect width="360" height="120" fill="rgba(10,34,30,0.22)"/>
    </svg>`;
  }
  if (s === 'Pickleball') {
    return `<svg class="court-art" viewBox="0 0 360 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="360" height="120" fill="#1f4e78"/>
      <rect x="30" y="18" width="300" height="84" fill="#2c7a5b" stroke="#ffffff" stroke-width="2"/>
      <rect x="135" y="18" width="90" height="84" fill="#d9a520" opacity="0.5"/>
      <line x1="180" y1="14" x2="180" y2="106" stroke="#ffffff" stroke-width="3"/>
      <line x1="30" y1="60" x2="135" y2="60" stroke="#ffffff" stroke-width="1.5"/>
      <line x1="225" y1="60" x2="330" y2="60" stroke="#ffffff" stroke-width="1.5"/>
      <rect width="360" height="120" fill="rgba(12,26,42,0.22)"/>
    </svg>`;
  }
  return `<svg class="court-art" viewBox="0 0 360 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect width="360" height="120" fill="#1c3329"/>
    <circle cx="95" cy="60" r="34" fill="none" stroke="rgba(229,181,38,0.45)" stroke-width="6"/>
    <circle cx="265" cy="60" r="34" fill="none" stroke="rgba(229,181,38,0.45)" stroke-width="6"/>
    <line x1="70" y1="60" x2="290" y2="60" stroke="rgba(255,255,255,0.65)" stroke-width="6" stroke-linecap="round"/>
    <rect x="108" y="34" width="12" height="52" rx="3" fill="#e5b526"/>
    <rect x="240" y="34" width="12" height="52" rx="3" fill="#e5b526"/>
  </svg>`;
}

export function printHtml(html) {
  const printRoot = document.getElementById('print-root');
  if (!printRoot) return;
  printRoot.innerHTML = html;
  window.print();
}
