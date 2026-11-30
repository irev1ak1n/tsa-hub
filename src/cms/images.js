import { MEDIA } from '../data/media.js';

// A replaced picture lives on the server. If it cannot load (offline and not
// yet cached, or deleted from the library), the built-in one is shown instead.
export const fallbackTo = (bundled) => (event) => {
    const img = event.currentTarget;
    if (!bundled || img.dataset.fallback) return;
    img.dataset.fallback = '1';
    img.src = bundled;
};

// A published photo, else the one built into the app, else (for a new officer)
// an uploaded picture named directly in the record.
export function officerPhoto(bundled, name) {
    return MEDIA.officers[name] || bundled[name] || (/^https:\/\//.test(name || '') ? name : undefined);
}
