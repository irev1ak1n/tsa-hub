import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('../../services/supabase.js', () => ({ supabase: {} }));

const { createSupabaseBackend } = await import('../backend/supabaseBackend.js');
const { createMemoryBackend } = await import('../backend/memoryBackend.js');
const { prepareImage, MAX_IMAGE_BYTES } = await import('../media.js');
const model = await import('../model.js');
const { validateCompetition, newCompetition, linesToLinks, linksToLines } = await import('../competitions.js');
const { DOCUMENTS, bundledBody, validateDocument } = await import('../../cms/documents.js');
const { Node, RichEditor } = await import('../components/Fields.jsx');
const { PublishDialog } = await import('../components/Review.jsx');
const { default: SignIn } = await import('../components/SignIn.jsx');
const { readPreview, PREVIEW_KEY, PREVIEW_MS } = await import('../../cms/preview.js');

const root = join(import.meta.dirname, '..', '..', '..');

describe('administrator sign-in states', () => {
    function backendWith({ session = true, level = 'aal2', factors = [], isAdmin = true } = {}) {
        const calls = { rpc: [], options: null };
        const client = {
            auth: {
                getSession: async () => ({ data: { session: session ? { user: { email: 'a@example.org' } } : null }, error: null }),
                signInWithPassword: async () => ({ data: {}, error: null }),
                mfa: {
                    getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: level }, error: null }),
                    listFactors: async () => ({ data: { totp: factors, all: factors }, error: null }),
                },
            },
            rpc: async (name, args) => { calls.rpc.push([name, args]); return { data: name === 'cms_is_admin' ? isAdmin : 1, error: null }; },
        };
        const backend = createSupabaseBackend('https://p.supabase.co', 'anon', (_u, _k, options) => { calls.options = options; return client; });
        return { backend, calls, client };
    }

    it('asks to sign in, then for a second factor, before anything else', async () => {
        expect(await backendWith({ session: false }).backend.state()).toEqual({ step: 'sign-in' });
        expect(await backendWith({ level: 'aal1' }).backend.state()).toEqual({ step: 'enroll' });
        expect(await backendWith({ level: 'aal1', factors: [{ id: 'f1', status: 'verified' }] }).backend.state()).toEqual({ step: 'code', factorId: 'f1' });
    });

    it('turns away an account the database does not list', async () => {
        expect(await backendWith({ isAdmin: false }).backend.state()).toEqual({ step: 'not-admin' });
        expect((await backendWith().backend.state()).step).toBe('ready');
    });

    it('keeps its session apart from the app and only until the tab closes', () => {
        const { calls } = backendWith();
        expect(calls.options.auth.storageKey).toBe('tsa-hub-admin-session');
        expect(calls.options.auth.detectSessionInUrl).toBe(false);
    });

    it('offers no way to create an account', () => {
        for (const file of ['backend/supabaseBackend.js', 'components/SignIn.jsx']) {
            expect(readFileSync(join(root, 'src/admin', file), 'utf8'), file).not.toMatch(/signUp|signInWithOtp|signInAnonymously|signInWithOAuth|resetPasswordForEmail/);
        }
        const html = renderToStaticMarkup(h(SignIn, { backend: {}, auth: { step: 'sign-in' }, onChange() {} }));
        expect(html).not.toMatch(/sign up|create account|register/i);
    });

    it('sends the expected revision and confirmation with each write', async () => {
        const { backend, calls } = backendWith();
        await backend.saveDraft('ui/dashboard', { a: 1 }, 3);
        await backend.publish('legal/privacy', 4, { note: '', effectiveDate: '2027-01-01', confirm: 'legal/privacy' });
        expect(calls.rpc).toEqual([
            ['cms_save_draft', { p_key: 'ui/dashboard', p_body: { a: 1 }, p_expected_revision: 3 }],
            ['cms_publish', { p_key: 'legal/privacy', p_expected_revision: 4, p_note: null, p_effective_date: '2027-01-01', p_confirm: 'legal/privacy' }],
        ]);
    });

    it('uses no privileged key anywhere in the editor', () => {
        const source = ['backend/supabaseBackend.js', 'main.jsx', 'AdminApp.jsx'].map((f) => readFileSync(join(root, 'src/admin', f), 'utf8')).join('\n');
        expect(source).not.toMatch(/SERVICE_ROLE|service_role|sb_secret_/);
        expect(source).toContain('VITE_SUPABASE_ANON_KEY');
    });
});

describe('draft, publish, history and restore workflow', () => {
    let backend;
    beforeAll(() => { backend = createMemoryBackend({ events: [] }); });

    it('keeps drafts off the live copy until published, and restores through a draft', async () => {
        const key = 'ui/dashboard';
        const original = bundledBody(key);
        const edited = model.setAt(original, ['copy', Object.keys(original.copy)[0]], 'Edited');
        await backend.saveDraft(key, edited, 0);
        expect((await backend.load(key)).published.body).toEqual(original);
        await expect(backend.saveDraft(key, edited, 0)).rejects.toThrow(/conflict/);
        await backend.publish(key, 1, { note: 'n' });
        expect((await backend.load(key)).published).toMatchObject({ version: 2, body: edited });
        expect((await backend.history(key)).map((v) => v.version)).toEqual([2, 1]);
        await backend.restore(key, 1);
        expect((await backend.load(key)).published.body).toEqual(edited);
        await backend.publish(key, 1);
        expect((await backend.load(key)).published).toMatchObject({ version: 3, body: original });
    });

    it('will not publish a legal document without the deliberate steps', async () => {
        await backend.saveDraft('legal/terms', bundledBody('legal/terms'), 0);
        await expect(backend.publish('legal/terms', 1, {})).rejects.toThrow(/confirmation/);
        await expect(backend.withdraw('legal/terms')).rejects.toThrow(/cannot be withdrawn/);
    });

    it('keeps the publish button off until a legal change is reviewed and confirmed', () => {
        const html = renderToStaticMarkup(h(PublishDialog, { documentKey: 'legal/privacy', legal: true, changes: [], onPublish() {}, onCancel() {} }));
        expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Publish now/);
        expect(html).toContain('Effective date');
    });
});

