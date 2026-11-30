// Content migration and the whole publish-to-app path on a throwaway local
// PostgreSQL server: seed, read as the public, edit and publish as the
// administrator, deliver to the app, roll back. Synthetic users only.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startPostgres, hasPostgres, as } from './localPostgres.js';

vi.mock('../../src/services/supabase.js', () => ({ supabase: {} }));

const root = join(import.meta.dirname, '..', '..');
const SUPABASE = 'https://project.supabase.co';
const json = (value) => `$t$${JSON.stringify(value)}$t$::jsonb`;

describe.skipIf(!hasPostgres)('content migration and delivery', () => {
    let pg;
    let cms;
    let createDelivery;

    // The app's two public queries, answered by the database as the anon role.
    function publicClient() {
        const rows = (sql) => {
            const result = pg.run(as.anon, `select coalesce(json_agg(r), '[]') from (${sql}) r`);
            return result.ok ? { data: JSON.parse(result.out), error: null } : { data: null, error: { message: result.error } };
        };
        return {
            from: () => ({
                select: (columns) => {
                    const run = (where = '') => rows(`select ${columns} from public.cms_published ${where}`);
                    return {
                        then: (resolve, reject) => Promise.resolve(run()).then(resolve, reject),
                        in: async (_column, keys) => run(`where key in (${keys.map((k) => `'${k}'`).join(',')})`),
                    };
                },
            }),
        };
    }

    function memoryStorage() {
        const data = new Map();
        return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
    }

    function publish(key, body, extra = '') {
        const saved = pg.run(as.admin, `select public.cms_save_draft('${key}', ${json(body)}, 0)`);
        if (!saved.ok) throw new Error(saved.error);
        const published = pg.run(as.admin, `select public.cms_publish('${key}', 1${extra})`);
        if (!published.ok) throw new Error(published.error);
    }

    beforeAll(async () => {
        pg = startPostgres(['supabase/tests/supabase_stub.sql', 'supabase/cms/01_cms_schema.sql', 'supabase/cms/02_seed.sql']);
        cms = await import('../../src/cms/documents.js');
        ({ createDelivery } = await import('../../src/cms/delivery.js'));
    }, 180000);

    afterAll(() => pg?.stop());

    it('holds every document, identical to the content built into the app', () => {
        const stored = JSON.parse(pg.run(as.anon, 'select json_object_agg(key, body) from public.cms_published').out);
        expect(Object.keys(stored).sort()).toEqual(cms.DOCUMENTS.map((d) => d.key).sort());
        for (const d of cms.DOCUMENTS) expect(stored[d.key], d.key).toEqual(cms.bundledBody(d.key));
    });

    it('has a seed file that is up to date with the code', async () => {
        const { seedSql } = await import('../../scripts/cmsSeed.mjs');
        const expected = seedSql(cms.DOCUMENTS.map((d) => ({ key: d.key, body: cms.bundledBody(d.key) })));
        expect(readFileSync(join(root, 'supabase/cms/02_seed.sql'), 'utf8').replace(/\r\n/g, '\n')).toBe(expected);
    });

    it('reaches a device with nothing rejected and nothing changed', async () => {
        const storage = memoryStorage();
        const delivery = createDelivery({ client: publicClient(), storage, options: { supabaseUrl: SUPABASE } });
        expect(await delivery.fetchPublished()).toBe(true);
        expect(delivery.applySaved().rejected).toEqual([]);
        for (const d of cms.DOCUMENTS) expect(cms.currentBody(d.key), d.key).toEqual(cms.bundledBody(d.key));
        expect(await delivery.fetchPublished()).toBe(false); // nothing new, nothing downloaded again
    });

    it('shows published text, link, image and legal changes in the running app, then rolls back', async () => {
        const { copy } = cms.getDocument('ui/dashboard').roots;
        const { LINKS } = cms.getDocument('data/links').roots;
        const { MEDIA } = cms.getDocument('media/app').roots;
        const storage = memoryStorage();
        const delivery = createDelivery({ client: publicClient(), storage, options: { supabaseUrl: SUPABASE } });
        await delivery.fetchPublished();
        delivery.applySaved();

        const dashboard = cms.bundledBody('ui/dashboard');
        const field = Object.keys(dashboard.copy)[0];
        dashboard.copy[field] = 'Edited remotely';
        publish('ui/dashboard', dashboard);
        const links = cms.bundledBody('data/links');
        links.LINKS.tsaStore = 'https://example.org/new-store';
        publish('data/links', links);
        const media = cms.bundledBody('media/app');
        const picture = `${SUPABASE}${cms.STORAGE_PATH}home-1a2b.webp`;
        media.MEDIA.slots.homeOfficers = picture;
        publish('media/app', media);
        const privacy = cms.bundledBody('legal/privacy');
        privacy.doc.body += '\n\n## A new section\n\nNew wording.';
        publish('legal/privacy', privacy, ", 'new section', date '2027-01-01', 'legal/privacy'");

        expect(copy[field]).not.toBe('Edited remotely'); // nothing changes before the app fetches
        expect(await delivery.fetchPublished()).toBe(true);
        expect(delivery.applySaved()).toMatchObject({ changed: true, rejected: [] });
        expect(copy[field]).toBe('Edited remotely');
        expect(LINKS.tsaStore).toBe('https://example.org/new-store');
        expect(MEDIA.slots.homeOfficers).toBe(picture);
        expect(cms.getDocument('legal/privacy').roots.doc.body).toContain('## A new section');

        pg.run(as.admin, "select public.cms_restore('ui/dashboard', 1)");
        expect(pg.run(as.admin, "select public.cms_publish('ui/dashboard', 1, 'roll back')").ok).toBe(true);
        await delivery.fetchPublished();
        delivery.applySaved();
        expect(cms.currentBody('ui/dashboard')).toEqual(cms.bundledBody('ui/dashboard'));
    });

    it('does not overwrite published edits when the seed is run again', () => {
        const before = pg.run(as.anon, "select version || body::text from public.cms_published where key = 'data/links'").out;
        expect(pg.file('supabase/cms/02_seed.sql').ok).toBe(true);
        expect(pg.run(as.anon, "select version || body::text from public.cms_published where key = 'data/links'").out).toBe(before);
    });
});
