// Turns registered content into stored JSON and back, checks it, and applies it.

import { DOCUMENTS, reindexAll } from './registry.js';
import { toAssetRef, fromAssetRef } from './assets.js';
import { replaceInPlace } from './merge.js';
import { validateAgainst } from './validate.js';

const byKey = new Map(DOCUMENTS.map((d) => [d.key, d]));
export const getDocument = (key) => byKey.get(key) || null;

// A list that belongs to another document (the officers shown inside the 2026
// guide) is stored as a reference, so there is only one copy to edit.
const sharedOwners = new Map();
for (const d of DOCUMENTS) for (const [name, root] of Object.entries(d.roots)) sharedOwners.set(root, `${d.key}#${name}`);
const sharedTargets = new Map([...sharedOwners].map(([root, ref]) => [ref, root]));

function encode(value, isRoot) {
    if (!isRoot && sharedOwners.has(value)) return { $ref: sharedOwners.get(value) };
    if (Array.isArray(value)) return value.map((v) => encode(v, false));
    if (value && typeof value === 'object') {
        const out = {};
        for (const key of Object.keys(value)) {
            const v = value[key];
            if (v !== undefined && typeof v !== 'function') out[key] = encode(v, false);
        }
        return out;
    }
    return toAssetRef(value);
}

function serializeLive(d) {
    return Object.fromEntries(Object.entries(d.roots).map(([name, root]) => [name, encode(root, true)]));
}

// The content as built into this version of the app, taken before anything
// published is applied.
const bundled = new Map(DOCUMENTS.map((d) => [d.key, JSON.stringify(serializeLive(d))]));
export const bundledBody = (key) => (bundled.has(key) ? JSON.parse(bundled.get(key)) : null);

export const STORAGE_PATH = '/storage/v1/object/public/cms-media/';

// Uploaded pictures must come from this project's own media bucket.
export function isMediaUrl(value, supabaseUrl) {
    if (value === '') return true;
    const base = String(supabaseUrl || '').replace(/\/+$/, '');
    return !!base && value.startsWith(`${base}${STORAGE_PATH}`) && !/[\s"<>\\]|\.\./.test(value);
}

const mediaUrlDefault = () => import.meta.env?.VITE_SUPABASE_URL;

const idsOf = (list) => list.map((x) => x?.id ?? x?.key).filter((x) => x !== undefined).sort().join('|');

export function validateDocument(key, body, { supabaseUrl = mediaUrlDefault() } = {}) {
    const d = byKey.get(key);
    if (!d) return ['unknown document'];
    const template = bundledBody(key);
    const options = {
        ownImage: (v) => isMediaUrl(v, supabaseUrl),
        allLinks: !!d.linksOnly,
        optionalFields: d.optionalFields,
        ...(d.media ? { imageField: (v) => isMediaUrl(v, supabaseUrl) } : {}),
    };
    const errors = validateAgainst(body, template, options);
    if (errors.length) return errors;
    if (d.fixedIds) {
        // The app's scoring code relies on these identifiers.
        for (const [name, list] of Object.entries(template)) {
            if (Array.isArray(list) && idsOf(list) !== idsOf(body[name] || [])) errors.push(`${name}: choices can be reworded and reordered, not added or removed`);
            if (!Array.isArray(list) && Object.keys(list).sort().join('|') !== Object.keys(body[name] || {}).sort().join('|')) errors.push(`${name}: entries cannot be added or removed`);
        }
    }
    if (d.legal && (!String(body.doc?.body || '').trim() || !String(body.doc?.title || '').trim())) errors.push('a legal document needs a title and text');
    return errors;
}

// Spaces at either end of a label join it to its neighbours ("Step " + 2). An
// edit keeps them even if the editor trimmed the text.
export function keepEdges(next, original) {
    if (typeof next !== 'string' || typeof original !== 'string' || !next.trim()) return next;
    return original.match(/^\s*/)[0] + next.trim() + original.match(/\s*$/)[0];
}

function decode(value) {
    if (Array.isArray(value)) return value.map(decode);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, decode(v)]));
    return fromAssetRef(value);
}

// Writes decoded values into a live object, leaving shared references alone.
function applyRoot(target, next) {
    const kept = [];
    const strip = (live, value) => {
        if (value && typeof value === 'object' && value.$ref) {
            const shared = sharedTargets.get(value.$ref);
            kept.push(shared);
            return shared;
        }
        if (Array.isArray(value)) return value.map((v, i) => strip(live?.[i], v));
        if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, strip(live?.[k], v)]));
        return value;
    };
    const prepared = strip(target, next);
    const shared = new Set(kept);
    // Assign shared lists by reference; merge everything else in place.
    const assign = (live, value) => {
        if (Array.isArray(live)) return replaceInPlace(live, value);
        for (const [k, v] of Object.entries(value)) {
            if (shared.has(v)) live[k] = v;
            else if (live[k] && typeof live[k] === 'object' && v && typeof v === 'object' && Array.isArray(live[k]) === Array.isArray(v)) {
                if (shared.has(live[k])) live[k] = JSON.parse(JSON.stringify(v));
                else assign(live[k], v);
            } else live[k] = v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v;
        }
        for (const k of Object.keys(live)) if (!(k in value)) delete live[k];
        return live;
    };
    assign(target, prepared);
}

function write(d, body) {
    for (const [name, root] of Object.entries(d.roots)) {
        if (!(name in body)) continue;
        const next = decode(body[name]);
        if (d.key.startsWith('ui/')) {
            const original = bundledBody(d.key)[name];
            for (const k of Object.keys(next)) next[k] = keepEdges(next[k], original[k]);
        }
        applyRoot(root, next);
    }
}

// Installed apps and published content change at different times. For documents
// that are flat sets of named fields, a field this version added keeps its
// built-in value, and a field it does not know is ignored, so one new label
// never costs every other edit in the document.
const FIELD_SETS = (key) => key.startsWith('ui/') || key.startsWith('legal/') || key === 'data/links' || key === 'media/app';
const isRecord = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

export function conform(body, template) {
    if (!isRecord(body) || !isRecord(template)) return body;
    if (!Object.keys(template).length) return body; // a lookup table: any entry
    return Object.fromEntries(Object.keys(template).map((k) => [k, k in body ? conform(body[k], template[k]) : template[k]]));
}

// Applies published bodies, and puts the bundled text back for the keys in
// `reverted`. Invalid documents are skipped. Returns what was changed.
export function applyDocuments(published, reverted = [], options) {
    const applied = [];
    const rejected = [];
    for (const key of reverted) {
        const d = byKey.get(key);
        if (!d) continue;
        write(d, bundledBody(key));
        applied.push(key);
    }
    for (const [key, received] of Object.entries(published)) {
        const d = byKey.get(key);
        if (!d) continue; // content for a newer app version
        const body = FIELD_SETS(key) ? conform(received, bundledBody(key)) : received;
        const errors = validateDocument(key, body, options);
        if (errors.length) { rejected.push({ key, errors }); continue; }
        write(d, body);
        applied.push(key);
    }
    if (applied.length) reindexAll();
    return { applied, rejected };
}

export const currentBody = (key) => (byKey.has(key) ? serializeLive(byKey.get(key)) : null);

export { DOCUMENTS };
