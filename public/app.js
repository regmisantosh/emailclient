// Tab switching
function showTab(tabName, triggerBtn) {
    // Hide all tabs
    document.querySelectorAll('.tab-content').forEach(tab => {
        tab.classList.remove('active');
    });

    // Remove active class from all buttons
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.classList.remove('active');
    });

    // Show selected tab
    const targetTab = document.getElementById(`${tabName}-tab`);
    if (targetTab) {
        targetTab.classList.add('active');
    }

    // Add active class to clicked or matching button
    const activeBtn = triggerBtn || document.querySelector(`.tab-btn[data-tab="${tabName}"]`);
    if (activeBtn) {
        activeBtn.classList.add('active');
    }
}

let cachedSenderDefaults = { senderName: '', senderEmail: '', supportsCategories: true };
let loadedEmails = [];

function lockPinGate(message = 'Session expired. Enter your 6-digit pin.') {
    const overlay = document.getElementById('pin-overlay');
    const pinInput = document.getElementById('pin-input');
    const pinStatus = document.getElementById('pin-status');
    const container = document.querySelector('.container');
    if (!overlay) return;

    overlay.classList.remove('pin-overlay-hidden', 'pin-overlay-success');
    overlay.style.display = 'flex';
    document.body.classList.add('locked');
    if (container) {
        container.classList.add('blurred');
    }
    if (pinStatus && message) {
        pinStatus.textContent = message;
        pinStatus.setAttribute('data-tone', 'warn');
    }
    if (pinInput) {
        pinInput.value = '';
        pinInput.focus();
    }
}

// Retro access gate
async function initPinGate() {
    const overlay = document.getElementById('pin-overlay');
    const pinInput = document.getElementById('pin-input');
    const pinSubmit = document.getElementById('pin-submit');
    const pinStatus = document.getElementById('pin-status');
    const container = document.querySelector('.container');

    if (!overlay || !pinInput || !pinSubmit || !pinStatus) {
        return;
    }

    const humiliationVariants = [
        { className: 'humiliate-glitch', message: 'ACCESS DENIED — SYSTEM LAUGHS IN ANSI.' },
        { className: 'humiliate-shake', message: 'WRONG CODE. SHAKE IT OFF, ROOKIE.' },
        { className: 'humiliate-warp', message: 'NOPE. THE MAINFRAME MOCKS YOU.' },
        { className: 'humiliate-flash', message: 'DENIED. TRY AGAIN, TIME TRAVELER.' },
        { className: 'humiliate-tilt', message: 'INCORRECT. YOUR SKILLZ ARE WEAK.' }
    ];

    const clearHumiliations = () => {
        humiliationVariants.forEach(variant => overlay.classList.remove(variant.className));
    };

    const setStatus = (text, tone = 'info') => {
        pinStatus.textContent = text;
        pinStatus.setAttribute('data-tone', tone);
    };

    const triggerHumiliation = (errMessage) => {
        clearHumiliations();
        const pick = humiliationVariants[Math.floor(Math.random() * humiliationVariants.length)];
        overlay.classList.add(pick.className);
        setStatus(pick.message + (errMessage ? ` (${errMessage})` : ''), 'error');
    };

    const revealApp = () => {
        overlay.classList.add('pin-overlay-hidden');
        document.body.classList.remove('locked');
        if (container) {
            container.classList.remove('blurred');
        }
        loadSenderDefaults();
    };

    const unlock = () => {
        overlay.classList.add('pin-overlay-success');
        setStatus('ACCESS GRANTED. WELCOME OPERATIVE.', 'success');
        setTimeout(revealApp, 500);
    };

    const attemptSubmit = async () => {
        const pin = (pinInput.value || '').trim();

        if (!/^\d{6}$/.test(pin)) {
            setStatus('Enter a 6-digit pin.', 'warn');
            overlay.classList.add('humiliate-tilt');
            setTimeout(() => overlay.classList.remove('humiliate-tilt'), 400);
            return;
        }

        pinSubmit.disabled = true;
        setStatus('Verifying...', 'loading');

        try {
            const res = await fetch('/api/pin-verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ pin })
            });

            const data = await res.json();

            if (res.ok && data.success) {
                unlock();
            } else {
                triggerHumiliation(data.error || 'Invalid pin');
            }
        } catch (error) {
            triggerHumiliation(error.message);
        } finally {
            pinSubmit.disabled = false;
            pinInput.value = '';
            pinInput.focus();
        }
    };

    pinSubmit.addEventListener('click', attemptSubmit);
    pinInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            attemptSubmit();
        }
    });

    // Check if already authenticated via session cookie
    try {
        const statusRes = await fetch('/api/auth-status');
        if (statusRes.ok) {
            const statusData = await statusRes.json();
            if (statusData.authenticated) {
                revealApp();
                return;
            }
        }
    } catch (error) {
        console.error('Failed to check auth status:', error);
    }

    // Lock the UI until unlocked
    document.body.classList.add('locked');
    if (container) {
        container.classList.add('blurred');
    }
    overlay.style.display = 'flex';
    pinInput.focus();
}

