'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const { getDb, purgeExpiredHolds } = require('./database/db');
const { sendError } = require('./src/utils/http');
const bus = require('./src/utils/bus');
const rate = require('./src/utils/ratelimit');

const authCtrl = require('./src/controllers/authController');
const courtCtrl = require('./src/controllers/courtController');
const bookingCtrl = require('./src/controllers/bookingController');
const checkinCtrl = require('./src/controllers/checkinController');
const invoiceCtrl = require('./src/controllers/invoiceController');
const serviceCtrl = require('./src/controllers/serviceController');
const memberCtrl = require('./src/controllers/memberController');
const staffCtrl = require('./src/controllers/staffController');
const reportCtrl = require('./src/controllers/reportController');
const extraCtrl = require('./src/controllers/extraController');
const smartCtrl = require('./src/controllers/smartBookingController');
const shiftCtrl = require('./src/controllers/shiftController');

const PUBLIC_DIR = path.join(__dirname, 'public');
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

function serveStatic(req, res, pathname) {
  let relPath = pathname === '/' ? '/index.html' : pathname;
  relPath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
  const fullPath = path.join(PUBLIC_DIR, relPath);

  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  fs.stat(fullPath, (err, stats) => {
    if (err || !stats.isFile()) {
      // SPA fallback to index.html for non-API routes
      const fallback = path.join(PUBLIC_DIR, 'index.html');
      fs.readFile(fallback, (e2, content) => {
        if (e2) {
          res.writeHead(404);
          return res.end('Not found');
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(content);
      });
      return;
    }

    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(fullPath).pipe(res);
  });
}

function applySecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob:",
      "media-src 'self' blob:",
      "connect-src 'self'",
      "worker-src 'self'",
      "manifest-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; ')
  );
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  }
}

// Mutating calls on these areas change availability => notify all realtime subscribers.
const REALTIME_AREAS = /^\/api\/(bookings|staff\/bookings|checkin|payments|courts|invoices|services|members|favorites|recurring|shifts|split)/;

