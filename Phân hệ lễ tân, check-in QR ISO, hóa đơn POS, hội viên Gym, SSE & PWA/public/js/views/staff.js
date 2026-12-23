import { api } from '../api.js';
import { todayYMD, showToast } from '../utils.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import { openInvoiceModal } from '../components.js';
import { openWalkinBookingModal, openBookingDetailModal, openCameraQrModal } from './staff/modals.js';
import { renderShiftHud, renderMatrixTab, renderBookingsTab, renderCheckinTab, renderPosTab } from './staff/tabs.js';

export function createStaffView(ctx) {
  const state = {
    subtab: 'matrix',
    date: todayYMD(),
    matrixMode: 'day',
    hud: null,
    clockTimerId: null,
    matrixData: null,
    bookingsList: [],
    bookingsFilter: 'Tất cả',
    bookingsSearch: '',
    bookingsMeta: { page: 1, has_more: false, total: 0 },
    checkinQuery: '',
    checkinData: { bookings: [], members: [] },
    services: [],
    posCategory: 'Tất cả',
    posSearch: '',
    posTargetBookingId: '',
    posWalkinName: '',
    posPayMethod: 'Tiền mặt',
    posCashGiven: '',
    posCart: [],
    recentInvoices: [],
  };

  function stopClock() { if (state.clockTimerId) { clearInterval(state.clockTimerId); state.clockTimerId = null; } }
  function startClock(container) {
    stopClock();
    const tick = () => {
      const el = container.querySelector('#staff-live-clock');
      if (el) el.textContent = new Date().toLocaleTimeString('vi-VN', { hour12: false });
    };
    tick();
    state.clockTimerId = setInterval(tick, 1000);
  }

  async function loadBookingsPage(page = 1, append = false) {
    const params = new URLSearchParams({ page: String(page), limit: '15' });
    if (state.bookingsFilter !== 'Tất cả') params.set('trang_thai', state.bookingsFilter);
    if (state.bookingsSearch.trim()) params.set('q', state.bookingsSearch.trim());
    const r = await api.get(`/api/staff/bookings?${params.toString()}`);
    state.bookingsList = append ? [...state.bookingsList, ...(r.bookings || [])] : (r.bookings || []);
    state.bookingsMeta = { page: r.page || page, has_more: Boolean(r.has_more), total: r.total || state.bookingsList.length };
  }

  function bindEvents(container) {
    container.querySelectorAll('[data-hud-jump]').forEach((b) => b.addEventListener('click', () => {
      const dest = b.dataset.hudJump;
      if (dest === 'pending') { state.subtab = 'bookings'; state.bookingsFilter = 'Chờ duyệt'; }
      else state.subtab = dest;
      render(container);
    }));

    container.querySelector('#staff-date')?.addEventListener('change', (e) => { state.date = e.target.value || todayYMD(); render(container); });
    container.querySelectorAll('[data-mx-mode]').forEach((b) => b.addEventListener('click', () => { state.matrixMode = b.dataset.mxMode; render(container); }));
    container.querySelector('#btn-mx-today')?.addEventListener('click', () => { state.date = todayYMD(); render(container); });
    container.querySelector('#btn-mx-refresh')?.addEventListener('click', () => render(container));
    container.querySelectorAll('[data-jump-day]').forEach((b) => b.addEventListener('click', () => { state.date = b.dataset.jumpDay; state.matrixMode = 'day'; render(container); }));

    container.querySelectorAll('[data-walkin-court]').forEach((b) => b.addEventListener('click', () => {
      const court = state.matrixData.courts.find((c) => c.id_san === Number(b.dataset.walkinCourt));
      if (court) openWalkinBookingModal(court, b.dataset.walkinHour, { state, onDone: () => render(container) });
    }));

    const allKnownBookings = [...(state.matrixData?.bookings || []), ...state.bookingsList, ...(state.checkinData?.bookings || [])];
    container.querySelectorAll('[data-open-bk]').forEach((b) => b.addEventListener('click', async () => {
      const bk = allKnownBookings.find((x) => x.id_lich_dat === Number(b.dataset.openBk));
      if (!bk) return;
      const courts = state.matrixData?.courts?.length ? state.matrixData.courts : ((await api.get('/api/courts')).courts || []);
      openBookingDetailModal(bk, courts, {
        onDone: () => render(container),
        onGoPos: (idLichDat) => { state.posTargetBookingId = String(idLichDat); state.subtab = 'pos'; render(container); },
      });
    }));

    container.querySelectorAll('[data-sb-filter]').forEach((b) => b.addEventListener('click', () => { state.bookingsFilter = b.dataset.sbFilter; render(container); }));
    const sbSearchInput = container.querySelector('#sb-search');
    const doSearch = () => { state.bookingsSearch = sbSearchInput.value; render(container); };
    container.querySelector('#btn-sb-search')?.addEventListener('click', doSearch);
    sbSearchInput?.addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch(); });
    container.querySelector('#btn-more-staff-bk')?.addEventListener('click', async () => {
      await loadBookingsPage(state.bookingsMeta.page + 1, true); renderBodyOnly(container);
    });
    container.querySelectorAll('[data-quick-approve]').forEach((b) => b.addEventListener('click', async () => {
      try { const r = await api.post(`/api/staff/bookings/${b.dataset.quickApprove}/approve`, {}); showToast(r.message, 'success'); render(container); }
      catch (err) { showToast(err.message, 'error'); }
    }));

    container.querySelector('#checkin-search-form')?.addEventListener('submit', (e) => {
      e.preventDefault(); state.checkinQuery = container.querySelector('#ci-input').value.trim(); render(container);
    });
    container.querySelector('#btn-open-camera-qr')?.addEventListener('click', () => {
      openCameraQrModal(state, (code) => { state.checkinQuery = code; showToast(`Đã quét mã: ${code}`, 'success'); render(container); });
    });
    container.querySelector('#btn-ci-clear')?.addEventListener('click', () => { state.checkinQuery = ''; render(container); });

    container.querySelectorAll('[data-do-checkin]').forEach((b) => b.addEventListener('click', async () => {
      try { const r = await api.post(`/api/checkin/booking/${b.dataset.doCheckin}`, {}); showToast(r.message, 'success'); render(container); }
      catch (err) { showToast(err.message, 'error'); }
    }));
    container.querySelectorAll('[data-do-checkout]').forEach((b) => b.addEventListener('click', async () => {
      try {
        const r = await api.post(`/api/checkin/checkout/${b.dataset.doCheckout}`, { phuong_thuc_tt: 'Tiền mặt' });
        showToast(r.message, 'success'); if (r.id_hoa_don) openInvoiceModal(r.id_hoa_don); render(container);
      } catch (err) { showToast(err.message, 'error'); }
    }));
    container.querySelectorAll('[data-goto-pos]').forEach((b) => b.addEventListener('click', () => { state.posTargetBookingId = b.dataset.gotoPos; state.subtab = 'pos'; render(container); }));
    container.querySelectorAll('[data-gym-checkin]').forEach((b) => b.addEventListener('click', async () => {
      try { const r = await api.post(`/api/checkin/gym/${b.dataset.gymCheckin}`, {}); showToast(r.message, 'success'); render(container); }
      catch (err) { showToast(err.message, 'error'); }
    }));

    // POS bindings
    const posSearch = container.querySelector('#pos-search');
    posSearch?.addEventListener('input', () => {
      state.posSearch = posSearch.value; const pos = posSearch.selectionStart;
      renderBodyOnly(container); const inp = container.querySelector('#pos-search'); if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
    });
    container.querySelectorAll('[data-pos-cat]').forEach((b) => b.addEventListener('click', () => { state.posCategory = b.dataset.posCat; renderBodyOnly(container); }));
    container.querySelectorAll('[data-pos-add]').forEach((b) => b.addEventListener('click', () => {
      const sv = state.services.find((s) => s.id_dich_vu === Number(b.dataset.posAdd));
      if (!sv) return;
      const found = state.posCart.find((it) => it.service.id_dich_vu === sv.id_dich_vu);
      if (found) { if (found.qty + 1 > sv.so_luong_ton) return showToast(`Vượt quá tồn kho (${sv.so_luong_ton})`, 'error'); found.qty += 1; }
      else state.posCart.push({ service: sv, qty: 1 });
      renderBodyOnly(container);
    }));
    container.querySelectorAll('[data-pos-inc]').forEach((b) => b.addEventListener('click', () => {
      const item = state.posCart.find((it) => it.service.id_dich_vu === Number(b.dataset.posInc));
      if (item && item.qty < item.service.so_luong_ton) { item.qty += 1; renderBodyOnly(container); } else showToast('Đã đạt tối đa tồn kho', 'error');
    }));
    container.querySelectorAll('[data-pos-dec]').forEach((b) => b.addEventListener('click', () => {
      const id = Number(b.dataset.posDec);
      const item = state.posCart.find((it) => it.service.id_dich_vu === id);
      if (!item) return;
      item.qty -= 1; if (item.qty <= 0) state.posCart = state.posCart.filter((x) => x.service.id_dich_vu !== id);
      renderBodyOnly(container);
    }));
    container.querySelector('#btn-pos-clear')?.addEventListener('click', () => { state.posCart = []; state.posCashGiven = ''; renderBodyOnly(container); });
    container.querySelector('#pos-target')?.addEventListener('change', (e) => { state.posTargetBookingId = e.target.value; renderBodyOnly(container); });
    container.querySelector('#pos-guest')?.addEventListener('input', (e) => { state.posWalkinName = e.target.value; });
    container.querySelector('#pos-pay')?.addEventListener('change', (e) => { state.posPayMethod = e.target.value; renderBodyOnly(container); });
    container.querySelector('#pos-cash')?.addEventListener('input', (e) => { state.posCashGiven = e.target.value; renderBodyOnly(container); container.querySelector('#pos-cash')?.focus(); });
    container.querySelectorAll('[data-cash-preset]').forEach((b) => b.addEventListener('click', () => { state.posCashGiven = b.dataset.cashPreset; renderBodyOnly(container); }));
    container.querySelector('#btn-pos-submit')?.addEventListener('click', async () => {
      try {
        const res = await api.post('/api/invoices/service', {
          id_lich_dat: state.posTargetBookingId ? Number(state.posTargetBookingId) : null,
          ten_khach: state.posWalkinName || 'Khách lẻ', phuong_thuc_tt: state.posPayMethod,
          items: state.posCart.map((it) => ({ id_dich_vu: it.service.id_dich_vu, so_luong: it.qty })),
        });
        state.posCart = []; state.posCashGiven = '';
        showToast(res.message, 'success'); openInvoiceModal(res.invoice.id_hoa_don); render(container);
      } catch (err) { showToast(err.message, 'error'); }
    });
    container.querySelectorAll('[data-view-inv]').forEach((b) => b.addEventListener('click', () => openInvoiceModal(Number(b.dataset.viewInv))));
  }

  function renderBodyOnly(container) {
    const body = container.querySelector('#staff-body');
    if (!body) return;
    if (state.subtab === 'matrix') body.innerHTML = renderMatrixTab(state);
    else if (state.subtab === 'bookings') body.innerHTML = renderBookingsTab(state);
    else if (state.subtab === 'checkin') body.innerHTML = renderCheckinTab(state);
    else body.innerHTML = renderPosTab(state);
    bindEvents(container);
  }

  async function loadCurrentTabData() {
    state.hud = (await api.get('/api/summary/live')).staff_hud || null;
    if (state.subtab === 'matrix') state.matrixData = await api.get(`/api/staff/matrix?date=${encodeURIComponent(state.date)}&mode=${state.matrixMode}`);
    else if (state.subtab === 'bookings') await loadBookingsPage(1, false);
    else if (state.subtab === 'checkin') state.checkinData = await api.get(`/api/checkin/search?q=${encodeURIComponent(state.checkinQuery)}`);
    else if (state.subtab === 'pos') {
      const [svRes, ciRes, invRes] = await Promise.all([api.get('/api/services'), api.get('/api/checkin/search'), api.get('/api/invoices?loai=Dịch vụ&limit=20')]);
      state.services = svRes.services || []; state.checkinData = ciRes; state.recentInvoices = invRes.invoices || [];
    }
  }

  async function render(container) {
    stopClock();
    try { await loadCurrentTabData(); } catch (err) { showToast(err.message, 'error'); }
    const pendingCount = state.hud?.pending_approvals || 0;
    container.innerHTML = `
      <div class="container">
        ${renderShiftHud(state, ctx.getUser())}
        <div class="subtabs" role="tablist">
          <button type="button" class="subtab ${state.subtab === 'matrix' ? 'active' : ''}" data-s-tab="matrix">${icon('calendar', 15)} ${t('staff.tab.matrix')}</button>
          <button type="button" class="subtab ${state.subtab === 'bookings' ? 'active' : ''}" data-s-tab="bookings">${icon('ticket', 15)} ${t('staff.tab.bookings')} ${pendingCount > 0 ? `<span class="pill-count">${pendingCount}</span>` : ''}</button>
          <button type="button" class="subtab ${state.subtab === 'checkin' ? 'active' : ''}" data-s-tab="checkin">${icon('qr', 15)} ${t('staff.tab.checkin')}</button>
          <button type="button" class="subtab ${state.subtab === 'pos' ? 'active' : ''}" data-s-tab="pos">${icon('receipt', 15)} ${t('staff.tab.pos')}</button>
        </div>
        <div id="staff-body"></div>
      </div>
    `;
    container.querySelectorAll('[data-s-tab]').forEach((b) => b.addEventListener('click', () => { state.subtab = b.dataset.sTab; render(container); }));
    renderBodyOnly(container);
    startClock(container);
  }

  async function refreshLive(container) {
    await render(container);
  }

  function jumpToCheckin(query) { state.subtab = 'checkin'; state.checkinQuery = query || ''; }

  return { render, refreshLive, destroy: stopClock, jumpToCheckin };
}
