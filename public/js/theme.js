const THEME_KEY = 'myownmail_theme';

function getSystemTheme() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light';
}

function applyTheme(theme) {
    const resolved = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', resolved);

    const toggle = document.getElementById('theme-toggle');
    if (toggle) {
        toggle.checked = resolved === 'dark';
    }
}

export function initThemeToggle() {
    const toggle = document.getElementById('theme-toggle');
    const saved = localStorage.getItem(THEME_KEY);
    applyTheme(saved || getSystemTheme());

    toggle?.addEventListener('change', () => {
        const nextTheme = toggle.checked ? 'dark' : 'light';
        localStorage.setItem(THEME_KEY, nextTheme);
        applyTheme(nextTheme);
    });

    // Follow OS theme changes automatically if user hasn't picked a manual override
    const media = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');
    media?.addEventListener('change', (e) => {
        if (!localStorage.getItem(THEME_KEY)) {
            applyTheme(e.matches ? 'dark' : 'light');
        }
    });
}
