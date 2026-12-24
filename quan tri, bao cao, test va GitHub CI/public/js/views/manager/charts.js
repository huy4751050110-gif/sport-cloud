import { escapeHtml, formatMoney, formatDateVN, printHtml } from '../../utils.js';

export function renderRadialGauge(pct) {
  const val = Math.min(100, Math.max(0, Number(pct) || 0));
  const r = 22;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - val / 100);
  return `<svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true">
    <circle cx="28" cy="28" r="${r}" fill="none" stroke="var(--bg-subtle)" stroke-width="5.5"/>
    <circle cx="28" cy="28" r="${r}" fill="none" stroke="var(--brand-emerald)" stroke-width="5.5"
      stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
      stroke-linecap="round" transform="rotate(-90 28 28)"/>
    <text x="28" y="32" text-anchor="middle" font-size="11" font-weight="800" fill="currentColor">${Math.round(val)}%</text>
  </svg>`;
}

export function renderDonutChart(bySource, totalRev) {
  const total = Math.max(1, totalRev);
  const items = [
    { label: 'Thuê sân', val: bySource['Thuê sân'] || 0, color: '#1b7a4b' },
    { label: 'Gói Gym', val: bySource['Gói Gym'] || 0, color: '#e5b526' },
    { label: 'Dịch vụ', val: bySource['Dịch vụ'] || 0, color: '#2c7be5' },
  ];
  const r = 56;
  const circ = 2 * Math.PI * r;
  let acc = 0;

  const segments = items.map((it) => {
    const frac = it.val / total;
    const len = frac * circ;
    const dashOffset = circ - acc;
    acc += len;
    if (it.val <= 0) return '';
    return `<circle cx="76" cy="76" r="${r}" fill="none" stroke="${it.color}" stroke-width="20"
      stroke-dasharray="${len.toFixed(2)} ${(circ - len).toFixed(2)}"
      stroke-dashoffset="${dashOffset.toFixed(2)}" transform="rotate(-90 76 76)">
      <title>${it.label}: ${formatMoney(it.val)} (${Math.round(frac * 1000) / 10}%)</title>
    </circle>`;
  }).join('');

  const shortTotal = totalRev >= 1000000 ? `${(totalRev / 1000000).toFixed(1)}tr` : formatMoney(totalRev);
  return `
    <div class="donut-wrap">
      <svg width="152" height="152" viewBox="0 0 152 152" role="img" aria-label="Biểu đồ tròn cơ cấu doanh thu">
        <circle cx="76" cy="76" r="${r}" fill="none" stroke="var(--bg-subtle)" stroke-width="20"/>
        ${segments}
        <text x="76" y="72" text-anchor="middle" font-size="10.5" fill="var(--text-muted)" font-weight="600">TỔNG THU</text>
        <text x="76" y="90" text-anchor="middle" font-size="16" fill="currentColor" font-weight="800">${shortTotal}</text>
      </svg>
      <div style="flex:1;min-width:170px;display:flex;flex-direction:column;gap:10px">
        ${items.map((it) => {
          const pct = totalRev > 0 ? Math.round((it.val / total) * 1000) / 10 : 0;
          return `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:0.86rem">
              <span style="display:inline-flex;align-items:center;gap:7px">
                <span style="width:11px;height:11px;border-radius:3px;background:${it.color};display:inline-block"></span>
                <strong>${it.label}</strong>
              </span>
              <span class="num"><strong>${formatMoney(it.val)}</strong> <span class="text-muted">(${pct}%)</span></span>
            </div>`;
        }).join('')}
      </div>
    </div>
  `;
}

