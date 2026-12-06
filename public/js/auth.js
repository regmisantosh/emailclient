export function lockPinGate(message = 'Session expired. Enter your 6-digit PIN.') {
    const overlay = document.getElementById('pin-overlay');
    const pinInput = document.getElementById('pin-input');
    const pinStatus = document.getElementById('pin-status');
    const shell = document.getElementById('app-shell');
    if (!overlay) return;

    overlay.classList.remove('pin-overlay-hidden');
    overlay.style.display = 'flex';
    document.body.classList.add('locked');
    shell?.classList.add('blurred');

    if (pinStatus) {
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
    const pinCard = document.getElementById('pin-card');
    const pinInput = document.getElementById('pin-input');
    const pinSubmit = document.getElementById('pin-submit');
    const pinStatus = document.getElementById('pin-status');
    const shell = document.getElementById('app-shell');

    if (!overlay || !pinInput || !pinSubmit || !pinStatus) {
        return;
    }

    const setStatus = (text, tone = 'info') => {
        pinStatus.textContent = text;
        pinStatus.setAttribute('data-tone', tone);
    };

    const shakeCard = () => {
        if (!pinCard) return;
        pinCard.classList.remove('pin-shake');
        void pinCard.offsetWidth;
        pinCard.classList.add('pin-shake');
    };

    const revealApp = () => {
        overlay.classList.add('pin-overlay-hidden');
        document.body.classList.remove('locked');
        shell?.classList.remove('blurred');
        setTimeout(() => {
            overlay.style.display = 'none';
        }, 200);
        if (typeof onAuthenticated === 'function') {
            onAuthenticated();
        }
    };

    const attemptSubmit = async () => {
        const pin = (pinInput.value || '').trim();

        if (!/^\d{6}$/.test(pin)) {
            setStatus('Enter a 6-digit numeric PIN.', 'warn');
            shakeCard();
            return;
        }

        pinSubmit.disabled = true;
        setStatus('Verifying...', 'info');

        try {
            const res = await fetch('/api/pin-verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ pin })
            });

            const data = await res.json();

            if (res.ok && data.success) {
                setStatus('Unlocked', 'success');
                revealApp();
            } else {
                setStatus(data.error || 'Incorrect PIN. Please try again.', 'error');
                shakeCard();
            }
        } catch (error) {
            setStatus(error.message || 'Unable to verify PIN.', 'error');
            shakeCard();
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
    shell?.classList.add('blurred');
    overlay.style.display = 'flex';
    pinInput.focus();
}
