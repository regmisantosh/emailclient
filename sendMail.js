const nodemailer = require('nodemailer');
const config = require('./config');

const EMAIL_REGEX = /^[^\s@<>,"'\\]+@[^\s@<>,"'\\]+\.[^\s@<>,"'\\]+$/;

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

/**
 * Send an email using nodemailer
 * @param {Object} mailOptions - Email options (to, subject, text, html)
 * @returns {Promise} - Promise that resolves with email info
 */
async function sendMail(mailOptions) {
  try {
    const options = { ...mailOptions };

    // Validate recipient(s)
    const to = sanitizeHeaderValue(options.to);
    if (!isValidEmailList(to)) {
      throw new Error('Invalid recipient email address');
    }
    options.to = to;

    // Sanitize subject against header injection
    if (options.subject !== undefined) {
      options.subject = sanitizeHeaderValue(options.subject);
    }

    // Set from address with name and email
    // Priority: custom fromEmail/fromName > config.sender > config.smtp.user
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

    // Remove the fromEmail property as it's not a valid nodemailer option
    delete options.fromEmail;

    // Create a transporter using SMTP
    const transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure, // true for 465, false for other ports
      auth: {
        user: config.smtp.user,
        pass: config.smtp.pass
      }
    });

    // Send the email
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

// Example usage when run directly
if (require.main === module) {
  const mailOptions = {
    to: 'recipient@example.com', // Change this to recipient's email
    subject: 'Test Email from MyOwnMail',
    text: 'Hello! This is a test email sent using nodemailer.',
    html: '<h1>Hello!</h1><p>This is a <strong>test email</strong> sent using nodemailer.</p>'
  };

  sendMail(mailOptions)
    .then(() => console.log('Email process completed'))
    .catch((err) => console.error('Email process failed:', err));
}

module.exports = sendMail;
