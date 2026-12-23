import { api } from '../../api.js';
import { escapeHtml, formatMoney, todayYMD, formatDateVN, showToast, openModal, closeModal, statusBadge } from '../../utils.js';
import { icon, starIcons } from '../../icons.js';

export { openGroupSplitModal, openPublicSplitModal, openCancelBookingModal } from './splitModal.js';

export function getCourtPhoto(court) {
  if (court.hinh_anh) return court.hinh_anh;
  const map = {
    'Bóng đá': '/images/court-football.jpg',
    'Cầu lông': '/images/court-badminton.jpg',
    'Pickleball': '/images/court-pickleball.jpg',
    'Gym': '/images/court-gym.jpg',
  };
  return map[court.mon_the_thao] || '/images/court-football.jpg';
}

export async function openCourtDetailModal(courtId, { ctx, onPickCourt, onReviewAdded }) {
  try {
    const [res, revRes] = await Promise.all([
      api.get(`/api/courts/${courtId}`),
      api.get(`/api/courts/${courtId}/reviews`),
    ]);
    const c = res.court;
    let reviews = revRes.reviews || [];
    let avgRating = revRes.avg_rating || 5.0;
    let chosenStar = 5;

    const priceRow = (label, dayName) => {
      const arr = res.pricing.filter((p) => p.loai_ngay === dayName);
      const reg = arr.find((x) => x.loai_khung === 'Giờ thường');
      const pk = arr.find((x) => x.loai_khung === 'Giờ cao điểm');
      return `<tr><td><strong>${label}</strong></td><td class="text-right num">${reg ? formatMoney(reg.don_gia) : '—'}</td><td class="text-right font-bold num" style="color:var(--brand-gold-text)">${pk ? formatMoney(pk.don_gia) : '—'}</td></tr>`;
    };

    const renderDetail = () => {
      const user = ctx.getUser();
      openModal({
        title: c.ten_san,
        size: 'lg',
        bodyHtml: `
          <div style="border-radius:12px;overflow:hidden;margin-bottom:14px">
            <div class="court-banner" style="height:185px">
              <img class="court-photo" src="${escapeHtml(getCourtPhoto(c))}" alt="${escapeHtml(c.ten_san)}" />
              <div class="court-banner-top"><span class="badge badge-gold">${escapeHtml(c.mon_the_thao)} · ${escapeHtml(c.ten_loai_san)}</span>${statusBadge(c.trang_thai)}</div>
              <div class="court-banner-bottom">
                <span class="rating-glass">${starIcons(avgRating, 13)} <span style="margin-left:4px">${avgRating} (${reviews.length})</span></span>
                <span class="rating-glass">${icon('users', 13)} Tối đa ${c.suc_chua} người</span>
              </div>
            </div>
          </div>
          <div class="text-secondary" style="font-size:0.88rem;margin-bottom:12px">${icon('mapPin', 15)} <strong>Vị trí:</strong> ${escapeHtml(c.vi_tri)}</div>
          <div class="chip-group" style="margin-bottom:14px">
            ${String(c.tien_ich || '').split(',').filter(Boolean).map((t) => `<span class="badge badge-neutral">${icon('check', 12)} ${escapeHtml(t.trim())}</span>`).join('')}
          </div>
          <div class="table-wrap" style="margin-bottom:14px">
            <table class="data-table">
              <thead><tr><th>Loại ngày</th><th class="text-right">Giờ thường (06h-17h)</th><th class="text-right">Cao điểm (17h-22h)</th></tr></thead>
              <tbody>
                ${priceRow('Ngày thường (T2 - T6)', 'Ngày thường')}
                ${priceRow('Cuối tuần (T7 - CN)', 'Cuối tuần')}
                ${priceRow('Ngày lễ', 'Ngày lễ')}
              </tbody>
            </table>
          </div>
          <div class="alert alert-info" style="margin-bottom:14px"><div><strong>Quy định sân:</strong> ${escapeHtml(c.quy_dinh)}</div></div>
          <h3 style="margin-bottom:8px">Đánh giá từ người chơi (${reviews.length})</h3>
          ${user ? `
            <form id="review-form" class="card" style="padding:12px;margin-bottom:12px;background:var(--bg-subtle)">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap">
                <span style="font-size:0.84rem;font-weight:600">Đánh giá của bạn:</span>
                <div style="display:flex;gap:4px">${[1, 2, 3, 4, 5].map((st) => `<button type="button" class="btn btn-sm ${chosenStar >= st ? 'btn-gold' : ''}" style="padding:3px 7px" data-pick-star="${st}">${st} ★</button>`).join('')}</div>
              </div>
              <div style="display:flex;gap:8px">
                <input name="noi_dung" class="input" placeholder="Nhận xét về mặt sân, ánh sáng, dịch vụ..." required />
                <button type="submit" class="btn btn-primary btn-sm">Gửi</button>
              </div>
            </form>` : ''}
          <div style="display:flex;flex-direction:column;gap:8px;max-height:190px;overflow-y:auto">
            ${reviews.map((rv) => `<div class="review-item"><div style="display:flex;justify-content:space-between"><strong style="font-size:0.86rem">${escapeHtml(rv.ho_ten)}</strong><span>${starIcons(rv.so_sao, 12)}</span></div><p class="text-secondary" style="font-size:0.84rem;margin-top:4px">${escapeHtml(rv.noi_dung)}</p></div>`).join('')}
          </div>
        `,
        footerHtml: `<button type="button" class="btn" data-modal-close>Đóng</button><button type="button" class="btn btn-primary" id="btn-pick-this-court">${icon('calendar', 15)} Chọn sân & Xem lịch trống</button>`,
        onMount: (root) => {
          root.querySelector('#btn-pick-this-court').addEventListener('click', () => { closeModal(); onPickCourt(c.id_san); });
          root.querySelectorAll('[data-pick-star]').forEach((b) => b.addEventListener('click', () => { chosenStar = Number(b.dataset.pickStar); renderDetail(); }));
          root.querySelector('#review-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const content = e.target.querySelector('input[name="noi_dung"]').value.trim();
            try {
              const postRes = await api.post(`/api/courts/${c.id_san}/reviews`, { so_sao: chosenStar, noi_dung: content });
              reviews = [postRes.review, ...reviews];
              avgRating = Math.round((reviews.reduce((s, r) => s + Number(r.so_sao), 0) / reviews.length) * 10) / 10;
              showToast(postRes.message, 'success');
              if (onReviewAdded) onReviewAdded();
              renderDetail();
            } catch (err) { showToast(err.message, 'error'); }
          });
        },
      });
    };
    renderDetail();
  } catch (err) { showToast(err.message, 'error'); }
}