export function renderStackedDailyChart(series = [], forecast7d = []) {
  const actual = series.slice(-10);
  const fcast = forecast7d || [];
  if (actual.length === 0 && fcast.length === 0) {
    return `<div class="empty-state" style="padding:28px 10px"><p>Chưa có dữ liệu doanh thu trong khoảng thời gian đã chọn.</p></div>`;
  }
  const allTotals = [...actual.map((d) => d.total), ...fcast.map((f) => f.predicted)];
  const maxVal = Math.max(...allTotals, 100000);
  const totalCols = actual.length + fcast.length;
  const w = 640;
  const h = 225;
  const padL = 14;
  const padR = 14;
  const padT = 30;
  const padB = 38;
  const chartW = w - padL - padR;
  const chartH = h - padT - padB;
  const step = chartW / Math.max(1, totalCols);
  const barW = Math.min(30, Math.max(10, step * 0.6));

  const actualBars = actual.map((pt, idx) => {
    const totalH = Math.max(4, (pt.total / maxVal) * chartH);
    const x = padL + idx * step + (step - barW) / 2;
    const yTop = padT + (chartH - totalH);
    const hCourt = (pt.court / Math.max(1, pt.total)) * totalH;
    const hGym = (pt.gym / Math.max(1, pt.total)) * totalH;
    const hSvc = Math.max(0, totalH - hCourt - hGym);
    const yCourt = padT + chartH - hCourt;
    const yGym = yCourt - hGym;
    const ySvc = yGym - hSvc;
    const label = pt.date.slice(5).split('-').reverse().join('/');
    const shortVal = pt.total >= 1000000 ? `${(pt.total / 1000000).toFixed(1)}tr` : `${Math.round(pt.total / 1000)}k`;
    return `
      <g>
        <title>${escapeHtml(pt.date)} — Thực thu: ${formatMoney(pt.total)} (Sân: ${formatMoney(pt.court)}, Gym: ${formatMoney(pt.gym)}, DV: ${formatMoney(pt.service)})</title>
        ${hCourt > 0 ? `<rect x="${x.toFixed(1)}" y="${yCourt.toFixed(1)}" width="${barW.toFixed(1)}" height="${hCourt.toFixed(1)}" rx="2" fill="#1b7a4b" />` : ''}
        ${hGym > 0 ? `<rect x="${x.toFixed(1)}" y="${yGym.toFixed(1)}" width="${barW.toFixed(1)}" height="${hGym.toFixed(1)}" rx="2" fill="#e5b526" />` : ''}
        ${hSvc > 0 ? `<rect x="${x.toFixed(1)}" y="${ySvc.toFixed(1)}" width="${barW.toFixed(1)}" height="${hSvc.toFixed(1)}" rx="2" fill="#2c7be5" />` : ''}
        <text x="${(x + barW / 2).toFixed(1)}" y="${(yTop - 5).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="currentColor">${shortVal}</text>
        <text x="${(x + barW / 2).toFixed(1)}" y="${h - 12}" text-anchor="middle" font-size="9.5" fill="var(--text-muted)">${label}</text>
      </g>`;
  }).join('');

  const dividerX = padL + actual.length * step;
  const forecastBars = fcast.map((fp, idx) => {
    const colIdx = actual.length + idx;
    const totalH = Math.max(6, (fp.predicted / maxVal) * chartH);
    const x = padL + colIdx * step + (step - barW) / 2;
    const yTop = padT + (chartH - totalH);
    const label = fp.date.slice(5).split('-').reverse().join('/');
    const shortVal = fp.predicted >= 1000000 ? `${(fp.predicted / 1000000).toFixed(1)}tr` : `${Math.round(fp.predicted / 1000)}k`;
    return `
      <g class="forecast-bar">
        <title>Dự báo ${escapeHtml(fp.day_label)} (${escapeHtml(fp.date)}): ~${formatMoney(fp.predicted)}</title>
        <rect x="${x.toFixed(1)}" y="${yTop.toFixed(1)}" width="${barW.toFixed(1)}" height="${totalH.toFixed(1)}" rx="3"
          fill="rgba(16, 185, 129, 0.18)" stroke="#059669" stroke-width="1.5" stroke-dasharray="4 2" />
        <text x="${(x + barW / 2).toFixed(1)}" y="${(yTop - 5).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="700" fill="#059669">~${shortVal}</text>
        <text x="${(x + barW / 2).toFixed(1)}" y="${h - 12}" text-anchor="middle" font-size="9" fill="#059669">${fp.day_label} ${label}</text>
      </g>`;
  }).join('');

  return `
    <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block" role="img" aria-label="Biểu đồ doanh thu thực tế và dự báo 7 ngày tới">
      <line x1="${padL}" y1="${padT + chartH}" x2="${w - padR}" y2="${padT + chartH}" stroke="var(--border-default)" stroke-width="1" />
      ${actual.length > 0 && fcast.length > 0 ? `
        <line x1="${dividerX.toFixed(1)}" y1="${padT - 12}" x2="${dividerX.toFixed(1)}" y2="${padT + chartH + 4}" stroke="#059669" stroke-width="1.2" stroke-dasharray="3 3" />
        <text x="${(dividerX + 6).toFixed(1)}" y="${padT - 4}" font-size="9.5" font-weight="800" fill="#059669">DỰ BÁO 7 NGÀY →</text>
      ` : ''}
      ${actualBars}
      ${forecastBars}
    </svg>
    <div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:8px;font-size:0.76rem;color:var(--text-secondary)">
      <span style="display:inline-flex;align-items:center;gap:5px"><span style="width:10px;height:10px;border-radius:2px;background:#1b7a4b"></span>Thuê sân</span>
      <span style="display:inline-flex;align-items:center;gap:5px"><span style="width:10px;height:10px;border-radius:2px;background:#e5b526"></span>Gói Gym</span>
      <span style="display:inline-flex;align-items:center;gap:5px"><span style="width:10px;height:10px;border-radius:2px;background:#2c7be5"></span>Dịch vụ POS</span>
      <span style="display:inline-flex;align-items:center;gap:5px"><span style="width:10px;height:10px;border-radius:2px;border:1.5px dashed #059669;background:rgba(16,185,129,0.18)"></span>Dự báo hồi quy + mùa vụ 7 ngày</span>
    </div>
  `;
}