function applySenderDefaults() {
    const fromNameField = document.getElementById('fromName');
    const fromEmailField = document.getElementById('fromEmail');

    if (fromNameField && !fromNameField.value && cachedSenderDefaults.senderName) {
        fromNameField.value = cachedSenderDefaults.senderName;
    }
    if (fromEmailField && !fromEmailField.value && cachedSenderDefaults.senderEmail) {
        fromEmailField.value = cachedSenderDefaults.senderEmail;
    }
}

// Load sender defaults from server
async function loadSenderDefaults() {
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
            supportsCategories: data.supportsCategories !== false
        };

        applySenderDefaults();

        const categorySwitch = document.querySelector('.category-switch');
        if (categorySwitch) {
            categorySwitch.style.display = cachedSenderDefaults.supportsCategories ? 'inline-flex' : 'none';
        }
    } catch (error) {
        console.error('Failed to load sender defaults:', error);
    }
}

// Load defaults and guard when page loads
window.addEventListener('DOMContentLoaded', () => {
    initPinGate();

    // Delegated click handler for opening emails safely (no inline onclick)
    const emailList = document.getElementById('email-list');
    if (emailList) {
        emailList.addEventListener('click', (e) => {
            const item = e.target.closest('.email-item');
            if (!item) return;
            const index = parseInt(item.getAttribute('data-email-index'), 10);
            if (!Number.isNaN(index) && loadedEmails[index]) {
                openEmailModal(loadedEmails[index]);
            }
        });
    }

    // Category switch
    const catButtons = document.querySelectorAll('.category-btn');
    catButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            catButtons.forEach(b => {
                b.classList.remove('active');
                b.setAttribute('aria-selected', 'false');
            });
            btn.classList.add('active');
            btn.setAttribute('aria-selected', 'true');
            currentCategory = btn.getAttribute('data-category');
            currentPage = 1;
            fetchEmails(1);
        });
    });
});

// Send email form handler
document.getElementById('send-form').addEventListener('submit', async (e) => {
    e.preventDefault();

    const submitBtn = e.target.querySelector('button[type="submit"]');
    const btnText = submitBtn.querySelector('.btn-text');
    const btnLoader = submitBtn.querySelector('.btn-loader');
    const resultDiv = document.getElementById('send-result');

    // Disable button and show loader
    submitBtn.disabled = true;
    btnText.style.display = 'none';
    btnLoader.style.display = 'inline';
    resultDiv.style.display = 'none';

    try {
        const formData = {
            fromName: document.getElementById('fromName').value,
            fromEmail: document.getElementById('fromEmail').value,
            to: document.getElementById('to').value,
            subject: document.getElementById('subject').value,
            message: document.getElementById('message').value,
            isHtml: document.getElementById('isHtml').checked
        };

        const response = await fetch('/api/send', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(formData)
        });

        if (response.status === 401) {
            lockPinGate();
            return;
        }

        const result = await response.json();

        if (result.success) {
            resultDiv.className = 'result success';
            resultDiv.textContent = `✅ ${result.message} (Message ID: ${result.messageId})`;
            e.target.reset(); // Clear form
            applySenderDefaults(); // Restore configured sender defaults
        } else {
            resultDiv.className = 'result error';
            resultDiv.textContent = `❌ Error: ${result.error}`;
        }
    } catch (error) {
        resultDiv.className = 'result error';
        resultDiv.textContent = `❌ Network error: ${error.message}`;
    } finally {
        // Re-enable button and hide loader
        submitBtn.disabled = false;
        btnText.style.display = 'inline';
        btnLoader.style.display = 'none';
        resultDiv.style.display = 'block';
    }
});

// Pagination state
let currentPage = 1;
let totalPages = 1;
let lastMaxEmails = 10;
let currentCategory = 'primary';

