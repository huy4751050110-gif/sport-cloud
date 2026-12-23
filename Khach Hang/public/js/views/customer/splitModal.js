import { api } from '../../api.js';
import { escapeHtml, formatMoney, formatDateVN, showToast, openModal, closeModal } from '../../utils.js';
import { renderQrSvg } from '../../qr.js';
import { icon } from '../../icons.js';

export async function openGroupSplitModal(bookingId, initialPeople = 10) {
  try {
    const res = await api.post(`/api/bookings/${bookingId}/split`, { so_nguoi: initialPeople });
    renderSplitDialog(res.split, true);
  } catch (err) { showToast(err.message, 'error'); }
}

export async function openPublicSplitModal(splitCode) {
  try {
    const res = await api.get(`/api/split/${encodeURIComponent(splitCode)}`);
    renderSplitDialog(res.split, false);
  } catch (err) { showToast(err.message, 'error'); }
}

function renderSplitDialog(split, canEditCount) {
  const shareUrl = `${window.location.origin}/?split=${encodeURIComponent(split.ma_chia)}`;
  openModal({
    title: `Chia tiền sân cùng đội — ${split.ten_san}`,
    bodyHtml: `
      <div class="card" style="padding:14px;margin-bottom:12px;background:var(--bg-subtle)">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
          <div>
            <strong>${escapeHtml(split.ten_san)}</strong> · ${formatDateVN(split.ngay_dat)} (${escapeHtml(split.gio_bat_dau)}-${escapeHtml(split.gio_ket_thuc)})
            <div class="text-secondary" style="font-size:0.82rem">Chủ sân: <strong>${escapeHtml(split.chu_san)}</strong> (${escapeHtml(split.sdt_chu_san)})</div>
          </div>
          <span class="badge badge-success">${split.paid_count}/${split.so_nguoi} đã đóng</span>
        </div>
      </div>
      ${canEditCount ? `
        <div style="display:flex;gap:8px;align-items:flex-end;margin-bottom:12px">
          <div class="field" style="flex:1"><label for="sp-cnt">Số thành viên chia tiền</label><input id="sp-cnt" type="number" min="2" max="40" class="input num" value="${split.so_nguoi}" /></div>
          <button type="button" class="btn btn-sm" id="btn-sp-recalc">Cập nhật số người</button>
        </div>` : ''}
      <div class="qr-box" style="margin-bottom:12px">
        ${renderQrSvg(split.qr_payload, 136)}
        <div style="text-align:center">
          <div class="text-secondary" style="font-size:0.82rem">Tổng sân ${formatMoney(split.tong_tien)} ÷ ${split.so_nguoi} người</div>
          <div class="num" style="font-size:1.35rem;font-weight:800;color:var(--brand-emerald)">${formatMoney(split.moi_nguoi)} / người</div>
        </div>
      </div>
      <div style="display:flex;gap:8px;margin-bottom:12px">
        <input class="input font-mono" style="font-size:0.8rem" value="${escapeHtml(shareUrl)}" readonly />
        <button type="button" class="btn btn-gold btn-sm" id="btn-copy-split" style="white-space:nowrap">${icon('share', 14)} Sao chép link</button>
      </div>
      <form id="split-contrib-form" style="display:flex;gap:8px;margin-bottom:10px">
        <input id="contrib-name" class="input" placeholder="Nhập tên bạn để báo đã chuyển khoản..." required />
        <button type="submit" class="btn btn-primary btn-sm" style="white-space:nowrap">Đã đóng</button>
      </form>
      <div class="chip-group">
        ${split.participants.map((p) => `<span class="badge badge-success">✓ ${escapeHtml(p.ten)}</span>`).join('')}
      </div>
    `,
    footerHtml: `<button type="button" class="btn" data-modal-close>Đóng</button>`,
    onMount: (root) => {
      root.querySelector('#btn-copy-split').addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(shareUrl); } catch { /* ignore */ }
        showToast('Đã sao chép link chia tiền nhóm!', 'success');
      });
      root.querySelector('#btn-sp-recalc')?.addEventListener('click', () => {
        const cnt = Number(root.querySelector('#sp-cnt').value || 10);
        openGroupSplitModal(split.id_lich_dat, cnt);
      });
      root.querySelector('#split-contrib-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const ten = root.querySelector('#contrib-name').value.trim();
        try {
          const r = await api.post(`/api/split/${encodeURIComponent(split.ma_chia)}/contribute`, { ten });
          showToast(r.message, 'success');
          renderSplitDialog(r.split, canEditCount);
        } catch (err) { showToast(err.message, 'error'); }
      });
    },
  });
}

export function openCancelBookingModal(bk, onDone) {
  openModal({
    title: `Hủy lịch đặt ${bk.ma_dat_san}`,
    size: 'sm',
    bodyHtml: `
      <form id="cancel-bk-form" class="field" style="gap:12px">
        <div class="alert alert-warn"><span><strong>Quy định hủy lịch:</strong> Hủy trước 2 giờ so với giờ chơi được hoàn 100% tiền cọc.</span></div>
        <div style="font-size:0.88rem"><strong>${escapeHtml(bk.ten_san)}</strong> · ${formatDateVN(bk.ngay_dat)} (${escapeHtml(bk.gio_bat_dau)}-${escapeHtml(bk.gio_ket_thuc)})</div>
        <div class="field"><label for="cancel-reason">Lý do hủy lịch *</label><textarea id="cancel-reason" class="textarea" placeholder="VD: Bận đột xuất, đổi kế hoạch..." required></textarea></div>
        <div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn" data-modal-close>Giữ lại</button><button type="submit" class="btn btn-danger">Xác nhận hủy</button></div>
      </form>
    `,
    onMount: (root) => {
      root.querySelector('#cancel-bk-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const res = await api.post(`/api/bookings/${bk.id_lich_dat}/cancel`, { ly_do: root.querySelector('#cancel-reason').value.trim() });
          closeModal(); showToast(res.message, 'success'); onDone();
        } catch (err) { showToast(err.message, 'error'); }
      });
    },
  });
}
