import { api } from '../api.js';
import { todayYMD, offsetYMD, showToast } from '../utils.js';
import { icon } from '../icons.js';
import { t } from '../i18n.js';
import { renderOverviewTab, bindOverviewEvents } from './manager/overviewTab.js';
import { renderStaffTab, bindShiftAndStaffEvents } from './manager/shiftPlanner.js';
import { openStaffModal } from './manager/modals.js';
import {
  renderCourtsTab,
  renderServicesTab,
  renderMembersTab,
  bindAdminTabEvents,
} from './manager/adminTabs.js';
import { renderOpsTab, bindOpsTabEvents } from './manager/opsTab.js';

export function createManagerView() {
  const state = {
    subtab: 'overview',
    from: offsetYMD(-13),
    to: todayYMD(),
    source: 'Tất cả',
    sportType: '',
    sportTypes: [],
    report: null,
    courts: [],
    packages: [],
    services: [],
    staffList: [],
    shiftAnchor: todayYMD(),
    shiftWeek: null,
    members: [],
    memberSearch: '',
    memberFilter: 'Tất cả',
    vouchers: [],
    auditLogs: [],
    auditMeta: { page: 1, has_more: false, total: 0 },
  };

  async function loadAuditPage(page = 1, append = false) {
    const res = await api.get(`/api/reports/audit?page=${page}&limit=15`);
    state.auditLogs = append ? [...state.auditLogs, ...(res.logs || [])] : (res.logs || []);
    state.auditMeta = {
      page: res.page || page,
      has_more: Boolean(res.has_more),
      total: res.total || state.auditLogs.length,
    };
  }

  async function fetchActiveTabData() {
    if (state.sportTypes.length === 0) {
      state.sportTypes = (await api.get('/api/sport-types')).sport_types || [];
    }
    if (state.subtab === 'overview') {
      const p = new URLSearchParams({
        from: state.from,
        to: state.to,
        source: state.source,
        sport_type: state.sportType,
      });
      state.report = (await api.get(`/api/reports/revenue?${p}`)).report;
    } else if (state.subtab === 'courts') {
      const [cRes, pRes] = await Promise.all([api.get('/api/courts'), api.get('/api/packages')]);
      state.courts = cRes.courts || [];
      state.packages = pRes.packages || [];
    } else if (state.subtab === 'services') {
      state.services = (await api.get('/api/services')).services || [];
    } else if (state.subtab === 'staff') {
      const [stRes, swRes] = await Promise.all([
        api.get('/api/staff'),
        api.get(`/api/shifts/week?date=${encodeURIComponent(state.shiftAnchor)}`),
      ]);
      state.staffList = stRes.staff || [];
      state.shiftWeek = swRes;
    } else if (state.subtab === 'members') {
      const p = new URLSearchParams();
      if (state.memberFilter !== 'Tất cả') p.set('trang_thai', state.memberFilter);
      if (state.memberSearch.trim()) p.set('q', state.memberSearch.trim());
      const [mRes, pkgRes] = await Promise.all([api.get(`/api/members?${p}`), api.get('/api/packages')]);
      state.members = mRes.members || [];
      state.packages = pkgRes.packages || [];
    } else if (state.subtab === 'ops') {
      const [vRes] = await Promise.all([api.get('/api/vouchers'), loadAuditPage(1, false)]);
      state.vouchers = vRes.vouchers || [];
    }
  }

  function renderBody(container) {
    const body = container.querySelector('#manager-body');
    if (!body) return;
    if (state.subtab === 'overview') body.innerHTML = renderOverviewTab(state);
    else if (state.subtab === 'courts') body.innerHTML = renderCourtsTab(state);
    else if (state.subtab === 'services') body.innerHTML = renderServicesTab(state);
    else if (state.subtab === 'staff') body.innerHTML = renderStaffTab(state);
    else if (state.subtab === 'members') body.innerHTML = renderMembersTab(state);
    else body.innerHTML = renderOpsTab(state);

    const reload = () => render(container);
    if (state.subtab === 'overview') {
      bindOverviewEvents(container, state, reload);
    } else if (state.subtab === 'staff') {
      bindShiftAndStaffEvents(container, state, {
        reload,
        openStaffModal: (st) => openStaffModal(st, reload),
      });
    } else if (state.subtab === 'ops') {
      bindOpsTabEvents(container, state, {
        reload,
        loadMoreAudit: async () => {
          await loadAuditPage(state.auditMeta.page + 1, true);
          renderBody(container);
        },
      });
    } else {
      bindAdminTabEvents(container, state, { reload });
    }
  }

  async function render(container) {
    try {
      await fetchActiveTabData();
    } catch (err) {
      showToast(err.message, 'error');
    }

    container.innerHTML = `
      <div class="container">
        <div class="subtabs" role="tablist">
          <button type="button" class="subtab ${state.subtab === 'overview' ? 'active' : ''}" data-m-tab="overview">${icon('trending', 15)} ${t('mgr.tab.overview')}</button>
          <button type="button" class="subtab ${state.subtab === 'courts' ? 'active' : ''}" data-m-tab="courts">${icon('calendar', 15)} ${t('mgr.tab.courts')}</button>
          <button type="button" class="subtab ${state.subtab === 'services' ? 'active' : ''}" data-m-tab="services">${icon('receipt', 15)} ${t('mgr.tab.services')}</button>
          <button type="button" class="subtab ${state.subtab === 'staff' ? 'active' : ''}" data-m-tab="staff">${icon('users', 15)} ${t('mgr.tab.staff')}</button>
          <button type="button" class="subtab ${state.subtab === 'members' ? 'active' : ''}" data-m-tab="members">${icon('dumbbell', 15)} ${t('mgr.tab.members')}</button>
          <button type="button" class="subtab ${state.subtab === 'ops' ? 'active' : ''}" data-m-tab="ops">${icon('activity', 15)} ${t('mgr.tab.ops')}</button>
        </div>
        <div id="manager-body"></div>
      </div>
    `;

    container.querySelectorAll('[data-m-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        state.subtab = b.dataset.mTab;
        render(container);
      });
    });

    renderBody(container);
  }

  async function refreshLive(container) {
    try {
      await fetchActiveTabData();
      renderBody(container);
    } catch { /* ignore background sync error */ }
  }

  return { render, refreshLive, destroy: () => {} };
}
