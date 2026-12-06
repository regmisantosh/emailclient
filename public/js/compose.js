import { lockPinGate } from './auth.js';

let cachedSenderDefaults = { senderName: '', senderEmail: '', senderAliases: [], supportsCategories: true };

export function getSenderDefaults() {
    return {
        ...cachedSenderDefaults,
        senderAliases: [...cachedSenderDefaults.senderAliases]
    };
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

        applySenderDefaults();

        const categorySwitch = document.querySelector('.category-switch');
        if (categorySwitch) {
            categorySwitch.style.display = cachedSenderDefaults.supportsCategories ? 'inline-flex' : 'none';
        }
    } catch (error) {
        console.error('Failed to load sender defaults:', error);
    }
}

export function initComposeForm() {
    const form = document.getElementById('send-form');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const submitBtn = form.querySelector('button[type="submit"]');
        const btnText = submitBtn.querySelector('.btn-text');
        const btnLoader = submitBtn.querySelector('.btn-loader');
        const resultDiv = document.getElementById('send-result');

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
                headers: { 'Content-Type': 'application/json' },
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
                form.reset();
                applySenderDefaults();
            } else {
                resultDiv.className = 'result error';
                resultDiv.textContent = `❌ Error: ${result.error}`;
            }
        } catch (error) {
            resultDiv.className = 'result error';
            resultDiv.textContent = `❌ Network error: ${error.message}`;
        } finally {
            submitBtn.disabled = false;
            btnText.style.display = 'inline';
            btnLoader.style.display = 'none';
            resultDiv.style.display = 'block';
        }
    });
}
