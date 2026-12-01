// The one rule for what published content may look like. The bundled content is
// the template: a published document must have the same shape. It is checked by
// the admin before saving and again by the app before using it, so a bad or
// hostile document is ignored instead of breaking a page. Content is only ever
// data: nothing here is evaluated or rendered as HTML.

export const MAX_DOCUMENT_BYTES = 900 * 1024;
const MAX_DEPTH = 14;
const MAX_STRING = 100000;
const MAX_ITEMS = 3000;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// Field names that hold a web address or an in-app address.
export const isUrlField = (key) => /^(url|href|src|website|directory)$/i.test(key) || /(Url|Href|URL)$/.test(key);
export const isImageField = (key) => /^(img|image|photo|banner)$/i.test(key);
// Any spelling a browser loads from somewhere else, including protocol-relative
// addresses, backslash forms and "https:host/x".
const LEAVES_THE_APP = /:\/\/|^\s*(?:https?:|[\\/]{2})/i;
const LOOKS_LIKE_ADDRESS = /^\s*[a-z][a-z0-9+.-]*:\/\/\S*$/i;
export const isRouteField = (key) => key === 'to' || key === 'route';

export function isSafeContentUrl(value) {
    if (value === '') return true;
    if (/[\u0000-\u0020\u007f<>"\\]/.test(value.trim())) return false;
    if (value.startsWith('/')) return !value.startsWith('//');
    if (value.startsWith('#')) return true;
    if (/^(mailto|tel):[^/]/i.test(value)) return true;
    if (value.startsWith('asset:')) return true;
    try {
        const url = new URL(value);
        return url.protocol === 'https:' && !url.username && !url.password;
    } catch { return false; }
}

export const isAppRoute = (value) => value === '' || (/^\/[A-Za-z0-9\-._~/#?=&%]*$/.test(value) && !value.startsWith('//'));

// Inline editorial links must never be able to run script.
const SCRIPTY = /^\s*(javascript|vbscript|data)\s*:/i;

// What the bundled content shows about one position: every type seen there, the
// keys objects use, and the template for array items or map values. Built from
// all sibling items, so optional fields are known.
export function shapeOf(samples) {
    const shape = { types: new Set(), keys: null, items: null, isMap: false, optional: new Set() };
    const objects = [];
    const arrayItems = [];
    for (const v of samples) {
        if (v === null) shape.types.add('null');
        else if (Array.isArray(v)) { shape.types.add('array'); arrayItems.push(...v); }
        else if (isObject(v)) { shape.types.add('object'); objects.push(v); }
        else if (v !== undefined) shape.types.add(typeof v);
    }
    if (shape.types.has('array')) shape.items = arrayItems.length ? shapeOf(arrayItems) : null;
    if (objects.length) {
        const names = new Set(objects.flatMap((o) => Object.keys(o)));
        shape.keys = new Map([...names].map((k) => [k, shapeOf(objects.filter((o) => k in o).map((o) => o[k]))]));
        for (const k of names) if (!objects.every((o) => k in o)) shape.optional.add(k);
    }
    return shape;
}

// A "map" is an object used as a lookup table (many entries of one kind, such
// as guidance keyed by event id). New keys are allowed there.
function asMap(shape) {
    if (!shape.keys || shape.keys.size < 4) return null;
    const children = [...shape.keys.values()];
    const same = children.every((c) => c.types.size === 1 && c.types.has('object'))
        || children.every((c) => c.types.size === 1 && c.types.has('array'));
    if (!same) return null;
    if (shape.mapShape === undefined) {
        const merged = { types: new Set(children[0].types), keys: null, items: null, optional: new Set() };
        if (merged.types.has('object')) {
            const names = new Set(children.flatMap((c) => [...(c.keys?.keys() || [])]));
            merged.keys = new Map([...names].map((k) => [k, unite(children.map((c) => c.keys?.get(k)).filter(Boolean))]));
            for (const k of names) if (!children.every((c) => c.keys?.has(k) && !c.optional.has(k))) merged.optional.add(k);
        } else {
            merged.items = unite(children.map((c) => c.items).filter(Boolean));
        }
        shape.mapShape = merged;
    }
    return shape.mapShape;
}

function unite(shapes) {
    if (!shapes.length) return null;
    const out = { types: new Set(shapes.flatMap((s) => [...s.types])), keys: null, items: null, optional: new Set() };
    const names = new Set(shapes.flatMap((s) => [...(s.keys?.keys() || [])]));
    if (names.size) {
        out.keys = new Map([...names].map((k) => [k, unite(shapes.map((s) => s.keys?.get(k)).filter(Boolean))]));
        const withKeys = shapes.filter((s) => s.keys);
        for (const k of names) if (!withKeys.every((s) => s.keys.has(k) && !s.optional.has(k))) out.optional.add(k);
    }
    out.items = unite(shapes.map((s) => s.items).filter(Boolean));
    return out;
}

function check(value, shape, path, key, errors, depth, options) {
    if (errors.length > 20) return;
    if (depth > MAX_DEPTH) { errors.push(`${path}: nested too deeply`); return; }

    const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
    if (!['null', 'array', 'object', 'string', 'number', 'boolean'].includes(type)) { errors.push(`${path}: unsupported value`); return; }
    if (shape && !shape.types.has(type) && !(type === 'null' && shape.types.has('string')) && !(type === 'string' && shape.types.has('null'))) {
        errors.push(`${path}: expected ${[...shape.types].join(' or ')}, got ${type}`);
        return;
    }

    if (type === 'string') {
        if (value.length > MAX_STRING) errors.push(`${path}: too long`);
        else if (isRouteField(key) && !isAppRoute(value)) errors.push(`${path}: must be an in-app address starting with /`);
        // Address fields, and anything written like a web address wherever it is.
        else if ((options.allLinks || isUrlField(key) || LOOKS_LIKE_ADDRESS.test(value)) && !isSafeContentUrl(value)) errors.push(`${path}: link must be https, mailto, tel or an in-app address`);
        // Pictures named in content must be our own uploads, never another site's
        // (which could be used to track readers).
        else if (isImageField(key) && LEAVES_THE_APP.test(value) && options.ownImage && !options.ownImage(value)) errors.push(`${path}: image must be uploaded to the content library`);
        else if (SCRIPTY.test(value)) errors.push(`${path}: script links are not allowed`);
        else if (options.imageField && !options.imageField(value)) errors.push(`${path}: image must be uploaded to the content library`);
        return;
    }
    if (type === 'number' && !Number.isFinite(value)) { errors.push(`${path}: not a number`); return; }
    if (type === 'array') {
        if (value.length > MAX_ITEMS) { errors.push(`${path}: too many items`); return; }
        value.forEach((item, i) => check(item, shape?.items || null, `${path}[${i}]`, key, errors, depth + 1, options));
        return;
    }
    if (type === 'object') {
        const map = shape ? asMap(shape) : null;
        for (const [k, v] of Object.entries(value)) {
            if (FORBIDDEN_KEYS.has(k)) { errors.push(`${path}.${k}: reserved name`); continue; }
            const child = shape?.keys?.get(k) || map;
            // An object that starts out empty is a lookup table waiting to be filled.
            if (shape?.keys?.size && !child) { errors.push(`${path}.${k}: unknown field`); continue; }
            check(v, child, `${path}.${k}`, k, errors, depth + 1, options);
        }
        // A missing required field would leave a hole in a page.
        if (shape?.keys && !map) {
            for (const k of shape.keys.keys()) if (!shape.optional.has(k) && !options.optionalFields?.includes(k) && !(k in value)) errors.push(`${path}.${k}: required field is missing`);
        }
    }
}

export function validateAgainst(value, template, options = {}) {
    const errors = [];
    if (!isObject(value)) return ['content must be an object'];
    let size = 0;
    try { size = new TextEncoder().encode(JSON.stringify(value)).length; } catch { return ['content is not valid JSON']; }
    if (size > MAX_DOCUMENT_BYTES) return ['content is too large'];
    check(value, shapeOf([template]), 'content', '', errors, 0, options);
    return errors;
}
