/**
 * Email Configuration
 * 
 * Loads configuration from environment variables (.env file)
 * IMPORTANT: Create a .env file based on .env.example and add your credentials
 */

require('dotenv').config();

module.exports = {
  // Sender Configuration
  sender: {
    name: process.env.SENDER_NAME || 'MyOwnMail User',
    email: process.env.SMTP_FROM || process.env.SMTP_USER
  },

  // SMTP Configuration for sending emails
  smtp: {
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.SMTP_PORT, 10) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS
  },

  // IMAP Configuration for receiving emails (falls back to SMTP credentials if not set)
  imap: {
    user: process.env.IMAP_USER || process.env.SMTP_USER,
    password: process.env.IMAP_PASS || process.env.SMTP_PASS,
    host: process.env.IMAP_HOST || 'imap.gmail.com',
    port: parseInt(process.env.IMAP_PORT, 10) || 993,
    tls: process.env.IMAP_TLS !== 'false'
  }
};

/**
 * Configuration Guide:
 * 
 * For Gmail:
 * 1. Enable 2-Step Verification in your Google Account
 * 2. Generate an App Password:
 *    - Go to: https://myaccount.google.com/apppasswords
 *    - Select "Mail" and your device
 *    - Copy the 16-character password
 * 3. Use the App Password in the config above
 * 
 * For Outlook/Hotmail:
 * - SMTP: smtp-mail.outlook.com, port 587
 * - IMAP: outlook.office365.com, port 993
 * 
 * For Yahoo:
 * - SMTP: smtp.mail.yahoo.com, port 587
 * - IMAP: imap.mail.yahoo.com, port 993
 * - Note: You need to generate an app password from Yahoo account settings
 * 
 * For Custom Email Providers:
 * - Contact your email provider for SMTP/IMAP settings
 */