async function handleApi(req, res, urlObj) {
  const { pathname } = urlObj;
  const method = req.method.toUpperCase();

  if (method !== 'GET' && method !== 'HEAD' && REALTIME_AREAS.test(pathname)) {
    res.on('finish', () => {
      if (res.statusCode < 400) bus.publish('bookings.changed', { reason: pathname.split('/')[2] });
    });
  }

  try {
    if (method === 'GET' && pathname === '/api/stream') return bus.handleStream(req, res);

    // Auth & Account
    if (method === 'POST' && pathname === '/api/auth/register') return await authCtrl.register(req, res);
    if (method === 'POST' && pathname === '/api/auth/login') return await authCtrl.login(req, res);
    if (method === 'POST' && pathname === '/api/auth/logout') return await authCtrl.logout(req, res);
    if (method === 'GET' && pathname === '/api/auth/me') return await authCtrl.me(req, res);
    if (method === 'PUT' && pathname === '/api/auth/profile') return await authCtrl.updateProfile(req, res);
    if (method === 'POST' && pathname === '/api/auth/change-password') return await authCtrl.changePassword(req, res);
    if (method === 'POST' && pathname === '/api/auth/forgot-password') return await authCtrl.forgotPassword(req, res);
    if (method === 'POST' && pathname === '/api/auth/reset-password') return await authCtrl.resetPassword(req, res);
    if (method === 'GET' && pathname === '/api/notifications') return await authCtrl.listNotifications(req, res);
    if (method === 'POST' && pathname === '/api/notifications/read-all') return await authCtrl.markAllNotificationsRead(req, res);

    // Sport types & Courts
    if (method === 'GET' && pathname === '/api/sport-types') return await courtCtrl.listSportTypes(req, res);
    if (method === 'GET' && pathname === '/api/courts') return await courtCtrl.listCourts(req, res, urlObj);
    if (method === 'POST' && pathname === '/api/courts') return await courtCtrl.createCourt(req, res);

    let m;
    if ((m = pathname.match(/^\/api\/courts\/(\d+)\/slots$/))) {
      if (method === 'GET') return await courtCtrl.getCourtSlots(req, res, m[1], urlObj);
      if (method === 'PUT') return await courtCtrl.updateCourtSlotPricing(req, res, m[1]);
    }
    if ((m = pathname.match(/^\/api\/courts\/(\d+)$/))) {
      if (method === 'GET') return await courtCtrl.getCourtDetail(req, res, m[1]);
      if (method === 'PUT') return await courtCtrl.updateCourt(req, res, m[1]);
      if (method === 'DELETE') return await courtCtrl.deleteCourt(req, res, m[1]);
    }

    // Bookings + Smart Recurring + Favorites + Group Bill Split
    if (method === 'POST' && pathname === '/api/bookings/hold') return await bookingCtrl.holdSlots(req, res);
    if (method === 'POST' && pathname === '/api/bookings/recurring') return await smartCtrl.createRecurringHold(req, res);
    if (method === 'POST' && pathname === '/api/bookings/confirm') return await bookingCtrl.confirmHold(req, res);
    if (method === 'POST' && pathname === '/api/bookings/release') return await bookingCtrl.releaseHold(req, res);
    if (method === 'GET' && pathname === '/api/bookings/my') return await bookingCtrl.myBookings(req, res, urlObj);
    if ((m = pathname.match(/^\/api\/bookings\/(\d+)\/cancel$/)) && method === 'POST') {
      return await bookingCtrl.cancelBooking(req, res, m[1]);
    }
    if ((m = pathname.match(/^\/api\/bookings\/(\d+)\/split$/)) && method === 'POST') {
      return await smartCtrl.createOrUpdateSplit(req, res, m[1]);
    }
    if ((m = pathname.match(/^\/api\/split\/([A-Za-z0-9_-]+)$/)) && method === 'GET') {
      return await smartCtrl.getSplitByCode(req, res, m[1]);
    }
    if ((m = pathname.match(/^\/api\/split\/([A-Za-z0-9_-]+)\/contribute$/)) && method === 'POST') {
      return await smartCtrl.contributeSplit(req, res, m[1]);
    }
    if (method === 'GET' && pathname === '/api/favorites') return await smartCtrl.listFavorites(req, res);
    if ((m = pathname.match(/^\/api\/favorites\/(\d+)\/toggle$/)) && method === 'POST') {
      return await smartCtrl.toggleFavorite(req, res, m[1]);
    }

    // Staff matrix & bookings
    if (method === 'GET' && pathname === '/api/staff/matrix') return await bookingCtrl.staffMatrix(req, res, urlObj);
    if (method === 'GET' && pathname === '/api/staff/bookings') return await bookingCtrl.staffListBookings(req, res, urlObj);
    if (method === 'POST' && pathname === '/api/staff/bookings/walkin') return await bookingCtrl.staffCreateBooking(req, res);
    if ((m = pathname.match(/^\/api\/staff\/bookings\/(\d+)\/approve$/)) && method === 'POST') {
      return await bookingCtrl.approveBooking(req, res, m[1]);
    }
    if ((m = pathname.match(/^\/api\/staff\/bookings\/(\d+)\/reschedule$/)) && method === 'PUT') {
      return await bookingCtrl.rescheduleBooking(req, res, m[1]);
    }

    // Check-in & Checkout
    if (method === 'GET' && pathname === '/api/checkin/search') return await checkinCtrl.searchCheckin(req, res, urlObj);
    if ((m = pathname.match(/^\/api\/checkin\/booking\/(\d+)$/)) && method === 'POST') {
      return await checkinCtrl.checkinBooking(req, res, m[1]);
    }
    if ((m = pathname.match(/^\/api\/checkin\/checkout\/(\d+)$/)) && method === 'POST') {
      return await checkinCtrl.checkoutBooking(req, res, m[1]);
    }
    if ((m = pathname.match(/^\/api\/checkin\/gym\/(\d+)$/)) && method === 'POST') {
      return await checkinCtrl.checkinGymMember(req, res, m[1]);
    }

    // Payments & Invoices (including VNPAY HMAC-SHA512 signed checkout & IPN)
    if (method === 'POST' && pathname === '/api/payments/bookings') return await invoiceCtrl.payBookings(req, res);
    if (method === 'POST' && pathname === '/api/payments/vnpay/create-url') return await invoiceCtrl.createVnpayUrl(req, res);
    if (method === 'GET' && pathname === '/api/payments/vnpay/ipn') return await invoiceCtrl.vnpayIpn(req, res, urlObj);
    if (method === 'POST' && pathname === '/api/invoices/service') return await invoiceCtrl.createServiceInvoice(req, res);
    if (method === 'GET' && pathname === '/api/invoices') return await invoiceCtrl.listInvoices(req, res, urlObj);
    if ((m = pathname.match(/^\/api\/invoices\/(\d+)$/)) && method === 'GET') {
      return await invoiceCtrl.getInvoiceDetail(req, res, m[1]);
    }

    // Services & Inventory
    if (method === 'GET' && pathname === '/api/services') return await serviceCtrl.listServices(req, res, urlObj);
    if (method === 'POST' && pathname === '/api/services') return await serviceCtrl.createService(req, res);
    if ((m = pathname.match(/^\/api\/services\/(\d+)$/))) {
      if (method === 'PUT') return await serviceCtrl.updateService(req, res, m[1]);
      if (method === 'DELETE') return await serviceCtrl.deleteService(req, res, m[1]);
    }

    // Gym Packages & Members
    if (method === 'GET' && pathname === '/api/packages') return await memberCtrl.listPackages(req, res);
    if (method === 'POST' && pathname === '/api/packages') return await memberCtrl.createPackage(req, res);
    if ((m = pathname.match(/^\/api\/packages\/(\d+)$/)) && method === 'PUT') {
      return await memberCtrl.updatePackage(req, res, m[1]);
    }
    if (method === 'POST' && pathname === '/api/members/subscribe') return await memberCtrl.subscribePackage(req, res);
    if (method === 'GET' && pathname === '/api/members') return await memberCtrl.listMembers(req, res, urlObj);
    if ((m = pathname.match(/^\/api\/members\/(\d+)$/)) && method === 'GET') {
      return await memberCtrl.getMemberDetail(req, res, m[1]);
    }
    if ((m = pathname.match(/^\/api\/members\/(\d+)\/renew$/)) && method === 'POST') {
      return await memberCtrl.renewMember(req, res, m[1]);
    }
    if ((m = pathname.match(/^\/api\/members\/(\d+)\/suspend$/)) && method === 'POST') {
      return await memberCtrl.suspendMember(req, res, m[1]);
    }
    if ((m = pathname.match(/^\/api\/members\/(\d+)\/reactivate$/)) && method === 'POST') {
      return await memberCtrl.reactivateMember(req, res, m[1]);
    }

    // Staff Management & Weekly Shift Scheduler (Manager)
    if (method === 'GET' && pathname === '/api/staff') return await staffCtrl.listStaff(req, res);
    if (method === 'POST' && pathname === '/api/staff') return await staffCtrl.createStaff(req, res);
    if ((m = pathname.match(/^\/api\/staff\/(\d+)$/))) {
      if (method === 'PUT') return await staffCtrl.updateStaff(req, res, m[1]);
      if (method === 'DELETE') return await staffCtrl.deleteStaff(req, res, m[1]);
    }
    if (method === 'GET' && pathname === '/api/shifts/week') return await shiftCtrl.getWeekSchedule(req, res, urlObj);
    if (method === 'PUT' && pathname === '/api/shifts/assign') return await shiftCtrl.updateShiftAssignment(req, res);

    // Revenue Reports, MySQL Dump & Export
    if (method === 'GET' && pathname === '/api/reports/revenue') return await reportCtrl.getRevenueReport(req, res, urlObj);
    if (method === 'GET' && pathname === '/api/reports/export') return await reportCtrl.exportRevenueReport(req, res, urlObj);
    if (method === 'GET' && pathname === '/api/reports/export-sql') return await reportCtrl.exportMysqlSql(req, res);
    if (method === 'GET' && pathname === '/api/reports/audit') return await extraCtrl.listAuditLog(req, res, urlObj);

    // Live Summary, Reviews, Vouchers & Global Command Search
    if (method === 'GET' && pathname === '/api/summary/live') return await extraCtrl.liveSummary(req, res);
    if (method === 'GET' && pathname === '/api/search/global') return await extraCtrl.globalSearch(req, res, urlObj);
    if ((m = pathname.match(/^\/api\/courts\/(\d+)\/reviews$/))) {
      if (method === 'GET') return await extraCtrl.listCourtReviews(req, res, m[1]);
      if (method === 'POST') return await extraCtrl.createCourtReview(req, res, m[1]);
    }
    if (method === 'GET' && pathname === '/api/vouchers') return await extraCtrl.listVouchers(req, res);
    if (method === 'POST' && pathname === '/api/vouchers/validate') return await extraCtrl.validateVoucher(req, res);
    if (method === 'POST' && pathname === '/api/vouchers') return await extraCtrl.createVoucher(req, res);
    if ((m = pathname.match(/^\/api\/vouchers\/(\d+)$/))) {
      if (method === 'PUT') return await extraCtrl.updateVoucher(req, res, m[1]);
      if (method === 'DELETE') return await extraCtrl.deleteVoucher(req, res, m[1]);
    }

    return sendError(res, 404, 'API endpoint không tồn tại');
  } catch (err) {
    if (err.message === 'INVALID_JSON') return sendError(res, 400, 'Dữ liệu JSON không hợp lệ');
    if (err.message === 'PAYLOAD_TOO_LARGE') return sendError(res, 413, 'Dữ liệu gửi lên quá lớn');
    console.error('[API ERROR]', method, pathname, err);
    return sendError(res, 500, 'Lỗi máy chủ nội bộ: ' + err.message);
  }
}

