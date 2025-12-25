require('dotenv').config();
const express = require('express');
const path = require('path');
const sendMail = require('./sendMail');
const receiveMail = require('./receiveMail');

const app = express();
const PORT = process.env.PORT || 3000;
const ACCESS_PIN = process.env.ACCESS_PIN;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static('public'));

// Simple access gate using a 6-digit pin from environment
app.post('/api/pin-verify', (req, res) => {
  if (!ACCESS_PIN) {
    return res.status(500).json({ success: false, error: 'Server pin not configured' });
  }

  const pin = req.body.pin;

  if (!pin || typeof pin !== 'string' || !/^\d{6}$/.test(pin)) {
    return res.status(400).json({ success: false, error: 'Pin must be 6 digits' });
  }

  if (pin === ACCESS_PIN) {
    return res.json({ success: true });
  }

  return res.status(401).json({ success: false, error: 'Invalid pin' });
});

// Routes
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// API endpoint to get sender defaults
app.get('/api/sender-defaults', (req, res) => {
  const config = require('./config');
  res.json({
    senderName: config.sender.name,
    senderEmail: config.sender.email
  });
});

// API endpoint to send email
app.post('/api/send', async (req, res) => {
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
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// API endpoint to receive emails
app.get('/api/receive', async (req, res) => {
  try {
    const maxEmails = parseInt(req.query.maxEmails) || 10;
    const markAsRead = req.query.markAsRead === 'true';
    const page = parseInt(req.query.page) || 1;
    const category = (req.query.category || 'primary').toLowerCase();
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
