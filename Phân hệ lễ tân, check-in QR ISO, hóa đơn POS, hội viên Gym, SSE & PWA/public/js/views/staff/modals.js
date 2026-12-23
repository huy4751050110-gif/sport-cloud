import { api } from '../../api.js';
import { escapeHtml, formatMoney, formatDateVN, showToast, openModal, closeModal, statusBadge } from '../../utils.js';
import { icon } from '../../icons.js';
import { openInvoiceModal, openQrTicketModal } from '../../components.js';

export function openWalkinBookingModal(court, hour, { state, onDone }) {
  const dayType = state.matrixData?.day_type || 'Ngày thường';
  const slot = state.matrixData?.slot_map?.[`${court.id_san}_${hour}`];
  const price = slot ? slot.don_gia : court.gia_thuong;

  openModal({
    title: `Đặt lịch tại quầy — ${court.ten_san}`,
    bodyHtml: `
      <form id="walkin-form" class="field" style="gap:12px">
        <div class="alert alert-info"><div><strong>${escapeHtml(court.ten_san)}</strong> · Ngày <strong>${formatDateVN(state.date)}</strong> (${escapeHtml(dayType)})<div>Khung giờ: <strong>${escapeHtml(hour)} – ${String(Number(hour.slice(0, 2)) + 1).padStart(2, '0')}:00</strong> · Đơn giá: <strong class="num">${formatMoney(price)}</strong></div></div></div>
        <div class="form-row-2">
          <div class="field"><label for="wk-name">Họ tên khách hàng *</label><input id="wk-name" name="ten_khach" class="input" placeholder="VD: Anh Tuấn" required /></div>
          <div class="field"><label for="wk-phone">Số điện thoại *</label><input id="wk-phone" name="sdt_khach" class="input" placeholder="09xxxxxxxx" required /></div>
        </div>
        <div class="form-row-2">
          <div class="field"><label for="wk-method">Phương thức</label><select id="wk-method" name="phuong_thuc_tt" class="select"><option value="Tiền mặt">Tiền mặt tại quầy</option><option value="QR Banking">Chuyển khoản QR</option><option value="MoMo">Ví MoMo</option><option value="VNPAY">VNPAY</option></select></div>
          <div class="field"><label for="wk-paid">Thu tiền</label><select id="wk-paid" name="da_thanh_toan" class="select"><option value="1">Thu đủ 100% (${formatMoney(price)})</option><option value="0">Cọc 30% (${formatMoney(Math.round(price * 0.3))})</option></select></div>
        </div>
        <div class="field"><label for="wk-note">Ghi chú</label><input id="wk-note" name="ghi_chu" class="input" placeholder="Đặt trực tiếp tại quầy / qua điện thoại" /></div>
        <div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn" data-modal-close>Hủy</button><button type="submit" class="btn btn-primary">${icon('checkCircle', 15)} Tạo lịch đặt ngay</button></div>
      </form>
    `,
    onMount: (root) => {
      root.querySelector('#walkin-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const res = await api.post('/api/staff/bookings/walkin', {
            id_san: court.id_san, ngay_dat: state.date, gio_bat_dau: hour,
            ten_khach: fd.get('ten_khach'), sdt_khach: fd.get('sdt_khach'),
            phuong_thuc_tt: fd.get('phuong_thuc_tt'), da_thanh_toan: fd.get('da_thanh_toan') === '1', ghi_chu: fd.get('ghi_chu'),
          });
          closeModal(); showToast(res.message, 'success'); onDone();
        } catch (err) { showToast(err.message, 'error'); }
      });
    },
  });
}

