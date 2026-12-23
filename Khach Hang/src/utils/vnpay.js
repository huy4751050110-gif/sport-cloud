'use strict';

const crypto = require('node:crypto');

const DEFAULT_SANDBOX_URL = 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';
const DEMO_TMN = 'SPORTCLD';
const DEMO_SECRET = 'SC_VNPAY_DEMO_HMAC_SHA512_SECRET_2026';

function getVnpayConfig() {
  const hasReal = Boolean(process.env.VNPAY_TMN_CODE && process.env.VNPAY_HASH_SECRET);
  return {
    isLiveSandbox: hasReal,
    tmnCode: process.env.VNPAY_TMN_CODE || DEMO_TMN,
    hashSecret: process.env.VNPAY_HASH_SECRET || DEMO_SECRET,
    vnpUrl: process.env.VNPAY_URL || DEFAULT_SANDBOX_URL,
  };
}

function vnpEncode(val) {
  return encodeURIComponent(String(val)).replace(/%20/g, '+');
}

function formatVnpDate(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return (
    d.getFullYear() +
    pad(d.getMonth() + 1) +
    pad(d.getDate()) +
    pad(d.getHours()) +
    pad(d.getMinutes()) +
    pad(d.getSeconds())
  );
}

function buildCanonicalQuery(params) {
  const keys = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '' && k !== 'vnp_SecureHash' && k !== 'vnp_SecureHashType')
    .sort();
  return keys.map((k) => `${encodeURIComponent(k)}=${vnpEncode(params[k])}`).join('&');
}

function signHmacSha512(data, secret) {
  return crypto.createHmac('sha512', secret).update(Buffer.from(data, 'utf-8')).digest('hex');
}

function buildPaymentUrl({ txnRef, amountVnd, orderInfo, ipAddr = '127.0.0.1', returnUrl, locale = 'vn' }) {
  const cfg = getVnpayConfig();
  const params = {
    vnp_Version: '2.1.0',
    vnp_Command: 'pay',
    vnp_TmnCode: cfg.tmnCode,
    vnp_Locale: locale === 'en' ? 'en' : 'vn',
    vnp_CurrCode: 'VND',
    vnp_TxnRef: txnRef,
    vnp_OrderInfo: orderInfo,
    vnp_OrderType: 'other',
    vnp_Amount: Math.round(Number(amountVnd) * 100),
    vnp_ReturnUrl: returnUrl,
    vnp_IpAddr: ipAddr,
    vnp_CreateDate: formatVnpDate(new Date()),
  };
  const signData = buildCanonicalQuery(params);
  const secureHash = signHmacSha512(signData, cfg.hashSecret);
  const fullQuery = `${signData}&vnp_SecureHash=${secureHash}`;

  return {
    mode: cfg.isLiveSandbox ? 'vnpay_sandbox' : 'local_signed_sandbox',
    payment_url: `${cfg.vnpUrl}?${fullQuery}`,
    simulated_ipn_query: `${signData}&vnp_ResponseCode=00&vnp_TransactionStatus=00`,
    params: { ...params, vnp_SecureHash: secureHash },
  };
}

function signArbitraryParams(params) {
  const cfg = getVnpayConfig();
  const signData = buildCanonicalQuery(params);
  const secureHash = signHmacSha512(signData, cfg.hashSecret);
  return `${signData}&vnp_SecureHash=${secureHash}`;
}

function verifyIpnSignature(queryObj) {
  const cfg = getVnpayConfig();
  const provided = String(queryObj.vnp_SecureHash || '').toLowerCase();
  if (!provided) return false;
  const signData = buildCanonicalQuery(queryObj);
  const expected = signHmacSha512(signData, cfg.hashSecret).toLowerCase();
  if (provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(provided, 'utf8'), Buffer.from(expected, 'utf8'));
}

module.exports = {
  getVnpayConfig,
  buildPaymentUrl,
  signArbitraryParams,
  verifyIpnSignature,
};
