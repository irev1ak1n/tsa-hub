// Hostile content, validation, caching, offline use and update timing.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../services/supabase.js', () => ({ supabase: {} }));

const cms = await import('../documents.js');
const { createDelivery, CACHE_PREFIX } = await import('../delivery.js');
const { createContentSync, FIRST_APPLY_WINDOW_MS, MIN_CHECK_INTERVAL_MS } = await import('../runtime.js');
const { parseRichText } = await import('../richText.js');
const { default: RichText } = await import('../RichText.jsx');
const { isSafeContentUrl } = await import('../validate.js');

const SUPABASE = 'https://project.supabase.co';
const options = { supabaseUrl: SUPABASE };
const reset = () => cms.applyDocuments({}, cms.DOCUMENTS.map((d) => d.key), options);
const html = (source) => renderToStaticMarkup(h(MemoryRouter, null, h(RichText, { source })));

beforeEach(reset);

describe('rich text cannot inject markup or script', () => {
    it.each([
        '<script>alert(1)</script>',
        '<img src=x onerror=alert(1)>',
        '<a href="javascript:alert(1)">x</a>',
        '## <iframe src="https://evil.example"></iframe>',
        '- <svg onload=alert(1)>',
    ])('shows %s as plain text', (attack) => {
        const out = html(attack);
        expect(out).not.toMatch(/<(script|img|iframe|svg)\b/i);
        expect(out).not.toMatch(/<a [^>]*javascript:/i);
        expect(out).toContain('&lt;');
    });

    it.each(['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,x', 'vbscript:x', '//evil.example', 'http://plain.example', 'https://user:pw@evil.example', 'asset:store'])('does not make a link from %s', (url) => {
        expect(html(`[click](${url})`)).not.toContain('<a ');
    });

    it('renders the supported formatting', () => {
        const out = html('Intro with **bold** and *italic*.\n\n## Title\n\n1. first\n2. second\n\n> note\n\n[mail](mailto:a@example.org)');
        for (const part of ['<p class="doc-lead">', '<strong>bold</strong>', '<em>italic</em>', '<h2 class="doc-h2">Title</h2>', '<ol class="doc-list">', '<p class="doc-note">note</p>', 'href="mailto:a@example.org"']) expect(out).toContain(part);
    });

    it('parses hostile input quickly', () => {
        const start = performance.now();
        for (const text of ['*'.repeat(20000), '['.repeat(20000), '**a'.repeat(5000), '[a]('.repeat(5000)]) parseRichText(text);
        expect(performance.now() - start).toBeLessThan(4000);
    });
});

