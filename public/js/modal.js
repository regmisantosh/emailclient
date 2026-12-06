import { prepareReplyForEmail, resetReplyBox } from './reply.js';
import { escapeHtml, extractSenderDisplay, formatBytes, getInitials } from './utils.js';

function sanitizeEmailHtml(rawHtml) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawHtml, 'text/html');
    const blockedTags = 'script, iframe, object, embed, applet, meta, base, link, form';
    doc.querySelectorAll(blockedTags).forEach(el => el.remove());

    doc.querySelectorAll('*').forEach(el => {
        for (const attr of Array.from(el.attributes)) {
            const name = attr.name.toLowerCase();
            const value = (attr.value || '').trim().toLowerCase();
            if (name.startsWith('on')) {
                el.removeAttribute(attr.name);
            } else if (
                ['href', 'src', 'action', 'xlink:href'].includes(name) &&
                (value.startsWith('javascript:') || value.startsWith('vbscript:') || value.startsWith('data:text/html'))
            ) {
                el.removeAttribute(attr.name);
            }
        }
    });

    return doc.body ? doc.body.innerHTML : '';
}

function buildIframeDocument(htmlContent) {
    return `
        <!DOCTYPE html>
        <html>
        <head>
            <base target="_blank">
            <style>
                body {
                    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                    padding: 20px;
                    margin: 0;
                    line-height: 1.6;
                    font-size: 14px;
                    color: #18181b;
                    max-width: 100%;
                    word-wrap: break-word;
                }
                img {
                    max-width: 100%;
                    height: auto;
                    border-radius: 6px;
                }
                a {
                    color: #2563eb;
                    text-decoration: none;
                }
                a:hover {
                    text-decoration: underline;
                }
                pre {
                    background: #f4f4f1;
                    padding: 12px;
                    border-radius: 6px;
                    overflow-x: auto;
                }
                blockquote {
                    margin: 12px 0;
                    padding-left: 12px;
                    border-left: 2px solid #d4d4cd;
                    color: #52525b;
                }
            </style>
        </head>
        <body>
            ${htmlContent}
        </body>
        </html>
    `;
}

function setOptionalRow(rowId, valueId, value) {
    const row = document.getElementById(rowId);
    if (!row) return;
    if (value) {
        row.style.display = 'flex';
        document.getElementById(valueId).textContent = value;
    } else {
        row.style.display = 'none';
    }
}

export function switchModalTab(tab) {
    const htmlContent = document.getElementById('modal-html-content');
    const textContent = document.getElementById('modal-text-content');
    const tabs = document.querySelectorAll('.modal-tab-btn');

    tabs.forEach(t => t.classList.remove('active'));

    if (tab === 'html') {
        htmlContent.style.display = 'block';
        textContent.style.display = 'none';
        tabs[0]?.classList.add('active');
    } else {
        htmlContent.style.display = 'none';
        textContent.style.display = 'block';
        tabs[1]?.classList.add('active');
    }
}

export function openEmailModal(email) {
    const shell = document.getElementById('app-shell');
    const emptyPane = document.getElementById('reader-empty');
    const contentPane = document.getElementById('reader-content');
    const scrollArea = document.getElementById('reader-scroll');

    const parsedDate = email.date ? new Date(email.date) : null;
    const dateDisplay = parsedDate && !Number.isNaN(parsedDate.getTime())
        ? parsedDate.toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit'
        })
        : 'Unknown date';

    const senderDisplay = extractSenderDisplay(email.from);
    document.getElementById('reader-avatar').textContent = getInitials(senderDisplay);
    document.getElementById('modal-subject').textContent = email.subject || '(No subject)';
    document.getElementById('modal-from').textContent = email.from;
    document.getElementById('modal-to').textContent = email.to;
    document.getElementById('modal-date').textContent = dateDisplay;

    setOptionalRow('modal-cc-row', 'modal-cc', email.cc);
    setOptionalRow('modal-bcc-row', 'modal-bcc', email.bcc);
    setOptionalRow('modal-replyto-row', 'modal-replyto', email.replyTo);

    const attachmentsList = email.attachments?.length
        ? email.attachments.map(att => `${att.filename || 'attachment'} (${formatBytes(att.size)})`).join(' · ')
        : '';
    setOptionalRow('modal-attachments-row', 'modal-attachments', attachmentsList);

    document.getElementById('modal-text').textContent = email.text || '';

    const iframe = document.getElementById('email-iframe');
    const htmlContent = email.html
        ? sanitizeEmailHtml(email.html)
        : `<pre style="font-family: inherit; white-space: pre-wrap; word-wrap: break-word;">${escapeHtml(email.text || '')}</pre>`;

    iframe.srcdoc = buildIframeDocument(htmlContent);

    switchModalTab(email.html ? 'html' : 'text');
    prepareReplyForEmail(email);

    emptyPane.style.display = 'none';
    contentPane.style.display = 'flex';
    shell?.classList.add('reading-open');

    if (scrollArea) {
        scrollArea.scrollTop = 0;
    }
}

export function closeEmailModal() {
    const shell = document.getElementById('app-shell');
    const emptyPane = document.getElementById('reader-empty');
    const contentPane = document.getElementById('reader-content');

    resetReplyBox();
    shell?.classList.remove('reading-open');
    if (contentPane) contentPane.style.display = 'none';
    if (emptyPane) emptyPane.style.display = 'flex';
}

export function initEmailModal() {
    document.getElementById('reader-back-btn')?.addEventListener('click', () => {
        document.getElementById('app-shell')?.classList.remove('reading-open');
    });

    document.querySelectorAll('.modal-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            switchModalTab(btn.getAttribute('data-modal-tab'));
        });
    });
}