// Fetch emails function
async function fetchEmails(page = 1) {
    const emailList = document.getElementById('email-list');
    const fetchText = document.getElementById('fetch-text');
    const fetchLoader = document.getElementById('fetch-loader');
    const maxEmails = document.getElementById('max-emails').value;
    
    lastMaxEmails = parseInt(maxEmails);
    currentPage = page;

    // Show loader
    fetchText.style.display = 'none';
    fetchLoader.style.display = 'inline';

    try {
        const response = await fetch(`/api/receive?maxEmails=${maxEmails}&markAsRead=false&page=${page}&category=${encodeURIComponent(currentCategory)}`);
        if (response.status === 401) {
            lockPinGate();
            return;
        }
        const result = await response.json();

        if (result.success) {
            totalPages = result.totalPages || 1;
            loadedEmails = result.emails || [];

            // Update pagination controls
            updatePagination(result.page, result.totalPages, result.total);

            if (loadedEmails.length === 0) {
                emailList.innerHTML = `<p class="placeholder">📭 No emails found in ${escapeHtml(currentCategory)}</p>`;
            } else {
                emailList.innerHTML = loadedEmails.map((email, index) => {
                    const preview = email.text || '';
                    const previewShort = preview.substring(0, 160);
                    const hasHtml = !!email.html;
                    const attCount = (email.attachments || []).length;
                    return `
                    <div class="email-item ${hasHtml ? 'email-rich' : ''}" data-email-index="${index}">
                        <div class="email-header">
                            <span class="email-from">📧 ${escapeHtml(email.from)}</span>
                            <span class="email-date">${formatDate(email.date)}</span>
                        </div>
                        <div class="email-subject">${escapeHtml(email.subject)}</div>
                        <div class="email-preview">${escapeHtml(previewShort)}${preview.length > 160 ? '…' : ''}</div>
                        <div class="email-meta">
                            <span class="chip chip-attachments">📎 ${attCount}</span>
                            <span class="chip chip-length">📝 ${preview.length}</span>
                            ${hasHtml ? '<span class="chip chip-html">💻 HTML</span>' : ''}
                        </div>
                    </div>`;
                }).join('');
            }
        } else {
            loadedEmails = [];
            emailList.innerHTML = `<p class="placeholder error">❌ Error: ${escapeHtml(result.error)}</p>`;
        }
    } catch (error) {
        emailList.innerHTML = `<p class="placeholder error">❌ Network error: ${escapeHtml(error.message)}</p>`;
    } finally {
        // Hide loader
        fetchText.style.display = 'inline';
        fetchLoader.style.display = 'none';
    }
}

// Update pagination controls
function updatePagination(page, totalPages, totalEmails) {
    const paginationTop = document.getElementById('pagination-top');
    const paginationBottom = document.getElementById('pagination-bottom');
    
    if (totalPages <= 1) {
        paginationTop.style.display = 'none';
        paginationBottom.style.display = 'none';
        return;
    }
    
    paginationTop.style.display = 'flex';
    paginationBottom.style.display = 'flex';
    
    // Update page info
    const pageInfo = `Page ${page} of ${totalPages} (${totalEmails} total emails)`;
    document.getElementById('page-info').textContent = pageInfo;
    document.getElementById('page-info-bottom').textContent = pageInfo;
    
    // Update button states
    const prevBtn = document.getElementById('prev-btn');
    const nextBtn = document.getElementById('next-btn');
    const prevBtnBottom = document.getElementById('prev-btn-bottom');
    const nextBtnBottom = document.getElementById('next-btn-bottom');
    
    prevBtn.disabled = page <= 1;
    nextBtn.disabled = page >= totalPages;
    prevBtnBottom.disabled = page <= 1;
    nextBtnBottom.disabled = page >= totalPages;
}

// Load specific page
function loadPage(direction) {
    let newPage = currentPage;
    
    if (direction === 'prev' && currentPage > 1) {
        newPage = currentPage - 1;
    } else if (direction === 'next' && currentPage < totalPages) {
        newPage = currentPage + 1;
    }
    
    if (newPage !== currentPage) {
        fetchEmails(newPage);
        // Scroll to top of email list
        document.getElementById('email-list').scrollIntoView({ behavior: 'smooth' });
    }
}

// Sanitize email HTML before rendering in sandboxed iframe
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

