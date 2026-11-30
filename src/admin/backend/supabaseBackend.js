// The editor's connection to Supabase. It uses only the public anon key. Every
// permission is decided by the database (supabase/cms/01_cms_schema.sql): this
// file cannot grant itself anything.

import { createClient } from '@supabase/supabase-js';
import { prepareImage } from '../media.js';

const BUCKET = 'cms-media';

const unwrap = ({ data, error }) => {
    if (error) throw new Error(error.message || 'The request failed.');
    return data;
};

export function createSupabaseBackend(url = import.meta.env.VITE_SUPABASE_URL, key = import.meta.env.VITE_SUPABASE_ANON_KEY, makeClient = createClient) {
    // A separate session from the student app, forgotten when the tab closes.
    const client = makeClient(url, key, {
        auth: {
            storageKey: 'tsa-hub-admin-session',
            storage: typeof sessionStorage !== 'undefined' ? sessionStorage : undefined,
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: false,
        },
    });
    const rpc = async (name, args) => unwrap(await client.rpc(name, args));

    async function state() {
        const session = unwrap(await client.auth.getSession()).session;
        if (!session) return { step: 'sign-in' };
        const level = unwrap(await client.auth.mfa.getAuthenticatorAssuranceLevel());
        if (level.currentLevel !== 'aal2') {
            const factors = unwrap(await client.auth.mfa.listFactors());
            const factor = (factors.totp || []).find((f) => f.status === 'verified');
            return factor ? { step: 'code', factorId: factor.id } : { step: 'enroll' };
        }
        // The database says whether this account is the administrator.
        const admin = await rpc('cms_is_admin');
        return admin ? { step: 'ready', email: session.user.email } : { step: 'not-admin' };
    }

    return {
        supabaseUrl: url,
        state,
        async signIn(email, password) {
            unwrap(await client.auth.signInWithPassword({ email, password }));
            return state();
        },
        async startEnrollment() {
            // An unfinished earlier attempt would block a new one.
            const factors = unwrap(await client.auth.mfa.listFactors());
            for (const f of factors.all || []) if (f.status !== 'verified') await client.auth.mfa.unenroll({ factorId: f.id });
            const data = unwrap(await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'TSA Hub admin' }));
            return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
        },
        async verifyCode(factorId, code) {
            unwrap(await client.auth.mfa.challengeAndVerify({ factorId, code }));
            return state();
        },
        async signOut() {
            await client.auth.signOut();
        },

        async overview() {
            const [published, drafts] = await Promise.all([
                client.from('cms_published').select('key,version,published_at,effective_date'),
                client.from('cms_drafts').select('key,revision,updated_at'),
            ]);
            return { published: unwrap(published), drafts: unwrap(drafts) };
        },
        async load(documentKey) {
            const [published, draft] = await Promise.all([
                client.from('cms_published').select('version,body,published_at,effective_date').eq('key', documentKey).maybeSingle(),
                client.from('cms_drafts').select('revision,body,updated_at').eq('key', documentKey).maybeSingle(),
            ]);
            return { published: unwrap(published), draft: unwrap(draft) };
        },
        saveDraft: (documentKey, body, revision) => rpc('cms_save_draft', { p_key: documentKey, p_body: body, p_expected_revision: revision }),
        discardDraft: (documentKey) => rpc('cms_discard_draft', { p_key: documentKey }),
        publish: (documentKey, revision, { note = null, effectiveDate = null, confirm = null } = {}) =>
            rpc('cms_publish', { p_key: documentKey, p_expected_revision: revision, p_note: note || null, p_effective_date: effectiveDate || null, p_confirm: confirm }),
        async history(documentKey) {
            return unwrap(await client.from('cms_versions').select('version,action,note,effective_date,published_at,body').eq('key', documentKey).order('version', { ascending: false }).limit(50));
        },
        restore: (documentKey, version) => rpc('cms_restore', { p_key: documentKey, p_version: version }),
        withdraw: (documentKey, note) => rpc('cms_withdraw', { p_key: documentKey, p_note: note || null }),

        async competitions() {
            return unwrap(await client.from('events').select('*').order('division').order('name'));
        },

        async listMedia() {
            const files = unwrap(await client.storage.from(BUCKET).list('', { limit: 500, sortBy: { column: 'created_at', order: 'desc' } }));
            return files.filter((f) => f.name && !f.name.startsWith('.')).map((f) => ({ name: f.name, url: client.storage.from(BUCKET).getPublicUrl(f.name).data.publicUrl }));
        },
        async uploadMedia(file) {
            const { name, type } = await prepareImage(file);
            const { error } = await client.storage.from(BUCKET).upload(name, file, { contentType: type, cacheControl: '31536000', upsert: false });
            // The same picture has the same name, so "already exists" is success.
            if (error && !/exists|duplicate/i.test(error.message)) throw new Error(error.message);
            return { name, url: client.storage.from(BUCKET).getPublicUrl(name).data.publicUrl };
        },
        async removeMedia(name) {
            unwrap(await client.storage.from(BUCKET).remove([name]));
        },
    };
}