export function openRescheduleModal(bk, courts, onDone) {
  const hours = Array.from({ length: 16 }, (_, i) => `${String(i + 6).padStart(2, '0')}:00`);
  openModal({
    title: `Đổi sân / khung giờ — ${bk.ma_dat_san}`,
    size: 'sm',
    bodyHtml: `
      <form id="resched-form" class="field" style="gap:12px">
        <div class="alert alert-info"><div>Hiện tại: <strong>${escapeHtml(bk.ten_san)}</strong> · ${formatDateVN(bk.ngay_dat)} (${escapeHtml(bk.gio_bat_dau)}-${escapeHtml(bk.gio_ket_thuc)})</div></div>
        <div class="field"><label for="rs-court">Chọn sân mới</label><select id="rs-court" name="id_san" class="select">${courts.map((c) => `<option value="${c.id_san}" ${c.id_san === bk.id_san ? 'selected' : ''}>${escapeHtml(c.ten_san)} (${escapeHtml(c.mon_the_thao)})</option>`).join('')}</select></div>
        <div class="field"><label for="rs-date">Ngày mới</label><input id="rs-date" name="ngay_dat" type="date" class="input" value="${bk.ngay_dat}" required /></div>
        <div class="field"><label for="rs-hour">Khung giờ mới</label><select id="rs-hour" name="gio_bat_dau" class="select">${hours.map((h) => `<option value="${h}" ${h === bk.gio_bat_dau ? 'selected' : ''}>${h} - ${String(Number(h.slice(0, 2)) + 1).padStart(2, '0')}:00</option>`).join('')}</select></div>
        <div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn" data-modal-close>Hủy</button><button type="submit" class="btn btn-primary">Lưu thay đổi</button></div>
      </form>
    `,
    onMount: (root) => {
      root.querySelector('#resched-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const res = await api.put(`/api/staff/bookings/${bk.id_lich_dat}/reschedule`, {
            id_san: Number(fd.get('id_san')), ngay_dat: fd.get('ngay_dat'), gio_bat_dau: fd.get('gio_bat_dau'),
          });
          closeModal(); showToast(res.message, 'success'); onDone();
        } catch (err) { showToast(err.message, 'error'); }
      });
    },
  });
}

export function openStaffCancelModal(bk, onDone) {
  openModal({
    title: `Hủy đơn đặt ${bk.ma_dat_san}`,
    size: 'sm',
    bodyHtml: `
      <form id="staff-cancel-form" class="field" style="gap:12px">
        <div style="font-size:0.88rem"><strong>${escapeHtml(bk.ten_san)}</strong> · ${formatDateVN(bk.ngay_dat)} (${escapeHtml(bk.gio_bat_dau)}-${escapeHtml(bk.gio_ket_thuc)})<div class="text-secondary">Khách: ${escapeHtml(bk.ten_khach_le || bk.user_ho_ten)} (${escapeHtml(bk.sdt_khach_le || bk.user_sdt)})</div></div>
        <div class="field"><label for="st-cancel-reason">Lý do hủy đơn *</label><textarea id="st-cancel-reason" class="textarea" placeholder="Nhập lý do hủy theo đề nghị của khách hoặc sự cố sân..." required></textarea></div>
        <div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn" data-modal-close>Quay lại</button><button type="submit" class="btn btn-danger">Xác nhận hủy & Mở ca</button></div>
      </form>
    `,
    onMount: (root) => {
      root.querySelector('#staff-cancel-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const res = await api.post(`/api/bookings/${bk.id_lich_dat}/cancel`, { ly_do: root.querySelector('#st-cancel-reason').value.trim() });
          closeModal(); showToast(res.message, 'success'); onDone();
        } catch (err) { showToast(err.message, 'error'); }
      });
    },
  });
}

