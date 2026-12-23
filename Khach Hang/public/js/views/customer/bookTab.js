import { escapeHtml, formatMoney, todayYMD, formatDateVN, statusBadge } from '../../utils.js';
import { icon, starIcons } from '../../icons.js';
import { t } from '../../i18n.js';
import { getCourtPhoto } from './modals.js';

function renderSlotButtons(slots, pickedSlotIds) {
  return `<div class="slot-grid">
    ${slots.map((sl) => {
      const isPicked = pickedSlotIds.has(sl.id_khung_gio);
      const isFree = sl.status === 'Trống';
      const isMaint = sl.status === 'Bảo trì';
      const isPeak = sl.loai_khung === 'Giờ cao điểm';
      let cls = 'slot-btn';
      if (isPeak) cls += ' peak';
      if (isPicked) cls += ' picked';
      else if (isMaint) cls += ' maintenance';
      else if (sl.is_own_hold) cls += ' held-own';
      else if (!isFree) cls += ' busy';

      const subLabel = isPicked
        ? '✓ Đã chọn'
        : isFree
          ? (isPeak ? 'Cao điểm · Trống' : 'Giờ thường · Trống')
          : isMaint
            ? 'Đang bảo trì'
            : sl.is_own_hold
              ? 'Bạn đang giữ'
              : sl.status;

      return `
        <button type="button" class="${cls}" data-slot-id="${sl.id_khung_gio}" ${!isFree ? 'disabled' : ''}>
          <span class="slot-time">${escapeHtml(sl.gio_bat_dau)} - ${escapeHtml(sl.gio_ket_thuc)}</span>
          <span class="slot-price">${formatMoney(sl.don_gia)}</span>
          <span class="slot-sub">${escapeHtml(subLabel)}</span>
        </button>`;
    }).join('')}
  </div>`;
}

