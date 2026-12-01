// The user's notification choices. Saved on this device only.

import { DEFAULT_ALL_DAY_TIME, NOTIFICATION_KINDS } from '../utils/reminders.js';

export const PREFS_KEY = 'tsa-hub-notification-prefs';

export function defaultPrefs() {
    return {
        enabled: true,
        kinds: Object.fromEntries(NOTIFICATION_KINDS.map((k) => [k, true])),
        allDayTime: DEFAULT_ALL_DAY_TIME,
    };
}

export const isClockTime = (value) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

// Each field is checked on its own, so one bad value costs only that value.
export function parsePrefs(raw) {
    let saved = null;
    try { saved = JSON.parse(raw); } catch { /* use the defaults */ }
    const prefs = defaultPrefs();
    if (!saved || typeof saved !== 'object') return prefs;
    if (saved.enabled === false) prefs.enabled = false;
    for (const kind of NOTIFICATION_KINDS) if (saved.kinds?.[kind] === false) prefs.kinds[kind] = false;
    if (isClockTime(saved.allDayTime)) prefs.allDayTime = saved.allDayTime;
    return prefs;
}

// Kept in memory too, so a choice still holds if storage cannot be written.
let unsaved = null;

export function loadPrefs() {
    if (unsaved) return unsaved;
    try {
        return parsePrefs(localStorage.getItem(PREFS_KEY));
    } catch {
        return defaultPrefs();
    }
}

export function savePrefs(prefs) {
    try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
        unsaved = null;
        return true;
    } catch {
        unsaved = prefs;
        return false;
    }
}
