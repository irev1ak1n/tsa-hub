// Unfinished work that must survive iOS closing the app: a half-written form or
// quiz. Kept on this device only, never sent anywhere, and dropped once it is
// older than the caller's limit. Writes happen on every change, because iOS can
// end the app without any warning.

const PREFIX = 'tsa-hub-draft:';

export const FORM_DRAFT_MS = 24 * 60 * 60 * 1000;
export const QUIZ_DRAFT_MS = 30 * 24 * 60 * 60 * 1000;

export function saveDraft(name, value) {
    try {
        localStorage.setItem(PREFIX + name, JSON.stringify({ at: Date.now(), value }));
    } catch {
        // Storage full or unavailable: the form still works, it just isn't kept.
    }
}

export function loadDraft(name, maxAgeMs) {
    try {
        const raw = localStorage.getItem(PREFIX + name);
        if (!raw) return null;
        const { at, value } = JSON.parse(raw);
        const age = Date.now() - at;
        // A negative age means the device clock moved back; keep the draft.
        if (typeof at !== 'number' || age > maxAgeMs) {
            clearDraft(name);
            return null;
        }
        return value ?? null;
    } catch {
        clearDraft(name);
        return null;
    }
}

export function clearDraft(name) {
    try { localStorage.removeItem(PREFIX + name); } catch { /* ignore */ }
}

// Expired drafts are removed even if their form is never opened again.
export function pruneDrafts() {
    loadDraft('feedback', FORM_DRAFT_MS);
    loadDraft('report', FORM_DRAFT_MS);
    loadDraft('calendar', FORM_DRAFT_MS);
    loadDraft('recommender', QUIZ_DRAFT_MS);
}
