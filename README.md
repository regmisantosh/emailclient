# MyOwnMail 📧

A Node.js application for sending and receiving emails using **nodemailer** and **IMAP**.

## Features

- ✉️ **Send Emails**: Send emails with text and HTML content using nodemailer
- 📬 **Receive Emails**: Fetch and read emails from your inbox using IMAP
- 🔒 **Secure Credentials**: Environment variables via .env file
- 🔧 **Easy Configuration**: Simple setup with .env.example template
- 📎 **Attachment Support**: Handle email attachments
- 🎯 **Modular Design**: Separate modules for sending and receiving emails

## Project Structure

```
MyOwnMail/
├── package.json
├── .env.example
├── .env                       # Local credentials (gitignored)
├── src/
│   ├── server.js              # Express web server entrypoint
│   ├── cli.js                 # CLI entrypoint
│   ├── config/
│   │   └── env.js             # Environment loader & defaults
│   ├── middleware/
│   │   └── auth.js            # PIN verification, rate limiting & session auth
│   ├── routes/
│   │   ├── auth.routes.js     # Auth endpoints (/api/auth-status, /api/pin-verify)
│   │   └── mail.routes.js     # Mail endpoints (/api/sender-defaults, /api/send, /api/receive)
│   └── services/
│       ├── smtp.service.js    # SMTP email sending (nodemailer)
│       └── imap.service.js    # IMAP email receiving & spam lookup (imap + mailparser)
└── public/
    ├── index.html             # Web UI layout
    ├── css/
    │   └── styles.css         # Stylesheet
    └── js/
        ├── main.js            # App bootstrap, tabs & shortcuts
        ├── auth.js            # PIN gate UI & session handling
        ├── compose.js         # Send form & sender defaults
        ├── inbox.js           # Inbox/Spam listing, categories & pagination
        ├── modal.js           # Reading pane & HTML sanitization
        ├── reply.js           # Inline Reply / Reply All & alias detection
        └── utils.js           # Shared formatting, escaping & toast helpers
```

## Prerequisites

- Node.js installed (v14 or higher recommended)
- An email account with SMTP and IMAP access
- For Gmail: App Password (see setup instructions below)

## Installation

### Step 1: Install Dependencies
```bash
npm install
```

### Step 2: Configure Environment Variables

1. **Copy the example environment file:**
   ```bash
   # On Windows (PowerShell)
   Copy-Item .env.example .env
   
   # On Linux/Mac
   cp .env.example .env
   ```

2. **Edit the `.env` file with your credentials:**
   ```env
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_SECURE=false
   SMTP_USER=your-email@gmail.com
   SMTP_PASS=your-app-password
   
   IMAP_HOST=imap.gmail.com
   IMAP_PORT=993
   IMAP_TLS=true
   IMAP_USER=your-email@gmail.com
   IMAP_PASS=your-app-password
   ```

3. **Important:** Never commit your `.env` file to version control! It's already in `.gitignore`.

## Gmail Setup (Recommended)

Quick Gmail setup:

1. **Enable 2-Step Verification:**
   - Go to your Google Account → Security → 2-Step Verification

2. **Generate App Password:**
   - Visit: https://myaccount.google.com/apppasswords
   - Select "Mail" and your device
   - Click "Generate"
   - Copy the 16-character password
   - Add to your `.env` file

3. **Environment Variables:**
   ```env
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_SECURE=false
   SMTP_USER=your-email@gmail.com
   SMTP_PASS=your-16-char-app-password
   
   IMAP_HOST=imap.gmail.com
   IMAP_PORT=993
   IMAP_TLS=true
   IMAP_USER=your-email@gmail.com
   IMAP_PASS=your-16-char-app-password
   ```

## Usage

### 🌐 Web Interface (Recommended)

The easiest way to use MyOwnMail is through the web interface:

```bash
npm start
```

Then open your browser to: **http://localhost:3000**

