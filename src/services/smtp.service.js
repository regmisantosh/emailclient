const path = require('path');
const nodemailer = require('nodemailer');
const config = require('../config/env');

const EMAIL_REGEX = /^[^\s@<>,"'\\]+@[^\s@<>,"'\\]+\.[^\s@<>,"'\\]+$/;
const MAX_TOTAL_ATTACHMENT_BYTES = 20 * 1024 * 1024; // 20 MB

function sanitizeHeaderValue(value) {
  return String(value || '').replace(/[\r\n]+/g, ' ').trim();
}

function isValidEmailList(value) {
  const addresses = String(value || '')
    .split(',')
    .map(addr => addr.trim())
    .filter(Boolean);
  return addresses.length > 0 && addresses.every(addr => EMAIL_REGEX.test(addr));
}

function sanitizeMessageIds(refs) {
  const list = Array.isArray(refs) ? refs : String(refs || '').split(/\s+/);
  const cleaned = list
    .map(id => sanitizeHeaderValue(id))
    .filter(Boolean);
  return Array.from(new Set(cleaned));
}

function sanitizeAttachments(rawAttachments) {
  if (!rawAttachments) return [];
  if (!Array.isArray(rawAttachments)) {
    throw new Error('Invalid attachments format');
  }

  let totalBytes = 0;
  const prepared = [];

  for (const att of rawAttachments) {
    if (!att || typeof att !== 'object') continue;
    const rawName = sanitizeHeaderValue(att.filename);
    const filename = path.basename(rawName);
    if (!filename) {
      throw new Error('Attachment is missing a valid filename');
    }

    let contentBuffer;
    if (Buffer.isBuffer(att.content)) {
      contentBuffer = att.content;
    } else if (typeof att.contentBase64 === 'string' && att.contentBase64.length > 0) {
      contentBuffer = Buffer.from(att.contentBase64, 'base64');
    } else {
      throw new Error(`Attachment "${filename}" is missing content`);
    }

    totalBytes += contentBuffer.length;
    if (totalBytes > MAX_TOTAL_ATTACHMENT_BYTES) {
      throw new Error('Total attachment size exceeds the 20 MB limit');
    }

    prepared.push({
      filename,
      content: contentBuffer,
      contentType: att.contentType ? sanitizeHeaderValue(att.contentType) : undefined
    });
  }

  return prepared;
}

/**
 * Send an email using nodemailer
 * @param {Object} mailOptions - Email options (to, cc, subject, text, html, from, fromEmail, inReplyTo, references, attachments)
 * @returns {Promise<Object>} - Nodemailer send info
 */
async function sendMail(mailOptions) {
  try {
    const options = { ...mailOptions };

    const to = sanitizeHeaderValue(options.to);
    if (!isValidEmailList(to)) {
      throw new Error('Invalid recipient email address');
    }
    options.to = to;

    if (options.cc !== undefined && String(options.cc).trim() !== '') {
      const cc = sanitizeHeaderValue(options.cc);
      if (!isValidEmailList(cc)) {
        throw new Error('Invalid CC email address');
      }
      options.cc = cc;
    } else {
      delete options.cc;
    }

    if (options.bcc !== undefined && String(options.bcc).trim() !== '') {
      const bcc = sanitizeHeaderValue(options.bcc);
      if (!isValidEmailList(bcc)) {
        throw new Error('Invalid BCC email address');
      }
      options.bcc = bcc;
    } else {
      delete options.bcc;
    }

    if (options.subject !== undefined) {
      options.subject = sanitizeHeaderValue(options.subject);
    }

    if (options.inReplyTo) {
      options.inReplyTo = sanitizeHeaderValue(options.inReplyTo);
    } else {
      delete options.inReplyTo;
    }

    if (options.references) {
      const refs = sanitizeMessageIds(options.references);
      if (refs.length > 0) {
        options.references = refs;
      } else {
        delete options.references;
      }
    } else {
      delete options.references;
    }

    const fromEmail = sanitizeHeaderValue(options.fromEmail || config.sender.email);
    if (!EMAIL_REGEX.test(fromEmail)) {
      throw new Error('Invalid sender email address');
    }

    const fromName = sanitizeHeaderValue(options.from || config.sender.name);
    if (!fromName || fromName === fromEmail) {
      options.from = fromEmail;
    } else {
      const escapedName = fromName.replace(/["\\]/g, '\\$&');
      options.from = `"${escapedName}" <${fromEmail}>`;
    }

    if (options.attachments !== undefined) {
      const preparedAttachments = sanitizeAttachments(options.attachments);
      if (preparedAttachments.length > 0) {
        options.attachments = preparedAttachments;
      } else {
        delete options.attachments;
      }
    }

    delete options.fromEmail;

    const transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth: {
        user: config.smtp.user,
        pass: config.smtp.pass
      }
    });

    const info = await transporter.sendMail(options);

    console.log('✅ Email sent successfully!');
    console.log('Message ID:', info.messageId);
    console.log('Preview URL:', nodemailer.getTestMessageUrl(info));

    return info;
  } catch (error) {
    console.error('❌ Error sending email:', error.message);
    throw error;
  }
}

if (require.main === module) {
  const mailOptions = {
    to: 'recipient@example.com',
    subject: 'Test Email from MyOwnMail',
    text: 'Hello! This is a test email sent using nodemailer.',
    html: '<h1>Hello!</h1><p>This is a <strong>test email</strong> sent using nodemailer.</p>'
  };

  sendMail(mailOptions)
    .then(() => console.log('Email process completed'))
    .catch((err) => console.error('Email process failed:', err));
}

module.exports = sendMail;
