'use strict';

// In-memory sliding-window rate limiter (no dependencies). Keys are opaque strings.
const buckets = new Map();

function hit(key, max, windowMs) {
  const now = Date.now();
  const arr = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  arr.push(now);
  buckets.set(key, arr);
  const allowed = arr.length <= max;
  const retryAfterSec = allowed ? 0 : Math.max(1, Math.ceil((arr[0] + windowMs - now) / 1000));
  return { allowed, remaining: Math.max(0, max - arr.length), retryAfterSec };
}

function peek(key, max, windowMs) {
  const now = Date.now();
  const arr = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  return arr.length >= max;
}

function resetAll() {
  buckets.clear();
}

// Periodic cleanup so the map cannot grow unbounded.
const sweeper = setInterval(() => {
  const now = Date.now();
  for (const [k, arr] of buckets) {
    const fresh = arr.filter((t) => now - t < 3600 * 1000);
    if (fresh.length === 0) buckets.delete(k);
    else buckets.set(k, fresh);
  }
}, 60 * 1000);
sweeper.unref();

function clientIp(req) {
  if (process.env.SC_TRUST_PROXY === '1') {
    const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (xff) return xff;
  }
  return req.socket.remoteAddress || 'unknown';
}

const LIMITS = {
  // Only FAILED logins count toward this bucket.
  loginFailMax: Number(process.env.SC_RATE_LOGIN_MAX || 20),
  loginWindowMs: 10 * 60 * 1000,
  otpMax: Number(process.env.SC_RATE_OTP_MAX || 5),
  otpWindowMs: 10 * 60 * 1000,
  apiMax: Number(process.env.SC_RATE_API_MAX || 900),
  apiWindowMs: 60 * 1000,
};

module.exports = { hit, peek, resetAll, clientIp, LIMITS };
