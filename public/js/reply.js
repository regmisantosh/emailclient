import { lockPinGate } from './auth.js';
import { getSenderDefaults } from './compose.js';
import { escapeHtml, extractEmailAddresses } from './utils.js';

let activeEmail = null;
let currentQuote = { header: '', plainBody: '', fullPlain: '' };

function extractPlainTextFromEmail(email) {
    if (email.text && email.text.trim()) {
        return email.text.trim();
    }
    if (email.html) {
        const doc = new DOMParser().parseFromString(email.html, 'text/html');
        return (doc.body?.textContent || '').trim();
    }
    return '';
}

function buildReplySubject(subject) {
    const clean = String(subject || '').trim();
    if (!clean) return 'Re: (No subject)';
    return /^re:\s*/i.test(clean) ? clean : `Re: ${clean}`;
}

function buildQuoteData(email) {
    const parsedDate = email.date ? new Date(email.date) : null;
    const dateStr = parsedDate && !Number.isNaN(parsedDate.getTime())
        ? parsedDate.toLocaleString('en-US', {
            weekday: 'short',
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        })
        : 'an earlier date';

    const header = `On ${dateStr}, ${email.from || 'Unknown'} wrote:`;
    const plainBody = extractPlainTextFromEmail(email);
    const quotedLines = plainBody
        .split(/\r?\n/)
        .map(line => `> ${line}`)
        .join('\n');

    return {
        header,
        plainBody,
        fullPlain: `${header}\n${quotedLines}`
    };
}

function computeReplyRecipients(email) {
    const replyToList = extractEmailAddresses(email.replyTo);
    const toAddresses = replyToList.length > 0
        ? replyToList
        : extractEmailAddresses(email.from);

    const selfEmail = (getSenderDefaults().senderEmail || '').toLowerCase();
    const toSet = new Set(toAddresses.map(a => a.toLowerCase()));

    const allOtherCandidates = [
        ...extractEmailAddresses(email.to),
        ...extractEmailAddresses(email.cc)
    ];

    const ccAddresses = [];
    const ccSeen = new Set();
    for (const addr of allOtherCandidates) {
        const lower = addr.toLowerCase();
        if (lower !== selfEmail && !toSet.has(lower) && !ccSeen.has(lower)) {
            ccSeen.add(lower);
            ccAddresses.push(addr);
        }
    }

    return { toAddresses, ccAddresses };
}

function buildThreadingHeaders(email) {
    const existingRefs = Array.isArray(email.references)
        ? email.references
        : (email.references ? [email.references] : []);
    const refs = [...existingRefs];
    if (email.messageId && !refs.includes(email.messageId)) {
        refs.push(email.messageId);
    }
    return {
        inReplyTo: email.messageId || undefined,
        references: refs.length > 0 ? refs : undefined
    };
}

function buildReplyBodies(replyText, includeQuote) {
    const cleanReply = replyText.trim();
    const replyHtml = `<div dir="ltr">${escapeHtml(cleanReply).replace(/\r?\n/g, '<br>')}</div>`;

    if (!includeQuote || !currentQuote.plainBody) {
        return {
            text: cleanReply,
            html: replyHtml
        };
    }

    const quotedHtmlBody = escapeHtml(currentQuote.plainBody).replace(/\r?\n/g, '<br>');
    const text = `${cleanReply}\n\n${currentQuote.fullPlain}`;
    const html = [
        replyHtml,
        '<br>',
        '<div class="gmail_quote">',
        `<div dir="ltr" class="gmail_attr">${escapeHtml(currentQuote.header)}<br></div>`,
        '<blockquote class="gmail_quote" style="margin:0px 0px 0px 0.8ex;border-left:1px solid rgb(204,204,204);padding-left:1ex">',
        quotedHtmlBody,
        '</blockquote>',
        '</div>'
    ].join('');

    return { text, html };
}

export function resetReplyBox() {
    const replyBox = document.getElementById('reply-box');
    const modalActions = document.getElementById('modal-actions');
    const replyResult = document.getElementById('reply-result');
    const quotePreview = document.getElementById('reply-quote-preview');
    const ccRow = document.getElementById('reply-cc-row');
    const ccToggle = document.getElementById('reply-cc-toggle');

    if (replyBox) {
        replyBox.reset();
        replyBox.style.display = 'none';
    }
    if (modalActions) {
        modalActions.style.display = 'flex';
    }
    if (replyResult) {
        replyResult.style.display = 'none';
        replyResult.textContent = '';
    }
    if (quotePreview) {
        quotePreview.style.display = 'none';
    }
    if (ccRow) {
        ccRow.style.display = 'none';
    }
    if (ccToggle) {
        ccToggle.style.display = 'inline-block';
    }
}

export function prepareReplyForEmail(email) {
    activeEmail = email;
    currentQuote = buildQuoteData(email);
    resetReplyBox();

    const replyAllBtn = document.getElementById('reply-all-btn');
    if (replyAllBtn) {
        const { ccAddresses } = computeReplyRecipients(email);
        replyAllBtn.style.display = ccAddresses.length > 0 ? 'inline-block' : 'none';
    }
}

