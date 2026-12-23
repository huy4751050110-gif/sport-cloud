import { api } from '../api.js';
import { todayYMD, showToast } from '../utils.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import { openCourtDetailModal, openRecurringBookingModal } from './customer/modals.js';
import { openBookingPaymentModal } from './customer/checkoutModal.js';
import { renderBookTab } from './customer/bookTab.js';
import { renderGymTab, renderHistoryTab, renderInvoicesTab, bindAccountTabEvents } from './customer/accountTabs.js';

export function createCustomerView(ctx) {
  const state = {
    subtab: 'book', date: todayYMD(), sport: 'Tất cả', onlyFavorites: false, maxPrice: '', search: '',
    summary: null, courts: [], selectedCourtId: null, slotsData: null, pickedSlotIds: new Set(),
    activeHold: null, holdTimerId: null, packages: [],
    myBookings: [], historyFilter: 'Tất cả', historyMeta: { page: 1, has_more: false, total: 0 },
    myInvoices: [], invoicesMeta: { page: 1, has_more: false, total: 0 },
  };

  function clearHoldTimer() {
    if (state.holdTimerId) { clearInterval(state.holdTimerId); state.holdTimerId = null; }
  }

  function startHoldTimer(container) {
    clearHoldTimer();
    if (!state.activeHold?.hold_expires_at) return;
    const totalSec = 300;
    const circ = 2 * Math.PI * 15;
    const update = () => {
      const el = container.querySelector('#hold-countdown');
      if (!el) return;
      const expMs = new Date(state.activeHold.hold_expires_at.replace(' ', 'T')).getTime();
      const diffSec = Math.max(0, Math.floor((expMs - Date.now()) / 1000));
      el.textContent = `${String(Math.floor(diffSec / 60)).padStart(2, '0')}:${String(diffSec % 60).padStart(2, '0')}`;
      const ring = container.querySelector('#hold-ring-progress');
      if (ring) ring.setAttribute('stroke-dashoffset', (circ * (1 - Math.min(1, diffSec / totalSec))).toFixed(1));
      if (diffSec <= 0) {
        clearHoldTimer(); state.activeHold = null;
        showToast('Đã hết thời hạn giữ ca 5 phút. Khung giờ đã được mở lại.', 'error');
        loadSlots(container);
      }
    };
    update();
    state.holdTimerId = setInterval(update, 1000);
  }

  async function loadCourts() {
    const params = new URLSearchParams({ date: state.date });
    if (state.sport && state.sport !== 'Tất cả') params.set('mon', state.sport);
    if (state.onlyFavorites) params.set('only_favorites', '1');
    if (state.maxPrice) params.set('max_price', state.maxPrice);
    if (state.search.trim()) params.set('q', state.search.trim());
    const [courtRes, sumRes] = await Promise.all([api.get(`/api/courts?${params}`), api.get('/api/summary/live')]);
    state.courts = courtRes.courts || [];
    state.summary = sumRes.public || null;
    if (state.selectedCourtId && !state.courts.some((c) => c.id_san === state.selectedCourtId)) {
      state.selectedCourtId = null; state.slotsData = null; state.pickedSlotIds.clear();
    }
  }

  async function loadSlots(container, scrollToSlots = false) {
    if (!state.selectedCourtId) { state.slotsData = null; renderBody(container); return; }
    try {
      state.slotsData = await api.get(`/api/courts/${state.selectedCourtId}/slots?date=${encodeURIComponent(state.date)}`);
      state.pickedSlotIds.clear();
      renderBody(container);
      if (scrollToSlots) container.querySelector('#slot-picker-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) { showToast(err.message, 'error'); }
  }

  async function loadHistoryPage(page = 1, append = false) {
    const p = new URLSearchParams({ page: String(page), limit: '10' });
    if (state.historyFilter !== 'Tất cả') p.set('trang_thai', state.historyFilter);
    const res = await api.get(`/api/bookings/my?${p}`);
    state.myBookings = append ? [...state.myBookings, ...(res.bookings || [])] : (res.bookings || []);
    state.historyMeta = { page: res.page || page, has_more: Boolean(res.has_more), total: res.total || state.myBookings.length };
  }

  async function loadInvoicesPage(page = 1, append = false) {
    const res = await api.get(`/api/invoices?page=${page}&limit=10`);
    state.myInvoices = append ? [...state.myInvoices, ...(res.invoices || [])] : (res.invoices || []);
    state.invoicesMeta = { page: res.page || page, has_more: Boolean(res.has_more), total: res.total || state.myInvoices.length };
  }

  function openCheckout(bookings, container) {
    openBookingPaymentModal(bookings, {
      ctx, state,
      onCompleted: () => { state.activeHold = null; clearHoldTimer(); state.subtab = 'history'; render(container); },
      onReleased: () => { state.activeHold = null; clearHoldTimer(); loadSlots(container); },
    });
  }

  function renderBody(container) {
    const bodyEl = container.querySelector('#customer-body');
    if (!bodyEl) return;
    if (state.subtab === 'book') bodyEl.innerHTML = renderBookTab(state);
    else if (state.subtab === 'gym') bodyEl.innerHTML = renderGymTab(state, ctx);
    else if (state.subtab === 'history') bodyEl.innerHTML = renderHistoryTab(state, ctx);
    else bodyEl.innerHTML = renderInvoicesTab(state, ctx);
    bindBodyEvents(container);
    if (state.subtab === 'book' && state.activeHold) startHoldTimer(container);
  }

  function bindBodyEvents(container) {
    container.querySelector('#btn-login-prompt')?.addEventListener('click', () => ctx.openLogin());
    container.querySelectorAll('[data-copy-vc]').forEach((b) => b.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(b.dataset.copyVc); } catch { /* ignore */ }
      showToast(`Đã sao chép mã ưu đãi ${b.dataset.copyVc}!`, 'success');
    }));
    container.querySelector('#cust-date')?.addEventListener('change', async (e) => {
      state.date = e.target.value || todayYMD();
      await loadCourts();
      if (state.selectedCourtId) await loadSlots(container); else renderBody(container);
    });
    const searchInput = container.querySelector('#cust-search');
    if (searchInput) {
      const applySearch = async () => { state.search = searchInput.value; await loadCourts(); renderBody(container); };
      searchInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') applySearch(); });
      searchInput.addEventListener('blur', () => { if (searchInput.value !== state.search) applySearch(); });
    }
    container.querySelector('#cust-price')?.addEventListener('change', async (e) => { state.maxPrice = e.target.value; await loadCourts(); renderBody(container); });
    container.querySelectorAll('[data-sport-chip]').forEach((b) => b.addEventListener('click', async () => { state.sport = b.dataset.sportChip; state.onlyFavorites = false; await loadCourts(); renderBody(container); }));
    container.querySelector('#btn-fav-filter')?.addEventListener('click', async () => {
      if (!ctx.getUser()) { showToast('Vui lòng đăng nhập để lọc sân yêu thích', 'info'); ctx.openLogin(); return; }
      state.onlyFavorites = !state.onlyFavorites; await loadCourts(); renderBody(container);
    });
    container.querySelector('#btn-reset-filters')?.addEventListener('click', async () => {
      state.sport = 'Tất cả'; state.onlyFavorites = false; state.maxPrice = ''; state.search = '';
      await loadCourts(); renderBody(container);
    });
    container.querySelectorAll('[data-fav-toggle]').forEach((b) => b.addEventListener('click', async () => {
      if (!ctx.getUser()) { showToast('Đăng nhập để lưu sân yêu thích', 'info'); ctx.openLogin(); return; }
      try { const r = await api.post(`/api/favorites/${b.dataset.favToggle}/toggle`, {}); showToast(r.message, 'success'); await loadCourts(); renderBody(container); }
      catch (err) { showToast(err.message, 'error'); }
    }));
    container.querySelectorAll('[data-quick-nearest]').forEach((b) => b.addEventListener('click', async () => {
      if (!ctx.getUser()) { showToast('Đăng nhập để đặt nhanh ca gần nhất', 'info'); ctx.openLogin(); return; }
      const courtId = Number(b.dataset.quickNearest);
      try {
        const res = await api.post('/api/bookings/hold', { id_san: courtId, ngay_dat: state.date, slot_ids: [Number(b.dataset.nearestSlot)] });
        state.selectedCourtId = courtId; state.activeHold = res;
        await loadSlots(container); openCheckout(res.bookings, container);
      } catch (err) { showToast(err.message, 'error'); }
    }));
    container.querySelectorAll('[data-court-detail]').forEach((b) => b.addEventListener('click', () => {
      openCourtDetailModal(Number(b.dataset.courtDetail), {
        ctx,
        onPickCourt: (id) => { state.selectedCourtId = id; loadSlots(container, true); },
        onReviewAdded: async () => { await loadCourts(); renderBody(container); },
      });
    }));
    container.querySelectorAll('[data-court-recurring]').forEach((b) => b.addEventListener('click', () => {
      const court = state.courts.find((c) => c.id_san === Number(b.dataset.courtRecurring)) || state.slotsData?.court;
      if (court) openRecurringBookingModal(court, state.date, { ctx, onCreated: async (res) => { state.activeHold = res; await loadCourts(); renderBody(container); openCheckout(res.bookings, container); } });
    }));
    container.querySelectorAll('[data-select-court]').forEach((b) => b.addEventListener('click', () => { state.selectedCourtId = Number(b.dataset.selectCourt); loadSlots(container, true); }));
    container.querySelector('#btn-refresh-slots')?.addEventListener('click', () => loadSlots(container));
    container.querySelectorAll('[data-slot-id]').forEach((b) => b.addEventListener('click', () => {
      const id = Number(b.dataset.slotId);
      if (state.pickedSlotIds.has(id)) state.pickedSlotIds.delete(id); else state.pickedSlotIds.add(id);
      renderBody(container);
    }));
    container.querySelector('#btn-hold-slots')?.addEventListener('click', async () => {
      if (!ctx.getUser()) { showToast('Vui lòng đăng nhập để giữ ca và đặt sân', 'info'); ctx.openLogin(); return; }
      try {
        const res = await api.post('/api/bookings/hold', { id_san: state.selectedCourtId, ngay_dat: state.date, slot_ids: Array.from(state.pickedSlotIds) });
        state.activeHold = res; state.pickedSlotIds.clear();
        showToast(res.message, 'success'); await loadSlots(container); openCheckout(res.bookings, container);
      } catch (err) { showToast(err.message, 'error'); loadSlots(container); }
    });
    container.querySelector('#btn-release-active-hold')?.addEventListener('click', async () => {
      if (!state.activeHold) return;
      await api.post('/api/bookings/release', { booking_ids: state.activeHold.bookings.map((b) => b.id_lich_dat) });
      state.activeHold = null; clearHoldTimer(); showToast('Đã hủy tạm giữ ca', 'info'); loadSlots(container);
    });
    container.querySelector('#btn-resume-pay')?.addEventListener('click', () => { if (state.activeHold) openCheckout(state.activeHold.bookings, container); });

    bindAccountTabEvents(container, state, ctx, {
      reloadAll: () => render(container),
      renderBody: () => renderBody(container),
      loadHistoryPage,
      loadInvoicesPage,
      openCheckout: (bks) => openCheckout(bks, container),
    });
  }

  async function render(container) {
    clearHoldTimer();
    const user = ctx.getUser();
    try {
      if (state.subtab === 'book') {
        await loadCourts();
        if (state.selectedCourtId) state.slotsData = await api.get(`/api/courts/${state.selectedCourtId}/slots?date=${encodeURIComponent(state.date)}`);
      } else if (state.subtab === 'gym') state.packages = (await api.get('/api/packages')).packages || [];
      else if (state.subtab === 'history' && user) await loadHistoryPage(1, false);
      else if (state.subtab === 'invoices' && user) await loadInvoicesPage(1, false);
    } catch (err) { showToast(err.message, 'error'); }

    container.innerHTML = `
      <div class="container">
        <div class="subtabs" role="tablist">
          <button type="button" class="subtab ${state.subtab === 'book' ? 'active' : ''}" data-c-tab="book">${icon('calendar', 15)} ${t('cust.tab.book')}</button>
          <button type="button" class="subtab ${state.subtab === 'gym' ? 'active' : ''}" data-c-tab="gym">${icon('dumbbell', 15)} ${t('cust.tab.gym')}</button>
          <button type="button" class="subtab ${state.subtab === 'history' ? 'active' : ''}" data-c-tab="history">${icon('ticket', 15)} ${t('cust.tab.history')}</button>
          <button type="button" class="subtab ${state.subtab === 'invoices' ? 'active' : ''}" data-c-tab="invoices">${icon('receipt', 15)} ${t('cust.tab.invoices')}</button>
        </div>
        <div id="customer-body"></div>
      </div>
    `;
    container.querySelectorAll('[data-c-tab]').forEach((b) => b.addEventListener('click', () => { state.subtab = b.dataset.cTab; render(container); }));
    renderBody(container);
  }

  async function refreshLive(container) {
    if (state.subtab === 'book') {
      const prevPicked = new Set(state.pickedSlotIds);
      await loadCourts();
      if (state.selectedCourtId) {
        state.slotsData = await api.get(`/api/courts/${state.selectedCourtId}/slots?date=${encodeURIComponent(state.date)}`);
        const nextPicked = new Set(Array.from(prevPicked).filter((id) => state.slotsData.slots.some((s) => s.id_khung_gio === id && s.status === 'Trống')));
        if (nextPicked.size < prevPicked.size) {
          showToast(t('cust.toast.slotTaken'), 'info');
        }
        state.pickedSlotIds = nextPicked;
      }
      renderBody(container);
    } else if (state.subtab === 'history' && ctx.getUser()) {
      await loadHistoryPage(1, false);
      renderBody(container);
    }
  }

  return { render, refreshLive, destroy: clearHoldTimer, selectCourtFromExternal: (id) => { state.subtab = 'book'; state.selectedCourtId = Number(id); } };
}
