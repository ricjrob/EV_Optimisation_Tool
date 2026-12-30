// Top-level screens: the site appraisal form, the recommendation and the detailed workings.
const VIEW_IDS = {
    appraisal: 'view-appraisal',
    recommendation: 'view-recommendation',
    saved: 'view-saved',
    detailed: 'view-detailed'
};

const shownHandlers = new Map();
let currentView = 'appraisal';

export function getCurrentView() {
    return currentView;
}

// Registers a callback run each time the named view is shown
export function onViewShown(name, handler) {
    shownHandlers.set(name, handler);
}

export function showView(name) {
    if (!VIEW_IDS[name]) {
        return;
    }
    currentView = name;
    Object.entries(VIEW_IDS).forEach(([view, id]) => {
        document.getElementById(id).classList.toggle('hidden', view !== name);
    });
    document.querySelectorAll('[data-nav-view]').forEach(button => {
        if (button.dataset.navView === name) {
            button.setAttribute('aria-current', 'page');
        } else {
            button.removeAttribute('aria-current');
        }
    });
    window.scrollTo(0, 0);
    shownHandlers.get(name)?.();
    // Move focus to the new screen's heading so keyboard and screen reader users follow
    document.getElementById(VIEW_IDS[name]).querySelector('h1')?.focus({ preventScroll: true });
}

// Enables or disables the header link (and in-page links) to a view
export function setViewAvailable(name, available) {
    document.querySelectorAll(`[data-nav-view="${name}"], [data-go-view="${name}"]`).forEach(button => {
        button.disabled = !available;
    });
}

export function initViews() {
    document.querySelectorAll('[data-nav-view], [data-go-view]').forEach(button => {
        button.addEventListener('click', () => showView(button.dataset.navView || button.dataset.goView));
    });
    setViewAvailable('recommendation', false);
}
