import { api } from '../../api.js';
import { escapeHtml, todayYMD, formatDateVN, showToast, confirmDialog } from '../../utils.js';
import { icon } from '../../icons.js';
import { t } from '../../i18n.js';

function addDaysYMD(ymd, delta) {
  const d = new Date(`${ymd}T00:00:00`);
  d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function renderStaffTab(state) {
  const sw = state.shiftWeek;
  const dayNames = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'CN'];

  const plannerHtml = !sw
    ? '<div class="card empty-state section-block">Đang tải lịch phân ca tuần...</div>'
    : `
      <section class="card section-block">
        <div class="card-header">
          <div>
            <h2>${t('mgr.shift.title')}</h2>
            <p class="text-secondary" style="font-size:0.82rem">Kéo thẻ nhân viên thả vào từng ca trong tuần (${formatDateVN(sw.dates[0])} — ${formatDateVN(sw.dates[6])}) hoặc chọn nhanh ở ô <strong>+ Phân ca</strong>.</p>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn btn-sm" id="btn-shift-prev">${t('mgr.shift.prev')}</button>
            <button type="button" class="btn btn-sm" id="btn-shift-today">${t('mgr.shift.curr')}</button>
            <button type="button" class="btn btn-sm" id="btn-shift-next">${t('mgr.shift.next')}</button>
          </div>
        </div>
        <div class="card-body">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px">
            <span class="text-muted" style="font-size:0.78rem;font-weight:700">KÉO NHÂN VIÊN:</span>
            ${sw.staff.map((u) => `
              <span class="shift-chip ${u.role === 'Quản lý' ? 'is-mgr' : ''}" draggable="true" data-drag-user="${u.id_user}">
                ${icon('user', 12)} ${escapeHtml(u.ho_ten)}
              </span>
            `).join('')}
          </div>
          <div class="shift-planner-wrap">
            <table class="shift-planner-table" aria-label="Bảng phân ca làm việc theo tuần">
              <thead>
                <tr>
                  <th style="width:140px">Ca trực</th>
                  ${sw.dates.map((d, idx) => `
                    <th>
                      <div>${dayNames[idx]}</div>
                      <div class="font-mono" style="font-size:0.72rem;font-weight:600;opacity:0.8">${d.slice(8, 10)}/${d.slice(5, 7)}</div>
                    </th>`).join('')}
                </tr>
              </thead>
              <tbody>
                ${sw.shifts.map((sh) => `
                  <tr>
                    <td>
                      <strong style="font-size:0.82rem">${escapeHtml(sh.short)}</strong>
                      <div class="text-muted" style="font-size:0.72rem">${escapeHtml(sh.label.replace(/^Ca [^(]+/, ''))}</div>
                    </td>
                    ${sw.dates.map((ymd) => {
                      const assigned = sw.assignments.filter((a) => a.ngay === ymd && (a.ca_lam === sh.id || a.ca_lam === sh.label));
                      const avail = sw.staff.filter((u) => !assigned.some((a) => a.id_user === u.id_user));
                      return `
                        <td>
                          <div class="shift-drop-zone" data-drop-day="${ymd}" data-drop-shift="${sh.id}">
                            ${assigned.map((a) => `
                              <div class="shift-chip ${a.role === 'Quản lý' ? 'is-mgr' : ''}" draggable="true"
                                data-drag-user="${a.id_user}" data-from-day="${ymd}" data-from-shift="${sh.id}">
                                <span>${escapeHtml(a.ho_ten)}</span>
                                <button type="button" class="shift-chip-del" title="Gỡ khỏi ca này"
                                  data-rm-day="${ymd}" data-rm-shift="${sh.id}" data-rm-user="${a.id_user}">✕</button>
                              </div>
                            `).join('')}
                            ${avail.length > 0 ? `
                              <select class="select" style="padding:3px 6px;font-size:0.74rem;margin-top:auto" aria-label="Phân ca nhanh ${ymd} ${sh.short}" data-quick-day="${ymd}" data-quick-shift="${sh.id}">
                                <option value="">+ Phân ca...</option>
                                ${avail.map((u) => `<option value="${u.id_user}">${escapeHtml(u.ho_ten)}</option>`).join('')}
                              </select>` : ''}
                          </div>
                        </td>`;
                    }).join('')}
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    `;

  return `
    ${plannerHtml}
    <section class="section-block">
      <div class="section-head">
        <div>
          <h2>Danh sách tài khoản nhân viên & Trạng thái trực ca</h2>
          <p class="text-secondary" style="font-size:0.84rem">Cấp tài khoản, mở khóa tài khoản đăng nhập sai quá 5 lần và kiểm soát quyền truy cập.</p>
        </div>
        <button type="button" class="btn btn-gold" id="btn-add-staff">${icon('plus', 15)} Thêm nhân viên</button>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Nhân viên</th><th>Tài khoản & Vai trò</th><th>Ca gần nhất</th><th>Trạng thái trực ca</th><th>Tình trạng TK</th><th class="text-right">Thao tác</th></tr></thead>
          <tbody>
            ${state.staffList.map((st) => `
              <tr>
                <td><strong>${escapeHtml(st.ho_ten)}</strong><div class="text-muted" style="font-size:0.78rem">${escapeHtml(st.sdt)} · ${escapeHtml(st.email)}</div></td>
                <td><div class="font-mono font-bold">${escapeHtml(st.tai_khoan)}</div><span class="badge ${st.role === 'Quản lý' ? 'badge-gold' : 'badge-info'}">${escapeHtml(st.role)} · ${escapeHtml(st.chuc_vu || '')}</span></td>
                <td>${escapeHtml(st.ca_lam_viec || 'Chưa phân ca')}</td>
                <td><button type="button" class="btn btn-sm ${st.dang_truc_ca ? 'btn-primary' : ''}" data-toggle-shift="${st.id_user}">${st.dang_truc_ca ? '● Đang trong ca' : '○ Ngoài ca trực'}</button></td>
                <td>
                  ${st.dang_bi_khoa ? `<span class="badge badge-danger">${icon('lock', 12)} Đang khóa</span>` : `<span class="badge badge-success">✓ Hoạt động</span>`}
                  <div class="text-muted" style="font-size:0.74rem;margin-top:2px">${st.so_hoa_don} hóa đơn đã lập</div>
                </td>
                <td class="text-right">
                  <div style="display:inline-flex;gap:5px;flex-wrap:wrap;justify-content:flex-end">
                    ${st.dang_bi_khoa ? `<button type="button" class="btn btn-gold btn-sm" data-unlock-staff="${st.id_user}">Mở khóa</button>` : ''}
                    <button type="button" class="btn btn-sm" data-edit-staff="${st.id_user}">Sửa</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del-staff="${st.id_user}">Xóa</button>
                  </div>
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

export function bindShiftAndStaffEvents(container, state, { reload, openStaffModal }) {
  const assignShift = async (payload) => {
    try {
      const res = await api.put('/api/shifts/assign', payload);
      showToast(res.message, 'success');
      await reload();
    } catch (err) { showToast(err.message, 'error'); }
  };

  container.querySelector('#btn-shift-prev')?.addEventListener('click', () => { state.shiftAnchor = addDaysYMD(state.shiftAnchor, -7); reload(); });
  container.querySelector('#btn-shift-today')?.addEventListener('click', () => { state.shiftAnchor = todayYMD(); reload(); });
  container.querySelector('#btn-shift-next')?.addEventListener('click', () => { state.shiftAnchor = addDaysYMD(state.shiftAnchor, 7); reload(); });

  container.querySelectorAll('[data-drag-user]').forEach((chip) => {
    chip.addEventListener('dragstart', (e) => {
      const payload = {
        id_user: Number(chip.dataset.dragUser),
        from_ngay: chip.dataset.fromDay || '',
        from_ca: chip.dataset.fromShift || '',
      };
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', JSON.stringify(payload));
    });
  });

  container.querySelectorAll('[data-drop-day]').forEach((zone) => {
    zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('drag-over'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      zone.classList.remove('drag-over');
      let data = null;
      try { data = JSON.parse(e.dataTransfer.getData('text/plain') || '{}'); } catch { return; }
      if (!data?.id_user) return;
      const ngay = zone.dataset.dropDay;
      const ca_lam = zone.dataset.dropShift;
      if (data.from_ngay === ngay && data.from_ca === ca_lam) return;
      assignShift({
        action: data.from_ngay ? 'move' : 'add',
        ngay, ca_lam, id_user: data.id_user,
        from_ngay: data.from_ngay, from_ca: data.from_ca,
      });
    });
  });

  container.querySelectorAll('[data-quick-day]').forEach((sel) => {
    sel.addEventListener('change', () => {
      if (!sel.value) return;
      assignShift({ action: 'add', ngay: sel.dataset.quickDay, ca_lam: sel.dataset.quickShift, id_user: Number(sel.value) });
    });
  });

  container.querySelectorAll('[data-rm-user]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      assignShift({ action: 'remove', ngay: btn.dataset.rmDay, ca_lam: btn.dataset.rmShift, id_user: Number(btn.dataset.rmUser) });
    });
  });

  container.querySelector('#btn-add-staff')?.addEventListener('click', () => openStaffModal(null));
  container.querySelectorAll('[data-edit-staff]').forEach((b) => b.addEventListener('click', () => {
    const st = state.staffList.find((x) => x.id_user === Number(b.dataset.editStaff));
    if (st) openStaffModal(st);
  }));
  container.querySelectorAll('[data-toggle-shift]').forEach((b) => b.addEventListener('click', async () => {
    const st = state.staffList.find((x) => x.id_user === Number(b.dataset.toggleShift));
    if (!st) return;
    try { const res = await api.put(`/api/staff/${st.id_user}`, { dang_truc_ca: !st.dang_truc_ca }); showToast(res.message, 'success'); reload(); }
    catch (err) { showToast(err.message, 'error'); }
  }));
  container.querySelectorAll('[data-unlock-staff]').forEach((b) => b.addEventListener('click', async () => {
    try { await api.put(`/api/staff/${b.dataset.unlockStaff}`, { unlock: true }); showToast('Đã mở khóa tài khoản nhân viên', 'success'); reload(); }
    catch (err) { showToast(err.message, 'error'); }
  }));
  container.querySelectorAll('[data-del-staff]').forEach((b) => b.addEventListener('click', () => {
    const st = state.staffList.find((x) => x.id_user === Number(b.dataset.delStaff));
    confirmDialog({
      title: `Xóa nhân viên ${st?.ho_ten || ''}`,
      message: 'Hệ thống sẽ chặn xóa nếu nhân viên đang trong ca làm hoặc còn hóa đơn chưa hoàn tất.',
      confirmLabel: 'Xóa nhân viên', danger: true,
      onConfirm: async () => { const res = await api.del(`/api/staff/${st.id_user}`); showToast(res.message, 'success'); reload(); },
    });
  }));
}
