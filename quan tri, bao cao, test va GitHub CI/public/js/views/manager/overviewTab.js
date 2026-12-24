import { escapeHtml, formatMoney, todayYMD, offsetYMD, formatDateVN, showToast } from '../../utils.js';
import { icon } from '../../icons.js';
import { t } from '../../i18n.js';
import { openInvoiceModal } from '../../components.js';
import { renderRadialGauge, renderDonutChart, renderStackedDailyChart, render2DHeatmap, exportPrintablePdf } from './charts.js';

export function renderOverviewTab(state) {
  const r = state.report;
  if (!r) return '<div class="empty-state">Đang tổng hợp dữ liệu báo cáo & dự báo...</div>';
  const maxCourtRev = Math.max(...r.court_stats.map((c) => c.revenue), 1);
  const forecastTotal = (r.forecast_7d || []).reduce((s, f) => s + Number(f.predicted || 0), 0);

  return `
    <div class="card section-block">
      <div class="card-body">
        <form id="report-filter-form" class="filter-bar" style="margin-bottom:10px;padding:0;border:none;box-shadow:none">
          <div class="field" style="width:155px"><label for="rp-from">${t('mgr.filter.from')}</label><input id="rp-from" type="date" class="input" value="${state.from}" required /></div>
          <div class="field" style="width:155px"><label for="rp-to">${t('mgr.filter.to')}</label><input id="rp-to" type="date" class="input" value="${state.to}" required /></div>
          <div class="field" style="width:155px">
            <label for="rp-source">${t('mgr.filter.source')}</label>
            <select id="rp-source" class="select">
              ${['Tất cả', 'Thuê sân', 'Gói Gym', 'Dịch vụ'].map((s) => `<option value="${s}" ${state.source === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
          <div class="field" style="width:165px">
            <label for="rp-sport">${t('mgr.filter.sport')}</label>
            <select id="rp-sport" class="select">
              <option value="">Tất cả loại sân</option>
              ${state.sportTypes.map((st) => `<option value="${st.id_loai_san}" ${String(st.id_loai_san) === state.sportType ? 'selected' : ''}>${escapeHtml(st.ten_loai_san)}</option>`).join('')}
            </select>
          </div>
          <button type="submit" class="btn btn-primary">${icon('trending', 15)} ${t('mgr.filter.view')}</button>
        </form>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
          <div class="chip-group">
            <button type="button" class="chip" data-preset-days="0">Hôm nay</button>
            <button type="button" class="chip" data-preset-days="6">7 ngày</button>
            <button type="button" class="chip" data-preset-days="13">14 ngày</button>
            <button type="button" class="chip" data-preset-days="29">30 ngày</button>
            <button type="button" class="chip" data-preset-days="364">Năm nay</button>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-sm" id="btn-exp-excel">${icon('download', 14)} Excel (.xls)</button>
            <button type="button" class="btn btn-sm" id="btn-exp-csv">${icon('download', 14)} CSV</button>
            <button type="button" class="btn btn-sm" id="btn-exp-sql" title="Xuất bản sao lưu chuẩn MySQL DDL + INSERT">${icon('database', 14)} MySQL (.sql)</button>
            <button type="button" class="btn btn-gold btn-sm" id="btn-exp-pdf">${icon('printer', 14)} Xuất PDF</button>
          </div>
        </div>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div>
          <div class="kpi-value" style="color:var(--brand-emerald)">${formatMoney(r.kpi.total_revenue)}</div>
          <div class="kpi-label">${t('mgr.kpi.rev')}</div>
          <div class="kpi-sub">${t('mgr.kpi.forecast7d')}: <strong style="color:var(--brand-emerald)">~${formatMoney(forecastTotal)}</strong></div>
        </div>
        <span class="kpi-icon-badge emerald">${icon('wallet', 22)}</span>
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-value">${r.kpi.total_bookings}</div>
          <div class="kpi-label">${t('mgr.kpi.bookings')} (${r.kpi.total_transactions})</div>
          <div class="kpi-sub">TB/đơn: <strong>${formatMoney(r.kpi.avg_order_value)}</strong> · Hủy: <strong>${r.kpi.cancel_rate_pct}%</strong></div>
        </div>
        <span class="kpi-icon-badge info">${icon('ticket', 22)}</span>
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-value">${r.kpi.today_occupancy_pct}%</div>
          <div class="kpi-label">${t('mgr.kpi.occToday')}</div>
          <div class="kpi-sub">Trung bình kỳ lọc: <strong>${r.kpi.occupancy_pct}%</strong></div>
        </div>
        ${renderRadialGauge(r.kpi.today_occupancy_pct)}
      </div>
      <div class="kpi-card">
        <div>
          <div class="kpi-value">${r.kpi.active_members}</div>
          <div class="kpi-label">${t('mgr.kpi.members')}</div>
          <div class="kpi-sub">${r.kpi.low_stock_services > 0 ? `<span style="color:var(--status-warn-text)">${r.kpi.low_stock_services} mặt hàng sắp hết kho</span>` : 'Kho hàng ổn định'}</div>
        </div>
        <span class="kpi-icon-badge gold">${icon('dumbbell', 22)}</span>
      </div>
    </div>

    <div class="charts-grid">
      <section class="card">
        <div class="card-header">
          <div>
            <h2>${t('mgr.chart.daily')}</h2>
            <span class="text-muted" style="font-size:0.78rem">${formatDateVN(r.range.from)} — ${formatDateVN(r.range.to)} · Mô hình xu hướng + mùa vụ</span>
          </div>
          <span class="badge badge-success num">+${formatMoney(forecastTotal)}</span>
        </div>
        <div class="card-body">${renderStackedDailyChart(r.daily_series, r.forecast_7d)}</div>
      </section>

      <section class="card">
        <div class="card-header"><h2>${t('mgr.chart.donut')}</h2></div>
        <div class="card-body">${renderDonutChart(r.by_source, r.kpi.total_revenue)}</div>
      </section>
    </div>

    <section class="card section-block">
      <div class="card-header">
        <div>
          <h2>${t('mgr.chart.hm2d')}</h2>
          <p class="text-secondary" style="font-size:0.82rem">Ma trận 7×16 nhận diện rõ giờ vàng theo từng ngày trong tuần để điều chỉnh hệ số giá và tăng cường ca trực.</p>
        </div>
      </div>
      <div class="card-body">${render2DHeatmap(r.day_hour_heatmap)}</div>
    </section>

    <section class="card section-block">
      <div class="card-header"><h2>Doanh thu & Tỷ lệ lấp đầy theo sân</h2></div>
      <div class="card-body">
        ${r.court_stats.map((cs) => {
          const pctWidth = cs.revenue > 0 ? Math.max(4, Math.round((cs.revenue / maxCourtRev) * 100)) : 2;
          return `
            <div class="bar-row">
              <div><strong>${escapeHtml(cs.ten_san)}</strong><div class="text-muted" style="font-size:0.74rem">${escapeHtml(cs.mon_the_thao)} · Lấp đầy ${cs.occupancy_pct}%</div></div>
              <div class="bar-track"><div class="bar-fill" style="width:${pctWidth}%"></div></div>
              <div class="text-right font-bold num">${formatMoney(cs.revenue)}</div>
            </div>`;
        }).join('')}
      </div>
    </section>

    <section class="section-block">
      <h2 style="margin-bottom:12px">Lịch sử giao dịch doanh thu (${r.records.length})</h2>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Ngày</th><th>Mã HĐ</th><th>Nguồn thu</th><th>Sân</th><th>Khách hàng</th><th>Phương thức</th><th class="text-right">Số tiền</th><th class="text-right">Hóa đơn</th></tr></thead>
          <tbody>
            ${r.records.length === 0
              ? `<tr><td colspan="8" class="text-center text-muted">Không có giao dịch nào trong kỳ lọc</td></tr>`
              : r.records.map((rec) => `
                <tr>
                  <td>${formatDateVN(rec.ngay_tinh)}</td>
                  <td class="font-mono font-bold">${escapeHtml(rec.ma_hoa_don)}</td>
                  <td><span class="badge ${rec.nguon_thu === 'Thuê sân' ? 'badge-success' : rec.nguon_thu === 'Gói Gym' ? 'badge-gold' : 'badge-info'}">${escapeHtml(rec.nguon_thu)}</span></td>
                  <td>${escapeHtml(rec.ten_san || 'Tại quầy')}</td>
                  <td>${escapeHtml(rec.ten_khach || '—')}</td>
                  <td>${escapeHtml(rec.phuong_thuc_tt || '—')}</td>
                  <td class="text-right font-bold num">${formatMoney(rec.tong_tien)}</td>
                  <td class="text-right"><button type="button" class="btn btn-sm" data-view-inv="${rec.id_hoa_don}">Xem</button></td>
                </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

export function bindOverviewEvents(container, state, reload) {
  container.querySelector('#report-filter-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const from = container.querySelector('#rp-from').value;
    const to = container.querySelector('#rp-to').value;
    if (to < from) { showToast('Khoảng thời gian không hợp lệ (ngày kết thúc nhỏ hơn ngày bắt đầu)', 'error'); return; }
    state.from = from; state.to = to;
    state.source = container.querySelector('#rp-source').value;
    state.sportType = container.querySelector('#rp-sport').value;
    reload();
  });
  container.querySelectorAll('[data-preset-days]').forEach((b) => b.addEventListener('click', () => {
    state.from = offsetYMD(-Number(b.dataset.presetDays)); state.to = todayYMD(); reload();
  }));
  const expUrl = (fmt) => `/api/reports/export?${new URLSearchParams({ format: fmt, from: state.from, to: state.to, source: state.source, sport_type: state.sportType })}`;
  container.querySelector('#btn-exp-excel')?.addEventListener('click', () => { window.location.href = expUrl('excel'); showToast('Đang tải file báo cáo Excel (.xls)...', 'success'); });
  container.querySelector('#btn-exp-csv')?.addEventListener('click', () => { window.location.href = expUrl('csv'); showToast('Đang tải file báo cáo CSV...', 'success'); });
  container.querySelector('#btn-exp-sql')?.addEventListener('click', () => { window.location.href = '/api/reports/export-sql'; showToast('Đang xuất bản sao lưu MySQL (.sql)...', 'success'); });
  container.querySelector('#btn-exp-pdf')?.addEventListener('click', () => exportPrintablePdf(state.report, state.source));
  container.querySelectorAll('[data-view-inv]').forEach((b) => b.addEventListener('click', () => openInvoiceModal(Number(b.dataset.viewInv))));
}
