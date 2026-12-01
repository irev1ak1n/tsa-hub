// Regression tests for the pre-release audit (PRE_RELEASE_RISK_AUDIT.md). All
// data here is made up. Nothing reaches a real service.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { redactContactDetails } from '../../../api/_lib/redact.js';
import { validateAgainst } from '../../cms/validate.js';
import { recordCrash, inSafeMode } from '../../utils/safeMode.js';
import { buildNotices, shippedPackages } from '../../../scripts/thirdPartyNotices.mjs';

const read = (p) => readFileSync(new URL(`../../../${p}`, import.meta.url), 'utf8');

describe('contact details are removed from messages', () => {
    it.each([
        ['mail me at kid.name+tsa@school.k12.oh.us please', 'mail me at [email removed] please'],
        ['UPPER@GMAIL.COM', '[email removed]'],
        ['call (555) 123-4567 tonight', 'call [phone removed] tonight'],
        ['call 555.123.4567', 'call [phone removed]'],
        ['text +1 555 123 4567', 'text [phone removed]'],
        ['5551234567', '[phone removed]'],
        ['from +44 20 7946 0958', 'from [phone removed]'],
        ['my insta is @some.student_09.', 'my insta is [username removed].'],
    ])('%s', (input, expected) => {
        expect(redactContactDetails(input)).toBe(expected);
    });

    it.each([
        'The 2026-2027 theme is wrong on /resources/events/hs-coding',
        'Deadline June 22-26, 2026 at 9:00am, room 1234567',
        'The address general@tsaweb.org bounces',
        'Team size says 2-6 but the rules say 3',
        'See https://example.org/@channel/page for the rule',
    ])('leaves ordinary reports alone: %s', (text) => {
        expect(redactContactDetails(text)).toBe(text);
    });

    it('does not keep look-alikes of the official domain', () => {
        expect(redactContactDetails('a@eviltsaweb.org b@tsaweb.org.example.com'))
            .toBe('[email removed] [email removed]');
    });

    it('stays fast on hostile input', () => {
        const started = Date.now();
        for (const unit of ['a', 'a.', '1 ', '+1 ', '@', 'a@a.', '(555) ']) redactContactDetails(unit.repeat(5000).slice(0, 5000));
        expect(Date.now() - started).toBeLessThan(2000);
    });
});

describe('published pictures cannot load from another site', () => {
    const own = 'https://project.supabase.co/storage/v1/object/public/cms-media/a.png';
    const check = (img) => validateAgainst({ img }, { img: '' }, { ownImage: (v) => v === own });

    it.each([
        'https://tracker.example/p.png',
        '//tracker.example/p.png',
        '\\\\tracker.example\\p.png',
        '/\\tracker.example/p.png',
        'https:tracker.example/p.png',
        '  //tracker.example/p.png',
    ])('refuses %s', (img) => {
        expect(check(img)).not.toEqual([]);
    });

    it('still accepts uploads, built-in names and in-app paths', () => {
        for (const img of [own, '', 'president', 'asset:store', '/assets/store.png']) expect(check(img), img).toEqual([]);
    });
});

describe('a damaged events cache', () => {
    afterEach(() => vi.unstubAllGlobals());

    const cached = async (rows) => {
        vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(rows), setItem() {} });
        vi.stubEnv('VITE_SUPABASE_URL', 'https://project.supabase.co');
        vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
        const { readCachedEvents } = await import('../eventsService.js');
        return readCachedEvents();
    };

    it('drops unusable rows and keeps the good ones', async () => {
        const good = { id: 'hs-a', name: 'A', division: 'HS', themeLinks: [] };
        expect(await cached([null, 7, 'x', {}, { id: 'b', name: 'B', themeLinks: 'bad' }, good])).toEqual([good]);
    });

    it('is ignored when nothing in it is usable', async () => {
        expect(await cached([null, {}])).toBeNull();
        expect(await cached({ not: 'a list' })).toBeNull();
    });
});

describe('recovery from a repeating crash', () => {
    const memory = (initial = {}) => {
        const data = new Map(Object.entries(initial));
        return {
            data,
            get length() { return data.size; },
            key: (i) => [...data.keys()][i] ?? null,
            getItem: (k) => data.get(k) ?? null,
            setItem: (k, v) => data.set(k, String(v)),
            removeItem: (k) => data.delete(k),
        };
    };
    const saved = () => memory({
        'tsa-hub-cms-v1:index': '{}',
        'tsa-hub-cms-v1:ui/settings': '{}',
        'tsa-hub-events-cache-v1': '[]',
        'tsa-hub-state-v1': 'mine',
        'tsa-hub-draft:calendar': 'mine',
        'rs-recent': 'mine',
    });

    it('changes nothing after a single crash', () => {
        const local = saved();
        const session = memory();
        expect(recordCrash({ local, session })).toBe(false);
        expect(local.data.size).toBe(6);
        expect(inSafeMode(session)).toBe(false);
    });

    it('after a second crash removes only downloaded copies and stops downloads', () => {
        const local = saved();
        const session = memory();
        recordCrash({ local, session });
        expect(recordCrash({ local, session })).toBe(true);
        expect([...local.data.keys()].sort()).toEqual(['rs-recent', 'tsa-hub-draft:calendar', 'tsa-hub-state-v1']);
        expect(inSafeMode(session)).toBe(true);
    });

    it('never throws when storage is unavailable', () => {
        const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
        expect(recordCrash({ local: broken, session: broken })).toBe(false);
        expect(inSafeMode(broken)).toBe(false);
    });

    it('is wired into the crash screen and the content loader', () => {
        expect(read('src/components/ErrorBoundary.jsx')).toMatch(/recordCrash\(\)/);
        expect(read('src/cms/runtime.js')).toMatch(/!inSafeMode\(\)/);
    });
});

