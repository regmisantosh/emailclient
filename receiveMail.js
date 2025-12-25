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

  return new Promise((resolve, reject) => {
    // Create IMAP connection
    const imap = new Imap({
      user: config.imap.user,
      password: config.imap.password,
      host: config.imap.host,
      port: config.imap.port,
      tls: config.imap.tls,
      tlsOptions: { rejectUnauthorized: false }
    });

    const emails = [];
    let totalMessagesInBox = 0;
    let alreadyResolved = false;

    // Function to open inbox
    function openInbox(cb) {
      imap.openBox('INBOX', false, cb);
    }

    // When connection is ready
    imap.once('ready', () => {
      console.log('📬 Connected to IMAP server...');
      
      openInbox((err, box) => {
        if (err) {
          imap.end();
          return reject(err);
        }
        const isGmail = /gmail\.com|googlemail\.com/i.test(config.imap.host || '');

        if (isGmail && ['primary', 'social', 'promotions'].includes(String(category).toLowerCase())) {
          const cat = String(category).toLowerCase();
          const rawQuery = `in:inbox category:${cat}`;
          console.log(`🔎 Gmail category search: ${rawQuery}`);

          imap.search([["X-GM-RAW", rawQuery]], (searchErr, uids) => {
            if (searchErr) {
              console.error('IMAP search error:', searchErr);
              imap.end();
              return reject(searchErr);
            }

            const sortedUids = (uids || []).sort((a, b) => a - b);
            totalMessagesInBox = sortedUids.length;
            console.log(`📧 Total messages in ${cat}: ${totalMessagesInBox}`);

            if (sortedUids.length === 0) {
              imap.end();
              alreadyResolved = true;
              return resolve({ emails: [], total: 0, page, totalPages: 0 });
            }

            const totalEmails = sortedUids.length;
            const totalPagesCalc = Math.ceil(totalEmails / maxEmails);
            const endIndex = totalEmails - ((page - 1) * maxEmails);
            const startIndex = Math.max(0, endIndex - maxEmails);

            if (endIndex <= 0) {
              imap.end();
              alreadyResolved = true;
              return resolve({ emails: [], total: totalEmails, page, totalPages: totalPagesCalc });
            }

            const pageUids = sortedUids.slice(startIndex, endIndex);
            console.log(`📖 Fetching UIDs ${pageUids[0]}..${pageUids[pageUids.length - 1]} (Page ${page} of ${totalPagesCalc})`);

            const fetch = imap.fetch(pageUids, { bodies: '', markSeen: markAsRead });

            fetch.on('message', (msg, seqno) => {
              msg.on('body', (stream, info) => {
                simpleParser(stream, (err, parsed) => {
                  if (err) {
                    console.error('Error parsing email:', err);
                    return;
                  }
                  const email = {
                    seqNo: seqno,
                    from: parsed.from?.text || 'Unknown',
                    to: parsed.to?.text || 'Unknown',
                    cc: parsed.cc?.text || '',
                    bcc: parsed.bcc?.text || '',
                    replyTo: parsed.replyTo?.text || '',
                    subject: parsed.subject || '(No subject)',
                    date: parsed.date,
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
                  };
                  emails.push(email);
                });
              });
            });

            fetch.once('error', (err) => {
              console.error('Fetch error:', err);
              imap.end();
              reject(err);
            });

            fetch.once('end', () => {
              console.log('\n✅ Done fetching all messages');
              imap.end();
            });
          });
        } else {
          // Default behavior: fetch from INBOX by sequence range
          totalMessagesInBox = box.messages.total;
          console.log(`📧 Total messages in inbox: ${box.messages.total}`);

          if (box.messages.total === 0) {
            console.log('No messages found in inbox');
            imap.end();
            alreadyResolved = true;
            return resolve({ emails: [], total: 0, page, totalPages: 0 });
          }

          const totalEmails = box.messages.total;
          const totalPagesCalc = Math.ceil(totalEmails / maxEmails);
          const endSeq = totalEmails - ((page - 1) * maxEmails);
          const startSeq = Math.max(1, endSeq - maxEmails + 1);

          if (endSeq < 1) {
            console.log('No more emails on this page');
            imap.end();
            alreadyResolved = true;
            return resolve({ emails: [], total: totalEmails, page, totalPages: totalPagesCalc });
          }

          console.log(`📖 Fetching emails ${startSeq} to ${endSeq} (Page ${page} of ${totalPagesCalc})`);
          const fetch = imap.seq.fetch(`${startSeq}:${endSeq}`, { bodies: '', markSeen: markAsRead });

          fetch.on('message', (msg, seqno) => {
            msg.on('body', (stream, info) => {
              simpleParser(stream, (err, parsed) => {
                if (err) {
                  console.error('Error parsing email:', err);
                  return;
                }
                const email = {
                  seqNo: seqno,
                  from: parsed.from?.text || 'Unknown',
                  to: parsed.to?.text || 'Unknown',
                  cc: parsed.cc?.text || '',
                  bcc: parsed.bcc?.text || '',
                  replyTo: parsed.replyTo?.text || '',
                  subject: parsed.subject || '(No subject)',
                  date: parsed.date,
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
                };
                emails.push(email);
              });
            });
          });

          fetch.once('error', (err) => {
            console.error('Fetch error:', err);
            imap.end();
            reject(err);
          });

          fetch.once('end', () => {
            console.log('\n✅ Done fetching all messages');
            imap.end();
          });
        }
      });
    });

    // When connection ends
    imap.once('end', () => {
      console.log('📪 Connection closed');
      if (alreadyResolved) return;

      const totalPages = Math.ceil(totalMessagesInBox / maxEmails);

      resolve({
        emails: emails.reverse(),
        total: totalMessagesInBox,
        page,
        totalPages
      });
    });

    // Handle errors
    imap.once('error', (err) => {
      console.error('❌ IMAP connection error:', err.message);
      reject(err);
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
