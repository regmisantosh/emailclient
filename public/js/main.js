import { initPinGate } from './auth.js';
import { initBulkMail } from './bulk.js';
import {
    closeComposeModal,
    initComposeForm,
    isComposeOpen,
    loadSenderDefaults,
    openComposeModal
} from './compose.js';
import { fetchEmails, initInbox, stepSelectedEmail } from './inbox.js';
import { initEmailModal } from './modal.js';
import { initReplyFeature } from './reply.js';
import { initThemeToggle } from './theme.js';

function isTypingInField(target) {
    if (!target) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function initKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
        if (document.body.classList.contains('locked')) return;

        if (e.key === 'Escape') {
            if (isComposeOpen()) {
                closeComposeModal();
                return;
            }
            document.getElementById('app-shell')?.classList.remove('reading-open');
            return;
        }

        if (isTypingInField(e.target) || e.metaKey || e.ctrlKey || e.altKey) {
            return;
        }

        const key = e.key.toLowerCase();
        if (key === 'c') {
            e.preventDefault();
            openComposeModal();
        } else if (key === 'r') {
            e.preventDefault();
            fetchEmails(1);
        } else if (key === 'j') {
            e.preventDefault();
            stepSelectedEmail(1);
        } else if (key === 'k') {
            e.preventDefault();
            stepSelectedEmail(-1);
        }
    });
}

window.addEventListener('DOMContentLoaded', () => {
    initThemeToggle();
    initComposeForm();
    initInbox();
    initEmailModal();
    initReplyFeature();
    initBulkMail();
    initKeyboardShortcuts();

    initPinGate(async () => {
        await loadSenderDefaults();
        fetchEmails(1);
    });
});
