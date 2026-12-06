import { lockPinGate } from './auth.js';
import { getSenderDefaults } from './compose.js';
import { escapeHtml, formatBytes, showToast } from './utils.js';

const EMAIL_CHECK = /^[^\s@<>,"'\\]+@[^\s@<>,"'\\]+\.[^\s@<>,"'\\]+$/;

let recipients = [];
let sharedFiles = [];
let extraVarNames = [];
let nextRowId = 1;
let previewIndex = 0;
let lastFocusedInput = null;
let isSending = false;
let stopRequested = false;
let syncingFromVisualPreview = false;

function stripScriptsForEditor(html) {
    return String(html || '').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
}

function renderEditableHtmlTemplate(template, recipient) {
    const vars = {
        name: recipient.name || '',
        email: recipient.email || '',
        custom: recipient.custom || '',
        ...recipient.extraVars
    };
    const lookup = {};
    for (const [k, v] of Object.entries(vars)) {
        lookup[k.toLowerCase()] = String(v ?? '');
    }

    return stripScriptsForEditor(template).replace(/\{\{\s*([a-zA-Z0-9_-]+)\s*\}\}/g, (match, key) => {
        const lower = key.toLowerCase();
        if (!(lower in lookup)) return match;
        const displayVal = lookup[lower] || `{{${key}}}`;
        const token = `{{${key}}}`;
        return `<span class="tpl-var" data-var="${escapeHtml(token)}" contenteditable="false" title="Variable ${escapeHtml(token)}">${escapeHtml(displayVal)}</span>`;
    });
}

function serializeEditableBodyToTemplate(bodyEl) {
    const clone = bodyEl.cloneNode(true);
    clone.querySelectorAll('.tpl-var[data-var]').forEach(span => {
        const token = span.getAttribute('data-var') || '';
        span.replaceWith(document.createTextNode(token));
    });
    return clone.innerHTML;
}

function applyWysiwygCommand(frame, cmd) {
    const doc = frame?.contentDocument;
    if (!doc) return;
    frame.contentWindow?.focus();
    doc.body?.focus();

    if (cmd === 'createLink') {
        const url = window.prompt('Enter URL (https://...):', 'https://');
        if (!url || !/^https?:\/\/|^mailto:/i.test(url.trim())) return;
        doc.execCommand('createLink', false, url.trim());
    } else if (cmd === 'heading') {
        doc.execCommand('formatBlock', false, 'h2');
    } else {
        doc.execCommand(cmd, false, null);
    }
    doc.body?.dispatchEvent(new Event('input', { bubbles: true }));
}

function createRecipient(data = {}) {
    return {
        id: nextRowId++,
        name: data.name || '',
        email: data.email || '',
        custom: data.custom || '',
        extraVars: data.extraVars || {},
        customMessage: data.customMessage || '',
        showOverride: Boolean(data.customMessage),
        files: Array.isArray(data.files) ? data.files : [],
        status: 'ready', // ready | sending | sent | failed
        error: ''
    };
}

function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            const result = String(reader.result || '');
            const commaIdx = result.indexOf(',');
            resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
        };
        reader.onerror = () => reject(new Error(`Failed to read file "${file.name}"`));
        reader.readAsDataURL(file);
    });
}

function parseCsvText(csvText) {
    const rows = [];
    let currentRow = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < csvText.length; i++) {
        const ch = csvText[i];
        const next = csvText[i + 1];

        if (inQuotes) {
            if (ch === '"' && next === '"') {
                field += '"';
                i++;
            } else if (ch === '"') {
                inQuotes = false;
            } else {
                field += ch;
            }
        } else if (ch === '"') {
            inQuotes = true;
        } else if (ch === ',') {
            currentRow.push(field.trim());
            field = '';
        } else if (ch === '\r' && next === '\n') {
            currentRow.push(field.trim());
            rows.push(currentRow);
            currentRow = [];
            field = '';
            i++;
        } else if (ch === '\n' || ch === '\r') {
            currentRow.push(field.trim());
            rows.push(currentRow);
            currentRow = [];
            field = '';
        } else {
            field += ch;
        }
    }

    if (field.length > 0 || currentRow.length > 0) {
        currentRow.push(field.trim());
        rows.push(currentRow);
    }

    return rows.filter(r => r.some(cell => cell.length > 0));
}

