// ============================================================================
// TSA HUB — server-side handler for Send Feedback / Report Incorrect
// Information.
//
// Runs as a Vercel serverless function and is the only place that holds
// RESEND_API_KEY and SUPABASE_SERVICE_ROLE_KEY. Per request: same-origin
// check, rate limits (shared via Supabase), validation, insert into
// `feedback`, then one best-effort notification email. This is the only
// sender of notification emails; the old database trigger is retired by the
// supabase/migrations files.
// ============================================================================

import { createClient } from '@supabase/supabase-js';
import {
    keyedHash, getClientIp, setApiHeaders, isTrustedOrigin, applyNativeCors, isJsonRequest, parseBody, getServiceClient, allowRequest, releaseRequest, isProduction, LimiterUnavailableError,
} from './_lib/security.js';
import { redactContactDetails } from './_lib/redact.js';

export const config = { api: { bodyParser: { sizeLimit: '32kb' } } };

const MAX_BODY_BYTES = 32 * 1024;
const MAX_MESSAGE_LENGTH = 5000;
const MAX_PAGE_LENGTH = 300;

const TYPE_LABELS = {
    feedback: 'Feedback',
    report: 'Incorrect Information Report',
};

const SUBJECTS = {
    feedback: 'TSA Hub - New Feedback',
    report: 'TSA Hub - Incorrect Information Report',
};

const IP_LIMIT = { max: 8, windowSeconds: 600 };
const GLOBAL_LIMIT = { max: 120, windowSeconds: 3600 };
const DUPLICATE_WINDOW_SECONDS = 600;
// Daily ceilings. The hourly limit alone would allow 2,880 saved messages a day,
// enough to fill a small database and use up the email provider's daily quota.
// Past the email ceiling messages are still saved, just not emailed.
const DAILY_LIMIT = { max: 300, windowSeconds: 86400 };
const EMAIL_DAILY_LIMIT = { max: 50, windowSeconds: 86400 };
const EMAIL_TIMEOUT_MS = 8000;

// Production writes always use the service-role client. The anon-key
// fallback exists only for local development and non-production deployments.
function getWriteClient(serviceClient) {
    if (serviceClient) return serviceClient;
    if (isProduction()) return null;
    const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const anonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
    return url && anonKey ? createClient(url, anonKey, { auth: { persistSession: false } }) : null;
}

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

