import { lockPinGate } from './auth.js';
import { openEmailModal } from './modal.js';
import { escapeHtml, formatDate } from './utils.js';

let currentPage = 1;
let totalPages = 1;
let currentCategory = 'primary';
let loadedEmails = [];

function updatePagination(page, pagesCount, totalEmails) {
    const paginationTop = document.getElementById('pagination-top');
    const paginationBottom = document.getElementById('pagination-bottom');

    if (pagesCount <= 1) {
        paginationTop.style.display = 'none';
        paginationBottom.style.display = 'none';
        return;
    }

    paginationTop.style.display = 'flex';
    paginationBottom.style.display = 'flex';

    const pageInfo = `Page ${page} of ${pagesCount} (${totalEmails} total emails)`;
    document.getElementById('page-info').textContent = pageInfo;
    document.getElementById('page-info-bottom').textContent = pageInfo;

    document.getElementById('prev-btn').disabled = page <= 1;
    document.getElementById('next-btn').disabled = page >= pagesCount;
    document.getElementById('prev-btn-bottom').disabled = page <= 1;
    document.getElementById('next-btn-bottom').disabled = page >= pagesCount;
}

function renderEmailList(emailList) {
    if (loadedEmails.length === 0) {
        emailList.innerHTML = `<p class="placeholder">📭 No emails found in ${escapeHtml(currentCategory)}</p>`;
        return;
    }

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

export async function fetchEmails(page = 1) {
    const emailList = document.getElementById('email-list');
    const fetchText = document.getElementById('fetch-text');
    const fetchLoader = document.getElementById('fetch-loader');
    const maxEmails = document.getElementById('max-emails').value;

    currentPage = page;
    fetchText.style.display = 'none';
    fetchLoader.style.display = 'inline';

    try {
        const query = new URLSearchParams({
            maxEmails,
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
            updatePagination(result.page, result.totalPages, result.total);
            renderEmailList(emailList);
        } else {
            loadedEmails = [];
            emailList.innerHTML = `<p class="placeholder error">❌ Error: ${escapeHtml(result.error)}</p>`;
        }
    } catch (error) {
        loadedEmails = [];
        emailList.innerHTML = `<p class="placeholder error">❌ Network error: ${escapeHtml(error.message)}</p>`;
    } finally {
        fetchText.style.display = 'inline';
        fetchLoader.style.display = 'none';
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
        fetchEmails(newPage);
        document.getElementById('email-list')?.scrollIntoView({ behavior: 'smooth' });
    }
}

export function initInbox() {
    const emailList = document.getElementById('email-list');
    emailList?.addEventListener('click', (e) => {
        const item = e.target.closest('.email-item');
        if (!item) return;
        const index = parseInt(item.getAttribute('data-email-index'), 10);
        if (!Number.isNaN(index) && loadedEmails[index]) {
            openEmailModal(loadedEmails[index]);
        }
    });

    document.getElementById('refresh-btn')?.addEventListener('click', () => fetchEmails(1));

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
            fetchEmails(1);
        });
    });
}