function renderTemplate(template, recipient, escapeValues = false) {
    const vars = {
        name: recipient.name || '',
        email: recipient.email || '',
        custom: recipient.custom || '',
        ...recipient.extraVars
    };

    const lookup = {};
    for (const [k, v] of Object.entries(vars)) {
        lookup[k.toLowerCase()] = String(v ?? '');
    }

    return String(template || '').replace(/\{\{\s*([a-zA-Z0-9_-]+)\s*\}\}/g, (match, key) => {
        const lower = key.toLowerCase();
        if (!(lower in lookup)) return match;
        return escapeValues ? escapeHtml(lookup[lower]) : lookup[lower];
    });
}

function syncBulkSenderDefaults() {
    const { senderName, senderEmail } = getSenderDefaults();
    const nameInput = document.getElementById('bulk-from-name');
    const emailInput = document.getElementById('bulk-from-email');
    if (nameInput && !nameInput.value && senderName) {
        nameInput.value = senderName;
    }
    if (emailInput && !emailInput.value && senderEmail) {
        emailInput.value = senderEmail;
    }
}

function updateVarChips() {
    const container = document.getElementById('bulk-var-chips');
    if (!container) return;
    const allVars = ['name', 'email', 'custom', ...extraVarNames];
    container.innerHTML = allVars
        .map(v => `<button type="button" class="var-chip" data-var="{{${escapeHtml(v)}}}">{{${escapeHtml(v)}}}</button>`)
        .join('');
}

let activeBulkTab = 'recipients';

function switchBulkTab(tabName) {
    activeBulkTab = tabName === 'compose' ? 'compose' : 'recipients';
    const recipientsView = document.getElementById('bulk-view-recipients');
    const composeView = document.getElementById('bulk-view-compose');

    if (recipientsView) recipientsView.style.display = activeBulkTab === 'recipients' ? 'flex' : 'none';
    if (composeView) composeView.style.display = activeBulkTab === 'compose' ? 'flex' : 'none';

    document.querySelectorAll('.bulk-tab-btn').forEach(btn => {
        const isTarget = btn.getAttribute('data-bulk-tab') === activeBulkTab;
        btn.classList.toggle('active', isTarget);
        btn.setAttribute('aria-selected', isTarget ? 'true' : 'false');
    });

    if (activeBulkTab === 'compose') {
        renderPreview();
    }
}

function updateCountsAndButtons() {
    const countPill = document.getElementById('bulk-count-pill');
    const sendBtn = document.getElementById('bulk-send-all-btn');
    const stopBtn = document.getElementById('bulk-stop-btn');
    const retryBtn = document.getElementById('bulk-retry-btn');

    const total = recipients.length;
    const failedCount = recipients.filter(r => r.status === 'failed').length;

    if (countPill) {
        countPill.textContent = String(total);
    }
    if (sendBtn) {
        sendBtn.disabled = isSending || total === 0;
        sendBtn.textContent = isSending ? 'Sending...' : `Send all (${total})`;
    }
    if (stopBtn) {
        stopBtn.style.display = isSending ? 'inline-flex' : 'none';
    }
    if (retryBtn) {
        retryBtn.style.display = !isSending && failedCount > 0 ? 'inline-flex' : 'none';
        retryBtn.textContent = `Retry failed (${failedCount})`;
    }
}

function renderSharedFiles() {
    const container = document.getElementById('bulk-shared-list');
    if (!container) return;

    if (sharedFiles.length === 0) {
        container.style.display = 'none';
        container.innerHTML = '';
        return;
    }

    container.style.display = 'flex';
    container.innerHTML = sharedFiles.map((file, idx) => `
        <span class="asset-chip" title="${escapeHtml(file.name)} (${formatBytes(file.size)})">
            <span class="asset-chip-name">${escapeHtml(file.name)}</span>
            <button type="button" class="asset-chip-remove" data-shared-remove="${idx}" aria-label="Remove shared asset">&times;</button>
        </span>
    `).join('');
}

