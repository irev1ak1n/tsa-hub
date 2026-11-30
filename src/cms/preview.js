// "Preview" in the admin: the unpublished document is handed to the app in
// another tab of the same browser through this site's own storage, which no
// other site can write. It is validated like published content, expires
// quickly, and changes nothing for anyone else. Not available in the iOS app.

export const PREVIEW_KEY = 'tsa-hub-cms-preview';
export const PREVIEW_PARAM = 'cmsPreview';
export const PREVIEW_MS = 30 * 60 * 1000;

export function readPreview({ search, storage, now = Date.now() }) {
    if (!new URLSearchParams(search).has(PREVIEW_PARAM)) return null;
    try {
        const saved = JSON.parse(storage.getItem(PREVIEW_KEY));
        if (!saved || now - saved.at > PREVIEW_MS) return null;
        return { key: saved.key, body: saved.body };
    } catch { return null; }
}
