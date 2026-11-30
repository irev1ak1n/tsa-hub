// Puts new content into the objects the app already imports. Objects and arrays
// keep their identity, so every module holding a reference sees the new text.
// Items with an id are matched by id, so reordering moves whole items.

const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);

const compatible = (a, b) => (Array.isArray(a) && Array.isArray(b)) || (isPlain(a) && isPlain(b));

export function replaceInPlace(target, source) {
    if (Array.isArray(target)) {
        const old = [...target];
        const byId = new Map(old.filter((x) => isPlain(x) && x.id !== undefined).map((x) => [x.id, x]));
        const used = new Set();
        const next = source.map((item, i) => {
            const match = isPlain(item) && item.id !== undefined ? byId.get(item.id) : (isPlain(old[i]) && old[i].id !== undefined ? undefined : old[i]);
            if (match && !used.has(match) && compatible(match, item)) {
                used.add(match);
                return replaceInPlace(match, item);
            }
            return clone(item);
        });
        target.length = 0;
        target.push(...next);
        return target;
    }
    for (const key of Object.keys(target)) if (!(key in source)) delete target[key];
    for (const [key, value] of Object.entries(source)) {
        if (compatible(target[key], value)) replaceInPlace(target[key], value);
        else target[key] = clone(value);
    }
    return target;
}

export function clone(value) {
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}