function renderRecipientRows() {
    const container = document.getElementById('bulk-recipients-list');
    if (!container) return;

    if (recipients.length === 0) {
        container.innerHTML = '<div class="empty-state">No recipients yet. Click "Add recipient" or "Import CSV".</div>';
        updateCountsAndButtons();
        renderPreview();
        return;
    }

    if (previewIndex >= recipients.length) {
        previewIndex = recipients.length - 1;
    }

    container.innerHTML = recipients.map((rec, idx) => {
        const isPreview = idx === previewIndex;
        const statusLabel = rec.status === 'sending'
            ? 'Sending...'
            : rec.status === 'sent'
                ? 'Sent'
                : rec.status === 'failed'
                    ? 'Failed'
                    : 'Ready';

        const fileChips = rec.files.map((file, fIdx) => `
            <span class="asset-chip" title="${escapeHtml(file.name)} (${formatBytes(file.size)})">
                <span class="asset-chip-name">${escapeHtml(file.name)}</span>
                <button type="button" class="asset-chip-remove" data-action="remove-file" data-row-id="${rec.id}" data-file-idx="${fIdx}" aria-label="Remove asset">&times;</button>
            </span>
        `).join('');

        return `
        <div class="bulk-row${isPreview ? ' previewing' : ''}" data-row-id="${rec.id}">
            <div class="bulk-row-fields">
                <input type="text" data-field="name" data-row-id="${rec.id}" value="${escapeHtml(rec.name)}" placeholder="Name ({{name}})" ${isSending ? 'disabled' : ''}>
                <input type="email" data-field="email" data-row-id="${rec.id}" value="${escapeHtml(rec.email)}" placeholder="Email address" ${isSending ? 'disabled' : ''}>
                <input type="text" data-field="custom" data-row-id="${rec.id}" value="${escapeHtml(rec.custom)}" placeholder="Custom note ({{custom}})" ${isSending ? 'disabled' : ''}>
                <div class="bulk-row-controls">
                    <button type="button" class="icon-btn" data-action="preview" data-row-id="${rec.id}" title="Preview this email" aria-label="Preview">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"></path>
                            <circle cx="12" cy="12" r="3"></circle>
                        </svg>
                    </button>
                    <button type="button" class="icon-btn" data-action="delete" data-row-id="${rec.id}" title="Remove recipient" aria-label="Remove recipient" ${isSending ? 'disabled' : ''}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M18 6 6 18"></path>
                            <path d="m6 6 12 12"></path>
                        </svg>
                    </button>
                </div>
            </div>

            ${extraVarNames.length > 0 ? `
                <div class="bulk-row-extras">
                    ${extraVarNames.map(col => `
                        <label class="bulk-extra-field">
                            <span>{{${escapeHtml(col)}}}</span>
                            <input type="text" data-extra-field="${escapeHtml(col)}" data-row-id="${rec.id}" value="${escapeHtml(rec.extraVars[col] || '')}" placeholder="${escapeHtml(col)}" ${isSending ? 'disabled' : ''}>
                        </label>
                    `).join('')}
                </div>
            ` : ''}

            <div class="bulk-row-bottom">
                <div class="bulk-row-assets">
                    <input type="file" multiple hidden data-row-file-input="${rec.id}">
                    <button type="button" class="btn btn-secondary btn-sm" data-action="attach" data-row-id="${rec.id}" ${isSending ? 'disabled' : ''}>+ Asset</button>
                    <button type="button" class="text-btn" data-action="toggle-override" data-row-id="${rec.id}" ${isSending ? 'disabled' : ''}>
                        ${rec.showOverride ? 'Hide custom msg' : (rec.customMessage ? 'Edit custom msg' : '+ Custom msg')}
                    </button>
                    ${fileChips}
                </div>
                <span class="status-pill ${rec.status}" title="${escapeHtml(rec.error || statusLabel)}">${statusLabel}</span>
            </div>

            ${rec.showOverride ? `
                <div class="bulk-row-override">
                    <textarea data-field="customMessage" data-row-id="${rec.id}" placeholder="Optional custom message just for ${escapeHtml(rec.name || 'this recipient')} (leave blank to use shared template)" ${isSending ? 'disabled' : ''}>${escapeHtml(rec.customMessage)}</textarea>
                </div>
            ` : ''}
        </div>`;
    }).join('');

    updateCountsAndButtons();
    renderPreview();
}

function getEffectiveEmailForRecipient(recipient) {
    const subjectTpl = document.getElementById('bulk-subject')?.value || '';
    const messageTpl = document.getElementById('bulk-message')?.value || '';
    const isHtml = Boolean(document.getElementById('bulk-is-html')?.checked);
    const activeBodyTpl = recipient.customMessage.trim() ? recipient.customMessage : messageTpl;

    const subject = renderTemplate(subjectTpl, recipient, false);
    const body = renderTemplate(activeBodyTpl, recipient, isHtml);
    const allFiles = [...recipient.files, ...sharedFiles];

    return { subject, body, isHtml, allFiles };
}

function syncPreviewSelect() {
    const select = document.getElementById('bulk-preview-select');
    if (!select) return;

    if (recipients.length === 0) {
        select.innerHTML = '<option value="">No recipients</option>';
        select.disabled = true;
        return;
    }

    select.disabled = false;
    select.innerHTML = recipients.map((rec, idx) => {
        const label = rec.name || rec.email || `Recipient ${idx + 1}`;
        return `<option value="${idx}"${idx === previewIndex ? ' selected' : ''}>${escapeHtml(label)}</option>`;
    }).join('');
}

