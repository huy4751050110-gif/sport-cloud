'use strict';

const { getDb, purgeExpiredHolds } = require('../../database/db');
const { exportMysqlDump } = require('../../database/mysqlAdapter');
const { sendJson, sendError, formatDateYMD } = require('../utils/http');
const { requireAuth } = require('../utils/auth');

function queryRevenueData(db, fromDate, toDate, source, sportTypeId) {
  let sql = `
    SELECT dt.*, hd.ma_hoa_don, hd.ten_khach, hd.phuong_thuc_tt, hd.thoi_gian_tao,
           s.ten_san, ls.id_loai_san, ls.ten_loai_san, ls.mon_the_thao
    FROM DoanhThu dt
    JOIN HoaDon hd ON hd.id_hoa_don = dt.id_hoa_don
    LEFT JOIN SanBai s ON s.id_san = dt.id_san
    LEFT JOIN LoaiSan ls ON ls.id_loai_san = s.id_loai_san
    WHERE dt.ngay_tinh >= ? AND dt.ngay_tinh <= ?
  `;
  const params = [fromDate, toDate];

  if (source && source !== 'Tất cả') {
    sql += ' AND dt.nguon_thu = ?';
    params.push(source);
  }
  if (sportTypeId && Number(sportTypeId) > 0) {
    sql += ' AND ls.id_loai_san = ?';
    params.push(Number(sportTypeId));
  }
  sql += ' ORDER BY dt.ngay_tinh DESC, dt.id_doanh_thu DESC';
  return db.prepare(sql).all(...params);
}

