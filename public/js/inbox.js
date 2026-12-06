import { lockPinGate } from './auth.js';
import { closeBulkWorkspace } from './bulk.js';
import { closeEmailModal, openEmailModal } from './modal.js';
import { escapeHtml, extractSenderDisplay, formatDate, getInitials } from './utils.js';

const CATEGORY_LABELS = {
    primary: 'Primary',
    social: 'Social',
    promotions: 'Promotions',
    spam: 'Spam'
};

let currentPage = 1;
let totalPages = 1;
let currentCategory = 'primary';
let loadedEmails = [];
let selectedIndex = -1;
let searchQuery = '';

function renderSkeletons(emailList) {
    emailList.innerHTML = Array.from({ length: 6 }, () => `
        <div class="skeleton-item" aria-hidden="true">
            <div class="skeleton-circle"></div>
            <div class="skeleton-lines">
                <div class="skeleton-line short"></div>
                <div class="skeleton-line med"></div>
                <div class="skeleton-line long"></div>
            </div>
        </div>
    `).join('');
}

function updatePagination(page, pagesCount, totalEmails, pageSize) {
    const bar = document.getElementById('pagination-bar');
    if (!bar) return;

    if (!totalEmails) {
        bar.style.display = 'none';
        return;
    }

    bar.style.display = 'flex';
    const start = (page - 1) * pageSize + 1;
    const end = Math.min(page * pageSize, totalEmails);
    document.getElementById('page-info').textContent = `${start}–${end} of ${totalEmails.toLocaleString()}`;

    document.getElementById('prev-btn').disabled = page <= 1;
    document.getElementById('next-btn').disabled = page >= pagesCount;
}

function getFilteredEntries() {
    const q = searchQuery.trim().toLowerCase();
    const entries = loadedEmails.map((email, index) => ({ email, index }));
    if (!q) return entries;

    return entries.filter(({ email }) => {
        const hay = `${email.from || ''} ${email.subject || ''} ${email.text || ''}`.toLowerCase();
        return hay.includes(q);
    });
}

function renderEmailList() {
    const emailList = document.getElementById('email-list');
    if (!emailList) return;

    const entries = getFilteredEntries();
    if (entries.length === 0) {
        const label = CATEGORY_LABELS[currentCategory] || currentCategory;
        emailList.innerHTML = searchQuery.trim()
            ? `<div class="empty-state">No matches for "${escapeHtml(searchQuery.trim())}"</div>`
            : `<div class="empty-state">No messages in ${escapeHtml(label)}</div>`;
        return;
    }

    const paperclipSvg = `
        <span class="email-att-icon" title="Has attachments" aria-label="Has attachments">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"></path>
            </svg>
        </span>
    `;

    emailList.innerHTML = entries.map(({ email, index }) => {
        const senderName = extractSenderDisplay(email.from);
        const initials = getInitials(senderName);
        const snippet = (email.text || '').replace(/\s+/g, ' ').trim().slice(0, 120);
        const hasAttachments = (email.attachments || []).length > 0;
        const isSelected = index === selectedIndex;

        return `
        <div class="email-item${isSelected ? ' selected' : ''}" data-email-index="${index}">
            <div class="avatar">${escapeHtml(initials)}</div>
            <div class="email-item-body">
                <div class="email-row-top">
                    <span class="email-sender">${escapeHtml(senderName)}</span>
                    <span class="email-time">${escapeHtml(formatDate(email.date))}</span>
                </div>
                <div class="email-subject-row">
                    <span class="email-subject">${escapeHtml(email.subject || '(No subject)')}</span>
                    ${hasAttachments ? paperclipSvg : ''}
                </div>
                <div class="email-snippet">${escapeHtml(snippet || 'No preview available')}</div>
            </div>
        </div>`;
    }).join('');
}

