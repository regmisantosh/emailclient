# MyOwnMail

A lightweight, self-hosted Node.js email client for sending, replying, receiving, and running personalized bulk mail merges over **SMTP** and **IMAP** — with zero frontend build step.

## Screenshots

### Inbox & Alias-Aware Inline Reply (Light Mode)
![Inbox Light Mode with Alias Reply](docs/screenshots/inbox-light.png)

### Split-Pane Reading View (Dark Mode)
![Inbox Dark Mode](docs/screenshots/inbox-dark.png)

### Compose with Cc, Bcc & Visual HTML Editor
![Compose Modal with Visual HTML Preview](docs/screenshots/compose-modal.png)

### Bulk Send — CSV Import & Auto-Matched Per-Recipient Assets
![Bulk Send Recipients and Assets](docs/screenshots/bulk-recipients.png)

### Bulk Send — 50/50 Template Editor & Editable Live HTML Preview
![Bulk Send Template and Live Preview](docs/screenshots/bulk-template-preview.png)

---

## Features

* **Modern 3-Pane Desktop Interface**: Sidebar mailbox navigation, searchable/paginated message list, and a split reading pane with **Light / Dark mode** toggle (persisted in `localStorage` with OS preference sync).
* **Gmail Categories & Spam Support**: Browse **Primary**, **Social**, **Promotions**, and **Spam** (auto-detected via IMAP `\Junk` special-use attribute in read-only mode).
* **Gmail-Style Inline Reply & Reply All**: Preserves `In-Reply-To` and `References` headers for proper thread grouping, includes collapsible quoted history, and **automatically replies from the alias that received the message** (`X-Original-To`, `Delivered-To`, `To`, or `SENDER_ALIASES`).
* **Single Compose with Cc, Bcc & Visual HTML Editing**: Supports comma-separated recipients, alias autocomplete, and switching between **Code** and **Visual preview** (with formatting toolbar) when sending HTML emails.
* **Bulk Mail Merge (Bulk Send)**:
  * Import CSV files (first row must include `name` and `email`; any additional columns such as `company` or `certificate_id` are auto-detected as `{{column}}` placeholders).
  * Attach **different files per recipient** manually or via **Auto-match files** (matches filenames against recipient names/emails), plus optional shared attachments.
  * Edit HTML messages directly inside the **Live preview** while keeping `{{variable}}` pills intact.
  * Paced sequential sending with real-time per-row status, progress bar, **Stop**, and **Retry failed**.
* **Security**: Server-enforced 6-digit PIN gate with `HttpOnly; SameSite=Strict` session cookies, timing-safe PIN comparison, rate limiting, TLS certificate verification with SNI, and sandboxed HTML email rendering.
* **Keyboard Shortcuts**: `C` (Compose), `R` (Refresh), `J` / `K` (Next / Previous message), `Ctrl/Cmd + Enter` (Send reply), `Esc` (Close dialog).

---

## Project Structure

```text
emailclient/
├── .env.example
├── package.json
├── docs/
│   └── screenshots/           # Desktop UI screenshots (mock data)
├── src/
│   ├── server.js              # Express web server entrypoint
│   ├── cli.js                 # Terminal CLI entrypoint
│   ├── config/
│   │   └── env.js             # Environment loader & defaults
│   ├── middleware/
│   │   └── auth.js            # PIN verification, rate limiting & session auth
│   ├── routes/
│   │   ├── auth.routes.js     # /api/auth-status, /api/pin-verify
│   │   └── mail.routes.js     # /api/sender-defaults, /api/send, /api/receive
│   └── services/
│       ├── smtp.service.js    # SMTP sending, validation, threading & attachments
│       └── imap.service.js    # IMAP fetching, Gmail categories & Spam discovery
└── public/
    ├── index.html             # App shell & modals
    ├── css/
    │   └── styles.css         # Light & Dark design tokens & layout
    └── js/
        ├── main.js            # Bootstrap & keyboard shortcuts
        ├── theme.js           # Light / Dark mode switch & persistence
        ├── auth.js            # PIN unlock overlay
        ├── inbox.js           # Mailbox list, search & pagination
        ├── modal.js           # Reading pane & HTML sanitization
        ├── reply.js           # Inline Reply / Reply All & alias matching
        ├── compose.js         # Single Compose with Cc/Bcc & visual HTML editor
        ├── bulk.js            # Bulk Send, CSV import, auto-match & visual editor
        └── utils.js           # Formatting, escaping & toast helpers
```

---

## Prerequisites

* **Node.js** v18 or higher
* An email account with SMTP and IMAP enabled
* For **Gmail**: enable 2-Step Verification and generate an [App Password](https://myaccount.google.com/apppasswords)

## Setup & Installation

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Create `.env` from `.env.example`**
   ```bash
   # Windows (PowerShell)
   Copy-Item .env.example .env

   # macOS / Linux
   cp .env.example .env
   ```

3. **Configure `.env`**
   ```env
   SENDER_NAME=Your Name
   ACCESS_PIN=123456

   # Gmail SMTP/IMAP hosts, ports, and TLS are defaulted automatically in src/config/env.js
   SMTP_USER=your-email@gmail.com
   SMTP_PASS=your16charapppassword

   # Optional: custom "Send mail as" aliases (comma-separated)
   # SMTP_FROM=hello@yourdomain.com
   # SENDER_ALIASES=hello@yourdomain.com,support@yourdomain.com
   ```
   > For Gmail custom-domain aliases, make sure each alias is verified under **Gmail Settings → Accounts and Import → Send mail as**.

4. **Start the web client**
   ```bash
   npm start
   ```
   Open **http://localhost:3000** in your browser and unlock with your 6-digit `ACCESS_PIN`.

---

## Bulk Send CSV Format

The first row of any imported CSV **must** contain `name` and `email`. Any extra columns are scanned automatically and exposed as clickable `{{column}}` template variables:

```csv
name,email,company,certificate_id
Maya Lin,maya.lin@northstar.example,Northstar,CERT-2026-01
Daniel Park,daniel@cloudcraft.example,CloudCraft,CERT-2026-02
```

---

## Other Providers

Override the Gmail defaults in `.env` for Outlook, Yahoo, or custom SMTP/IMAP servers:

```env
# Example: Outlook / Office 365
SMTP_HOST=smtp-mail.outlook.com
SMTP_PORT=587
SMTP_SECURE=false
IMAP_HOST=outlook.office365.com
IMAP_PORT=993
IMAP_TLS=true
```

---

## CLI Scripts

```bash
# Run web server
npm start

# Interactive CLI menu
npm run cli
node src/cli.js 1    # Send test email
node src/cli.js 2    # Receive latest 5 emails
node src/cli.js 3    # Send + receive demo

# Run services directly
npm run send
npm run receive
```

---

## Dependencies

* **dotenv** — Load configuration from `.env`
* **express** — HTTP server & API routes
* **nodemailer** — SMTP email sending with threading & attachments
* **imap** — IMAP server connection & mailbox queries
* **mailparser** — MIME email & header parsing

## License

ISC
