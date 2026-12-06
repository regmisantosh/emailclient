const net = require('net');
const Imap = require('imap');
const { simpleParser } = require('mailparser');
const config = require('../config/env');

const GMAIL_INBOX_CATEGORIES = new Set(['primary', 'social', 'promotions']);

function findSpamBox(boxes, prefix = '') {
  let fallback = null;
  for (const [name, box] of Object.entries(boxes || {})) {
    const delim = box.delimiter || '/';
    const fullName = prefix ? `${prefix}${delim}${name}` : name;
    const attribs = (box.attribs || []).map(a => a.toLowerCase());

    if (attribs.includes('\\junk')) {
      return fullName;
    }
    if (!fallback && (/^(\[gmail\]|\[google mail\])\/spam$/i.test(fullName) || /^(spam|junk)$/i.test(name))) {
      fallback = fullName;
    }
    if (box.children) {
      const childMatch = findSpamBox(box.children, fullName);
      if (childMatch) {
        return childMatch;
      }
    }
  }
  return fallback;
}

function extractHeaderStrings(headers, headerNames) {
  if (!headers || typeof headers.get !== 'function') return [];
  const values = [];
  for (const name of headerNames) {
    const raw = headers.get(name);
    if (!raw) continue;
    const list = Array.isArray(raw) ? raw : [raw];
    for (const item of list) {
      if (typeof item === 'string' && item.trim()) {
        values.push(item.trim());
      } else if (item && typeof item.text === 'string' && item.text.trim()) {
        values.push(item.text.trim());
      }
    }
  }
  return values;
}

function mapParsedEmail(parsed, seqno) {
  const deliveredTo = extractHeaderStrings(parsed.headers, [
    'x-original-to',
    'envelope-to',
    'delivered-to',
    'x-forwarded-to'
  ]);

  return {
    seqNo: seqno,
    from: parsed.from?.text || 'Unknown',
    to: parsed.to?.text || 'Unknown',
    cc: parsed.cc?.text || '',
    bcc: parsed.bcc?.text || '',
    replyTo: parsed.replyTo?.text || '',
    deliveredTo,
    subject: parsed.subject || '(No subject)',
    date: parsed.date || null,
    text: parsed.text || '',
    html: parsed.html || '',
    messageId: parsed.messageId || '',
    inReplyTo: parsed.inReplyTo || '',
    references: Array.isArray(parsed.references)
      ? parsed.references
      : (parsed.references ? [parsed.references] : []),
    attachments: parsed.attachments?.map(att => ({
      filename: att.filename,
      contentType: att.contentType,
      size: att.size
    })) || []
  };
}

/**
 * Fetch emails from inbox or spam using IMAP
 * @param {Object} options - { maxEmails, markAsRead, page, category }
 * @returns {Promise<Object>} - { emails, total, page, totalPages }
 */
