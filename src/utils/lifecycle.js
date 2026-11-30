// One place that knows when the app goes away and comes back.
//
// In a browser (and in the iOS WebView) that is visibilitychange, pagehide and
// pageshow. The native shell also reports through @capacitor/app, wired in
// src/native/init.js, which calls emitResume and emitSuspend. Both sources can
// fire for the same transition, so each event is delivered once per change.
//
// iOS gives no promise that anything runs after "suspend", and none at all
// before it terminates the app. Treat suspend as a last chance to tidy up, never
// as the only time data is saved.

export function createLifecycle({ doc, win } = {}) {
    const listeners = { resume: new Set(), suspend: new Set(), online: new Set() };
    let suspended = false;
    let attached = false;

    function run(type) {
        for (const fn of [...listeners[type]]) {
            try { fn(); } catch (err) { console.error(`TSA Hub ${type} handler failed:`, err?.message); }
        }
    }

    function emitSuspend() {
        if (suspended) return;
        suspended = true;
        run('suspend');
    }

    function emitResume() {
        if (!suspended) return;
        suspended = false;
        run('resume');
    }

    function attach() {
        if (attached || !doc || !win) return;
        attached = true;
        doc.addEventListener('visibilitychange', () => (doc.visibilityState === 'hidden' ? emitSuspend() : emitResume()));
        win.addEventListener('pagehide', emitSuspend);
        win.addEventListener('pageshow', emitResume);
        win.addEventListener('online', () => run('online'));
    }

    function subscribe(type, fn) {
        attach();
        listeners[type].add(fn);
        return () => listeners[type].delete(fn);
    }

    return {
        emitResume,
        emitSuspend,
        onResume: (fn) => subscribe('resume', fn),
        onSuspend: (fn) => subscribe('suspend', fn),
        onOnline: (fn) => subscribe('online', fn),
    };
}

const app = createLifecycle(typeof window !== 'undefined' && typeof document !== 'undefined'
    ? { doc: document, win: window }
    : {});

export const { emitResume, emitSuspend, onResume, onSuspend, onOnline } = app;
