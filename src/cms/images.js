import { MEDIA } from '../data/media.js';

// A published photo, else the one built into the app, else (for a new officer)
// an uploaded picture named directly in the record.
export function officerPhoto(bundled, name) {
    return MEDIA.officers[name] || bundled[name] || (/^https:\/\//.test(name || '') ? name : undefined);
}
