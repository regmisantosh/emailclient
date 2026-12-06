const express = require('express');
const config = require('../config/env');
const { requireAuth } = require('../middleware/auth');
const sendMail = require('../services/smtp.service');
const receiveMail = require('../services/imap.service');

const ALLOWED_CATEGORIES = new Set(['primary', 'social', 'promotions', 'spam']);

const router = express.Router();

router.use(requireAuth);

router.get('/sender-defaults', (req, res) => {
  res.json({
    senderName: config.sender.name,
    senderEmail: config.sender.email || '',
    supportsCategories: config.imap.isGmail
  });
});

router.post('/send', async (req, res) => {
  try {
    const { fromName, fromEmail, to, subject, message, isHtml } = req.body;

    if (!to || !subject || !message) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: to, subject, message'
      });
    }

    const info = await sendMail({
      from: fromName,
      fromEmail,
      to,
      subject,
      text: isHtml ? undefined : message,
      html: isHtml ? message : undefined
    });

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

router.get('/receive', async (req, res) => {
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

module.exports = router;
