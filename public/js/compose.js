import { lockPinGate } from './auth.js';
import { escapeHtml, showToast } from './utils.js';

let cachedSenderDefaults = { senderName: '', senderEmail: '', senderAliases: [], supportsCategories: true };
let composeHtmlMode = 'code'; // 'code' | 'visual'

function stripScripts(html) {
    return String(html || '').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
}

function loadComposeVisualFrame() {
    const iframe = document.getElementById('compose-html-iframe');
    const textarea = document.getElementById('message');
    if (!iframe || !textarea) return;

    const cleanHtml = stripScripts(textarea.value);
    iframe.srcdoc = `<!DOCTYPE html><html><head><style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
            padding: 14px;
            margin: 0;
            font-size: 14px;
            line-height: 1.6;
            color: #18181b;
            min-height: 220px;
            outline: none;
        }
        a { color: #2563eb; }
    </style></head><body>${cleanHtml}</body></html>`;

    iframe.onload = () => {
        const doc = iframe.contentDocument;
        if (!doc || !doc.body) return;
        doc.body.contentEditable = 'true';
        doc.body.spellcheck = true;
        doc.body.addEventListener('input', () => {
            textarea.value = doc.body.innerHTML;
        });
    };
}

function setComposeHtmlMode(mode) {
    composeHtmlMode = mode === 'visual' ? 'visual' : 'code';
    const textarea = document.getElementById('message');
    const iframe = document.getElementById('compose-html-iframe');
    const toolbar = document.getElementById('compose-wysiwyg-toolbar');

    document.querySelectorAll('.compose-mode-btn').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-compose-mode') === composeHtmlMode);
    });

    if (composeHtmlMode === 'visual') {
        if (textarea) {
            textarea.required = false;
            textarea.style.display = 'none';
        }
        if (iframe) iframe.style.display = 'block';
        if (toolbar) toolbar.style.display = 'inline-flex';
        loadComposeVisualFrame();
    } else {
        if (iframe) iframe.style.display = 'none';
        if (toolbar) toolbar.style.display = 'none';
        if (textarea) {
            textarea.required = true;
            textarea.style.display = 'block';
        }
    }
}

function syncComposeHtmlUi() {
    const isHtml = Boolean(document.getElementById('isHtml')?.checked);
    const bar = document.getElementById('compose-html-bar');
    const textarea = document.getElementById('message');

    textarea?.classList.toggle('html-mode', isHtml);
    if (bar) bar.style.display = isHtml ? 'flex' : 'none';

    if (!isHtml) {
        setComposeHtmlMode('code');
    }
}

export function getSenderDefaults() {
    return {
        ...cachedSenderDefaults,
        senderAliases: [...cachedSenderDefaults.senderAliases]
    };
}

function populateComposeAliases() {
    const datalist = document.getElementById('compose-from-options');
    if (!datalist) return;
    const unique = [];
    const seen = new Set();

    for (const addr of [cachedSenderDefaults.senderEmail, ...cachedSenderDefaults.senderAliases]) {
        const clean = String(addr || '').trim();
        const lower = clean.toLowerCase();
        if (clean && !seen.has(lower)) {
            seen.add(lower);
            unique.push(clean);
        }
    }

    datalist.innerHTML = unique.map(addr => `<option value="${escapeHtml(addr)}"></option>`).join('');
}

export function applySenderDefaults() {
    const fromNameField = document.getElementById('fromName');
    const fromEmailField = document.getElementById('fromEmail');

    if (fromNameField && !fromNameField.value && cachedSenderDefaults.senderName) {
        fromNameField.value = cachedSenderDefaults.senderName;
    }
    if (fromEmailField && !fromEmailField.value && cachedSenderDefaults.senderEmail) {
        fromEmailField.value = cachedSenderDefaults.senderEmail;
    }
    populateComposeAliases();
}

export async function loadSenderDefaults() {
    try {
        const response = await fetch('/api/sender-defaults');
        if (response.status === 401) {
            lockPinGate();
            return;
        }
        const data = await response.json();
        cachedSenderDefaults = {
            senderName: data.senderName || '',
            senderEmail: data.senderEmail || '',
            senderAliases: Array.isArray(data.senderAliases) ? data.senderAliases : [],
            supportsCategories: data.supportsCategories !== false
        };

        const sidebarEmail = document.getElementById('sidebar-email');
        if (sidebarEmail) {
            sidebarEmail.textContent = cachedSenderDefaults.senderEmail || 'Connected';
        }

        applySenderDefaults();

        // Hide Gmail-only category buttons (Social, Promotions) for non-Gmail IMAP servers
        if (!cachedSenderDefaults.supportsCategories) {
            document.querySelectorAll('.category-btn[data-category="social"], .category-btn[data-category="promotions"]').forEach(btn => {
                btn.style.display = 'none';
            });
            const primaryLabel = document.querySelector('.category-btn[data-category="primary"] span');
            if (primaryLabel) primaryLabel.textContent = 'Inbox';
        }
    } catch (error) {
        console.error('Failed to load sender defaults:', error);
    }
}

export function openComposeModal() {
    const modal = document.getElementById('compose-modal');
    const resultDiv = document.getElementById('send-result');
    if (!modal) return;

    applySenderDefaults();
    if (resultDiv) resultDiv.style.display = 'none';
    modal.style.display = 'flex';
    document.getElementById('to')?.focus();
}