function openReplyComposer(replyAll = false) {
    if (!activeEmail) return;

    const replyBox = document.getElementById('reply-box');
    const modalActions = document.getElementById('modal-actions');
    const titleEl = document.getElementById('reply-box-title');
    const toInput = document.getElementById('reply-to');
    const ccRow = document.getElementById('reply-cc-row');
    const ccInput = document.getElementById('reply-cc');
    const ccToggle = document.getElementById('reply-cc-toggle');
    const subjectInput = document.getElementById('reply-subject');
    const messageInput = document.getElementById('reply-message');
    const quotePreview = document.getElementById('reply-quote-preview');
    const includeQuoteCheckbox = document.getElementById('reply-include-quote');
    const resultDiv = document.getElementById('reply-result');

    const { toAddresses, ccAddresses } = computeReplyRecipients(activeEmail);

    titleEl.textContent = replyAll ? '↩️ Reply All' : '↩️ Reply';
    toInput.value = toAddresses.join(', ');
    subjectInput.value = buildReplySubject(activeEmail.subject);
    messageInput.value = '';
    includeQuoteCheckbox.checked = true;
    quotePreview.textContent = currentQuote.fullPlain;
    quotePreview.style.display = 'none';
    resultDiv.style.display = 'none';

    if (replyAll && ccAddresses.length > 0) {
        ccInput.value = ccAddresses.join(', ');
        ccRow.style.display = 'flex';
        ccToggle.style.display = 'none';
    } else {
        ccInput.value = '';
        ccRow.style.display = 'none';
        ccToggle.style.display = 'inline-block';
    }

    modalActions.style.display = 'none';
    replyBox.style.display = 'block';
    replyBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    messageInput.focus();
}

export function initReplyFeature() {
    const replyBtn = document.getElementById('reply-btn');
    const replyAllBtn = document.getElementById('reply-all-btn');
    const replyBox = document.getElementById('reply-box');
    const cancelBtn = document.getElementById('reply-cancel-btn');
    const ccToggle = document.getElementById('reply-cc-toggle');
    const ccRow = document.getElementById('reply-cc-row');
    const ccInput = document.getElementById('reply-cc');
    const quoteToggle = document.getElementById('reply-quote-toggle');
    const quotePreview = document.getElementById('reply-quote-preview');
    const messageInput = document.getElementById('reply-message');

    replyBtn?.addEventListener('click', () => openReplyComposer(false));
    replyAllBtn?.addEventListener('click', () => openReplyComposer(true));
    cancelBtn?.addEventListener('click', resetReplyBox);

    ccToggle?.addEventListener('click', () => {
        ccRow.style.display = 'flex';
        ccToggle.style.display = 'none';
        ccInput.focus();
    });

    quoteToggle?.addEventListener('click', () => {
        const isHidden = quotePreview.style.display === 'none';
        quotePreview.style.display = isHidden ? 'block' : 'none';
    });

    // Gmail-style Ctrl+Enter / Cmd+Enter to send reply
    messageInput?.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            replyBox?.requestSubmit();
        }
    });

    replyBox?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!activeEmail) return;

        const sendBtn = document.getElementById('reply-send-btn');
        const btnText = sendBtn.querySelector('.btn-text');
        const btnLoader = sendBtn.querySelector('.btn-loader');
        const resultDiv = document.getElementById('reply-result');

        const to = document.getElementById('reply-to').value.trim();
        const cc = document.getElementById('reply-cc').value.trim();
        const subject = document.getElementById('reply-subject').value.trim();
        const replyText = messageInput.value;
        const includeQuote = document.getElementById('reply-include-quote').checked;

        if (!replyText.trim()) {
            resultDiv.className = 'result error';
            resultDiv.textContent = '❌ Please write a reply message.';
            resultDiv.style.display = 'block';
            return;
        }

        const { senderName, senderEmail } = getSenderDefaults();
        const { inReplyTo, references } = buildThreadingHeaders(activeEmail);
        const { text, html } = buildReplyBodies(replyText, includeQuote);

        sendBtn.disabled = true;
        btnText.style.display = 'none';
        btnLoader.style.display = 'inline';
        resultDiv.style.display = 'none';

        try {
            const response = await fetch('/api/send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    fromName: senderName || undefined,
                    fromEmail: senderEmail || undefined,
                    to,
                    cc: cc || undefined,
                    subject,
                    text,
                    html,
                    inReplyTo,
                    references
                })
            });

            if (response.status === 401) {
                lockPinGate();
                return;
            }

            const result = await response.json();

            if (result.success) {
                resultDiv.className = 'result success';
                resultDiv.textContent = `✅ Reply sent! (Message ID: ${result.messageId})`;
                resultDiv.style.display = 'block';
                messageInput.value = '';
            } else {
                resultDiv.className = 'result error';
                resultDiv.textContent = `❌ Error: ${result.error}`;
                resultDiv.style.display = 'block';
            }
        } catch (error) {
            resultDiv.className = 'result error';
            resultDiv.textContent = `❌ Network error: ${error.message}`;
            resultDiv.style.display = 'block';
        } finally {
            sendBtn.disabled = false;
            btnText.style.display = 'inline';
            btnLoader.style.display = 'none';
        }
    });
}