function renderPreview() {
    const bodyEl = document.getElementById('bulk-preview-body');
    const counterEl = document.getElementById('bulk-preview-counter');
    const prevBtn = document.getElementById('bulk-preview-prev');
    const nextBtn = document.getElementById('bulk-preview-next');

    if (!bodyEl || !counterEl) return;

    syncPreviewSelect();

    if (recipients.length === 0) {
        counterEl.textContent = '0 / 0';
        if (prevBtn) prevBtn.disabled = true;
        if (nextBtn) nextBtn.disabled = true;
        bodyEl.innerHTML = '<div class="empty-state">Add a recipient to preview their personalized message</div>';
        return;
    }

    previewIndex = Math.min(Math.max(previewIndex, 0), recipients.length - 1);
    const recipient = recipients[previewIndex];
    const fromName = document.getElementById('bulk-from-name')?.value || getSenderDefaults().senderName;
    const fromEmail = document.getElementById('bulk-from-email')?.value || getSenderDefaults().senderEmail;
    const { subject, body, isHtml, allFiles } = getEffectiveEmailForRecipient(recipient);
    const hasCustomOverride = Boolean(recipient.customMessage.trim());
    const activeRawTemplate = hasCustomOverride
        ? recipient.customMessage
        : (document.getElementById('bulk-message')?.value || '');

    counterEl.textContent = `${previewIndex + 1} / ${recipients.length}`;
    if (prevBtn) prevBtn.disabled = previewIndex <= 0;
    if (nextBtn) nextBtn.disabled = previewIndex >= recipients.length - 1;

    const attachmentsHtml = allFiles.length > 0
        ? `<div class="asset-chips">${allFiles.map(f => `<span class="asset-chip"><span class="asset-chip-name">${escapeHtml(f.name)} (${formatBytes(f.size)})</span></span>`).join('')}</div>`
        : '<span style="color: var(--text-muted);">None</span>';

    const visualToolbarHtml = isHtml ? `
        <div class="wysiwyg-bar" id="bulk-wysiwyg-bar">
            <div class="wysiwyg-toolbar">
                <button type="button" class="fmt-btn" data-bulk-cmd="bold" title="Bold"><strong>B</strong></button>
                <button type="button" class="fmt-btn" data-bulk-cmd="italic" title="Italic"><em>I</em></button>
                <button type="button" class="fmt-btn" data-bulk-cmd="underline" title="Underline"><u>U</u></button>
                <button type="button" class="fmt-btn" data-bulk-cmd="heading" title="Heading">H2</button>
                <button type="button" class="fmt-btn" data-bulk-cmd="insertUnorderedList" title="Bullet list">List</button>
                <button type="button" class="fmt-btn" data-bulk-cmd="createLink" title="Insert link">Link</button>
                <button type="button" class="fmt-btn" data-bulk-cmd="removeFormat" title="Clear formatting">Clear</button>
            </div>
            <span class="wysiwyg-hint">Click preview to edit visually · variables stay intact</span>
        </div>
    ` : '';

    bodyEl.innerHTML = `
        <div class="preview-email-card">
            <div class="preview-meta">
                <div class="preview-meta-row">
                    <span class="preview-meta-label">From</span>
                    <span>${escapeHtml(fromName ? `${fromName} <${fromEmail}>` : fromEmail)}</span>
                </div>
                <div class="preview-meta-row">
                    <span class="preview-meta-label">To</span>
                    <span>${escapeHtml(recipient.name ? `${recipient.name} <${recipient.email || 'missing email'}>` : (recipient.email || 'missing email'))}</span>
                </div>
                <div class="preview-meta-row">
                    <span class="preview-meta-label">Assets</span>
                    <div>${attachmentsHtml}</div>
                </div>
            </div>
            <div class="preview-subject">${escapeHtml(subject || '(No subject)')}</div>
            ${visualToolbarHtml}
            ${isHtml
                ? '<iframe id="bulk-preview-iframe" class="preview-html-frame" sandbox="allow-same-origin allow-popups" frameborder="0" title="Editable HTML preview"></iframe>'
                : `<div class="preview-message-box">${escapeHtml(body || '(Empty message)')}</div>`
            }
        </div>
    `;

    if (isHtml) {
        const frame = document.getElementById('bulk-preview-iframe');
        const toolbar = document.getElementById('bulk-wysiwyg-bar');

        toolbar?.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-bulk-cmd]');
            if (!btn) return;
            applyWysiwygCommand(frame, btn.getAttribute('data-bulk-cmd'));
        });

        if (frame) {
            const editableBody = renderEditableHtmlTemplate(activeRawTemplate, recipient);
            frame.srcdoc = `<!DOCTYPE html><html><head><style>
                body {
                    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
                    padding: 18px;
                    margin: 0;
                    font-size: 14px;
                    line-height: 1.65;
                    color: #18181b;
                    min-height: 300px;
                    outline: none;
                }
                .tpl-var {
                    display: inline-block;
                    padding: 0 5px;
                    border-radius: 4px;
                    background: #eff6ff;
                    color: #1d4ed8;
                    border: 1px solid #bfdbfe;
                    font-weight: 500;
                    user-select: all;
                }
                a { color: #2563eb; }
            </style></head><body>${editableBody}</body></html>`;

            frame.onload = () => {
                const doc = frame.contentDocument;
                if (!doc || !doc.body) return;
                doc.body.contentEditable = 'true';
                doc.body.spellcheck = true;

                doc.body.addEventListener('input', () => {
                    syncingFromVisualPreview = true;
                    const updatedTemplate = serializeEditableBodyToTemplate(doc.body);
                    if (hasCustomOverride) {
                        recipient.customMessage = updatedTemplate;
                        const rowOverride = document.querySelector(`textarea[data-field="customMessage"][data-row-id="${recipient.id}"]`);
                        if (rowOverride) rowOverride.value = updatedTemplate;
                    } else {
                        const msgInput = document.getElementById('bulk-message');
                        if (msgInput) msgInput.value = updatedTemplate;
                    }
                    syncingFromVisualPreview = false;
                });
            };
        }
    }
}

