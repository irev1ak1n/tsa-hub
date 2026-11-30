// A very small stand-in for IndexedDB, enough to reproduce what matters here:
// changes are kept only when a transaction commits, a commit can fail after the
// request succeeded, and the connection can die while the app is suspended.
// `disk` outlives the module, like real storage across an app restart.

export function createFakeIndexedDb() {
    const disk = new Map();
    const control = { failOpens: 0, abortCommits: 0, opens: 0, connections: [] };
    const later = (fn) => setTimeout(fn, 0);
    const named = (name) => Object.assign(new Error(name), { name });

    function connection() {
        const db = {
            dead: false,
            objectStoreNames: { contains: () => true },
            close() { db.dead = true; },
            transaction() {
                if (db.dead) throw named('InvalidStateError');
                const staged = [];
                const tx = { error: null };
                let result;
                const request = { get result() { return result; } };
                const op = (change, read) => {
                    if (change) staged.push(change);
                    later(() => {
                        result = read?.();
                        request.onsuccess?.();
                        later(() => {
                            if (control.abortCommits > 0) {
                                control.abortCommits -= 1;
                                tx.error = named('QuotaExceededError');
                                tx.onabort?.();
                                return;
                            }
                            staged.forEach((apply) => apply());
                            tx.oncomplete?.();
                        });
                    });
                    return request;
                };
                tx.objectStore = () => ({
                    getAll: () => op(null, () => [...disk.values()].map((v) => structuredClone(v))),
                    put: (item) => { const copy = structuredClone(item); return op(() => disk.set(copy.id, copy)); },
                    delete: (id) => op(() => disk.delete(id)),
                });
                return tx;
            },
        };
        control.connections.push(db);
        return db;
    }

    const indexedDB = {
        open() {
            control.opens += 1;
            const req = {};
            later(() => {
                if (control.failOpens > 0) {
                    control.failOpens -= 1;
                    req.error = named('UnknownError');
                    req.onerror?.();
                    return;
                }
                req.result = connection();
                req.onsuccess?.();
            });
            return req;
        },
    };

    return { indexedDB, disk, control };
}