// Only a plain in-app path is accepted as the page. The value goes into a
// notification email, so anything else (a URL, markup, whitespace) is dropped.
const SAFE_PAGE = /^\/[A-Za-z0-9\-._~!$&'()*+,;=:@%/]*$/;
function sanitizePage(value) {
    const page = clampString(value, MAX_PAGE_LENGTH);
    return page && SAFE_PAGE.test(page) ? page : null;
}

function clampString(value, maxLength) {
    if (typeof value !== 'string') return '';
    // eslint-disable-next-line no-control-regex
    const cleaned = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
    // JSON allows unpaired surrogates (\ud800) but Postgres rejects them, which
    // would turn a bad request into a 500 after the limiter was already charged.
    const trimmed = cleaned.replace(LONE_SURROGATE, '�').trim();
    return trimmed.length > maxLength ? trimmed.slice(0, maxLength) : trimmed;
}

function validatePayload(body) {
    const type = ['report', 'feedback'].includes(body?.type) ? body.type : null;
    if (!type) return { error: 'type must be "feedback" or "report"' };

    const page = sanitizePage(body?.page);

    // Contact details are removed before anything is saved, hashed or emailed.
    // Users may be children, and none of it is needed to fix a problem.
    const clean = (v, max) => redactContactDetails(clampString(v, max));

    const message = clean(body?.message, MAX_MESSAGE_LENGTH);
    if (!message) return { error: 'message is required' };

    const category = clean(body?.category, 200) || null;
    const suggestedCorrection = clean(body?.suggestedCorrection, MAX_MESSAGE_LENGTH) || null;

    return { value: { type, message, page, category, suggestedCorrection } };
}

// Plain-text email body — one field per line, only including optional
// fields the caller actually provided ("if available" / "if provided").
function buildEmailText(payload) {
    const { type, message, page, category, suggestedCorrection, submittedAt } = payload;
    const lines = [`Type: ${TYPE_LABELS[type]}`];

    if (type === 'feedback') {
        if (category) lines.push(`Feedback category: ${category}`);
        lines.push('', 'Message:', message);
        if (page) lines.push('', `Page/source: ${page}`);
    } else {
        if (page) lines.push(`Page/resource being reported: ${page}`);
        lines.push('', 'Description of what is incorrect:', message);
        if (suggestedCorrection) lines.push('', 'Suggested correction:', suggestedCorrection);
    }

    lines.push('', `Submission time: ${submittedAt}`);
    return lines.join('\n');
}

async function sendNotificationEmail(payload) {
    const apiKey = process.env.RESEND_API_KEY;
    const to = process.env.FEEDBACK_TO_EMAIL;
    if (!apiKey || !to) {
        console.error('submit-feedback: RESEND_API_KEY or FEEDBACK_TO_EMAIL is not configured; skipping email.');
        return { sent: false };
    }

    const from = process.env.RESEND_FROM_EMAIL || 'TSA Hub <onboarding@resend.dev>';
    const submittedAt = new Date().toISOString();

    try {
        const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            // The message is already saved. A slow provider must not hold the
            // reply past the app's own timeout and make the send look failed.
            signal: AbortSignal.timeout(EMAIL_TIMEOUT_MS),
            headers: {
                Authorization: `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                from,
                to,
                subject: SUBJECTS[payload.type],
                text: buildEmailText({ ...payload, submittedAt }),
            }),
        });

        if (!res.ok) {
            console.error('submit-feedback: Resend responded with an error', res.status);
            return { sent: false };
        }
        return { sent: true };
    } catch (err) {
        console.error('submit-feedback: failed to reach Resend', err?.name);
        return { sent: false };
    }
}

async function handle(req, res) {
    setApiHeaders(res);
    applyNativeCors(req, res);

    if (req.method === 'OPTIONS' && req.headers?.origin && isTrustedOrigin(req) && applyNativeCors(req, res)) {
        return res.status(204).end();
    }
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ ok: false, error: 'method not allowed' });
    }
    if (!isTrustedOrigin(req)) return res.status(403).json({ ok: false, error: 'forbidden' });
    if (!isJsonRequest(req)) return res.status(415).json({ ok: false, error: 'unsupported content type' });
    if (Number(req.headers['content-length']) > MAX_BODY_BYTES) return res.status(413).json({ ok: false, error: 'payload too large' });

    const serviceClient = getServiceClient();
    if (isProduction() && !serviceClient) {
        console.error('submit-feedback: SUPABASE_SERVICE_ROLE_KEY is not configured in production.');
        return res.status(503).json({ ok: false, error: 'service temporarily unavailable' });
    }

    if (!(await allowRequest(serviceClient, `feedback:ip:${keyedHash(getClientIp(req))}`, IP_LIMIT.max, IP_LIMIT.windowSeconds))) {
        return res.status(429).json({ ok: false, error: 'too many submissions, please try again later' });
    }

    const body = parseBody(req);
    if (body && JSON.stringify(body).length > MAX_BODY_BYTES) return res.status(413).json({ ok: false, error: 'payload too large' });

    const { value, error } = validatePayload(body || {});
    if (error) return res.status(400).json({ ok: false, error });

    if (!(await allowRequest(serviceClient, 'feedback:global', GLOBAL_LIMIT.max, GLOBAL_LIMIT.windowSeconds))) {
        return res.status(429).json({ ok: false, error: 'too many submissions, please try again later' });
    }

    // Identical resubmissions (double taps, replays) are acknowledged once.
    const dedupeKey = `feedback:dup:${keyedHash(`${value.type}
${value.message}`)}`;
    if (!(await allowRequest(serviceClient, dedupeKey, 1, DUPLICATE_WINDOW_SECONDS))) {
        return res.status(200).json({ ok: true });
    }

    // Charged after the duplicate check, so replays cannot use up the day.
    if (!(await allowRequest(serviceClient, 'feedback:day', DAILY_LIMIT.max, DAILY_LIMIT.windowSeconds))) {
        await releaseRequest(serviceClient, dedupeKey).catch(() => {});
        return res.status(429).json({ ok: false, error: 'too many submissions, please try again later' });
    }

    const supabase = getWriteClient(serviceClient);
    if (!supabase) {
        console.error('submit-feedback: Supabase is not configured.');
        return res.status(500).json({ ok: false, error: 'server misconfigured' });
    }

    // If the save throws, the duplicate marker must still be released, or the
    // retry would be told it succeeded while nothing was stored.
    let dbError;
    try {
        ({ error: dbError } = await supabase.from('feedback').insert({ message: value.message, type: value.type }));
    } catch (err) {
        await releaseRequest(serviceClient, dedupeKey).catch(() => {});
        throw err;
    }
    if (dbError) {
        console.error('submit-feedback: Supabase insert failed', dbError.code);
        await releaseRequest(serviceClient, dedupeKey).catch(() => {});
        return res.status(500).json({ ok: false, error: 'failed to save submission' });
    }

    const mayEmail = await allowRequest(serviceClient, 'feedback:email-day', EMAIL_DAILY_LIMIT.max, EMAIL_DAILY_LIMIT.windowSeconds).catch(() => false);
    const { sent } = mayEmail ? await sendNotificationEmail(value) : { sent: false };
    if (!sent) {
        console.error(`submit-feedback: submission saved but notification email was not sent (type=${value.type}).`);
    }

    return res.status(200).json({ ok: true });
}

export default async function handler(req, res) {
    try {
        return await handle(req, res);
    } catch (err) {
        if (err instanceof LimiterUnavailableError) {
            return res.status(503).json({ ok: false, error: 'service temporarily unavailable' });
        }
        console.error('submit-feedback: unexpected error', err?.name);
        return res.status(500).json({ ok: false, error: 'server error' });
    }
}