function normalizeHeaderName(raw) {
    return String(raw || '')
        .replace(/^\uFEFF/, '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '_')
        .replace(/[^a-z0-9_-]/g, '');
}

function handleCsvImport(file) {
    const reader = new FileReader();
    reader.onload = () => {
        const rawText = String(reader.result || '').replace(/^\uFEFF/, '');
        const rows = parseCsvText(rawText);
        if (rows.length < 2) {
            showToast('CSV must have a header row (name, email) and at least one recipient row', 'error');
            return;
        }

        const headers = rows[0].map(normalizeHeaderName);
        const nameIdx = headers.indexOf('name');
        const emailIdx = headers.indexOf('email');

        if (nameIdx === -1 || emailIdx === -1) {
            const missing = [];
            if (nameIdx === -1) missing.push('name');
            if (emailIdx === -1) missing.push('email');
            showToast(`CSV first row is missing required column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}`, 'error');
            return;
        }

        const customIdx = headers.indexOf('custom');
        const detectedExtras = [];
        for (const h of headers) {
            if (h && !['name', 'email', 'custom'].includes(h) && !detectedExtras.includes(h)) {
                detectedExtras.push(h);
            }
        }

        extraVarNames = Array.from(new Set([...extraVarNames, ...detectedExtras]));
        updateVarChips();

        const dataRows = rows.slice(1);
        const imported = [];
        for (const row of dataRows) {
            const name = (row[nameIdx] || '').trim();
            const email = (row[emailIdx] || '').trim();
            const custom = customIdx >= 0 ? (row[customIdx] || '').trim() : '';
            if (!name && !email) continue;

            const extraVars = {};
            headers.forEach((h, i) => {
                if (h && !['name', 'email', 'custom'].includes(h)) {
                    extraVars[h] = (row[i] || '').trim();
                }
            });

            imported.push(createRecipient({ name, email, custom, extraVars }));
        }

        if (imported.length === 0) {
            showToast('No recipient rows found below the header row', 'error');
            return;
        }

        // Replace blank starter rows if user hasn't typed anything yet
        const onlyEmptyStarters = recipients.every(r => !r.name && !r.email && !r.custom && r.files.length === 0);
        recipients = onlyEmptyStarters ? imported : [...recipients, ...imported];
        previewIndex = 0;
        renderRecipientRows();

        const fieldsSummary = detectedExtras.length > 0
            ? ` · Detected: ${detectedExtras.map(f => `{{${f}}}`).join(', ')}`
            : '';
        showToast(`Imported ${imported.length} recipient${imported.length === 1 ? '' : 's'}${fieldsSummary}`);
    };
    reader.readAsText(file);
}

function normalizeToken(str) {
    return String(str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function autoMatchFilesToRecipients(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0 || recipients.length === 0) return;

    let matchedCount = 0;

    for (const file of files) {
        const baseName = file.name.replace(/\.[^.]+$/, '');
        const normFile = normalizeToken(baseName);
        if (!normFile) continue;

        let bestMatch = null;
        let bestScore = 0;

        for (const rec of recipients) {
            const fullNameNorm = normalizeToken(rec.name);
            const firstNameNorm = normalizeToken((rec.name || '').split(/\s+/)[0]);
            const emailLocalNorm = normalizeToken((rec.email || '').split('@')[0]);

            let score = 0;
            if (emailLocalNorm && emailLocalNorm.length >= 3 && normFile.includes(emailLocalNorm)) {
                score = Math.max(score, 100 + emailLocalNorm.length);
            }
            if (fullNameNorm && fullNameNorm.length >= 3 && normFile.includes(fullNameNorm)) {
                score = Math.max(score, 90 + fullNameNorm.length);
            }
            if (firstNameNorm && firstNameNorm.length >= 3 && normFile.includes(firstNameNorm)) {
                score = Math.max(score, 50 + firstNameNorm.length);
            }

            if (score > bestScore) {
                bestScore = score;
                bestMatch = rec;
            }
        }

        if (bestMatch) {
            bestMatch.files.push(file);
            matchedCount++;
        }
    }

    renderRecipientRows();
    showToast(
        matchedCount > 0
            ? `Auto-matched ${matchedCount} of ${files.length} file${files.length === 1 ? '' : 's'}`
            : 'No filenames matched recipient names or emails',
        matchedCount > 0 ? 'default' : 'error'
    );
}

function updateProgress(done, total, sentCount, failedCount, activeRecipient) {
    const wrap = document.getElementById('bulk-progress-wrap');
    const label = document.getElementById('bulk-progress-label');
    const stats = document.getElementById('bulk-progress-stats');
    const fill = document.getElementById('bulk-progress-fill');

    if (!wrap) return;
    wrap.style.display = 'block';
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    fill.style.width = `${pct}%`;

    if (activeRecipient) {
        label.textContent = `Sending to ${activeRecipient.name || activeRecipient.email} (${done + 1} of ${total})...`;
    } else if (stopRequested) {
        label.textContent = `Stopped after ${done} of ${total}`;
    } else {
        label.textContent = `Completed ${done} of ${total}`;
    }

    stats.textContent = `${sentCount} sent${failedCount ? ` · ${failedCount} failed` : ''}`;
}

async function runBulkSend(onlyFailed = false) {
    if (isSending) return;

    const fromName = document.getElementById('bulk-from-name')?.value.trim() || '';
    const fromEmail = document.getElementById('bulk-from-email')?.value.trim() || '';
    const subjectTpl = document.getElementById('bulk-subject')?.value.trim() || '';
    const messageTpl = document.getElementById('bulk-message')?.value.trim() || '';
    const delayMs = parseInt(document.getElementById('bulk-delay')?.value || '1500', 10) || 0;

    const queue = onlyFailed
        ? recipients.filter(r => r.status === 'failed')
        : recipients.filter(r => r.status !== 'sent');

    if (queue.length === 0) {
        showToast('No pending recipients to send', 'error');
        return;
    }
    if (!subjectTpl) {
        switchBulkTab('compose');
        showToast('Please enter a subject template', 'error');
        document.getElementById('bulk-subject')?.focus();
        return;
    }
    if (!messageTpl && queue.some(r => !r.customMessage.trim())) {
        switchBulkTab('compose');
        showToast('Please enter a message template', 'error');
        document.getElementById('bulk-message')?.focus();
        return;
    }

    switchBulkTab('recipients');
    isSending = true;
    stopRequested = false;
    let done = 0;
    let sentCount = 0;
    let failedCount = 0;

    updateCountsAndButtons();

    for (let i = 0; i < queue.length; i++) {
        if (stopRequested) break;

        const rec = queue[i];
        rec.status = 'sending';
        rec.error = '';
        renderRecipientRows();
        updateProgress(done, queue.length, sentCount, failedCount, rec);

        try {
            if (!EMAIL_CHECK.test(rec.email.trim())) {
                throw new Error('Invalid recipient email address');
            }

            const { subject, body, isHtml, allFiles } = getEffectiveEmailForRecipient(rec);
            const attachments = await Promise.all(allFiles.map(async (file) => ({
                filename: file.name,
                contentType: file.type || undefined,
                contentBase64: await readFileAsBase64(file)
            })));

            const response = await fetch('/api/send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    fromName: fromName || undefined,
                    fromEmail: fromEmail || undefined,
                    to: rec.email.trim(),
                    subject,
                    message: body,
                    isHtml,
                    attachments: attachments.length > 0 ? attachments : undefined
                })
            });

            if (response.status === 401) {
                rec.status = 'ready';
                stopRequested = true;
                lockPinGate();
                break;
            }

            const result = await response.json();
            if (!response.ok || !result.success) {
                throw new Error(result.error || 'Send failed');
            }

            rec.status = 'sent';
            sentCount++;
        } catch (err) {
            rec.status = 'failed';
            rec.error = err.message || 'Send failed';
            failedCount++;
        }

        done++;
        renderRecipientRows();
        updateProgress(done, queue.length, sentCount, failedCount, null);

        if (!stopRequested && delayMs > 0 && i < queue.length - 1) {
            await new Promise(resolve => setTimeout(resolve, delayMs));
        }
    }

    isSending = false;
    renderRecipientRows();
    updateProgress(done, queue.length, sentCount, failedCount, null);

    if (!stopRequested) {
        showToast(
            failedCount === 0
                ? `Sent ${sentCount} email${sentCount === 1 ? '' : 's'} successfully`
                : `Sent ${sentCount}, ${failedCount} failed`,
            failedCount === 0 ? 'default' : 'error'
        );
    }
}