function receiveMail(options = {}) {
  const { maxEmails = 10, markAsRead = false, page = 1, category = 'primary' } = options;
  const safeMaxEmails = Math.min(Math.max(parseInt(maxEmails, 10) || 10, 1), 100);
  const safePage = Math.max(parseInt(page, 10) || 1, 1);
  const normalizedCategory = String(category || 'primary').toLowerCase();

  return new Promise((resolve, reject) => {
    // Pass SNI servername so Gmail/modern TLS servers present their real certificate
    const tlsOptions = config.imap.host && !net.isIP(config.imap.host)
      ? { servername: config.imap.host }
      : {};

    const imap = new Imap({
      user: config.imap.user,
      password: config.imap.password,
      host: config.imap.host,
      port: config.imap.port,
      tls: config.imap.tls,
      tlsOptions
    });

    let settled = false;
    const safeResolve = (value) => {
      if (!settled) {
        settled = true;
        resolve(value);
      }
    };
    const safeReject = (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    };

    function processFetch(fetch, totalMessages) {
      const parsePromises = [];

      fetch.on('message', (msg, seqno) => {
        msg.on('body', (stream) => {
          const parsePromise = simpleParser(stream)
            .then((parsed) => mapParsedEmail(parsed, seqno))
            .catch((err) => {
              console.error('Error parsing email:', err);
              return null;
            });
          parsePromises.push(parsePromise);
        });
      });

      fetch.once('error', (err) => {
        console.error('Fetch error:', err);
        imap.end();
        safeReject(err);
      });

      fetch.once('end', async () => {
        console.log('\n✅ Done fetching all messages');
        try {
          const emails = (await Promise.all(parsePromises)).filter(Boolean);
          emails.sort((a, b) => b.seqNo - a.seqNo);
          const totalPages = totalMessages > 0 ? Math.ceil(totalMessages / safeMaxEmails) : 0;

          imap.end();
          safeResolve({ emails, total: totalMessages, page: safePage, totalPages });
        } catch (err) {
          imap.end();
          safeReject(err);
        }
      });
    }

    function fetchMailboxBySeq(box, label) {
      const totalEmails = box.messages.total;
      console.log(`📧 Total messages in ${label}: ${totalEmails}`);

      if (totalEmails === 0) {
        imap.end();
        return safeResolve({ emails: [], total: 0, page: safePage, totalPages: 0 });
      }

      const totalPagesCalc = Math.ceil(totalEmails / safeMaxEmails);
      const endSeq = totalEmails - ((safePage - 1) * safeMaxEmails);
      const startSeq = Math.max(1, endSeq - safeMaxEmails + 1);

      if (endSeq < 1) {
        imap.end();
        return safeResolve({ emails: [], total: totalEmails, page: safePage, totalPages: totalPagesCalc });
      }

      console.log(`📖 Fetching emails ${startSeq} to ${endSeq} from ${label} (Page ${safePage} of ${totalPagesCalc})`);
      const fetch = imap.seq.fetch(`${startSeq}:${endSeq}`, { bodies: '', markSeen: markAsRead });
      processFetch(fetch, totalEmails);
    }

    function fetchGmailCategory(cat) {
      const rawQuery = `in:inbox category:${cat}`;
      console.log(`🔎 Gmail category search: ${rawQuery}`);

      imap.search([['X-GM-RAW', rawQuery]], (searchErr, uids) => {
        if (searchErr) {
          console.error('IMAP search error:', searchErr);
          imap.end();
          return safeReject(searchErr);
        }

        const sortedUids = (uids || []).sort((a, b) => a - b);
        const totalEmails = sortedUids.length;
        console.log(`📧 Total messages in ${cat}: ${totalEmails}`);

        if (totalEmails === 0) {
          imap.end();
          return safeResolve({ emails: [], total: 0, page: safePage, totalPages: 0 });
        }

        const totalPagesCalc = Math.ceil(totalEmails / safeMaxEmails);
        const endIndex = totalEmails - ((safePage - 1) * safeMaxEmails);
        const startIndex = Math.max(0, endIndex - safeMaxEmails);

        if (endIndex <= 0) {
          imap.end();
          return safeResolve({ emails: [], total: totalEmails, page: safePage, totalPages: totalPagesCalc });
        }

        const pageUids = sortedUids.slice(startIndex, endIndex);
        console.log(`📖 Fetching UIDs ${pageUids[0]}..${pageUids[pageUids.length - 1]} (Page ${safePage} of ${totalPagesCalc})`);

        const fetch = imap.fetch(pageUids, { bodies: '', markSeen: markAsRead });
        processFetch(fetch, totalEmails);
      });
    }

    imap.once('ready', () => {
      console.log('📬 Connected to IMAP server...');

      if (normalizedCategory === 'spam') {
        imap.getBoxes((boxErr, boxes) => {
          const spamBoxName = (!boxErr && findSpamBox(boxes)) || (config.imap.isGmail ? '[Gmail]/Spam' : 'Spam');
          console.log(`🗑️ Opening spam folder: ${spamBoxName}`);

          imap.openBox(spamBoxName, !markAsRead, (openErr, box) => {
            if (openErr) {
              imap.end();
              return safeReject(openErr);
            }
            fetchMailboxBySeq(box, spamBoxName);
          });
        });
        return;
      }

      imap.openBox('INBOX', !markAsRead, (err, box) => {
        if (err) {
          imap.end();
          return safeReject(err);
        }

        if (config.imap.isGmail && GMAIL_INBOX_CATEGORIES.has(normalizedCategory)) {
          fetchGmailCategory(normalizedCategory);
        } else {
          fetchMailboxBySeq(box, 'INBOX');
        }
      });
    });

    imap.once('end', () => {
      console.log('📪 Connection closed');
      if (!settled) {
        safeReject(new Error('IMAP connection closed before fetching completed'));
      }
    });

    imap.once('error', (err) => {
      console.error('❌ IMAP connection error:', err.message);
      safeReject(err);
    });

    imap.connect();
  });
}

if (require.main === module) {
  console.log('🚀 Starting email retrieval...\n');

  receiveMail({ maxEmails: 5, markAsRead: false })
    .then((result) => {
      console.log(`\n📊 Retrieved ${result.emails.length} email(s):\n`);

      result.emails.forEach((email, index) => {
        console.log(`\n${'='.repeat(60)}`);
        console.log(`Email #${index + 1}`);
        console.log(`${'='.repeat(60)}`);
        console.log(`From: ${email.from}`);
        console.log(`To: ${email.to}`);
        console.log(`Subject: ${email.subject}`);
        console.log(`Date: ${email.date}`);
        console.log(`Attachments: ${email.attachments.length}`);
        console.log(`\nBody (text):\n${email.text.substring(0, 200)}${email.text.length > 200 ? '...' : ''}`);
      });
    })
    .catch((err) => {
      console.error('\n❌ Failed to retrieve emails:', err.message);
    });
}

module.exports = receiveMail;