export function openRecurringBookingModal(court, defaultDate, { ctx, onCreated }) {
  if (!ctx.getUser()) { showToast('Vui lòng đăng nhập để đặt lịch cố định hằng tuần', 'info'); ctx.openLogin(); return; }
  let startDate = defaultDate || todayYMD();
  let weeks = 4;
  let pickedHours = new Set(['18:00']);
  let conflictList = null;

  const hours = Array.from({ length: 16 }, (_, i) => `${String(i + 6).padStart(2, '0')}:00`);
  const renderRec = () => {
    openModal({
      title: `Đặt lịch cố định hằng tuần — ${court.ten_san}`,
      size: 'lg',
      bodyHtml: `
        <div class="alert alert-info" style="margin-bottom:12px">
          <span>${icon('repeat', 15)} Hệ thống tự động kiểm tra trùng lịch trên toàn bộ các tuần và giữ chỗ đồng loạt 5 phút để bạn thanh toán.</span>
        </div>
        <div class="form-row-2" style="margin-bottom:12px">
          <div class="field"><label for="rec-date">Ngày bắt đầu (lặp theo thứ trong tuần)</label><input id="rec-date" type="date" class="input" value="${startDate}" min="${todayYMD()}" /></div>
          <div class="field">
            <label>Số tuần liên tiếp</label>
            <div class="chip-group">
              ${[2, 4, 8].map((w) => `<button type="button" class="chip ${weeks === w ? 'active' : ''}" data-rec-w="${w}">${w} tuần</button>`).join('')}
            </div>
          </div>
        </div>
        <div class="field" style="margin-bottom:12px">
          <label>Chọn khung giờ cố định mỗi tuần</label>
          <div class="chip-group">
            ${hours.map((h) => `<button type="button" class="chip ${pickedHours.has(h) ? 'active' : ''}" data-rec-h="${h}">${h}</button>`).join('')}
          </div>
        </div>
        ${conflictList ? `
          <div class="alert alert-warn" style="flex-direction:column;gap:8px">
            <strong>Phát hiện ${conflictList.length} buổi bị trùng lịch:</strong>
            <ul style="margin:0;padding-left:18px;font-size:0.83rem">
              ${conflictList.map((cf) => `<li>Tuần ${cf.week} (${formatDateVN(cf.ngay_dat)} · ${cf.gio_bat_dau}): ${escapeHtml(cf.reason)}</li>`).join('')}
            </ul>
          </div>` : ''}
      `,
      footerHtml: `
        <button type="button" class="btn" data-modal-close>Hủy</button>
        ${conflictList ? `<button type="button" class="btn btn-gold" id="btn-rec-partial">Đặt các tuần còn trống</button>` : ''}
        <button type="button" class="btn btn-primary" id="btn-rec-submit">${icon('repeat', 15)} Kiểm tra & Giữ lịch ${weeks} tuần</button>
      `,
      onMount: (root) => {
        root.querySelector('#rec-date').addEventListener('change', (e) => { startDate = e.target.value; conflictList = null; });
        root.querySelectorAll('[data-rec-w]').forEach((b) => b.addEventListener('click', () => { weeks = Number(b.dataset.recW); conflictList = null; renderRec(); }));
        root.querySelectorAll('[data-rec-h]').forEach((b) => b.addEventListener('click', () => {
          const h = b.dataset.recH;
          if (pickedHours.has(h) && pickedHours.size > 1) pickedHours.delete(h); else pickedHours.add(h);
          conflictList = null; renderRec();
        }));
        const submit = async (allowPartial) => {
          try {
            const res = await api.post('/api/bookings/recurring', {
              id_san: court.id_san, ngay_bat_dau: startDate, so_tuan: weeks,
              hours: Array.from(pickedHours), allow_partial: allowPartial,
            });
            closeModal(); showToast(res.message, 'success'); onCreated(res);
          } catch (err) {
            if (err.status === 409) {
              const r = await fetch('/api/bookings/recurring', {
                method: 'POST', credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id_san: court.id_san, ngay_bat_dau: startDate, so_tuan: weeks, hours: Array.from(pickedHours) }),
              }).then((x) => x.json());
              if (r.conflicts) { conflictList = r.conflicts; renderRec(); return; }
            }
            showToast(err.message, 'error');
          }
        };
        root.querySelector('#btn-rec-submit').addEventListener('click', () => submit(false));
        root.querySelector('#btn-rec-partial')?.addEventListener('click', () => submit(true));
      },
    });
  };
  renderRec();
}
