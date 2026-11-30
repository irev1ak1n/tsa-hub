// Gets published content to the device.
//
//   1. At launch, the copy saved on the device is applied before the first
//      screen is drawn, so it also works with no connection.
//   2. A small request lists the published versions. Only documents that
//      changed are downloaded, and they are saved on the device.
//   3. Saved changes are applied at moments that cannot disturb the user: at
//      launch, or when the app comes back to the foreground.
//
// With nothing saved and no connection, the content built into the app shows.
// If the content tables are missing or unreachable, nothing changes.

import { applyDocuments, getDocument } from './documents.js';

export const CACHE_PREFIX = 'tsa-hub-cms-v1:';
const INDEX_KEY = `${CACHE_PREFIX}index`;

export function createDelivery({ client, storage, options } = {}) {
    // Versions currently applied to the running app.
    const applied = new Map();

    const read = (key) => {
        try { return JSON.parse(storage.getItem(key)); } catch { return null; }
    };

    const readIndex = () => {
        const index = read(INDEX_KEY);
        return index && typeof index === 'object' && !Array.isArray(index) ? index : {};
    };

    // Applies whatever is saved and differs from what is running.
    function applySaved() {
        const index = readIndex();
        const changes = {};
        const reverted = [...applied.keys()].filter((key) => !(key in index));
        for (const [key, version] of Object.entries(index)) {
            if (applied.get(key) === version) continue;
            const saved = read(CACHE_PREFIX + key);
            if (saved && saved.version === version) changes[key] = saved.body;
        }
        if (!Object.keys(changes).length && !reverted.length) return { changed: false, rejected: [] };
        const result = applyDocuments(changes, reverted, options);
        for (const key of reverted) applied.delete(key);
        // A rejected version is remembered too, so it is not retried each time.
        for (const key of Object.keys(changes)) applied.set(key, index[key]);
        return { changed: result.applied.length > 0, rejected: result.rejected };
    }

    // Downloads new versions into the device cache. Resolves to true when
    // something saved changed. Rejects when the server cannot be reached.
    async function fetchPublished() {
        const list = await client.from('cms_published').select('key,version');
        if (list.error) throw new Error(list.error.message || 'content list failed');
        const rows = (list.data || []).filter((r) => getDocument(r.key) && Number.isInteger(r.version));
        const index = readIndex();
        const next = {};
        const wanted = [];
        for (const row of rows) {
            if (index[row.key] === row.version && read(CACHE_PREFIX + row.key)) next[row.key] = row.version;
            else wanted.push(row.key);
        }
        if (wanted.length) {
            const bodies = await client.from('cms_published').select('key,version,body').in('key', wanted);
            if (bodies.error) throw new Error(bodies.error.message || 'content download failed');
            for (const row of bodies.data || []) {
                try {
                    storage.setItem(CACHE_PREFIX + row.key, JSON.stringify({ version: row.version, body: row.body }));
                    next[row.key] = row.version;
                } catch {
                    // Storage is full: keep whatever was saved before.
                    if (row.key in index) next[row.key] = index[row.key];
                }
            }
        }
        // A document that failed to download keeps its previous saved version.
        for (const key of wanted) if (!(key in next) && key in index) next[key] = index[key];
        // Unpublished documents go back to the bundled content.
        for (const key of Object.keys(index)) {
            if (!rows.some((r) => r.key === key)) {
                try { storage.removeItem(CACHE_PREFIX + key); } catch { /* ignore */ }
            }
        }
        const changed = JSON.stringify(sortKeys(next)) !== JSON.stringify(sortKeys(index));
        if (changed) {
            try { storage.setItem(INDEX_KEY, JSON.stringify(next)); } catch { return false; }
        }
        return changed;
    }

    return {
        applySaved,
        fetchPublished,
        hasSaved: () => Object.keys(readIndex()).length > 0,
    };
}

const sortKeys = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
