import { prepareReplyForEmail, resetReplyBox } from './reply.js';
import { escapeHtml, formatBytes } from './utils.js';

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
                    font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
                    padding: 20px;
                    line-height: 1.6;
                    color: #333;
                    max-width: 100%;
                    word-wrap: break-word;
                }
                img {
                    max-width: 100%;
                    height: auto;
                    border-radius: 8px;
                    margin: 10px 0;
                }
                a {
                    color: #667eea;
                    text-decoration: none;
                }
                a:hover {
                    text-decoration: underline;
                }
                pre {
                    background: #f5f5f5;
                    padding: 10px;
                    border-radius: 5px;
                    overflow-x: auto;
                }
                table {
                    border-collapse: collapse;
                    width: 100%;
                    margin: 10px 0;
                }
                table td, table th {
                    border: 1px solid #ddd;
                    padding: 8px;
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
    const modal = document.getElementById('email-modal');
    const parsedDate = email.date ? new Date(email.date) : null;
    const dateDisplay = parsedDate && !Number.isNaN(parsedDate.getTime())
        ? parsedDate.toLocaleString()
        : 'Unknown';

    document.getElementById('modal-subject').textContent = email.subject;
    document.getElementById('modal-from').textContent = email.from;
    document.getElementById('modal-to').textContent = email.to;
    document.getElementById('modal-date').textContent = dateDisplay;

    setOptionalRow('modal-cc-row', 'modal-cc', email.cc);
    setOptionalRow('modal-bcc-row', 'modal-bcc', email.bcc);
    setOptionalRow('modal-replyto-row', 'modal-replyto', email.replyTo);

    const attachmentsList = email.attachments?.length
        ? email.attachments.map(att => `${att.filename} (${formatBytes(att.size)})`).join(', ')
        : '';
    setOptionalRow('modal-attachments-row', 'modal-attachments', attachmentsList);

    document.getElementById('modal-text').textContent = email.text;

    const iframe = document.getElementById('email-iframe');
    const htmlContent = email.html
        ? sanitizeEmailHtml(email.html)
        : `<pre style="font-family: inherit; white-space: pre-wrap; word-wrap: break-word;">${escapeHtml(email.text)}</pre>`;

    iframe.srcdoc = buildIframeDocument(htmlContent);

    switchModalTab('html');
    prepareReplyForEmail(email);
    modal.style.display = 'block';
    document.body.style.overflow = 'hidden';
}

export function closeEmailModal() {
    const modal = document.getElementById('email-modal');
    if (!modal || modal.style.display === 'none') {
        return;
    }
    resetReplyBox();
    modal.style.display = 'none';
    document.body.style.overflow = '';
}

export function initEmailModal() {
    const modal = document.getElementById('email-modal');
    const closeBtn = document.getElementById('modal-close-btn');

    closeBtn?.addEventListener('click', closeEmailModal);

    document.querySelectorAll('.modal-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            switchModalTab(btn.getAttribute('data-modal-tab'));
        });
    });

    window.addEventListener('click', (event) => {
        if (event.target === modal) {
            closeEmailModal();
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            closeEmailModal();
        }
    });
}
