const crypto = require('crypto');
const config = require('../config/env');

const SESSION_COOKIE = 'myownmail_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const PIN_RATE_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const PIN_MAX_ATTEMPTS = 5;

const sessions = new Map();
const pinAttempts = new Map();

function parseCookies(req) {
  const header = req.headers.cookie;
  const cookies = {};
  if (!header) return cookies;

  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    cookies[key] = decodeURIComponent(val);
  }
  return cookies;
}

function isAuthenticated(req) {
  const token = parseCookies(req)[SESSION_COOKIE];
  if (!token) return false;

  const expiresAt = sessions.get(token);
  if (!expiresAt) return false;

  if (Date.now() > expiresAt) {
    sessions.delete(token);
    return false;
  }
  return true;
}

function requireAuth(req, res, next) {
  if (!isAuthenticated(req)) {
    return res.status(401).json({ success: false, error: 'Authentication required' });
  }
  return next();
}

function timingSafePinMatch(inputPin, expectedPin) {
  const inputBuf = Buffer.from(String(inputPin));
  const expectedBuf = Buffer.from(String(expectedPin));
  if (inputBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(inputBuf, expectedBuf);
}

function getClientIp(req) {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function checkRateLimit(clientIp, now) {
  const state = pinAttempts.get(clientIp);
  if (state && now < state.resetAt && state.count >= PIN_MAX_ATTEMPTS) {
    return Math.ceil((state.resetAt - now) / 1000);
  }
  return 0;
}

function recordFailedAttempt(clientIp, now) {
  const state = pinAttempts.get(clientIp);
  const active = state && now < state.resetAt;
  pinAttempts.set(clientIp, {
    count: active ? state.count + 1 : 1,
    resetAt: active ? state.resetAt : now + PIN_RATE_WINDOW_MS
  });
}

function createSessionCookie(req, res) {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, Date.now() + SESSION_TTL_MS);

  const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`
  ];
  if (isSecure) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function verifyPinHandler(req, res) {
  const expectedPin = config.server.accessPin;
  if (!expectedPin) {
    return res.status(500).json({ success: false, error: 'Server pin not configured' });
  }

  const clientIp = getClientIp(req);
  const now = Date.now();
  const retryAfterSec = checkRateLimit(clientIp, now);
  if (retryAfterSec > 0) {
    return res.status(429).json({
      success: false,
      error: `Too many failed attempts. Try again in ${retryAfterSec}s`
    });
  }

  const pin = req.body.pin;
  if (!pin || typeof pin !== 'string' || !/^\d{6}$/.test(pin)) {
    return res.status(400).json({ success: false, error: 'Pin must be 6 digits' });
  }

  if (timingSafePinMatch(pin, expectedPin)) {
    pinAttempts.delete(clientIp);
    createSessionCookie(req, res);
    return res.json({ success: true });
  }

  recordFailedAttempt(clientIp, now);
  return res.status(401).json({ success: false, error: 'Invalid pin' });
}

module.exports = {
  isAuthenticated,
  requireAuth,
  verifyPinHandler
};
