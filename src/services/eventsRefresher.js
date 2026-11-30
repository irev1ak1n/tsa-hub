// Refreshes the event list quietly when the app comes back or the connection
// returns. A failed or empty answer leaves what is on screen alone.

export const EVENTS_MAX_AGE_MS = 15 * 60 * 1000;

export function createEventsRefresher({ fetchRows, apply, maxAgeMs = EVENTS_MAX_AGE_MS, now = Date.now }) {
    let freshAt = null; // null: nothing fresh yet (failed, offline or cached)
    let running = null;

    return {
        markFresh() { freshAt = now(); },
        markStale() { freshAt = null; },
        isStale() {
            if (freshAt === null) return true;
            const age = now() - freshAt;
            return age >= maxAgeMs || age < 0;
        },
        // Calls that arrive while one is running share it.
        refreshIfStale() {
            if (running) return running;
            if (!this.isStale()) return Promise.resolve(false);
            running = Promise.resolve()
                .then(fetchRows)
                .then((rows) => {
                    if (!Array.isArray(rows) || rows.length === 0) return false;
                    freshAt = now();
                    apply(rows);
                    return true;
                })
                .catch(() => false)
                .finally(() => { running = null; });
            return running;
        },
    };
}