describe('iOS release settings', () => {
    const config = parse(read('codemagic.yaml'), { merge: true });

    it('does not build with an SDK the app cannot launch on', () => {
        const scenes = read('ios/App/App/Info.plist').includes('UIApplicationSceneManifest');
        for (const workflow of Object.values(config.workflows)) {
            const xcode = String(workflow.environment.xcode);
            if (!scenes) {
                expect(xcode, 'Xcode 27 or newer needs the UIScene lifecycle').toMatch(/^\d+(\.\d+)*$/);
                expect(Number(xcode.split('.')[0])).toBeLessThan(27);
            }
            // App Store Connect has required Xcode 26 or later since April 2026.
            if (xcode !== 'latest') expect(Number(xcode.split('.')[0])).toBeGreaterThanOrEqual(26);
        }
    });

    it('declares the reason the Filesystem plugin needs', () => {
        const manifest = read('ios/App/App/PrivacyInfo.xcprivacy');
        expect(manifest).toMatch(/NSPrivacyAccessedAPICategoryFileTimestamp[\s\S]*C617\.1/);
    });
});

describe('open source notices', () => {
    it('are committed and cover everything that ships', () => {
        const committed = read('public/third-party-notices.txt').replace(/\r\n/g, '\n');
        for (const { name } of shippedPackages()) expect(committed, name).toContain(`\n${name} `);
        expect(committed).toContain('SIL OPEN FONT LICENSE');
        expect(committed).toBe(buildNotices());
    });
});

describe('feedback API limits', () => {
    const insert = vi.fn();
    const createClient = vi.fn();
    let emailFetch;
    let handler;
    let ip = 0;

    beforeEach(async () => {
        vi.resetModules();
        vi.doMock('@supabase/supabase-js', () => ({ createClient: (...args) => createClient(...args) }));
        ({ default: handler } = await import('../../../api/submit-feedback.js'));
        vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
        vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
        vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '');
        vi.stubEnv('VERCEL_ENV', '');
        vi.stubEnv('VERCEL', '1');
        vi.stubEnv('RESEND_API_KEY', 'resend-key');
        vi.stubEnv('FEEDBACK_TO_EMAIL', 'owner@example.com');
        insert.mockReset().mockResolvedValue({ error: null });
        createClient.mockReset().mockImplementation(() => ({ from: () => ({ insert }) }));
        emailFetch = vi.fn().mockResolvedValue({ ok: true });
        vi.stubGlobal('fetch', emailFetch);
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        vi.doUnmock('@supabase/supabase-js');
    });

    async function send(body) {
        ip += 1;
        const res = { statusCode: 200, headers: {}, setHeader() {}, end() { return this; } };
        res.status = (code) => { res.statusCode = code; return res; };
        res.json = (payload) => { res.body = payload; return res; };
        await handler({
            method: 'POST',
            body,
            headers: {
                host: 'tsa-hub.example', origin: 'https://tsa-hub.example', 'content-type': 'application/json',
                'x-vercel-forwarded-for': `198.51.${Math.floor(ip / 200)}.${ip % 200}`,
            },
        }, res);
        return res;
    }

    it('saves and emails the redacted text only', async () => {
        await send({ type: 'report', message: 'I am at me@school.org or 555-123-4567', suggestedCorrection: 'ask @a_student' });
        expect(insert).toHaveBeenCalledWith({ message: 'I am at [email removed] or [phone removed]', type: 'report' });
        const email = emailFetch.mock.calls[0][1].body;
        expect(email).not.toMatch(/me@school|555-123|a_student/);
    });

    it('gives the email request a time limit', async () => {
        await send({ type: 'feedback', message: 'timeout check' });
        expect(emailFetch.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
    });

    it('stops emailing at the daily email ceiling but keeps saving, then stops saving at the daily ceiling', async () => {
        vi.useFakeTimers({ now: new Date('2026-11-30T00:00:00Z'), toFake: ['Date'] });
        const statuses = [];
        for (let i = 0; i < 320; i += 1) {
            // Spread out so the hourly limit of 120 is never what stops it.
            vi.setSystemTime(Date.now() + 40_000);
            statuses.push((await send({ type: 'feedback', message: `synthetic message ${i}` })).statusCode);
        }
        expect(insert).toHaveBeenCalledTimes(300);
        expect(emailFetch).toHaveBeenCalledTimes(50);
        expect(statuses.filter((s) => s === 429)).toHaveLength(20);
    });
});
