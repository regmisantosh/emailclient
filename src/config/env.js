/**
 * Application & Email Configuration
 *
 * Loads settings from .env with Gmail defaults and shared SMTP/IMAP fallback.
 */

require('dotenv').config();

const imapHost = process.env.IMAP_HOST || 'imap.gmail.com';

module.exports = {
  server: {
    port: parseInt(process.env.PORT, 10) || 3000,
    accessPin: process.env.ACCESS_PIN
  },

  sender: {
    name: process.env.SENDER_NAME || 'MyOwnMail User',
    email: process.env.SMTP_FROM || process.env.SMTP_USER,
    aliases: String(process.env.SENDER_ALIASES || '')
      .split(',')
      .map(a => a.trim())
      .filter(Boolean)
  },

  smtp: {
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.SMTP_PORT, 10) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS
  },

  imap: {
    user: process.env.IMAP_USER || process.env.SMTP_USER,
    password: process.env.IMAP_PASS || process.env.SMTP_PASS,
    host: imapHost,
    port: parseInt(process.env.IMAP_PORT, 10) || 993,
    tls: process.env.IMAP_TLS !== 'false',
    isGmail: /gmail\.com|googlemail\.com/i.test(imapHost)
  }
};