export function closeComposeModal() {
    const modal = document.getElementById('compose-modal');
    if (!modal || modal.style.display === 'none') return;
    modal.style.display = 'none';
}

export function isComposeOpen() {
    const modal = document.getElementById('compose-modal');
    return Boolean(modal && modal.style.display !== 'none');
}

function resetComposeCcBcc() {
    const ccRow = document.getElementById('compose-cc-row');
    const bccRow = document.getElementById('compose-bcc-row');
    const ccToggle = document.getElementById('compose-cc-toggle');
    const bccToggle = document.getElementById('compose-bcc-toggle');

    if (ccRow) ccRow.style.display = 'none';
    if (bccRow) bccRow.style.display = 'none';
    if (ccToggle) ccToggle.style.display = 'inline-block';
    if (bccToggle) bccToggle.style.display = 'inline-block';
}

export function initComposeForm() {
    const form = document.getElementById('send-form');
    const modal = document.getElementById('compose-modal');
    const ccRow = document.getElementById('compose-cc-row');
    const bccRow = document.getElementById('compose-bcc-row');
    const ccToggle = document.getElementById('compose-cc-toggle');
    const bccToggle = document.getElementById('compose-bcc-toggle');

    document.getElementById('open-compose-btn')?.addEventListener('click', openComposeModal);
    document.getElementById('compose-close-btn')?.addEventListener('click', closeComposeModal);
    document.getElementById('compose-discard-btn')?.addEventListener('click', () => {
        form?.reset();
        resetComposeCcBcc();
        syncComposeHtmlUi();
        applySenderDefaults();
        closeComposeModal();
    });

    document.getElementById('isHtml')?.addEventListener('change', syncComposeHtmlUi);

    document.querySelectorAll('.compose-mode-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            setComposeHtmlMode(btn.getAttribute('data-compose-mode'));
        });
    });

    document.getElementById('compose-wysiwyg-toolbar')?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-cmd]');
        if (!btn) return;
        const iframe = document.getElementById('compose-html-iframe');
        const doc = iframe?.contentDocument;
        if (!doc) return;
        iframe.contentWindow?.focus();
        doc.body?.focus();

        const cmd = btn.getAttribute('data-cmd');
        if (cmd === 'createLink') {
            const url = window.prompt('Enter URL (https://...):', 'https://');
            if (!url || !/^https?:\/\/|^mailto:/i.test(url.trim())) return;
            doc.execCommand('createLink', false, url.trim());
        } else {
            doc.execCommand(cmd, false, null);
        }
        doc.body?.dispatchEvent(new Event('input', { bubbles: true }));
    });

    ccToggle?.addEventListener('click', () => {
        if (ccRow) ccRow.style.display = 'flex';
        ccToggle.style.display = 'none';
        document.getElementById('cc')?.focus();
    });

    bccToggle?.addEventListener('click', () => {
        if (bccRow) bccRow.style.display = 'flex';
        bccToggle.style.display = 'none';
        document.getElementById('bcc')?.focus();
    });

    modal?.addEventListener('click', (e) => {
        if (e.target === modal) {
            closeComposeModal();
        }
    });

    if (!form) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const submitBtn = form.querySelector('button[type="submit"]');
        const btnText = submitBtn.querySelector('.btn-text');
        const btnLoader = submitBtn.querySelector('.btn-loader');
        const resultDiv = document.getElementById('send-result');

        const messageValue = document.getElementById('message').value;
        if (!messageValue.trim()) {
            resultDiv.className = 'inline-alert error';
            resultDiv.textContent = 'Please write a message before sending.';
            resultDiv.style.display = 'block';
            return;
        }

        submitBtn.disabled = true;
        btnText.style.display = 'none';
        btnLoader.style.display = 'inline';
        resultDiv.style.display = 'none';

        try {
            const cc = document.getElementById('cc')?.value.trim() || '';
            const bcc = document.getElementById('bcc')?.value.trim() || '';
            const formData = {
                fromName: document.getElementById('fromName').value,
                fromEmail: document.getElementById('fromEmail').value,
                to: document.getElementById('to').value,
                cc: cc || undefined,
                bcc: bcc || undefined,
                subject: document.getElementById('subject').value,
                message: document.getElementById('message').value,
                isHtml: document.getElementById('isHtml').checked
            };

            const response = await fetch('/api/send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(formData)
            });

            if (response.status === 401) {
                lockPinGate();
                return;
            }

            const result = await response.json();

            if (result.success) {
                form.reset();
                resetComposeCcBcc();
                syncComposeHtmlUi();
                applySenderDefaults();
                closeComposeModal();
                showToast('Message sent');
            } else {
                resultDiv.className = 'inline-alert error';
                resultDiv.textContent = result.error || 'Failed to send message';
                resultDiv.style.display = 'block';
            }
        } catch (error) {
            resultDiv.className = 'inline-alert error';
            resultDiv.textContent = `Network error: ${error.message}`;
            resultDiv.style.display = 'block';
        } finally {
            submitBtn.disabled = false;
            btnText.style.display = 'inline';
            btnLoader.style.display = 'none';
        }
    });
}
