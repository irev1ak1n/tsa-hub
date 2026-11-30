// Regression tests for the 14-point security audit (docs/SECURITY_AUDIT.md).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const query = { rows: [] };
vi.mock('../supabase.js', () => {
    const chain = {
        select: () => chain,
        eq: () => chain,
        order: () => chain,
        then: (resolve) => resolve({ data: query.rows, error: null }),
    };
    return { supabase: { from: () => chain } };
});

const { fetchEvents, readCachedEvents } = await import('../eventsService.js');
const { buildIcs } = await import('../deviceCalendarService.js');
const { isTsaWebUrl } = await import('../../utils/safeUrl.js');

const root = join(import.meta.dirname, '..', '..', '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
function walk(dir) {
    return readdirSync(join(root, dir)).flatMap((name) => {
        const path = `${dir}/${name}`;
        if (name === '__tests__') return [];
        return statSync(join(root, path)).isDirectory() ? walk(path) : [path];
    });
}
const sources = walk('src').filter((f) => /\.(js|jsx)$/.test(f));

const BAD_LINKS = [
    'javascript:alert(document.cookie)',
    'JaVaScRiPt:alert(1)',
    'java\tscript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    '//evil.example/x',
    'https://user:pass@evil.example/',
];

describe('XSS: links read from the events table', () => {
    const themeUrl = [...BAD_LINKS.map((u, i) => `Bad ${i}|${u.replace(/;/g, '')}`), 'Theme|https://tsaweb.org/theme.pdf'].join(';');

    beforeEach(() => { query.rows = [{ id: 'e1', name: 'Event', theme_url: themeUrl }]; });

    it('drops every non-http link from a live response', async () => {
        const [event] = await fetchEvents();
        expect(event.themeLinks).toEqual([{ label: 'Theme', url: 'https://tsaweb.org/theme.pdf' }]);
    });

    it('also filters links cached on the device by an older build', () => {
        const cached = [{ id: 'e1', themeLinks: [{ label: 'x', url: 'javascript:alert(1)' }, { label: 'ok', url: 'https://tsaweb.org/a' }, null] }];
        vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(cached) });
        expect(readCachedEvents()[0].themeLinks).toEqual([{ label: 'ok', url: 'https://tsaweb.org/a' }]);
        vi.unstubAllGlobals();
    });

    it('labels only real tsaweb.org hosts as official', () => {
        expect(isTsaWebUrl('https://tsaweb.org/x')).toBe(true);
        expect(isTsaWebUrl('https://www.tsaweb.org/x')).toBe(true);
        for (const url of ['https://eviltsaweb.org/x', 'https://tsaweb.org.evil.example/x', 'https://evil.example/tsaweb.org', 'javascript://tsaweb.org/%0Aalert(1)']) {
            expect(isTsaWebUrl(url), url).toBe(false);
        }
    });

    it('keeps raw HTML sinks to the one guarded icon', () => {
        const withSinks = sources.filter((f) => /dangerouslySetInnerHTML=|\.innerHTML\s*=|insertAdjacentHTML|document\.write\(|\beval\(|new Function\(/.test(read(f)));
        expect(withSinks).toEqual(['src/screens/resources/resourcesShared.jsx']);
        expect(read('src/screens/resources/resourcesShared.jsx')).toContain('isSafeSvgFragment');
    });
});

describe('calendar file injection', () => {
    const evil = 'Meet\rATTENDEE:mailto:x@evil.example\r\nEND:VEVENT\nBEGIN:VEVENT\u2028URL:https://evil.example\u0000';
    const build = () => buildIcs({ id: 'id\r\nATTENDEE:mailto:y@evil.example', title: evil, location: evil, description: evil, sourceUrl: evil, startDate: '2027-01-05', allDay: true });

    it('cannot add properties or events through any field', () => {
        const ics = build();
        const lines = ics.split(/\r\n|\r|\n|\u2028/);
        expect(lines.filter((l) => /^(ATTENDEE|URL|ORGANIZER)[:;]/.test(l))).toEqual([]);
        expect(lines.filter((l) => l === 'BEGIN:VEVENT')).toHaveLength(1);
        expect(lines.filter((l) => l === 'END:VEVENT')).toHaveLength(1);
        expect(ics).not.toContain('\u0000');
    });

    it('leaves a normal id unchanged', () => {
        expect(buildIcs({ id: 'manual-2027-affiliation-opens', title: 'a', startDate: '2027-08-16', allDay: true })).toContain('UID:manual-2027-affiliation-opens@tsahub');
    });
});

// These features do not exist. If one is added, the matching test fails so it
// gets a security review instead of inheriting a "Not Applicable".
describe('attack surface that the audit marked Not Applicable', () => {
    const pkg = JSON.parse(read('package.json'));
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });

    it('has no payment, AI model or upload library', () => {
        expect(deps.filter((d) => /stripe|paypal|braintree|purchase|revenuecat|openai|anthropic|generative|langchain|multer|formidable|busboy|uploadthing/i.test(d))).toEqual([]);
    });

    // The content editor (src/admin) was reviewed with the CMS: administrator
    // only, enforced by the database, and not part of the iOS app. The student
    // app must still have no upload and no sign-in.
    const studentSources = sources.filter((f) => !f.startsWith('src/admin/'));
    const adminFiles = (pattern) => sources.filter((f) => f.startsWith('src/admin/') && pattern.test(read(f))).sort();

    it('has no file input or storage upload outside the content editor', () => {
        const upload = /type=["']file["']|storage\s*\.from\(|\.upload\(/;
        expect(studentSources.filter((f) => upload.test(read(f)))).toEqual([]);
        expect(adminFiles(upload)).toEqual(['src/admin/backend/supabaseBackend.js', 'src/admin/components/Fields.jsx', 'src/admin/components/MediaLibrary.jsx']);
    });

    it('keeps the Coach local: no network or database access', () => {
        const coach = sources.filter((f) => f.startsWith('src/services/chatbot/'));
        expect(coach.length).toBeGreaterThan(5);
        expect(coach.filter((f) => /\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|supabase\.|https:\/\/api\./.test(read(f)))).toEqual([]);
    });

    it('has one server endpoint and no admin route', () => {
        expect(readdirSync(join(root, 'api')).sort()).toEqual(['_lib', 'submit-feedback.js']);
        expect(read('src/App.jsx')).not.toMatch(/path="[^"]*admin/i);
        expect(existsSync(join(root, 'supabase', 'functions'))).toBe(false);
    });

    it('never signs anyone in from the student app, and never creates accounts', () => {
        const signIn = /\.auth\.(signUp|signIn|resetPassword|verifyOtp|updateUser|admin)/;
        expect(studentSources.filter((f) => signIn.test(read(f)))).toEqual([]);
        expect(adminFiles(signIn)).toEqual(['src/admin/backend/supabaseBackend.js']);
        expect(read('src/admin/backend/supabaseBackend.js').match(/\.auth\.\w+/g).filter((m) => /signUp|reset|Otp|admin/i.test(m))).toEqual([]);
    });
});