export function openBulkWorkspace() {
    const shell = document.getElementById('app-shell');
    const bulkBtn = document.getElementById('open-bulk-btn');

    document.querySelectorAll('.category-btn').forEach(b => {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
    });
    bulkBtn?.classList.add('active');
    shell?.classList.add('bulk-mode');
    shell?.classList.remove('reading-open');

    syncBulkSenderDefaults();
    renderPreview();
}

export function closeBulkWorkspace() {
    document.getElementById('app-shell')?.classList.remove('bulk-mode');
    document.getElementById('open-bulk-btn')?.classList.remove('active');
}

export function initBulkMail() {
    // Initialize with 2 starter rows for immediate usability
    recipients = [createRecipient(), createRecipient()];
    renderRecipientRows();

    document.getElementById('open-bulk-btn')?.addEventListener('click', openBulkWorkspace);

    document.querySelectorAll('.bulk-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            switchBulkTab(btn.getAttribute('data-bulk-tab'));
        });
    });

    const subjectInput = document.getElementById('bulk-subject');
    const messageInput = document.getElementById('bulk-message');
    const isHtmlCheckbox = document.getElementById('bulk-is-html');

    subjectInput?.addEventListener('focus', () => { lastFocusedInput = subjectInput; });
    messageInput?.addEventListener('focus', () => { lastFocusedInput = messageInput; });
    subjectInput?.addEventListener('input', () => {
        if (!syncingFromVisualPreview) renderPreview();
    });
    messageInput?.addEventListener('input', () => {
        if (!syncingFromVisualPreview) renderPreview();
    });
    isHtmlCheckbox?.addEventListener('change', () => {
        messageInput?.classList.toggle('html-mode', isHtmlCheckbox.checked);
        renderPreview();
    });
    document.getElementById('bulk-from-name')?.addEventListener('input', renderPreview);
    document.getElementById('bulk-from-email')?.addEventListener('input', renderPreview);

    // Variable placeholder insertion chips
    document.getElementById('bulk-var-chips')?.addEventListener('click', (e) => {
        const chip = e.target.closest('.var-chip');
        if (!chip) return;
        const token = chip.getAttribute('data-var');
        const target = lastFocusedInput || messageInput;
        if (!target) return;

        const start = target.selectionStart ?? target.value.length;
        const end = target.selectionEnd ?? target.value.length;
        target.value = target.value.slice(0, start) + token + target.value.slice(end);
        target.focus();
        target.setSelectionRange(start + token.length, start + token.length);
        renderPreview();
    });

    // Shared attachments
    const sharedInput = document.getElementById('bulk-shared-files');
    document.getElementById('bulk-shared-attach-btn')?.addEventListener('click', () => sharedInput?.click());
    sharedInput?.addEventListener('change', () => {
        sharedFiles.push(...Array.from(sharedInput.files || []));
        sharedInput.value = '';
        renderSharedFiles();
        renderPreview();
    });
    document.getElementById('bulk-shared-list')?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-shared-remove]');
        if (!btn) return;
        const idx = parseInt(btn.getAttribute('data-shared-remove'), 10);
        if (!Number.isNaN(idx)) {
            sharedFiles.splice(idx, 1);
            renderSharedFiles();
            renderPreview();
        }
    });

    // Add recipient / CSV import / Auto-match files
    document.getElementById('bulk-add-row-btn')?.addEventListener('click', () => {
        recipients.push(createRecipient());
        previewIndex = recipients.length - 1;
        renderRecipientRows();
    });

    const csvInput = document.getElementById('bulk-csv-input');
    document.getElementById('bulk-import-csv-btn')?.addEventListener('click', () => csvInput?.click());
    csvInput?.addEventListener('change', () => {
        const file = csvInput.files?.[0];
        if (file) handleCsvImport(file);
        csvInput.value = '';
    });

    const autoMatchInput = document.getElementById('bulk-automatch-input');
    document.getElementById('bulk-automatch-btn')?.addEventListener('click', () => autoMatchInput?.click());
    autoMatchInput?.addEventListener('change', () => {
        if (autoMatchInput.files?.length) {
            autoMatchFilesToRecipients(autoMatchInput.files);
        }
        autoMatchInput.value = '';
    });

    // Delegated recipient row inputs & buttons
    const listEl = document.getElementById('bulk-recipients-list');
    listEl?.addEventListener('input', (e) => {
        const field = e.target.getAttribute('data-field');
        const extraField = e.target.getAttribute('data-extra-field');
        const rowId = parseInt(e.target.getAttribute('data-row-id'), 10);
        if ((!field && !extraField) || Number.isNaN(rowId)) return;
        const idx = recipients.findIndex(r => r.id === rowId);
        if (idx === -1) return;

        if (field) {
            recipients[idx][field] = e.target.value;
        } else if (extraField) {
            recipients[idx].extraVars[extraField] = e.target.value;
        }
        if (recipients[idx].status === 'failed' || recipients[idx].status === 'sent') {
            recipients[idx].status = 'ready';
            recipients[idx].error = '';
        }
        previewIndex = idx;
        listEl.querySelectorAll('.bulk-row.previewing').forEach(el => el.classList.remove('previewing'));
        listEl.querySelector(`.bulk-row[data-row-id="${rowId}"]`)?.classList.add('previewing');
        renderPreview();
    });

    listEl?.addEventListener('change', (e) => {
        const rowId = parseInt(e.target.getAttribute('data-row-file-input'), 10);
        if (Number.isNaN(rowId)) return;
        const rec = recipients.find(r => r.id === rowId);
        if (!rec) return;
        rec.files.push(...Array.from(e.target.files || []));
        e.target.value = '';
        renderRecipientRows();
    });

    listEl?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        const action = btn.getAttribute('data-action');
        const rowId = parseInt(btn.getAttribute('data-row-id'), 10);
        const idx = recipients.findIndex(r => r.id === rowId);
        if (idx === -1) return;

        if (action === 'preview') {
            previewIndex = idx;
            renderRecipientRows();
            switchBulkTab('compose');
        } else if (action === 'delete') {
            recipients.splice(idx, 1);
            renderRecipientRows();
        } else if (action === 'attach') {
            listEl.querySelector(`input[data-row-file-input="${rowId}"]`)?.click();
        } else if (action === 'remove-file') {
            const fIdx = parseInt(btn.getAttribute('data-file-idx'), 10);
            if (!Number.isNaN(fIdx)) {
                recipients[idx].files.splice(fIdx, 1);
                renderRecipientRows();
            }
        } else if (action === 'toggle-override') {
            recipients[idx].showOverride = !recipients[idx].showOverride;
            renderRecipientRows();
        }
    });

    // Preview navigation
    document.getElementById('bulk-preview-select')?.addEventListener('change', (e) => {
        const idx = parseInt(e.target.value, 10);
        if (!Number.isNaN(idx)) {
            previewIndex = idx;
            renderRecipientRows();
        }
    });
    document.getElementById('bulk-preview-prev')?.addEventListener('click', () => {
        if (previewIndex > 0) {
            previewIndex--;
            renderRecipientRows();
        }
    });
    document.getElementById('bulk-preview-next')?.addEventListener('click', () => {
        if (previewIndex < recipients.length - 1) {
            previewIndex++;
            renderRecipientRows();
        }
    });

    // Send / Stop / Retry controls
    document.getElementById('bulk-send-all-btn')?.addEventListener('click', () => runBulkSend(false));
    document.getElementById('bulk-retry-btn')?.addEventListener('click', () => runBulkSend(true));
    document.getElementById('bulk-stop-btn')?.addEventListener('click', () => {
        stopRequested = true;
        showToast('Stopping after current email...');
    });
}