export function render2DHeatmap(matrix = []) {
  if (!matrix || matrix.length === 0) return '';
  let maxCount = 1;
  for (const row of matrix) {
    for (const cell of row.hours) if (cell.count > maxCount) maxCount = cell.count;
  }
  const hours = Array.from({ length: 16 }, (_, i) => `${i + 6}h`);
  return `
    <div class="heatmap-2d-wrap">
      <table class="heatmap-2d" aria-label="Bản đồ nhiệt đặt sân 2 chiều theo Thứ và Khung giờ">
        <thead>
          <tr><th>Thứ \\ Giờ</th>${hours.map((h) => `<th>${h}</th>`).join('')}</tr>
        </thead>
        <tbody>
          ${matrix.map((row) => `
            <tr>
              <td class="day-lbl">${escapeHtml(row.day_label)}</td>
              ${row.hours.map((c) => {
                const ratio = c.count / maxCount;
                let bg = 'var(--bg-subtle)';
                let fg = 'var(--text-muted)';
                if (c.count > 0) {
                  if (ratio >= 0.75) { bg = '#047857'; fg = '#ffffff'; }
                  else if (ratio >= 0.45) { bg = '#10b981'; fg = '#ffffff'; }
                  else { bg = 'var(--brand-emerald-soft)'; fg = 'var(--brand-emerald)'; }
                }
                return `<td class="hm2d-cell num" style="background:${bg};color:${fg}" title="${escapeHtml(row.day_label)} · ${c.hour}: ${c.count} lượt đặt">${c.count || '·'}</td>`;
              }).join('')}
            </tr>`).join('')}
        </tbody>
      </table>
    </div>
  `;
}

export function exportPrintablePdf(r, source) {
  if (!r) return;
  const sumForecast = (r.forecast_7d || []).reduce((s, x) => s + Number(x.predicted || 0), 0);
  printHtml(`
    <div class="receipt-doc" style="max-width:900px">
      <div class="receipt-head">
        <h1 style="font-size:1.4rem;color:#153b2b">BÁO CÁO DOANH THU & DỰ BÁO — SPORT CLOUD</h1>
        <p>Kỳ báo cáo: <strong>${formatDateVN(r.range.from)}</strong> đến <strong>${formatDateVN(r.range.to)}</strong> · Nguồn thu: <strong>${escapeHtml(source)}</strong> · Dự báo 7 ngày tới: <strong>${formatMoney(sumForecast)}</strong></p>
      </div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:16px">
        <div style="border:1px solid #ccc;padding:10px;border-radius:6px"><div style="font-size:12px;color:#555">Tổng doanh thu</div><div style="font-size:18px;font-weight:700">${formatMoney(r.kpi.total_revenue)}</div></div>
        <div style="border:1px solid #ccc;padding:10px;border-radius:6px"><div style="font-size:12px;color:#555">Lượt đặt sân</div><div style="font-size:18px;font-weight:700">${r.kpi.total_bookings}</div></div>
        <div style="border:1px solid #ccc;padding:10px;border-radius:6px"><div style="font-size:12px;color:#555">Tỷ lệ lấp đầy</div><div style="font-size:18px;font-weight:700">${r.kpi.occupancy_pct}%</div></div>
        <div style="border:1px solid #ccc;padding:10px;border-radius:6px"><div style="font-size:12px;color:#555">Giá trị TB/HĐ</div><div style="font-size:18px;font-weight:700">${formatMoney(r.kpi.avg_order_value)}</div></div>
      </div>
      <h3>Chi tiết giao dịch (${r.records.length})</h3>
      <table class="data-table" style="margin-top:8px">
        <thead><tr><th>Ngày</th><th>Mã HĐ</th><th>Nguồn</th><th>Sân</th><th>Khách hàng</th><th class="text-right">Số tiền</th></tr></thead>
        <tbody>${r.records.map((rec) => `<tr><td>${formatDateVN(rec.ngay_tinh)}</td><td>${escapeHtml(rec.ma_hoa_don)}</td><td>${escapeHtml(rec.nguon_thu)}</td><td>${escapeHtml(rec.ten_san || 'Tại quầy')}</td><td>${escapeHtml(rec.ten_khach || '')}</td><td class="text-right font-bold">${formatMoney(rec.tong_tien)}</td></tr>`).join('')}</tbody>
      </table>
    </div>
  `);
}