function buildReport(db, fromDate, toDate, source, sportTypeId) {
  purgeExpiredHolds(db);

  const records = queryRevenueData(db, fromDate, toDate, source, sportTypeId);
  const totalRevenue = records.reduce((s, r) => s + Number(r.tong_tien), 0);

  // Source breakdown
  const bySource = { 'Thuê sân': 0, 'Gói Gym': 0, 'Dịch vụ': 0 };
  for (const r of records) {
    bySource[r.nguon_thu] = (bySource[r.nguon_thu] || 0) + Number(r.tong_tien);
  }

  // Daily series
  const dailyMap = new Map();
  for (const r of records) {
    const prev = dailyMap.get(r.ngay_tinh) || { date: r.ngay_tinh, total: 0, court: 0, gym: 0, service: 0 };
    const amt = Number(r.tong_tien);
    prev.total += amt;
    if (r.nguon_thu === 'Thuê sân') prev.court += amt;
    else if (r.nguon_thu === 'Gói Gym') prev.gym += amt;
    else prev.service += amt;
    dailyMap.set(r.ngay_tinh, prev);
  }
  const dailySeries = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));

  // Courts + occupancy calculation over selected date range
  const courts = db.prepare(`
    SELECT s.*, ls.ten_loai_san, ls.mon_the_thao
    FROM SanBai s JOIN LoaiSan ls ON ls.id_loai_san = s.id_loai_san
    ORDER BY s.id_san ASC
  `).all();

  const d1 = new Date(`${fromDate}T00:00:00`);
  const d2 = new Date(`${toDate}T00:00:00`);
  const numDays = Math.max(1, Math.round((d2 - d1) / 86400000) + 1);
  const slotsPerCourtPerDay = 16; // 06:00 -> 22:00

  const bookingsInRange = db.prepare(`
    SELECT id_san, trang_thai FROM LichDat
    WHERE ngay_dat >= ? AND ngay_dat <= ? AND trang_thai NOT IN ('Đã hủy', 'Tạm khóa')
  `).all(fromDate, toDate);

  const bookingsByCourt = new Map();
  for (const b of bookingsInRange) {
    bookingsByCourt.set(b.id_san, (bookingsByCourt.get(b.id_san) || 0) + 1);
  }

  const revByCourtMap = new Map();
  for (const r of records) {
    if (!r.id_san) continue;
    revByCourtMap.set(r.id_san, (revByCourtMap.get(r.id_san) || 0) + Number(r.tong_tien));
  }

  const courtStats = courts.map((c) => {
    const bookedSlots = bookingsByCourt.get(c.id_san) || 0;
    const capacitySlots = numDays * slotsPerCourtPerDay;
    const occupancy = Math.min(100, Math.round((bookedSlots / capacitySlots) * 1000) / 10);
    return {
      id_san: c.id_san,
      ten_san: c.ten_san,
      mon_the_thao: c.mon_the_thao,
      trang_thai: c.trang_thai,
      revenue: revByCourtMap.get(c.id_san) || 0,
      booked_slots: bookedSlots,
      capacity_slots: capacitySlots,
      occupancy_pct: occupancy,
    };
  });

  const activeCourts = courts.filter((c) => c.trang_thai !== 'Đang bảo trì').length;
  const totalSlotsCapacity = Math.max(1, activeCourts * numDays * slotsPerCourtPerDay);
  const overallOccupancy = Math.min(100, Math.round((bookingsInRange.length / totalSlotsCapacity) * 1000) / 10);

  // Today's quick occupancy
  const today = formatDateYMD(new Date());
  const todayBooked = db.prepare(`
    SELECT COUNT(*) AS c FROM LichDat
    WHERE ngay_dat = ? AND trang_thai NOT IN ('Đã hủy', 'Tạm khóa')
  `).get(today).c;
  const todayOccupancy = Math.min(100, Math.round((todayBooked / Math.max(1, activeCourts * slotsPerCourtPerDay)) * 1000) / 10);

  const activeMembers = db.prepare("SELECT COUNT(*) AS c FROM HoiVien WHERE trang_thai = 'Đang hoạt động'").get().c;
  const lowStockCount = db.prepare("SELECT COUNT(*) AS c FROM DichVu WHERE so_luong_ton <= 15 AND trang_thai = 'Đang bán'").get().c;

  // Peak-hour heatmap across 06:00 -> 21:00
  const hourRows = db.prepare(`
    SELECT kg.gio_bat_dau, COUNT(*) AS cnt, COALESCE(SUM(ld.tong_tien), 0) AS rev
    FROM LichDat ld
    JOIN KhungGio_Gia kg ON kg.id_khung_gio = ld.id_khung_gio
    WHERE ld.ngay_dat >= ? AND ld.ngay_dat <= ? AND ld.trang_thai NOT IN ('Đã hủy', 'Tạm khóa')
    GROUP BY kg.gio_bat_dau
  `).all(fromDate, toDate);
  const hourMap = new Map(hourRows.map((h) => [h.gio_bat_dau, h]));
  const hourlyHeatmap = [];
  for (let h = 6; h <= 21; h++) {
    const key = `${String(h).padStart(2, '0')}:00`;
    const row = hourMap.get(key);
    hourlyHeatmap.push({
      hour: key,
      label: `${h}h`,
      is_peak: h >= 17,
      bookings: row ? row.cnt : 0,
      revenue: row ? row.rev : 0,
    });
  }

  const cancelledCount = db.prepare(`
    SELECT COUNT(*) AS c FROM LichDat WHERE ngay_dat >= ? AND ngay_dat <= ? AND trang_thai = 'Đã hủy'
  `).get(fromDate, toDate).c;
  const totalAllBookings = bookingsInRange.length + cancelledCount;
  const cancelRatePct = totalAllBookings > 0 ? Math.round((cancelledCount / totalAllBookings) * 1000) / 10 : 0;
  const avgOrderValue = records.length > 0 ? Math.round(totalRevenue / records.length) : 0;

  // 2D Day-of-Week × Hour Heatmap (Mon=0 .. Sun=6 × 06:00..21:00)
  const dayHourRaw = db.prepare(`
    SELECT ld.ngay_dat, kg.gio_bat_dau, COUNT(*) AS cnt
    FROM LichDat ld
    JOIN KhungGio_Gia kg ON kg.id_khung_gio = ld.id_khung_gio
    WHERE ld.ngay_dat >= ? AND ld.ngay_dat <= ? AND ld.trang_thai NOT IN ('Đã hủy', 'Tạm khóa')
    GROUP BY ld.ngay_dat, kg.gio_bat_dau
  `).all(fromDate, toDate);
  const dayLabels = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
  const matrix7x16 = Array.from({ length: 7 }, (_, dIdx) => ({
    day_index: dIdx,
    day_label: dayLabels[dIdx],
    hours: Array.from({ length: 16 }, (__, hIdx) => ({
      hour: `${String(hIdx + 6).padStart(2, '0')}:00`,
      count: 0,
    })),
  }));
  for (const row of dayHourRaw) {
    const jsDow = new Date(`${row.ngay_dat}T00:00:00`).getDay();
    const monIdx = jsDow === 0 ? 6 : jsDow - 1;
    const hNum = Number(String(row.gio_bat_dau).slice(0, 2)) - 6;
    if (hNum >= 0 && hNum < 16) {
      matrix7x16[monIdx].hours[hNum].count += Number(row.cnt || 0);
    }
  }

  // 7-Day Revenue Forecast (Linear regression + weekday seasonality over last 21 days)
  const histStart = (() => {
    const d = new Date(`${today}T00:00:00`);
    d.setDate(d.getDate() - 20);
    return formatDateYMD(d);
  })();
  const histRows = db.prepare(`
    SELECT ngay_tinh, SUM(tong_tien) AS total
    FROM DoanhThu WHERE ngay_tinh >= ? AND ngay_tinh <= ?
    GROUP BY ngay_tinh
  `).all(histStart, today);
  const histMap = new Map(histRows.map((r) => [r.ngay_tinh, Number(r.total || 0)]));
  const xs = [];
  const ys = [];
  const dowSums = Array(7).fill(0);
  const dowCnts = Array(7).fill(0);
  for (let i = 0; i < 21; i++) {
    const d = new Date(`${histStart}T00:00:00`);
    d.setDate(d.getDate() + i);
    const ymd = formatDateYMD(d);
    const v = histMap.get(ymd) || 0;
    xs.push(i);
    ys.push(v);
    const dw = d.getDay();
    dowSums[dw] += v;
    dowCnts[dw] += 1;
  }
  const nPts = xs.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / nPts;
  const meanY = Math.max(150000, ys.reduce((a, b) => a + b, 0) / nPts);
  let num = 0;
  let den = 0;
  for (let i = 0; i < nPts; i++) {
    num += (xs[i] - meanX) * (ys[i] - meanY);
    den += (xs[i] - meanX) ** 2;
  }
  const slope = den > 0 ? num / den : 0;
  const intercept = meanY - slope * meanX;

  const forecast7d = [];
  for (let k = 1; k <= 7; k++) {
    const fd = new Date(`${today}T00:00:00`);
    fd.setDate(fd.getDate() + k);
    const ymd = formatDateYMD(fd);
    const dw = fd.getDay();
    const dowAvg = dowCnts[dw] > 0 ? dowSums[dw] / dowCnts[dw] : meanY;
    const seasonFactor = Math.min(1.6, Math.max(0.65, (dowAvg + meanY * 0.5) / (meanY * 1.5)));
    const trendVal = Math.max(120000, intercept + slope * (20 + k));
    const predicted = Math.round((trendVal * seasonFactor) / 1000) * 1000;
    forecast7d.push({
      date: ymd,
      day_label: dayLabels[dw === 0 ? 6 : dw - 1],
      predicted,
    });
  }

  return {
    range: { from: fromDate, to: toDate, days: numDays },
    kpi: {
      total_revenue: totalRevenue,
      total_transactions: records.length,
      total_bookings: bookingsInRange.length,
      occupancy_pct: overallOccupancy,
      today_occupancy_pct: todayOccupancy,
      active_members: activeMembers,
      low_stock_services: lowStockCount,
      cancel_rate_pct: cancelRatePct,
      avg_order_value: avgOrderValue,
    },
    by_source: bySource,
    daily_series: dailySeries,
    court_stats: courtStats,
    hourly_heatmap: hourlyHeatmap,
    day_hour_heatmap: matrix7x16,
    forecast_7d: forecast7d,
    records,
  };
}