**Features:**
- 📧 **Send Tab**: Compose and send emails with HTML support
- 📬 **Inbox Tab**: View and read received emails
- 🎨 Beautiful, responsive design
- ⌨️ Keyboard shortcuts: `C` (Compose), `R` (Refresh), `J`/`K` (Next/Previous message), `Esc` (Close)

---

### 💻 Command Line Interface

#### Option 1: Send Email Only
```bash
npm run send
# or
node src/services/smtp.service.js
```

#### Option 2: Receive Emails Only
```bash
npm run receive
# or
node src/services/imap.service.js
```

This will fetch the latest 5 emails from your inbox.

#### Option 3: Use CLI Application
```bash
# Show menu
npm run cli

# Send a test email
node src/cli.js 1

# Receive emails
node src/cli.js 2

# Demo both features
node src/cli.js 3
```

---

## Code Examples

### Sending an Email

```javascript
const sendMail = require('./src/services/smtp.service');

sendMail({
  to: 'recipient@example.com',
  subject: 'Hello from MyOwnMail',
  text: 'Plain text content',
  html: '<h1>Hello!</h1><p>This is <strong>HTML</strong> content.</p>'
})
.then(info => console.log('Email sent:', info.messageId))
.catch(err => console.error('Error:', err));
```

### Receiving Emails

```javascript
const receiveMail = require('./src/services/imap.service');

receiveMail({ 
  maxEmails: 10,      // Fetch up to 10 emails
  markAsRead: false,  // Don't mark as read
  page: 1             // Page number
})
.then(({ emails, total, page, totalPages }) => {
  console.log(`Page ${page} of ${totalPages} (${total} total)`);
  emails.forEach(email => {
    console.log('From:', email.from);
    console.log('Subject:', email.subject);
    console.log('Date:', email.date);
    console.log('Body:', email.text);
  });
})
.catch(err => console.error('Error:', err));
```

## Configuration for Other Email Providers

### Outlook/Hotmail
```env
SMTP_HOST=smtp-mail.outlook.com
SMTP_PORT=587
IMAP_HOST=outlook.office365.com
IMAP_PORT=993
```

### Yahoo Mail
```env
SMTP_HOST=smtp.mail.yahoo.com
SMTP_PORT=587
IMAP_HOST=imap.mail.yahoo.com
IMAP_PORT=993
```
*Note: Yahoo requires an app password. Generate it from Account Security settings.*

## Troubleshooting

### "Invalid login credentials"
- Verify your credentials in `.env` file
- For Gmail, ensure you're using an App Password, not your regular password
- Check if 2-Step Verification is enabled

### "Connection timeout"
- Check your internet connection
- Verify SMTP/IMAP server addresses and ports in `.env`
- Some networks block email ports; try a different network

### "Cannot find module 'dotenv'"
- Run: `npm install`

### No emails received
- Verify IMAP is enabled in your email account settings
- Check if your inbox actually has emails
- Try increasing `maxEmails` parameter

### Environment variables not loading
- Ensure `.env` file exists in project root
- Check for typos in variable names
- Verify `.env` file is not in `.gitignore` accidentally excluded

## Security Notes

⚠️ **Important Security Considerations:**

- **Never commit `.env` file to version control** - It's already in `.gitignore`
- **Never share your `.env` file** - Share `.env.example` instead
- **Always use App Passwords** instead of account passwords
- **Keep dependencies updated**: `npm update`
- The `.env` file contains sensitive credentials - treat it like a password

## Dependencies

- **dotenv** (^16.3.1): Load environment variables from .env file
- **express** (^4.18.2): Web server and API routes
- **nodemailer** (^6.9.8): Send emails via SMTP
- **imap** (^0.8.19): Connect to IMAP servers to receive emails
- **mailparser** (^3.6.5): Parse email content and attachments

## License

ISC

## Contributing

Feel free to submit issues and enhancement requests!

## Author

Created as a demonstration of email functionality using Node.js

---

**Happy Mailing! 📧✨**
