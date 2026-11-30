// The saved preferences and saved events (localStorage). Kept apart from the
// React context so that reading a damaged value can be tested on its own.

export const STATE_KEY = 'tsa-hub-state-v1';

// No accounts. Everything lives locally on the device.
// `prefs` holds the small set of user-chosen preferences (name, state, ...).
// `theme` is 'dark' | 'light' and is applied to <html data-theme>.
export const EMPTY_STATE = {
    prefs: { name: '', state: '' },
    theme: 'dark',
    myEvents: [],
    coachCount: 0,
    // Home "Quick Actions" customization: null means "use the default 9"
    // (src/data/quickActions.js); once set, an ordered array of registry ids.
    quickActions: null,
};

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// Every field is checked on its own, so one bad value (a cut-off write, an old
// shape) costs only that value instead of crashing the app or wiping the rest.
export function parseState(raw) {
    let saved;
    try { saved = JSON.parse(raw); } catch { return EMPTY_STATE; }
    if (!isObject(saved)) return EMPTY_STATE;
    // Drop data from the removed project-management features.
    for (const key of ['tasks', 'checklists', 'notes', 'meetings', 'teamMembers']) delete saved[key];
    return {
        ...EMPTY_STATE,
        ...saved,
        theme: saved.theme === 'light' ? 'light' : 'dark',
        prefs: { ...EMPTY_STATE.prefs, ...(isObject(saved.prefs) ? saved.prefs : {}) },
        myEvents: Array.isArray(saved.myEvents) ? [...new Set(saved.myEvents.filter((id) => id != null))] : [],
        coachCount: Number.isFinite(saved.coachCount) ? saved.coachCount : 0,
        quickActions: Array.isArray(saved.quickActions) ? saved.quickActions : null,
    };
}

export function loadState() {
    try {
        const raw = localStorage.getItem(STATE_KEY);
        return raw ? parseState(raw) : EMPTY_STATE;
    } catch {
        return EMPTY_STATE;
    }
}
