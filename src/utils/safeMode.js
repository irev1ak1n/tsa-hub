// A way out of a crash that repeats. Downloaded data is applied at every launch,
// so if it is what breaks a screen, reloading alone would break it again. After a
// second crash in one session the downloaded copies are thrown away and the
// content built into the app is used. Only data that can be downloaded again is
// removed. Saved events, the personal calendar, preferences and drafts stay.

const CRASH_KEY = 'tsa-hub-crashes';
const SAFE_KEY = 'tsa-hub-safe-mode';
const DOWNLOADED = ['tsa-hub-cms-v1:', 'tsa-hub-events-cache-v1', 'tsa-hub-cms-preview'];

export function recordCrash({ local, session } = {}) {
    try {
        const store = local || globalThis.localStorage;
        const visit = session || globalThis.sessionStorage;
        const crashes = (Number(visit.getItem(CRASH_KEY)) || 0) + 1;
        visit.setItem(CRASH_KEY, String(crashes));
        if (crashes < 2) return false;
        visit.setItem(SAFE_KEY, '1');
        const keys = Array.from({ length: store.length }, (_, i) => store.key(i));
        for (const key of keys) {
            if (DOWNLOADED.some((prefix) => key.startsWith(prefix))) store.removeItem(key);
        }
        return true;
    } catch {
        return false; // storage unavailable: nothing is saved that could repeat
    }
}

export function inSafeMode(session) {
    try { return (session || globalThis.sessionStorage).getItem(SAFE_KEY) === '1'; } catch { return false; }
}
