// DEVELOPMENT ONLY. An in-memory stand-in for trying the editor without a
// database: it follows the same draft, publish, history and restore rules but
// enforces no security and forgets everything on reload. It is left out of
// production builds.

import { DOCUMENTS, bundledBody } from '../../cms/documents.js';
import { prepareImage } from '../media.js';

const copy = (v) => (v === undefined || v === null ? v : JSON.parse(JSON.stringify(v)));

export function createMemoryBackend({ events = [] } = {}) {
    const published = new Map(DOCUMENTS.map((d) => [d.key, { version: 1, body: bundledBody(d.key), published_at: new Date().toISOString(), effective_date: null }]));
    const drafts = new Map();
    const versions = new Map(DOCUMENTS.map((d) => [d.key, [{ version: 1, action: 'published', note: 'Imported from the app', effective_date: null, published_at: new Date().toISOString(), body: bundledBody(d.key) }]]));
    const competitions = events.map(copy);
    const media = [];
    let signedIn = true;

    const conflict = () => new Error('conflict: this draft was changed somewhere else');
    const next = (key) => (versions.get(key)?.[0]?.version || 0) + 1;

    const api = {
        demo: true,
        supabaseUrl: import.meta.env.VITE_SUPABASE_URL || 'https://demo.supabase.co',
        state: async () => (signedIn ? { step: 'ready', email: 'demo@local' } : { step: 'sign-in' }),
        signIn: async () => { signedIn = true; return api.state(); },
        startEnrollment: async () => ({ factorId: 'demo', qr: '', secret: 'DEMO' }),
        verifyCode: async () => api.state(),
        signOut: async () => { signedIn = false; },
        overview: async () => ({
            published: [...published].map(([key, v]) => ({ key, version: v.version, published_at: v.published_at, effective_date: v.effective_date })),
            drafts: [...drafts].map(([key, v]) => ({ key, revision: v.revision, updated_at: v.updated_at })),
        }),
        load: async (key) => ({ published: copy(published.get(key)) || null, draft: copy(drafts.get(key)) || null }),
        async saveDraft(key, body, revision) {
            if ((drafts.get(key)?.revision || 0) !== (revision || 0)) throw conflict();
            const draft = { revision: (revision || 0) + 1, body: copy(body), updated_at: new Date().toISOString() };
            drafts.set(key, draft);
            return draft.revision;
        },
        discardDraft: async (key) => { drafts.delete(key); },
        async publish(key, revision, { note, effectiveDate, confirm } = {}) {
            const draft = drafts.get(key);
            if (!draft) throw new Error('there is no draft to publish');
            if (draft.revision !== revision) throw conflict();
            if (key.startsWith('legal/') && (!effectiveDate || confirm !== key)) throw new Error('legal documents need an effective date and confirmation');
            const version = next(key);
            const record = { version, action: 'published', note: note || null, effective_date: effectiveDate || null, published_at: new Date().toISOString(), body: copy(draft.body) };
            versions.set(key, [record, ...(versions.get(key) || [])]);
            if (key.startsWith('competition/')) {
                const at = competitions.findIndex((e) => `competition/${e.id}` === key);
                if (at === -1) competitions.push(copy(draft.body));
                else competitions[at] = copy(draft.body);
            } else published.set(key, { version, body: copy(draft.body), published_at: record.published_at, effective_date: record.effective_date });
            drafts.delete(key);
            return version;
        },
        history: async (key) => copy(versions.get(key) || []),
        async restore(key, version) {
            const old = (versions.get(key) || []).find((v) => v.version === version);
            if (!old) throw new Error('version not found');
            return api.saveDraft(key, old.body, drafts.get(key)?.revision || 0);
        },
        async withdraw(key, note) {
            if (key.startsWith('legal/')) throw new Error('legal documents cannot be withdrawn, publish a corrected version');
            const live = published.get(key);
            if (!live) throw new Error('nothing is published');
            const version = next(key);
            versions.set(key, [{ version, action: 'withdrawn', note, effective_date: null, published_at: new Date().toISOString(), body: live.body }, ...versions.get(key)]);
            published.delete(key);
            return version;
        },
        competitions: async () => copy(competitions),
        listMedia: async () => [...media],
        async uploadMedia(file) {
            const { name } = await prepareImage(file);
            const url = `${api.supabaseUrl}/storage/v1/object/public/cms-media/${name}`;
            if (!media.some((m) => m.name === name)) media.unshift({ name, url, preview: URL.createObjectURL(file) });
            return { name, url };
        },
        removeMedia: async (name) => { const at = media.findIndex((m) => m.name === name); if (at >= 0) media.splice(at, 1); },
    };
    return api;
}