export function selectEmailByIndex(index) {
    if (index < 0 || index >= loadedEmails.length) return;
    selectedIndex = index;

    document.querySelectorAll('.email-item.selected').forEach(el => el.classList.remove('selected'));
    const activeItem = document.querySelector(`.email-item[data-email-index="${index}"]`);
    if (activeItem) {
        activeItem.classList.add('selected');
        activeItem.scrollIntoView({ block: 'nearest' });
    }

    openEmailModal(loadedEmails[index]);
}

export function stepSelectedEmail(delta) {
    const entries = getFilteredEntries();
    if (entries.length === 0) return;

    const currentPos = entries.findIndex(e => e.index === selectedIndex);
    let nextPos;
    if (currentPos === -1) {
        nextPos = delta > 0 ? 0 : entries.length - 1;
    } else {
        nextPos = Math.min(Math.max(currentPos + delta, 0), entries.length - 1);
    }
    selectEmailByIndex(entries[nextPos].index);
}

export async function fetchEmails(page = 1) {
    const emailList = document.getElementById('email-list');
    const refreshIcon = document.getElementById('refresh-icon');
    const refreshBtn = document.getElementById('refresh-btn');
    const maxEmailsSelect = document.getElementById('max-emails');
    const maxEmails = parseInt(maxEmailsSelect?.value || '10', 10) || 10;

    currentPage = page;
    selectedIndex = -1;

    refreshBtn.disabled = true;
    refreshIcon?.classList.add('spin');
    renderSkeletons(emailList);

    try {
        const query = new URLSearchParams({
            maxEmails: String(maxEmails),
            markAsRead: 'false',
            page: String(page),
            category: currentCategory
        });

        const response = await fetch(`/api/receive?${query.toString()}`);
        if (response.status === 401) {
            lockPinGate();
            return;
        }

        const result = await response.json();

        if (result.success) {
            totalPages = result.totalPages || 1;
            loadedEmails = result.emails || [];
            updatePagination(result.page, result.totalPages, result.total, maxEmails);
            renderEmailList();
        } else {
            loadedEmails = [];
            emailList.innerHTML = `<div class="empty-state error">${escapeHtml(result.error || 'Failed to load messages')}</div>`;
        }
    } catch (error) {
        loadedEmails = [];
        emailList.innerHTML = `<div class="empty-state error">Network error: ${escapeHtml(error.message)}</div>`;
    } finally {
        refreshBtn.disabled = false;
        refreshIcon?.classList.remove('spin');
    }
}

function loadPage(direction) {
    let newPage = currentPage;
    if (direction === 'prev' && currentPage > 1) {
        newPage = currentPage - 1;
    } else if (direction === 'next' && currentPage < totalPages) {
        newPage = currentPage + 1;
    }
    if (newPage !== currentPage) {
        closeEmailModal();
        fetchEmails(newPage);
    }
}

export function initInbox() {
    const emailList = document.getElementById('email-list');
    emailList?.addEventListener('click', (e) => {
        const item = e.target.closest('.email-item');
        if (!item) return;
        const index = parseInt(item.getAttribute('data-email-index'), 10);
        if (!Number.isNaN(index)) {
            selectEmailByIndex(index);
        }
    });

    document.getElementById('refresh-btn')?.addEventListener('click', () => fetchEmails(currentPage));

    document.getElementById('max-emails')?.addEventListener('change', () => {
        closeEmailModal();
        fetchEmails(1);
    });

    document.getElementById('inbox-search')?.addEventListener('input', (e) => {
        searchQuery = e.target.value || '';
        renderEmailList();
    });

    document.querySelectorAll('[data-page-dir]').forEach(btn => {
        btn.addEventListener('click', () => loadPage(btn.getAttribute('data-page-dir')));
    });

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

            const heading = document.getElementById('folder-heading');
            if (heading) {
                heading.textContent = CATEGORY_LABELS[currentCategory] || currentCategory;
            }

            closeBulkWorkspace();
            closeEmailModal();
            fetchEmails(1);
        });
    });
}