describe('environment files and database scripts', () => {
    it('tracks no environment file except the empty example', () => {
        const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n');
        expect(tracked.filter((f) => /(^|\/)\.env(\.|$)/.test(f))).toEqual(['.env.example']);
        expect(read('.env.example').split(/\r?\n/).filter((l) => /^[A-Z_]+=\S/.test(l))).toEqual([]);
    });

    it('never builds SQL from strings in a database function', () => {
        for (const file of readdirSync(join(root, 'supabase', 'security'))) {
            expect(read(`supabase/security/${file}`), file).not.toMatch(/\bexecute\s+(format\s*\(|'|\$)/i);
        }
    });
});

describe('student privacy', () => {
    it('warns on both free-text forms before anything is sent', () => {
        for (const file of ['src/components/SubmitModal.jsx', 'src/components/ReportModal.jsx']) {
            expect(read(file), file).toContain('<PrivacyNote />');
        }
        const note = read('src/content/ui/privacy-note.js');
        expect(note).toMatch(/personal information/);
        expect(note).toMatch(/under 13/);
    });

    it('ships no analytics, ad or tracking library', () => {
        const pkg = JSON.parse(read('package.json'));
        expect(Object.keys(pkg.dependencies).filter((d) => /analytics|gtag|segment|mixpanel|amplitude|posthog|sentry|firebase|admob|facebook|hotjar|fullstory/i.test(d))).toEqual([]);
    });
});