export function renderBookTab(state) {
  const sports = ['Tất cả', 'Bóng đá', 'Cầu lông', 'Pickleball', 'Gym'];
  const sportIcons = { 'Tất cả': 'grid', 'Bóng đá': 'ball', 'Cầu lông': 'shuttle', 'Pickleball': 'paddle', 'Gym': 'dumbbell' };
  const selectedCourt = state.courts.find((c) => c.id_san === state.selectedCourtId);
  const sum = state.summary;
  const vouchers = sum?.active_vouchers || [];

  const heroHtml = `
    <div class="hero-wrap">
      <section class="hero-venue">
        <img class="hero-bg" src="/images/hero-stadium.jpg" alt="Tổ hợp sân thể thao Sport Cloud Quy Nhơn" />
        <div class="hero-scrim"></div>
        <div class="hero-content">
          <div>
            <div class="hero-live-pill">
              <span class="live-dot"></span>
              <span>${t('nav.live')} · ${sum ? `${sum.ready_courts}/${sum.total_courts} sân sẵn sàng · ${sum.free_slots_today} ${t('cust.card.freeSlots')}` : 'Sport Cloud Live'}</span>
            </div>
            <h1 class="hero-title">${t('cust.hero.title1')} <span class="hero-highlight">${t('cust.hero.title2')}</span></h1>
            <p class="hero-desc">${t('cust.hero.desc')}</p>
            <div class="hero-metrics">
              <div class="hero-metric"><strong class="num">${sum ? sum.avg_rating : '4.9'} ★</strong><span>${sum ? sum.total_reviews : 9} ${t('cust.hero.reviews')}</span></div>
              <div class="hero-metric"><strong class="num">5 min</strong><span>${t('cust.hero.hold')}</span></div>
              <div class="hero-metric"><strong class="num">-15%</strong><span>${t('cust.hero.member')}</span></div>
            </div>
          </div>
          <div class="hero-voucher-box">
            <div style="display:flex;align-items:center;justify-content:space-between;font-size:0.84rem;font-weight:700;color:#fde047">
              <span>${icon('tag', 14)} ${t('cust.hero.vouchers')}</span>
              <span style="font-size:0.74rem;color:#b8d3c5;font-weight:500">${t('cust.hero.copyHint')}</span>
            </div>
            ${vouchers.slice(0, 3).map((v) => `
              <div class="voucher-pill-row">
                <div>
                  <div class="voucher-code-chip">${escapeHtml(v.ma_code)}</div>
                  <div style="font-size:0.75rem;color:#d6e7dd">${escapeHtml(v.mo_ta)}</div>
                </div>
                <button type="button" class="btn btn-gold btn-sm" data-copy-vc="${escapeHtml(v.ma_code)}">${t('cust.copy')}</button>
              </div>`).join('')}
          </div>
        </div>
      </section>

      <div class="hero-search-dock">
        <div class="field" style="width:170px">
          <label for="cust-date">${icon('calendar', 13)} ${t('cust.filter.date')}</label>
          <input id="cust-date" type="date" class="input" value="${state.date}" min="${todayYMD()}" />
        </div>
        <div class="field" style="flex:1;min-width:210px">
          <label for="cust-search">${icon('search', 13)} ${t('cust.filter.search')}</label>
          <input id="cust-search" class="input" value="${escapeHtml(state.search)}" placeholder="VD: Sân 5 người, Khu A, Yonex..." />
        </div>
        <div class="field" style="width:190px">
          <label for="cust-price">${t('cust.filter.price')}</label>
          <select id="cust-price" class="select">
            <option value="">${t('cust.filter.allPrices')}</option>
            <option value="100000" ${state.maxPrice === '100000' ? 'selected' : ''}>≤ 100.000đ</option>
            <option value="250000" ${state.maxPrice === '250000' ? 'selected' : ''}>≤ 250.000đ</option>
            <option value="500000" ${state.maxPrice === '500000' ? 'selected' : ''}>≤ 500.000đ</option>
          </select>
        </div>
      </div>
    </div>
  `;

  const courtsHtml = state.courts.length === 0
    ? `<div class="card empty-state">
        <h3>Không tìm thấy sân phù hợp với bộ lọc</h3>
        <p style="margin-bottom:12px">Hãy thử điều chỉnh môn thể thao, mục yêu thích hoặc từ khóa tìm kiếm.</p>
        <button type="button" class="btn btn-primary btn-sm" id="btn-reset-filters">Đặt lại bộ lọc</button>
      </div>`
    : `<div class="court-grid">
        ${state.courts.map((c) => {
          const amenities = String(c.tien_ich || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 3);
          const freeCnt = c.free_slots_on_date ?? 0;
          const next = c.nearest_free_slot;
          return `
            <article class="court-card ${c.id_san === state.selectedCourtId ? 'selected' : ''}">
              <div class="court-banner">
                <img class="court-photo" src="${escapeHtml(getCourtPhoto(c))}" alt="${escapeHtml(c.ten_san)}" loading="lazy" />
                <div class="court-banner-top">
                  <span class="badge badge-gold">${escapeHtml(c.mon_the_thao)}</span>
                  <div style="display:inline-flex;align-items:center;gap:6px">
                    ${statusBadge(c.trang_thai)}
                    <button type="button" class="fav-heart-btn ${c.is_favorite ? 'is-fav' : ''}" data-fav-toggle="${c.id_san}" aria-label="Yêu thích ${escapeHtml(c.ten_san)}" title="Lưu sân yêu thích">
                      ${icon(c.is_favorite ? 'heartFill' : 'heart', 15)}
                    </button>
                  </div>
                </div>
                <div class="court-banner-bottom">
                  <span class="rating-glass">${starIcons(c.avg_rating || 5, 11)} <span style="margin-left:3px">${c.avg_rating || '5.0'} (${c.review_count || 0})</span></span>
                  ${c.trang_thai === 'Đang bảo trì'
                    ? `<span class="rating-glass">Bảo trì</span>`
                    : `<span class="slots-pill-live">${freeCnt} ${t('cust.card.freeSlots')}</span>`}
                </div>
              </div>
              <div class="court-body">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
                  <div class="court-title">${escapeHtml(c.ten_san)}</div>
                  ${next ? `<button type="button" class="nearest-slot-btn" data-quick-nearest="${c.id_san}" data-nearest-slot="${next.id_khung_gio}" title="Giữ nhanh ca trống gần nhất">${icon('zap', 12)} ${escapeHtml(next.gio_bat_dau)}</button>` : ''}
                </div>
                <div class="court-meta">
                  <span>${icon('users', 13)} ${c.suc_chua} người</span><span>·</span>
                  <span>${icon('mapPin', 13)} ${escapeHtml(c.vi_tri.split('-')[0].trim())}</span>
                </div>
                <div class="court-amenities">${amenities.map((a) => `<span class="amenity-tag">${escapeHtml(a)}</span>`).join('')}</div>
                <div class="court-price">
                  <div><strong>${formatMoney(c.gia_thuong)}</strong><span class="text-muted">/h</span></div>
                  <span class="peak-tag">Cao điểm ${formatMoney(c.gia_cao_diem)}</span>
                </div>
                <div class="court-actions">
                  <button type="button" class="btn btn-sm" data-court-detail="${c.id_san}">${t('cust.card.detail')}</button>
                  <button type="button" class="btn btn-sm" data-court-recurring="${c.id_san}" title="${t('cust.card.recurring')}">${icon('repeat', 14)}</button>
                  <button type="button" class="btn btn-sm ${c.id_san === state.selectedCourtId ? 'btn-gold' : 'btn-primary'}" style="flex:1" data-select-court="${c.id_san}">
                    ${c.id_san === state.selectedCourtId ? t('cust.card.viewing') : t('cust.card.viewSlots')}
                  </button>
                </div>
              </div>
            </article>`;
        }).join('')}
      </div>`;

  let slotSectionHtml = '';
  if (!selectedCourt) {
    slotSectionHtml = `<div class="alert alert-info"><span>${icon('calendar', 15)} Nhấn <strong>"${t('cust.card.viewSlots')}"</strong> hoặc nút <strong>tia chớp giờ gần nhất</strong> trên thẻ sân để đặt lịch ngay.</span></div>`;
  } else if (state.slotsData) {
    const sd = state.slotsData;
    const pickedSlots = sd.slots.filter((s) => state.pickedSlotIds.has(s.id_khung_gio));
    const pickedSum = pickedSlots.reduce((sumVal, s) => sumVal + Number(s.don_gia), 0);
    const morning = sd.slots.filter((s) => Number(s.gio_bat_dau.slice(0, 2)) < 12);
    const afternoon = sd.slots.filter((s) => Number(s.gio_bat_dau.slice(0, 2)) >= 12 && Number(s.gio_bat_dau.slice(0, 2)) < 17);
    const evening = sd.slots.filter((s) => Number(s.gio_bat_dau.slice(0, 2)) >= 17);
    const circ = (2 * Math.PI * 15).toFixed(1);

    slotSectionHtml = `
      <section class="card" id="slot-picker-section">
        <div class="card-header">
          <div>
            <h2>Sơ đồ khung giờ — ${escapeHtml(sd.court.ten_san)}</h2>
            <p class="text-secondary" style="font-size:0.84rem;margin-top:2px">Ngày ${formatDateVN(sd.date)} · Bảng giá <strong>${escapeHtml(sd.day_type)}</strong> · Đồng bộ thời gian thực</p>
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <button type="button" class="btn btn-sm" data-court-recurring="${sd.court.id_san}">${icon('repeat', 14)} ${t('cust.card.recurring')}</button>
            <button type="button" class="btn btn-sm" id="btn-refresh-slots">${icon('refresh', 14)} Làm mới</button>
          </div>
        </div>
        <div class="card-body">
          <div class="slot-period"><div class="slot-period-head">${icon('sun', 14)} Buổi sáng (06:00 – 12:00)</div>${renderSlotButtons(morning, state.pickedSlotIds)}</div>
          <div class="slot-period"><div class="slot-period-head">${icon('clock', 14)} Buổi chiều (12:00 – 17:00)</div>${renderSlotButtons(afternoon, state.pickedSlotIds)}</div>
          <div class="slot-period"><div class="slot-period-head" style="color:var(--brand-gold-text)">${icon('flame', 14)} Buổi tối — Cao điểm (17:00 – 22:00)</div>${renderSlotButtons(evening, state.pickedSlotIds)}</div>

          ${pickedSlots.length > 0 ? `
            <div class="hold-bar">
              <div>
                <div style="font-weight:700">Đã chọn ${pickedSlots.length} khung giờ (${pickedSlots.map((x) => x.gio_bat_dau).join(', ')})</div>
                <div style="font-size:0.86rem;color:var(--text-on-dark-muted)">Tạm tính: <strong class="num" style="color:#ffd966">${formatMoney(pickedSum)}</strong> · Tạm khóa 5 phút chống trùng lịch</div>
              </div>
              <button type="button" class="btn btn-gold btn-lg" id="btn-hold-slots">Tiến hành đặt sân ${icon('arrowRight', 15)}</button>
            </div>` : ''}

          ${state.activeHold ? `
            <div class="hold-bar" style="margin-top:12px">
              <div class="hold-ring-wrap">
                <svg class="hold-ring-svg" width="38" height="38" viewBox="0 0 38 38" aria-hidden="true">
                  <circle cx="19" cy="19" r="15" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="3.5"/>
                  <circle id="hold-ring-progress" cx="19" cy="19" r="15" fill="none" stroke="#fde047" stroke-width="3.5" stroke-dasharray="${circ}" stroke-dashoffset="0" stroke-linecap="round"/>
                </svg>
                <div>
                  <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                    <strong>Đang giữ ${state.activeHold.bookings.length} ca cho bạn</strong>
                    <span class="hold-timer"><span id="hold-countdown">05:00</span></span>
                  </div>
                  <div style="font-size:0.83rem;color:var(--text-on-dark-muted)">Tổng tiền: <span class="num">${formatMoney(state.activeHold.total_amount)}</span></div>
                </div>
              </div>
              <div style="display:flex;gap:8px">
                <button type="button" class="btn btn-sm" id="btn-release-active-hold">Hủy giữ chỗ</button>
                <button type="button" class="btn btn-gold btn-sm" id="btn-resume-pay">Xác nhận & Thanh toán</button>
              </div>
            </div>` : ''}
        </div>
      </section>`;
  }

  return `
    ${heroHtml}
    <div class="chip-group" style="margin-bottom:20px" role="group" aria-label="Lọc theo môn thể thao">
      ${sports.map((sp) => `
        <button type="button" class="chip ${state.sport === sp && !state.onlyFavorites ? 'active' : ''}" data-sport-chip="${sp}">
          ${icon(sportIcons[sp] || 'grid', 14)} ${sp}
        </button>`).join('')}
      <button type="button" class="chip ${state.onlyFavorites ? 'active' : ''}" id="btn-fav-filter">
        ${icon(state.onlyFavorites ? 'heartFill' : 'heart', 14)} ${t('cust.filter.favOnly')}
      </button>
    </div>
    ${courtsHtml}
    ${slotSectionHtml}
  `;
}
