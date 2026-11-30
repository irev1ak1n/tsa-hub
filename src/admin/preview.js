import { PREVIEW_KEY, PREVIEW_PARAM } from '../cms/preview.js';

export function openPreview(documentKey, body, route) {
    localStorage.setItem(PREVIEW_KEY, JSON.stringify({ at: Date.now(), key: documentKey, body }));
    const [path, hash] = String(route || '/').split('#');
    window.open(`${path}?${PREVIEW_PARAM}=1${hash ? `#${hash}` : ''}`, '_blank', 'noopener');
}
