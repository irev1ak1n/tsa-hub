// ============================================================
// TSA HUB — feedback + incorrect-info reports.
//
// The actual Supabase write and email notification both happen server-side
// (api/submit-feedback.js), so the RESEND_API_KEY never touches the
// browser. This just posts the form's message plus the current page path
// (context for the email, not stored in Supabase) to that endpoint.
// ============================================================

// Empty on the web (same-origin /api). A native build sets VITE_API_BASE_URL to
// the deployed site, where a relative path would resolve inside the app.
const ENDPOINT = `${String(import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '')}/api/submit-feedback`;

// A request that gets no answer (a dropped connection, an app suspended in the
// middle) must not leave the form on "Sending…" for good.
export const SUBMIT_TIMEOUT_MS = 20000;

// Sends still waiting for an answer. A second tap, or reopening the form and
// sending the same text, joins the first request instead of starting another.
// A retry after a failure is safe too: the server saves identical messages once
// within ten minutes.
const inFlight = new Map();

function submit(message, type) {
    const text = String(message || '').trim();
    if (!text) return Promise.resolve({ ok: false, error: 'empty' });
    const key = `${type}\n${text}`;
    if (!inFlight.has(key)) inFlight.set(key, send(text, type).finally(() => inFlight.delete(key)));
    return inFlight.get(key);
}

async function send(text, type) {
    let page = null;
    try { page = window.location.pathname; } catch { /* ignore */ }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SUBMIT_TIMEOUT_MS);
    try {
        const res = await fetch(ENDPOINT, {
            signal: controller.signal,
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type, message: text, page }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok) return { ok: false, error: data?.error || 'failed' };
        return { ok: true };
    } catch {
        return { ok: false, error: 'network error' };
    } finally {
        clearTimeout(timer);
    }
}

export function submitFeedback(message) {
    return submit(message, 'feedback');
}

export function submitReport(message) {
    return submit(message, 'report');
}