// DieuKhienDoanhThu.truyXuatDoanhThu
async function getRevenueReport(req, res, urlObj) {
  const manager = requireAuth(req, res, ['Quản lý']);
  if (!manager) return;

  const today = formatDateYMD(new Date());
  const defaultFrom = (() => {
    const d = new Date();
    d.setDate(d.getDate() - 13);
    return formatDateYMD(d);
  })();

  const from = (urlObj.searchParams.get('from') || defaultFrom).trim();
  const to = (urlObj.searchParams.get('to') || today).trim();
  const source = (urlObj.searchParams.get('source') || 'Tất cả').trim();
  const sportTypeId = urlObj.searchParams.get('sport_type') || '';

  // Validation rule from report use-case (3a -> 4a)
  if (to < from) {
    return sendError(res, 400, 'Khoảng thời gian không hợp lệ (ngày kết thúc nhỏ hơn ngày bắt đầu)');
  }

  const db = getDb();
  const report = buildReport(db, from, to, source, sportTypeId);
  return sendJson(res, 200, { ok: true, report });
}

function escapeXml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// DieuKhienDoanhThu.xuatFileBaoCao (Excel .xls & CSV UTF-8 BOM)
async function exportRevenueReport(req, res, urlObj) {
  const manager = requireAuth(req, res, ['Quản lý']);
  if (!manager) return;

  const today = formatDateYMD(new Date());
  const defaultFrom = (() => {
    const d = new Date();
    d.setDate(d.getDate() - 13);
    return formatDateYMD(d);
  })();

  const from = (urlObj.searchParams.get('from') || defaultFrom).trim();
  const to = (urlObj.searchParams.get('to') || today).trim();
  const source = (urlObj.searchParams.get('source') || 'Tất cả').trim();
  const sportTypeId = urlObj.searchParams.get('sport_type') || '';
  const format = (urlObj.searchParams.get('format') || 'excel').toLowerCase();

  if (to < from) {
    return sendError(res, 400, 'Khoảng thời gian không hợp lệ');
  }

  const db = getDb();
  const report = buildReport(db, from, to, source, sportTypeId);

  if (format === 'csv') {
    const headers = ['Ngày', 'Mã hóa đơn', 'Nguồn thu', 'Sân / Phòng tập', 'Khách hàng', 'Phương thức', 'Số tiền (VNĐ)', 'Ghi chú'];
    const lines = [headers.join(',')];
    for (const r of report.records) {
      const cols = [
        r.ngay_tinh,
        r.ma_hoa_don,
        r.nguon_thu,
        r.ten_san || 'Tại quầy',
        r.ten_khach || '',
        r.phuong_thuc_tt || '',
        r.tong_tien,
        r.ghi_chu || '',
      ].map((v) => `"${String(v).replace(/"/g, '""')}"`);
      lines.push(cols.join(','));
    }
    const csv = '\uFEFF' + lines.join('\r\n');
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="BaoCaoDoanhThu_SportCloud_${from}_${to}.csv"`,
    });
    return res.end(csv);
  }

  // Excel (.xls HTML Table format — opens directly in Microsoft Excel with full Vietnamese UTF-8 formatting!)
  const rowsHtml = report.records
    .map(
      (r, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td>${escapeXml(r.ngay_tinh)}</td>
        <td>${escapeXml(r.ma_hoa_don)}</td>
        <td>${escapeXml(r.nguon_thu)}</td>
        <td>${escapeXml(r.ten_san || 'Tại quầy')}</td>
        <td>${escapeXml(r.ten_khach || '')}</td>
        <td>${escapeXml(r.phuong_thuc_tt || '')}</td>
        <td style="text-align:right;font-weight:bold;">${Number(r.tong_tien)}</td>
        <td>${escapeXml(r.ghi_chu || '')}</td>
      </tr>`
    )
    .join('');

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
<head><meta charset="UTF-8"><style>
  body { font-family: Arial, sans-serif; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 10px; font-size: 12px; }
  th { background: #153b2b; color: #ffffff; text-align: left; }
  h2 { color: #153b2b; }
</style></head>
<body>
  <h2>BÁO CÁO DOANH THU SPORT CLOUD (${escapeXml(from)} đến ${escapeXml(to)})</h2>
  <p>Tổng doanh thu: <strong>${report.kpi.total_revenue.toLocaleString('vi-VN')} VNĐ</strong> |
     Số giao dịch: <strong>${report.kpi.total_transactions}</strong> |
     Tỷ lệ lấp đầy sân: <strong>${report.kpi.occupancy_pct}%</strong></p>
  <p>Cơ cấu nguồn thu: Thuê sân ${report.by_source['Thuê sân'].toLocaleString('vi-VN')}đ |
     Gói Gym ${report.by_source['Gói Gym'].toLocaleString('vi-VN')}đ |
     Dịch vụ ${report.by_source['Dịch vụ'].toLocaleString('vi-VN')}đ</p>
  <table>
    <thead>
      <tr>
        <th>STT</th><th>Ngày</th><th>Mã hóa đơn</th><th>Nguồn thu</th><th>Sân</th><th>Khách hàng</th><th>Phương thức</th><th>Số tiền (VNĐ)</th><th>Ghi chú</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
</body></html>`;

  res.writeHead(200, {
    'Content-Type': 'application/vnd.ms-excel; charset=utf-8',
    'Content-Disposition': `attachment; filename="BaoCaoDoanhThu_SportCloud_${from}_${to}.xls"`,
  });
  return res.end('\uFEFF' + html);
}

async function exportMysqlSql(req, res) {
  const manager = requireAuth(req, res, ['Quản lý']);
  if (!manager) return;
  const db = getDb();
  const dump = exportMysqlDump(db);
  const today = formatDateYMD(new Date());
  res.writeHead(200, {
    'Content-Type': 'application/sql; charset=utf-8',
    'Content-Disposition': `attachment; filename="sport_cloud_mysql_dump_${today}.sql"`,
  });
  return res.end(dump);
}

module.exports = {
  getRevenueReport,
  exportRevenueReport,
  exportMysqlSql,
};