describe('picture uploads', () => {
    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4];
    const file = (bytes, type, name = 'My Photo.PNG', size) => {
        const data = new Uint8Array(bytes);
        return { name, type, size: size ?? data.length, arrayBuffer: async () => data.buffer };
    };

    it('names a file after its contents, so a new picture gets a new address', async () => {
        const a = await prepareImage(file(png, 'image/png'));
        expect(a.name).toMatch(/^my-photo-[0-9a-f]{16}\.png$/);
        expect((await prepareImage(file(png, 'image/png'))).name).toBe(a.name);
        expect((await prepareImage(file([...png, 5], 'image/png'))).name).not.toBe(a.name);
    });

    it.each([
        ['an SVG', file([0x3c, 0x73, 0x76, 0x67], 'image/svg+xml'), /SVG/],
        ['HTML called a picture', file([0x3c, 0x68, 0x74, 0x6d, 0x6c], 'image/png'), /do not match/],
        ['a JPEG called a PNG', file([0xff, 0xd8, 0xff, 0xe0], 'image/png'), /do not match/],
        ['an empty file', file([], 'image/png'), /empty/],
        ['a huge file', file(png, 'image/png', 'x.png', MAX_IMAGE_BYTES + 1), /5 MB/],
        ['an unknown type', file(png, 'application/pdf'), /PNG, JPEG/],
    ])('refuses %s', async (_name, input, message) => {
        await expect(prepareImage(input)).rejects.toThrow(message);
    });
});

describe('editing helpers', () => {
    it('changes a copy, never the original', () => {
        const doc = { list: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }] };
        const next = model.setAt(doc, ['list', 1, 'title'], 'C');
        expect(doc.list[1].title).toBe('B');
        expect(next.list[1].title).toBe('C');
        expect(model.moveItem(next.list, 1, 0).map((x) => x.id)).toEqual(['b', 'a']);
        expect(model.removeAt(next, ['list', 0]).list).toHaveLength(1);
        expect(model.describeChanges(doc, next)).toEqual([{ path: 'List › Item 2 › Title', before: 'B', after: 'C' }]);
    });

    it('adds a blank item with a new id that passes validation', () => {
        const body = bundledBody('data/help');
        body.HELP_ARTICLES.push(model.blankLike(body.HELP_ARTICLES[0], body.HELP_ARTICLES.map((a) => a.id)));
        const added = body.HELP_ARTICLES.at(-1);
        expect(added.id).toMatch(/^new-/);
        expect(added.title).toBe('');
        expect(validateDocument('data/help', body)).toEqual([]);
    });

    it('checks competitions before saving them', () => {
        expect(validateCompetition({ ...newCompetition(), id: 'hs-new', name: 'New' })).toEqual([]);
        const bad = validateCompetition({ ...newCompetition(), id: 'Bad Id', name: '', division: 'X', theme_url: 'Doc|javascript:alert(1)' });
        expect(bad.length).toBeGreaterThanOrEqual(4);
        expect(linesToLinks(linksToLines('A|https://a.org;B|https://b.org'))).toBe('A|https://a.org;B|https://b.org');
    });
});

describe('the editor can draw every document', () => {
    const context = { backend: {}, legal: false, formatted: false, fixedLength: false, sampleFor: () => undefined, refTitle: () => 'Officers' };
    it.each(DOCUMENTS.map((d) => d.key))('%s', (key) => {
        const body = bundledBody(key);
        for (const [name, value] of Object.entries(body)) {
            const html = renderToStaticMarkup(h(Node, { name, value, path: [name], onChange() {}, context: { ...context, legal: key.startsWith('legal/') }, query: '', bare: true }));
            expect(typeof html).toBe('string');
        }
    });

    it('gives long legal text a formatting toolbar and a safe preview', () => {
        const html = renderToStaticMarkup(h(RichEditor, { label: 'x', value: '## Head\n\n<script>1</script>', onChange() {} }));
        for (const label of ['Heading', '• List', '1. List', 'Link', 'Note']) expect(html).toContain(label);
        expect(html).toContain('<h2 class="doc-h2">Head</h2>');
        expect(html).not.toContain('<script>');
    });
});

describe('preview', () => {
    const storage = (at) => ({ getItem: (k) => (k === PREVIEW_KEY ? JSON.stringify({ at, key: 'ui/dashboard', body: { copy: {} } }) : null) });
    it('needs both the address flag and a recent draft from this browser', () => {
        expect(readPreview({ search: '', storage: storage(1000), now: 1000 })).toBeNull();
        expect(readPreview({ search: '?cmsPreview=1', storage: storage(1000), now: 1000 + PREVIEW_MS + 1 })).toBeNull();
        expect(readPreview({ search: '?cmsPreview=1', storage: storage(1000), now: 2000 })).toMatchObject({ key: 'ui/dashboard' });
    });
});

describe('the editor stays out of the iOS app', () => {
    afterAll(() => {});
    it('is excluded from the native build', () => {
        expect(readFileSync(join(root, 'scripts/buildNative.mjs'), 'utf8')).toContain("NATIVE_BUILD: '1'");
        expect(readFileSync(join(root, 'vite.config.js'), 'utf8')).toContain("process.env.NATIVE_BUILD === '1' ? ['index.html']");
        expect(readFileSync(join(root, 'src/App.jsx'), 'utf8')).not.toMatch(/admin/i);
    });
});
