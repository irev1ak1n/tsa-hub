// ============================================================================
// Local-only persistence for the user's personal calendar (events &
// reminders). Everything here stays in the browser's IndexedDB — nothing is
// ever sent to a server. See src/hooks/usePersonalCalendar.js for the React
// surface, and PERSONAL_ITEM shape docs below.
//
// Schema versioning: bump DB_VERSION and add an `if (oldVersion < N)` branch
// in the upgrade handler when the shape changes. Never drop the object store
// on upgrade — that would delete the user's existing records.
//
// Two rules keep data safe across interruptions:
//   - A write counts as saved only when its transaction has committed. A
//     request can succeed and the transaction still abort (storage full, app
//     killed), which would lose the item after the app said it was saved.
//   - iOS can drop the database connection while the app is in the background.
//     A dead connection is thrown away and the operation is tried once more.
//     Every operation here is safe to repeat.
// ============================================================================

const DB_NAME = 'tsa-hub-personal-calendar';
const DB_VERSION = 1;
const STORE = 'items';

let dbPromise = null;

function forget(promise) {
    if (dbPromise === promise) dbPromise = null;
}

function openDb() {
    if (dbPromise) return dbPromise;
    const promise = new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') {
            reject(new Error('IndexedDB is not available in this browser.'));
            return;
        }
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(STORE)) {
                const store = db.createObjectStore(STORE, { keyPath: 'id' });
                store.createIndex('startDate', 'startDate', { unique: false });
            }
        };
        req.onsuccess = () => {
            const db = req.result;
            db.onclose = () => forget(promise);
            db.onversionchange = () => { db.close(); forget(promise); };
            resolve(db);
        };
        req.onerror = () => reject(req.error || new Error('Failed to open local calendar storage.'));
    });
    dbPromise = promise;
    // A failed open must not be remembered, or every later call fails too.
    promise.catch(() => forget(promise));
    return promise;
}

function attempt(db, mode, operate, failure) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE, mode);
        const request = operate(transaction.objectStore(STORE));
        transaction.oncomplete = () => resolve(request.result);
        const fail = () => reject(transaction.error || request.error || new Error(failure));
        transaction.onabort = fail;
        transaction.onerror = fail;
    });
}

// Errors that mean the connection itself is gone, not that the data is bad.
const CONNECTION_ERRORS = new Set(['InvalidStateError', 'UnknownError', 'TransactionInactiveError']);

async function run(mode, operate, failure) {
    const first = openDb();
    try {
        return await attempt(await first, mode, operate, failure);
    } catch (err) {
        if (!CONNECTION_ERRORS.has(err?.name)) throw err;
        forget(first);
        return attempt(await openDb(), mode, operate, failure);
    }
}

export function genId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return `local-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function getAllPersonalItems() {
    const rows = await run('readonly', (store) => store.getAll(), 'Failed to read local calendar items.');
    return rows || [];
}

export async function putPersonalItem(item) {
    await run('readwrite', (store) => store.put(item), 'Failed to save this item locally.');
    return item;
}

export async function deletePersonalItem(id) {
    await run('readwrite', (store) => store.delete(id), 'Failed to delete this item locally.');
}
