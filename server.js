require('dotenv').config();
const crypto = require('crypto');
const express = require('express');
const path = require('path');
const config = require('./config');
const sendMail = require('./sendMail');
const receiveMail = require('./receiveMail');

const app = express();
const PORT = process.env.PORT || 3000;
const ACCESS_PIN = process.env.ACCESS_PIN;

const SESSION_COOKIE = 'myownmail_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const PIN_RATE_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const PIN_MAX_ATTEMPTS = 5;
const ALLOWED_CATEGORIES = new Set(['primary', 'social', 'promotions', 'spam']);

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
  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE];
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

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static('public'));

// Check current session status
app.get('/api/auth-status', (req, res) => {
  res.json({ authenticated: isAuthenticated(req) });
});

// Server-enforced access gate using a 6-digit pin from environment
app.post('/api/pin-verify', (req, res) => {
  if (!ACCESS_PIN) {
    return res.status(500).json({ success: false, error: 'Server pin not configured' });
  }

  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const attemptState = pinAttempts.get(clientIp);

  if (attemptState && now < attemptState.resetAt && attemptState.count >= PIN_MAX_ATTEMPTS) {
    const retryAfterSec = Math.ceil((attemptState.resetAt - now) / 1000);
    return res.status(429).json({
      success: false,
      error: `Too many failed attempts. Try again in ${retryAfterSec}s`
    });
  }

  const pin = req.body.pin;

  if (!pin || typeof pin !== 'string' || !/^\d{6}$/.test(pin)) {
    return res.status(400).json({ success: false, error: 'Pin must be 6 digits' });
  }

  if (timingSafePinMatch(pin, ACCESS_PIN)) {
    pinAttempts.delete(clientIp);
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, now + SESSION_TTL_MS);

    const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https';
    const cookieParts = [
      `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
      'HttpOnly',
      'SameSite=Strict',
      'Path=/',
      `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`
    ];
    if (isSecure) {
      cookieParts.push('Secure');
    }
    res.setHeader('Set-Cookie', cookieParts.join('; '));

    return res.json({ success: true });
  }

  const nextCount = attemptState && now < attemptState.resetAt ? attemptState.count + 1 : 1;
  const nextResetAt = attemptState && now < attemptState.resetAt ? attemptState.resetAt : now + PIN_RATE_WINDOW_MS;
  pinAttempts.set(clientIp, { count: nextCount, resetAt: nextResetAt });

  return res.status(401).json({ success: false, error: 'Invalid pin' });
});

// Routes
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// API endpoint to get sender defaults (protected)
app.get('/api/sender-defaults', requireAuth, (req, res) => {
  const supportsCategories = /gmail\.com|googlemail\.com/i.test(config.imap.host || '');
  res.json({
    senderName: config.sender.name,
    senderEmail: config.sender.email || '',
    supportsCategories
  });
});

// API endpoint to send email (protected)
app.post('/api/send', requireAuth, async (req, res) => {
  try {
    const { fromName, fromEmail, to, subject, message, isHtml } = req.body;

    if (!to || !subject || !message) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: to, subject, message'
      });
    }

    const mailOptions = {
      from: fromName,
      fromEmail: fromEmail,
      to,
      subject,
      text: isHtml ? undefined : message,
      html: isHtml ? message : undefined
    };

    const info = await sendMail(mailOptions);

    res.json({
      success: true,
      message: 'Email sent successfully!',
      messageId: info.messageId
    });
  } catch (error) {
    console.error('Error sending email:', error);
    const status = /Invalid (recipient|sender)/i.test(error.message) ? 400 : 500;
    res.status(status).json({
      success: false,
      error: error.message
    });
  }
});

// API endpoint to receive emails (protected)
app.get('/api/receive', requireAuth, async (req, res) => {
  try {
    const rawMax = parseInt(req.query.maxEmails, 10);
    const maxEmails = Number.isNaN(rawMax) ? 10 : Math.min(Math.max(rawMax, 1), 100);
    const markAsRead = req.query.markAsRead === 'true';
    const rawPage = parseInt(req.query.page, 10);
    const page = Number.isNaN(rawPage) ? 1 : Math.max(rawPage, 1);
    const requestedCategory = String(req.query.category || 'primary').toLowerCase();
    const category = ALLOWED_CATEGORIES.has(requestedCategory) ? requestedCategory : 'primary';

    const result = await receiveMail({ maxEmails, markAsRead, page, category });

    res.json({
      success: true,
      count: result.emails.length,
      total: result.total,
      page: result.page,
      totalPages: result.totalPages,
      emails: result.emails
    });
  } catch (error) {
    console.error('Error receiving emails:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`\n📧 MyOwnMail Web Server`);
  console.log(`${'='.repeat(50)}`);
  console.log(`🚀 Server running at: http://localhost:${PORT}`);
  console.log(`📝 Open your browser and navigate to the URL above`);
  console.log(`${'='.repeat(50)}\n`);
});