function createServer() {
  // Initialize DB & seed on startup
  const db = getDb();

  // Periodic sweep every 30s to release expired 5-minute holds
  const sweepTimer = setInterval(() => {
    try {
      if (purgeExpiredHolds(db) > 0) bus.publish('bookings.changed', { reason: 'expired' });
    } catch (e) {
      console.error('[HOLD SWEEP ERROR]', e.message);
    }
  }, 30000);
  sweepTimer.unref();

  const server = http.createServer((req, res) => {
    applySecurityHeaders(res);
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (urlObj.pathname.startsWith('/api/')) {
      const lim = rate.hit(`api:${rate.clientIp(req)}`, rate.LIMITS.apiMax, rate.LIMITS.apiWindowMs);
      if (!lim.allowed) {
        res.setHeader('Retry-After', String(lim.retryAfterSec));
        return sendError(res, 429, 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít giây');
      }
      handleApi(req, res, urlObj);
    } else {
      serveStatic(req, res, urlObj.pathname);
    }
  });
  server.on('close', () => bus.closeAll());

  return server;
}

if (require.main === module) {
  const PORT = Number(process.env.PORT || 3000);
  const server = createServer();
  server.listen(PORT, () => {
    console.log(`Sport Cloud server running at http://localhost:${PORT}`);
  });
}

module.exports = { createServer };