export function openBookingDetailModal(bk, courts, { onDone, onGoPos }) {
  const guestName = bk.ten_khach_le || bk.user_ho_ten;
  const guestPhone = bk.sdt_khach_le || bk.user_sdt;
  const remaining = Math.max(0, Number(bk.tong_tien) - Number(bk.tien_coc || 0));

  openModal({
    title: `Chi tiết đơn đặt ${bk.ma_dat_san}`,
    bodyHtml: `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
        <div><h3>${escapeHtml(bk.ten_san)} (${escapeHtml(bk.mon_the_thao)})</h3><div class="text-secondary" style="font-size:0.86rem">Ngày ${formatDateVN(bk.ngay_dat)} · ${escapeHtml(bk.gio_bat_dau)} - ${escapeHtml(bk.gio_ket_thuc)}</div></div>
        ${statusBadge(bk.trang_thai)}
      </div>
      <div class="card" style="padding:12px;margin-bottom:14px;font-size:0.88rem;display:grid;gap:6px">
        <div style="display:flex;justify-content:space-between"><span class="text-secondary">Khách hàng:</span><strong>${escapeHtml(guestName)}</strong></div>
        <div style="display:flex;justify-content:space-between"><span class="text-secondary">Số điện thoại:</span><strong class="font-mono">${escapeHtml(guestPhone)}</strong></div>
        <div style="display:flex;justify-content:space-between"><span class="text-secondary">Mã QR Check-in:</span><strong class="font-mono">${escapeHtml(bk.ma_qr)}</strong></div>
        <div style="display:flex;justify-content:space-between"><span class="text-secondary">Tổng tiền / Đã trả:</span><strong class="num">${formatMoney(bk.tong_tien)} / ${formatMoney(bk.tien_coc)}</strong></div>
        ${remaining > 0 ? `<div style="display:flex;justify-content:space-between"><span class="text-secondary">Còn cần thu:</span><strong class="num" style="color:var(--status-warn-text)">${formatMoney(remaining)}</strong></div>` : ''}
        ${bk.ghi_chu ? `<div style="display:flex;justify-content:space-between"><span class="text-secondary">Ghi chú:</span><span>${escapeHtml(bk.ghi_chu)}</span></div>` : ''}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px">
        ${(bk.trang_thai === 'Chờ duyệt' || bk.trang_thai === 'Chờ thanh toán') ? `<button type="button" class="btn btn-primary btn-sm" id="md-approve">${icon('check', 14)} Duyệt đơn</button>` : ''}
        ${(bk.trang_thai === 'Đã xác nhận' || bk.trang_thai === 'Chờ duyệt') ? `<button type="button" class="btn btn-gold btn-sm" id="md-checkin">${icon('checkCircle', 14)} Check-in nhận sân</button>` : ''}
        ${bk.trang_thai === 'Đã check-in' ? `<button type="button" class="btn btn-primary btn-sm" id="md-checkout">${icon('checkCircle', 14)} Trả sân & Tất toán</button>` : ''}
        ${bk.trang_thai === 'Đã check-in' ? `<button type="button" class="btn btn-sm" id="md-pos">${icon('plus', 14)} Gọi dịch vụ</button>` : ''}
        ${!['Hoàn thành', 'Đã hủy'].includes(bk.trang_thai) ? `<button type="button" class="btn btn-sm" id="md-resched">Đổi sân / ca</button>` : ''}
        ${!['Hoàn thành', 'Đã hủy', 'Đã check-in'].includes(bk.trang_thai) ? `<button type="button" class="btn btn-danger btn-sm" id="md-cancel">Hủy đơn</button>` : ''}
        <button type="button" class="btn btn-sm" id="md-qr">${icon('qr', 14)} Xem QR</button>
      </div>
    `,
    onMount: (root) => {
      root.querySelector('#md-approve')?.addEventListener('click', async () => {
        try { const r = await api.post(`/api/staff/bookings/${bk.id_lich_dat}/approve`, {}); closeModal(); showToast(r.message, 'success'); onDone(); }
        catch (err) { showToast(err.message, 'error'); }
      });
      root.querySelector('#md-checkin')?.addEventListener('click', async () => {
        try { const r = await api.post(`/api/checkin/booking/${bk.id_lich_dat}`, {}); closeModal(); showToast(r.message, 'success'); onDone(); }
        catch (err) { showToast(err.message, 'error'); }
      });
      root.querySelector('#md-checkout')?.addEventListener('click', async () => {
        try {
          const r = await api.post(`/api/checkin/checkout/${bk.id_lich_dat}`, { phuong_thuc_tt: 'Tiền mặt' });
          closeModal(); showToast(r.message, 'success');
          if (r.id_hoa_don) openInvoiceModal(r.id_hoa_don);
          onDone();
        } catch (err) { showToast(err.message, 'error'); }
      });
      root.querySelector('#md-pos')?.addEventListener('click', () => { closeModal(); onGoPos(bk.id_lich_dat); });
      root.querySelector('#md-resched')?.addEventListener('click', () => openRescheduleModal(bk, courts, onDone));
      root.querySelector('#md-cancel')?.addEventListener('click', () => openStaffCancelModal(bk, onDone));
      root.querySelector('#md-qr')?.addEventListener('click', () => openQrTicketModal({
        title: `Mã QR ${bk.ma_dat_san}`, code: bk.ma_qr, subtitle: `${bk.ten_san} · ${formatDateVN(bk.ngay_dat)} (${bk.gio_bat_dau}-${bk.gio_ket_thuc})`,
        status: bk.trang_thai, details: [['Khách hàng', guestName], ['SĐT', guestPhone]],
      }));
    },
  });
}

