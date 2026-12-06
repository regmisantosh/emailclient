const HUMILIATION_VARIANTS = [
    { className: 'humiliate-glitch', message: 'ACCESS DENIED — SYSTEM LAUGHS IN ANSI.' },
    { className: 'humiliate-shake', message: 'WRONG CODE. SHAKE IT OFF, ROOKIE.' },
    { className: 'humiliate-warp', message: 'NOPE. THE MAINFRAME MOCKS YOU.' },
    { className: 'humiliate-flash', message: 'DENIED. TRY AGAIN, TIME TRAVELER.' },
    { className: 'humiliate-tilt', message: 'INCORRECT. YOUR SKILLZ ARE WEAK.' }
];

export function lockPinGate(message = 'Session expired. Enter your 6-digit pin.') {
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

export async function initPinGate(onAuthenticated) {
    const overlay = document.getElementById('pin-overlay');
    const pinInput = document.getElementById('pin-input');
    const pinSubmit = document.getElementById('pin-submit');
    const pinStatus = document.getElementById('pin-status');
    const container = document.querySelector('.container');

    if (!overlay || !pinInput || !pinSubmit || !pinStatus) {
        return;
    }

    const clearHumiliations = () => {
        HUMILIATION_VARIANTS.forEach(v => overlay.classList.remove(v.className));
    };

    const setStatus = (text, tone = 'info') => {
        pinStatus.textContent = text;
        pinStatus.setAttribute('data-tone', tone);
    };

    const triggerHumiliation = (errMessage) => {
        clearHumiliations();
        const pick = HUMILIATION_VARIANTS[Math.floor(Math.random() * HUMILIATION_VARIANTS.length)];
        overlay.classList.add(pick.className);
        setStatus(pick.message + (errMessage ? ` (${errMessage})` : ''), 'error');
    };

    const revealApp = () => {
        overlay.classList.add('pin-overlay-hidden');
        document.body.classList.remove('locked');
        if (container) {
            container.classList.remove('blurred');
        }
        if (typeof onAuthenticated === 'function') {
            onAuthenticated();
        }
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

    document.body.classList.add('locked');
    if (container) {
        container.classList.add('blurred');
    }
    overlay.style.display = 'flex';
    pinInput.focus();
}
