// Pure helpers for the editor: reading and changing a document without touching
// the original, labelling fields and comparing versions.

import { isImageField, isRouteField, isUrlField } from '../cms/validate.js';

export const getAt = (value, path) => path.reduce((v, key) => v?.[key], value);

export function setAt(value, path, next) {
    if (!path.length) return next;
    const [head, ...rest] = path;
    const copy = Array.isArray(value) ? [...value] : { ...value };
    copy[head] = setAt(value?.[head], rest, next);
    return copy;
}

export function removeAt(value, path) {
    const parent = path.slice(0, -1);
    const key = path[path.length - 1];
    const target = getAt(value, parent);
    if (Array.isArray(target)) return setAt(value, parent, target.filter((_, i) => i !== key));
    const copy = { ...target };
    delete copy[key];
    return setAt(value, parent, copy);
}

export function moveItem(list, from, to) {
    if (to < 0 || to >= list.length || from === to) return list;
    const copy = [...list];
    copy.splice(to, 0, copy.splice(from, 1)[0]);
    return copy;
}

const WORDS = { to: 'Opens page', url: 'Web address', href: 'Web address', desc: 'Description', img: 'Image', id: 'ID (fixed)' };

export function humanize(key) {
    if (typeof key === 'number') return `Item ${key + 1}`;
    if (WORDS[key]) return WORDS[key];
    const spaced = String(key).replace(/^n(?=\d)/, '').replace(/[-_]+/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').trim();
    if (/^[A-Z0-9 ]+$/.test(spaced)) return spaced.charAt(0) + spaced.slice(1).toLowerCase();
    return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function itemTitle(item, index) {
    if (typeof item === 'string') return item.slice(0, 70) || `Item ${index + 1}`;
    const text = item && (item.title || item.name || item.label || item.heading || item.question || item.role || item.text || item.group || item.id);
    return typeof text === 'string' && text ? text.slice(0, 70) : `Item ${index + 1}`;
}

export const isFixedField = (key) => key === 'id' || key === '$ref';

export function fieldKind(key, value, path) {
    if (isImageField(key)) return 'image';
    if (path[0] === 'MEDIA') return 'image';
    if (isRouteField(key)) return 'route';
    if (isUrlField(key) || path[0] === 'LINKS') return 'url';
    if (/date$/i.test(key) && /^(\d{4}-\d\d-\d\d)?$/.test(value || '')) return 'date';
    return String(value ?? '').length > 70 || String(value ?? '').includes('\n') ? 'long' : 'short';
}

// An empty copy of an item, used when adding to a list. Switches and numbers
// keep their values; identifiers get a new unique one.
export function blankLike(sample, takenIds = [], seed = Date.now()) {
    if (Array.isArray(sample)) return [];
    if (sample && typeof sample === 'object') {
        if (sample.$ref) return { ...sample };
        const out = {};
        for (const [key, value] of Object.entries(sample)) {
            if (key === 'id' || key === 'key') {
                let n = seed.toString(36);
                while (takenIds.includes(`new-${n}`)) n += 'x';
                out[key] = `new-${n}`;
            } else if (['icon', 'type', 'kind', 'category', 'iconColor', 'role', 'to', 'route', 'source'].includes(key)) out[key] = JSON.parse(JSON.stringify(value));
            else out[key] = blankLike(value, takenIds, seed);
        }
        return out;
    }
    return typeof sample === 'string' ? '' : sample;
}

// A readable list of what differs between two versions, for review.
export function describeChanges(before, after, limit = 200) {
    const changes = [];
    (function walk(a, b, path) {
        if (changes.length >= limit || JSON.stringify(a) === JSON.stringify(b)) return;
        const bothArrays = Array.isArray(a) && Array.isArray(b);
        const bothRecords = a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b);
        if (bothArrays || bothRecords) {
            const keys = bothArrays ? [...Array(Math.max(a.length, b.length)).keys()] : [...new Set([...Object.keys(a), ...Object.keys(b)])];
            for (const key of keys) walk(a[key], b[key], [...path, key]);
            return;
        }
        changes.push({ path: path.map(humanize).join(' › '), before: a, after: b });
    })(before, after, []);
    return changes;
}
