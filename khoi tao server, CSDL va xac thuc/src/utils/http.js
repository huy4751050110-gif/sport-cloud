'use strict';

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const cookies = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) cookies[k] = decodeURIComponent(v);
  }
  return cookies;
}

function readJsonBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        const text = Buffer.concat(chunks).toString('utf8').trim();
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function sendError(res, status, message, details = null) {
  const payload = { ok: false, error: message };
  if (details) payload.details = details;
  sendJson(res, status, payload);
}

function sendCookieHeader(name, value, maxAgeSeconds = 86400 * 7) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (process.env.NODE_ENV === 'production' || process.env.SC_COOKIE_SECURE === '1') parts.push('Secure');
  if (maxAgeSeconds <= 0) {
    parts.push('Max-Age=0');
  } else {
    parts.push(`Max-Age=${maxAgeSeconds}`);
  }
  return parts.join('; ');
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function isValidPhone(phone) {
  return /^(0|\+84)[0-9]{9,10}$/.test(String(phone || '').replace(/[\s.-]/g, ''));
}

function formatDateYMD(date = new Date()) {
  const d = new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDateTime(date = new Date()) {
  const d = new Date(date);
  const h = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  const s = String(d.getSeconds()).padStart(2, '0');
  return `${formatDateYMD(d)} ${h}:${mi}:${s}`;
}

function getDayType(ymd) {
  // Check Vietnamese major holidays + weekends
  const [, mm, dd] = String(ymd).split('-');
  const md = `${mm}-${dd}`;
  const holidays = new Set(['01-01', '04-30', '05-01', '09-02']);
  if (holidays.has(md)) return 'Ngày lễ';
  const d = new Date(`${ymd}T00:00:00`);
  const dow = d.getDay();
  if (dow === 0 || dow === 6) return 'Cuối tuần';
  return 'Ngày thường';
}

// Parses ?page=&limit= (1-based). Default limit 30, hard cap 100.
function parsePaging(urlObj, defLimit = 30) {
  const limit = Math.min(100, Math.max(1, Number(urlObj.searchParams.get('limit')) || defLimit));
  const page = Math.max(1, Number(urlObj.searchParams.get('page')) || 1);
  return { page, limit, offset: (page - 1) * limit };
}

function pagedMeta(page, limit, total) {
  return { page, limit, total, has_more: page * limit < total };
}

module.exports = {
  parsePaging,
  pagedMeta,
  parseCookies,
  readJsonBody,
  sendJson,
  sendError,
  sendCookieHeader,
  isValidEmail,
  isValidPhone,
  formatDateYMD,
  formatDateTime,
  getDayType,
};