describe('published documents are checked before use', () => {
    const attack = (key, change) => {
        const body = cms.bundledBody(key);
        change(body);
        const result = cms.applyDocuments({ [key]: body }, [], options);
        expect(result.applied).toEqual([]);
        expect(cms.currentBody(key)).toEqual(cms.bundledBody(key));
        return result.rejected[0].errors.join(' ');
    };

    it('refuses unsafe links, routes and images', () => {
        expect(attack('data/links', (b) => { b.LINKS.tsaStore = 'javascript:alert(1)'; })).toMatch(/link must be|script links/);
        expect(attack('data/links', (b) => { b.LINKS.tsaStore = 'http://insecure.example'; })).toMatch(/link must be/);
        expect(attack('data/national-conference', (b) => { b.CONFERENCE_GUIDES[0].route = 'https://evil.example'; })).toMatch(/in-app address/);
        for (const url of ['https://evil.example/track.png', `${SUPABASE}/storage/v1/object/public/other/x.png`, `${SUPABASE}/storage/v1/object/public/cms-media/../x.png`]) {
            expect(attack('media/app', (b) => { b.MEDIA.slots.homeOfficers = url; }), url).toMatch(/content library/);
        }
    });

    it('refuses outside picture addresses and plain http anywhere', () => {
        expect(attack('data/state-tsa', (b) => { const entry = Object.values(b.STATE_TSA).flatMap((s) => Object.values(s).flat()).find((x) => x?.img); entry.img = 'https://tracker.example/pixel.png'; })).toMatch(/content library/);
        expect(attack('data/programs', (b) => { b.PROGRAMS[0].officialUrl = 'http://tsaweb.org/'; })).toMatch(/link must be/);
    });

    it('refuses anything that would break a page', () => {
        expect(attack('data/help', (b) => { delete b.HELP_ARTICLES; })).toMatch(/required/);
        expect(attack('data/help', (b) => { b.HELP_ARTICLES = 'oops'; })).toMatch(/expected array/);
        expect(attack('data/help', (b) => { delete b.HELP_ARTICLES[0].title; })).toMatch(/required field/);
        expect(attack('data/help', (b) => { b.HELP_ARTICLES[0].extra = 'x'; })).toMatch(/unknown field/);
        expect(attack('ui/dashboard', (b) => { b.copy[Object.keys(b.copy)[0]] = 7; })).toMatch(/expected string/);
        expect(attack('legal/privacy', (b) => { b.doc.body = '   '; })).toMatch(/needs a title and text/);
    });

    it('keeps working when the app and the published content are different versions', () => {
        const body = cms.bundledBody('ui/dashboard');
        const [first, second] = Object.keys(body.copy);
        body.copy[first] = 'Edited';
        delete body.copy[second];            // published before this field existed
        body.copy.fieldFromNewerApp = 'new'; // published for a newer app
        expect(cms.applyDocuments({ 'ui/dashboard': body }, [], options)).toEqual({ applied: ['ui/dashboard'], rejected: [] });
        const live = cms.getDocument('ui/dashboard').roots.copy;
        expect(live[first]).toBe('Edited');
        expect(live[second]).toBe(cms.bundledBody('ui/dashboard').copy[second]);
        expect(live.fieldFromNewerApp).toBeUndefined();
    });

    it('refuses prototype pollution', () => {
        const body = JSON.parse('{"copy":{"__proto__":{"admin":true}}}');
        expect(cms.validateDocument('ui/dashboard', body, options).length).toBeGreaterThan(0);
        expect({}.admin).toBeUndefined();
    });

    it('keeps the identifiers the scoring code depends on', () => {
        expect(attack('data/recommender-choices', (b) => { b.TIME_CHOICES.pop(); })).toMatch(/not added or removed/);
        const body = cms.bundledBody('data/recommender-choices');
        body.TIME_CHOICES.reverse();
        body.TIME_CHOICES[0].label = 'Reworded';
        expect(cms.validateDocument('data/recommender-choices', body, options)).toEqual([]);
    });

    it('keeps the spaces that join a label to its neighbours', () => {
        const body = cms.bundledBody('ui/recommender');
        const [key, value] = Object.entries(body.copy).find(([, v]) => typeof v === 'string' && /^\s|\s$/.test(v));
        body.copy[key] = 'Changed';
        cms.applyDocuments({ 'ui/recommender': body }, [], options);
        expect(cms.getDocument('ui/recommender').roots.copy[key]).toBe(value.match(/^\s*/)[0] + 'Changed' + value.match(/\s*$/)[0]);
    });

    it('accepts safe addresses', () => {
        for (const url of ['https://tsaweb.org/a?b=1', '/resources#your-state', 'mailto:a@b.org', 'tel:703', '']) expect(isSafeContentUrl(url), url).toBe(true);
    });
});

function memoryStorage() {
    const data = new Map();
    return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
}

// A content server with a published set that tests can change.
function fakeServer() {
    const published = new Map();
    const server = { online: true, calls: [], published };
    const answer = (rows) => (server.online ? { data: rows, error: null } : { data: null, error: { message: 'offline' } });
    server.client = {
        from: () => ({
            select: (columns) => ({
                then: (resolve) => { server.calls.push('list'); resolve(answer([...published].map(([key, v]) => ({ key, version: v.version })))); },
                in: async (_c, keys) => { server.calls.push(`download ${keys.join(',')}`); return answer(keys.map((key) => ({ key, ...published.get(key) }))); },
                columns,
            }),
        }),
    };
    server.publish = (key, change) => {
        const body = cms.bundledBody(key);
        change(body);
        published.set(key, { version: (published.get(key)?.version || 0) + 1, body });
    };
    return server;
}

describe('pictures that cannot load', () => {
    it('fall back to the built-in picture once, without looping', async () => {
        const { fallbackTo } = await import('../images.js');
        const img = { dataset: {}, src: 'https://project.supabase.co/missing.webp' };
        fallbackTo('/assets/built-in.png')({ currentTarget: img });
        expect(img.src).toBe('/assets/built-in.png');
        img.src = 'changed';
        fallbackTo('/assets/built-in.png')({ currentTarget: img });
        expect(img.src).toBe('changed');
    });
});

