const nodemailer = require('nodemailer');
const config = require('./config');

/**
 * Send an email using nodemailer
 * @param {Object} mailOptions - Email options (to, subject, text, html)
 * @returns {Promise} - Promise that resolves with email info
 */
async function sendMail(mailOptions) {
  try {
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

    // Set from address with name and email
    // Priority: custom fromEmail/fromName > config.sender > config.smtp.user
    const fromEmail = mailOptions.fromEmail || config.sender.email;
    const fromName = mailOptions.from || config.sender.name;
    
    if (!fromName || fromName === fromEmail) {
      // No name provided, use email only
      mailOptions.from = fromEmail;
    } else {
      // Format: "Name" <email@example.com>
      mailOptions.from = `"${fromName}" <${fromEmail}>`;
    }
    
    // Remove the fromEmail property as it's not a valid nodemailer option
    delete mailOptions.fromEmail;

    // Send the email
    const info = await transporter.sendMail(mailOptions);
    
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
