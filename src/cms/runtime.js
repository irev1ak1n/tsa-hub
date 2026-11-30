// The app's single content delivery instance.

import { supabase } from '../services/supabase.js';
import { createDelivery } from './delivery.js';

// A first launch applies downloaded content straight away only while the user
// is still arriving. Later arrivals wait for the next return to the app.
export const FIRST_APPLY_WINDOW_MS = 4000;
// Returning again within this time does not ask the server again.
export const MIN_CHECK_INTERVAL_MS = 60 * 1000;

function safeStorage() {
    try { return window.localStorage; } catch { return null; }
}

const storage = typeof window !== 'undefined' ? safeStorage() : null;
export const delivery = storage ? createDelivery({ client: supabase, storage }) : null;

// Called once, before the first render.
export function applySavedContent() {
    try { delivery?.applySaved(); } catch (err) { console.error('TSA Hub saved content could not be applied:', err?.message); }
}

export function createContentSync({ source = delivery, onChange, now = Date.now }) {
    const startedAt = now();
    let lastCheck = null;
    let running = null;

    function check() {
        if (running) return running;
        running = Promise.resolve()
            .then(() => source.fetchPublished())
            .then((changed) => { lastCheck = now(); return changed; })
            .catch(() => false) // offline or unavailable: keep what is saved
            .finally(() => { running = null; });
        return running;
    }

    function apply() {
        if (source.applySaved().changed) onChange();
    }

    return {
        async start() {
            const first = !source.hasSaved();
            await check();
            if (first && now() - startedAt <= FIRST_APPLY_WINDOW_MS) apply();
        },
        // The user has just come back, so this is a safe moment to change text.
        async resume() {
            if (lastCheck === null || now() - lastCheck >= MIN_CHECK_INTERVAL_MS) await check();
            apply();
        },
        // Save now, apply at the next return.
        async online() {
            await check();
        },
    };
}