describe('delivery, caching and offline use', () => {
    const copy = () => cms.getDocument('data/links').roots.LINKS.tsaStore;
    const bundled = cms.bundledBody('data/links').LINKS.tsaStore;
    const setLink = (url) => (b) => { b.LINKS.tsaStore = url; };

    it('shows the built-in content on a fresh offline install', async () => {
        const server = fakeServer();
        server.online = false;
        const delivery = createDelivery({ client: server.client, storage: memoryStorage(), options });
        await expect(delivery.fetchPublished()).rejects.toThrow('offline');
        delivery.applySaved();
        expect(copy()).toBe(bundled);
    });

    it('downloads only what changed, and keeps the last good copy when offline after a restart', async () => {
        const server = fakeServer();
        const storage = memoryStorage();
        server.publish('data/links', setLink('https://example.org/v1'));
        server.publish('ui/dashboard', () => {});
        let delivery = createDelivery({ client: server.client, storage, options });
        await delivery.fetchPublished();
        server.calls.length = 0;
        await delivery.fetchPublished();
        expect(server.calls).toEqual(['list']);
        server.publish('data/links', setLink('https://example.org/v2'));
        server.calls.length = 0;
        await delivery.fetchPublished();
        expect(server.calls).toEqual(['list', 'download data/links']);

        reset();
        server.online = false;
        delivery = createDelivery({ client: server.client, storage, options });
        delivery.applySaved();
        expect(copy()).toBe('https://example.org/v2');
        await expect(delivery.fetchPublished()).rejects.toThrow();
        expect(copy()).toBe('https://example.org/v2');
    });

    it('returns to the built-in content when something is withdrawn', async () => {
        const server = fakeServer();
        const storage = memoryStorage();
        server.publish('data/links', setLink('https://example.org/temporary'));
        const delivery = createDelivery({ client: server.client, storage, options });
        await delivery.fetchPublished();
        delivery.applySaved();
        server.published.clear();
        await delivery.fetchPublished();
        expect(delivery.applySaved().changed).toBe(true);
        expect(copy()).toBe(bundled);
        expect([...storage.data.keys()]).toEqual([`${CACHE_PREFIX}index`]);
    });

    it('ignores a damaged cache, a bad document and unknown documents', async () => {
        const server = fakeServer();
        const storage = memoryStorage();
        storage.setItem(`${CACHE_PREFIX}index`, '{cut');
        server.publish('data/links', setLink('javascript:alert(1)'));
        server.published.set('ui/from-a-newer-app', { version: 1, body: {} });
        const delivery = createDelivery({ client: server.client, storage, options });
        await delivery.fetchPublished();
        expect(delivery.applySaved().rejected.map((r) => r.key)).toEqual(['data/links']);
        expect(copy()).toBe(bundled);
    });

    it('carries on when device storage is full', async () => {
        const server = fakeServer();
        server.publish('data/links', setLink('https://example.org/x'));
        const storage = { ...memoryStorage(), setItem: () => { throw new Error('QuotaExceededError'); } };
        const delivery = createDelivery({ client: server.client, storage, options });
        await expect(delivery.fetchPublished()).resolves.toBe(false);
    });

    describe('when changes are applied', () => {
        function setup({ first = true, delay = 0 } = {}) {
            let time = 0;
            const source = {
                hasSaved: () => !first,
                fetchPublished: vi.fn(async () => { time += delay; return true; }),
                applySaved: vi.fn(() => ({ changed: true })),
            };
            const onChange = vi.fn();
            const sync = createContentSync({ source, onChange, now: () => time });
            return { sync, source, onChange, advance: (ms) => { time += ms; } };
        }

        it('applies on a first launch only if it arrives quickly', async () => {
            const quick = setup();
            await quick.sync.start();
            expect(quick.onChange).toHaveBeenCalledTimes(1);
            const slow = setup({ delay: FIRST_APPLY_WINDOW_MS + 1 });
            await slow.sync.start();
            expect(slow.onChange).not.toHaveBeenCalled();
        });

        it('does not change a screen in use, and applies on the next return', async () => {
            const { sync, onChange, source, advance } = setup({ first: false });
            await sync.start();
            await sync.online();
            expect(onChange).not.toHaveBeenCalled();
            await sync.resume();
            expect(onChange).toHaveBeenCalledTimes(1);
            expect(source.fetchPublished).toHaveBeenCalledTimes(2);
            advance(MIN_CHECK_INTERVAL_MS);
            await sync.resume();
            expect(source.fetchPublished).toHaveBeenCalledTimes(3);
        });

        it('stays quiet when the server cannot be reached', async () => {
            const { sync, source } = setup();
            source.fetchPublished.mockRejectedValue(new Error('offline'));
            source.applySaved.mockReturnValue({ changed: false });
            await expect(sync.start()).resolves.toBeUndefined();
            await expect(sync.resume()).resolves.toBeUndefined();
        });
    });
});
