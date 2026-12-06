const net = require('net');
const Imap = require('imap');
const { simpleParser } = require('mailparser');
const config = require('./config');

/**
 * Fetch emails from inbox using IMAP
 * @param {Object} options - Options for fetching emails
 * @param {number} options.maxEmails - Maximum number of emails to fetch (default: 10)
 * @param {boolean} options.markAsRead - Mark emails as read after fetching (default: false)
 * @param {number} options.page - Page number to fetch (default: 1)
 * @returns {Promise<Object>} - { emails, total, page, totalPages }
 */
function receiveMail(options = {}) {
  const { maxEmails = 10, markAsRead = false, page = 1, category = 'primary' } = options;
  const safeMaxEmails = Math.min(Math.max(parseInt(maxEmails, 10) || 10, 1), 100);
  const safePage = Math.max(parseInt(page, 10) || 1, 1);

  return new Promise((resolve, reject) => {
    // Create IMAP connection (send SNI servername so modern TLS/Gmail returns the real cert)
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

    // Shared fetch handler that awaits all simpleParser promises before resolving
    function processFetch(fetch, totalMessages) {
      const parsePromises = [];

      fetch.on('message', (msg, seqno) => {
        msg.on('body', (stream) => {
          const parsePromise = simpleParser(stream)
            .then((parsed) => ({
              seqNo: seqno,
              from: parsed.from?.text || 'Unknown',
              to: parsed.to?.text || 'Unknown',
              cc: parsed.cc?.text || '',
              bcc: parsed.bcc?.text || '',
              replyTo: parsed.replyTo?.text || '',
              subject: parsed.subject || '(No subject)',
              date: parsed.date || null,
              text: parsed.text || '',
              html: parsed.html || '',
              messageId: parsed.messageId || '',
              inReplyTo: parsed.inReplyTo || '',
              references: parsed.references || [],
              attachments: parsed.attachments?.map(att => ({
                filename: att.filename,
                contentType: att.contentType,
                size: att.size
              })) || []
            }))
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
          // Sort deterministically newest-first by sequence number
          emails.sort((a, b) => b.seqNo - a.seqNo);
          const totalPages = totalMessages > 0 ? Math.ceil(totalMessages / safeMaxEmails) : 0;

          imap.end();
          safeResolve({
            emails,
            total: totalMessages,
            page: safePage,
            totalPages
          });
        } catch (err) {
          imap.end();
          safeReject(err);
        }
      });
    }

    // Helper to locate Spam/Junk folder via IMAP special-use \Junk attribute or common names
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

    // Helper to fetch a mailbox by newest-first sequence range
    function fetchMailboxBySeq(box, label) {
      const totalEmails = box.messages.total;
      console.log(`📧 Total messages in ${label}: ${totalEmails}`);

      if (totalEmails === 0) {
        console.log(`No messages found in ${label}`);
        imap.end();
        return safeResolve({ emails: [], total: 0, page: safePage, totalPages: 0 });
      }

      const totalPagesCalc = Math.ceil(totalEmails / safeMaxEmails);
      const endSeq = totalEmails - ((safePage - 1) * safeMaxEmails);
      const startSeq = Math.max(1, endSeq - safeMaxEmails + 1);

      if (endSeq < 1) {
        console.log('No more emails on this page');
        imap.end();
        return safeResolve({ emails: [], total: totalEmails, page: safePage, totalPages: totalPagesCalc });
      }

      console.log(`📖 Fetching emails ${startSeq} to ${endSeq} from ${label} (Page ${safePage} of ${totalPagesCalc})`);
      const fetch = imap.seq.fetch(`${startSeq}:${endSeq}`, { bodies: '', markSeen: markAsRead });
      processFetch(fetch, totalEmails);
    }

    // Function to open a mailbox
    function openBox(boxName, readOnly, cb) {
      imap.openBox(boxName, readOnly, cb);
    }

    // When connection is ready
    imap.once('ready', () => {
      console.log('📬 Connected to IMAP server...');

      const isGmail = /gmail\.com|googlemail\.com/i.test(config.imap.host || '');
      const normalizedCategory = String(category || 'primary').toLowerCase();

      if (normalizedCategory === 'spam') {
        imap.getBoxes((boxErr, boxes) => {
          const spamBoxName = (!boxErr && findSpamBox(boxes)) || (isGmail ? '[Gmail]/Spam' : 'Spam');
          console.log(`🗑️ Opening spam folder: ${spamBoxName}`);

          openBox(spamBoxName, !markAsRead, (openErr, box) => {
            if (openErr) {
              imap.end();
              return safeReject(openErr);
            }
            fetchMailboxBySeq(box, spamBoxName);
          });
        });
        return;
      }

      openBox('INBOX', !markAsRead, (err, box) => {
        if (err) {
          imap.end();
          return safeReject(err);
        }

        if (isGmail && ['primary', 'social', 'promotions'].includes(normalizedCategory)) {
          const rawQuery = `in:inbox category:${normalizedCategory}`;
          console.log(`🔎 Gmail category search: ${rawQuery}`);

          imap.search([['X-GM-RAW', rawQuery]], (searchErr, uids) => {
            if (searchErr) {
              console.error('IMAP search error:', searchErr);
              imap.end();
              return safeReject(searchErr);
            }

            const sortedUids = (uids || []).sort((a, b) => a - b);
            const totalEmails = sortedUids.length;
            console.log(`📧 Total messages in ${normalizedCategory}: ${totalEmails}`);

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
        } else {
          // Default behavior: fetch from INBOX by sequence range
          fetchMailboxBySeq(box, 'INBOX');
        }
      });
    });

    // When connection ends
    imap.once('end', () => {
      console.log('📪 Connection closed');
      if (!settled) {
        safeReject(new Error('IMAP connection closed before fetching completed'));
      }
    });

    // Handle errors
    imap.once('error', (err) => {
      console.error('❌ IMAP connection error:', err.message);
      safeReject(err);
    });

    // Connect to the server
    imap.connect();
  });
}

// Example usage when run directly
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