// Open email in modal
function openEmailModal(email) {
    const modal = document.getElementById('email-modal');
    const parsedDate = email.date ? new Date(email.date) : null;
    const dateDisplay = parsedDate && !Number.isNaN(parsedDate.getTime())
        ? parsedDate.toLocaleString()
        : 'Unknown';

    // Set email details
    document.getElementById('modal-subject').textContent = email.subject;
    document.getElementById('modal-from').textContent = email.from;
    document.getElementById('modal-to').textContent = email.to;
    document.getElementById('modal-date').textContent = dateDisplay;
    
    // Handle optional fields
    const ccRow = document.getElementById('modal-cc-row');
    const bccRow = document.getElementById('modal-bcc-row');
    const replyToRow = document.getElementById('modal-replyto-row');
    
    if (email.cc) {
        ccRow.style.display = 'flex';
        document.getElementById('modal-cc').textContent = email.cc;
    } else {
        ccRow.style.display = 'none';
    }
    
    if (email.bcc) {
        bccRow.style.display = 'flex';
        document.getElementById('modal-bcc').textContent = email.bcc;
    } else {
        bccRow.style.display = 'none';
    }
    
    if (email.replyTo) {
        replyToRow.style.display = 'flex';
        document.getElementById('modal-replyto').textContent = email.replyTo;
    } else {
        replyToRow.style.display = 'none';
    }
    
    // Handle attachments
    const attachmentsRow = document.getElementById('modal-attachments-row');
    if (email.attachments && email.attachments.length > 0) {
        attachmentsRow.style.display = 'flex';
        const attachmentsList = email.attachments.map(att => 
            `${att.filename} (${formatBytes(att.size)})`
        ).join(', ');
        document.getElementById('modal-attachments').textContent = attachmentsList;
    } else {
        attachmentsRow.style.display = 'none';
    }
    
    // Set content
    document.getElementById('modal-text').textContent = email.text;
    
    // Render sanitized HTML in sandboxed iframe
    const iframe = document.getElementById('email-iframe');
    const htmlContent = email.html
        ? sanitizeEmailHtml(email.html)
        : `<pre style="font-family: inherit; white-space: pre-wrap; word-wrap: break-word;">${escapeHtml(email.text)}</pre>`;
    
    // Create a complete HTML document with proper styling
    const iframeDoc = `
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
    
    iframe.srcdoc = iframeDoc;

    // Show HTML tab by default
    switchModalTab('html');

    // Show modal
    modal.style.display = 'block';
    document.body.style.overflow = 'hidden';
}

// Close email modal
function closeEmailModal() {
    const modal = document.getElementById('email-modal');
    if (!modal || modal.style.display === 'none') {
        return;
    }
    modal.style.display = 'none';
    document.body.style.overflow = '';
}

// Switch between HTML and text view in modal
function switchModalTab(tab) {
    const htmlContent = document.getElementById('modal-html-content');
    const textContent = document.getElementById('modal-text-content');
    const tabs = document.querySelectorAll('.modal-tab-btn');
    
    tabs.forEach(t => t.classList.remove('active'));
    
    if (tab === 'html') {
        htmlContent.style.display = 'block';
        textContent.style.display = 'none';
        tabs[0].classList.add('active');
    } else {
        htmlContent.style.display = 'none';
        textContent.style.display = 'block';
        tabs[1].classList.add('active');
    }
}

// Format bytes to human readable
function formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
}

// Close modal when clicking outside
window.onclick = function(event) {
    const modal = document.getElementById('email-modal');
    if (event.target === modal) {
        closeEmailModal();
    }
}

// Close modal with Escape key
document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') {
        closeEmailModal();
    }
});

// Format date helper
function formatDate(dateString) {
    if (!dateString) return 'Unknown';
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return 'Unknown';

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfEmailDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const diffDays = Math.round((startOfToday - startOfEmailDay) / (1000 * 60 * 60 * 24));

    if (diffDays === 0) {
        return `Today at ${date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`;
    } else if (diffDays === 1) {
        return 'Yesterday';
    } else if (diffDays > 1 && diffDays < 7) {
        return `${diffDays} days ago`;
    } else {
        return date.toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric'
        });
    }
}

// Escape HTML to prevent XSS
function escapeHtml(text) {
    const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    };
    return String(text ?? '').replace(/[&<>"']/g, m => map[m]);
}

// Add some keyboard shortcuts
document.addEventListener('keydown', (e) => {
    // Alt + S: Switch to Send tab
    if (e.altKey && e.key === 's') {
        e.preventDefault();
        document.querySelectorAll('.tab-btn')[0].click();
    }
    // Alt + R: Switch to Receive tab
    if (e.altKey && e.key === 'r') {
        e.preventDefault();
        document.querySelectorAll('.tab-btn')[1].click();
    }
});

console.log('📧 MyOwnMail Web Interface loaded!');
console.log('💡 Keyboard shortcuts: Alt+S (Send), Alt+R (Receive)');
