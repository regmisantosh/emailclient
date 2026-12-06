import { initPinGate } from './auth.js';
import { initComposeForm, loadSenderDefaults } from './compose.js';
import { initInbox } from './inbox.js';
import { initEmailModal } from './modal.js';
import { initReplyFeature } from './reply.js';

function showTab(tabName, triggerBtn) {
    document.querySelectorAll('.tab-content').forEach(tab => {
        tab.classList.remove('active');
    });

    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.classList.remove('active');
    });

    document.getElementById(`${tabName}-tab`)?.classList.add('active');

    const activeBtn = triggerBtn || document.querySelector(`.tab-btn[data-tab="${tabName}"]`);
    activeBtn?.classList.add('active');
}

function initTabsAndShortcuts() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            showTab(btn.getAttribute('data-tab'), btn);
        });
    });

    document.addEventListener('keydown', (e) => {
        if (e.altKey && e.key === 's') {
            e.preventDefault();
            showTab('send');
        }
        if (e.altKey && e.key === 'r') {
            e.preventDefault();
            showTab('receive');
        }
    });
}

window.addEventListener('DOMContentLoaded', () => {
    initTabsAndShortcuts();
    initComposeForm();
    initInbox();
    initEmailModal();
    initReplyFeature();
    initPinGate(loadSenderDefaults);

    console.log('📧 MyOwnMail Web Interface loaded!');
    console.log('💡 Keyboard shortcuts: Alt+S (Send), Alt+R (Receive)');
});