export function openCameraQrModal(state, onScanned) {
  let stream = null;
  let timer = null;
  const stopCam = () => { if (timer) clearInterval(timer); if (stream) stream.getTracks().forEach((t) => t.stop()); };
  const quickCodes = [
    ...(state.checkinData.bookings || []).filter((b) => b.trang_thai === 'Đã xác nhận').slice(0, 3).map((b) => ({ code: b.ma_qr, label: `${b.ten_san} (${b.gio_bat_dau})` })),
    ...(state.checkinData.members || []).slice(0, 2).map((m) => ({ code: m.ma_the, label: `Thẻ Gym: ${m.ho_ten}` })),
  ];

  openModal({
    title: 'Quét mã QR Check-in (Camera / Quét nhanh)',
    bodyHtml: `
      <div style="background:#0f261b;border-radius:10px;overflow:hidden;min-height:190px;display:flex;align-items:center;justify-content:center;color:#cfe2d8;margin-bottom:14px">
        <video id="qr-video" autoplay playsinline style="width:100%;max-height:230px;object-fit:cover;display:none"></video>
        <div id="cam-status" style="padding:20px;text-align:center;font-size:0.86rem">${icon('camera', 26)}<div style="margin-top:8px">Đang khởi tạo máy ảnh quét mã QR...</div></div>
      </div>
      ${quickCodes.length > 0 ? `<div class="demo-box" style="margin-top:0"><div style="font-size:0.8rem;font-weight:700;color:var(--text-secondary)">Quét nhanh mã hợp lệ hôm nay:</div><div class="demo-pills">${quickCodes.map((q) => `<button type="button" class="btn btn-sm" data-sim-scan="${escapeHtml(q.code)}"><span class="font-mono font-bold">${escapeHtml(q.code)}</span> · ${escapeHtml(q.label)}</button>`).join('')}</div></div>` : ''}
    `,
    footerHtml: `<button type="button" class="btn" data-modal-close>Đóng</button>`,
    onMount: async (root) => {
      root.querySelectorAll('[data-sim-scan]').forEach((b) => b.addEventListener('click', () => {
        stopCam(); closeModal(); onScanned(b.dataset.simScan);
      }));
      const video = root.querySelector('#qr-video');
      const status = root.querySelector('#cam-status');
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('no cam');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        video.srcObject = stream; video.style.display = 'block'; status.style.display = 'none';
        if ('BarcodeDetector' in window) {
          const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
          timer = setInterval(async () => {
            if (!document.body.contains(video)) { stopCam(); return; }
            try {
              const codes = await detector.detect(video);
              if (codes.length > 0 && codes[0].rawValue) { stopCam(); closeModal(); onScanned(codes[0].rawValue); }
            } catch { /* ignore */ }
          }, 400);
        }
      } catch {
        status.innerHTML = `${icon('camera', 26)}<div style="margin-top:8px">Không tìm thấy camera hoặc chưa cấp quyền. Hãy chọn <strong>Quét nhanh</strong> bên dưới hoặc nhập mã QR.</div>`;
      }
    },
  });
}
