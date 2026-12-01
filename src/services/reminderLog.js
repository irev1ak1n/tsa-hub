// When each reminder was set to fire, saved on this device. It holds item ids,
// dates and times only. It stops a reminder that already fired from being
// scheduled again when the same wall-clock time comes round later, for example
// after flying west.

export const LOG_KEY = 'tsa-hub-reminder-log';

export function readLog() {
    try {
        const saved = JSON.parse(localStorage.getItem(LOG_KEY));
        return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
    } catch {
        return {};
    }
}

export function writeLog(log) {
    try { localStorage.setItem(LOG_KEY, JSON.stringify(log)); } catch { /* best effort */ }
}
