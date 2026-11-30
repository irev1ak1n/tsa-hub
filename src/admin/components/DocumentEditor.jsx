import { useCallback, useEffect, useMemo, useState } from 'react';
import { bundledBody, conform, getDocument, validateDocument } from '../../cms/documents.js';
import { describeChanges, getAt, setAt } from '../model.js';
import { openPreview } from '../preview.js';
import { Node, ImagePicker } from './Fields.jsx';
import { PublishDialog, History, Changes } from './Review.jsx';
import { friendlyError } from '../errors.js';

// Pictures keyed by name (officers, competitions) need a way to add an entry.
function MediaExtras({ body, onChange, backend }) {
    const [kind, setKind] = useState('officers');
    const [key, setKey] = useState('');
    const names = kind === 'officers'
        ? bundledBody('data/national-officers').NATIONAL_OFFICERS.map((o) => o.img)
        : Object.keys(bundledBody('data/event-guidance').EVENT_GUIDANCE);
    return (
        <fieldset className="a-extras">
            <legend>Replace an officer photo or competition picture</legend>
            <div className="a-row">
                <select aria-label="Kind of picture" value={kind} onChange={(e) => { setKind(e.target.value); setKey(''); }}>
                    <option value="officers">Officer photo</option>
                    <option value="events">Competition picture</option>
                </select>
                <input aria-label="Which one" list="a-media-keys" placeholder="Name or competition id" value={key} onChange={(e) => setKey(e.target.value.trim())} />
                <datalist id="a-media-keys">{names.map((n) => <option key={n} value={n} />)}</datalist>
            </div>
            {/^[a-z0-9-]+$/.test(key) && (
                <ImagePicker label={key} backend={backend} value={body.MEDIA[kind][key] || ''} onChange={(url) => {
                    const next = { ...body.MEDIA[kind] };
                    if (url) next[key] = url; else delete next[key];
                    onChange(['MEDIA', kind], next);
                }} />
            )}
        </fieldset>
    );
}

export default function DocumentEditor({ documentKey, backend, onChanged, setDirty }) {
    const meta = getDocument(documentKey);
    const [loaded, setLoaded] = useState(null);
    const [body, setBody] = useState(null);
    const [saved, setSaved] = useState(null);
    const [query, setQuery] = useState('');
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const [panel, setPanel] = useState(null); // 'publish' | 'history' | 'changes'
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        const data = await backend.load(documentKey);
        // Start from the draft, else what is live, else what the app ships with.
        const start = data.draft?.body || data.published?.body || bundledBody(documentKey);
        const fitted = /^(ui|legal)\/|^data\/links$|^media\/app$/.test(documentKey) ? conform(start, bundledBody(documentKey)) : start;
        setLoaded(data);
        setBody(fitted);
        setSaved(fitted);
    }, [backend, documentKey]);

    useEffect(() => {
        setLoaded(null);
        setBody(null);
        setMessage('');
        setError('');
        setPanel(null);
        setQuery('');
        load().catch((err) => setError(friendlyError(err)));
    }, [load]);

    const dirty = !!body && JSON.stringify(body) !== JSON.stringify(saved);
    useEffect(() => { setDirty(dirty); return () => setDirty(false); }, [dirty, setDirty]);

    const problems = useMemo(() => (body ? validateDocument(documentKey, body, { supabaseUrl: backend.supabaseUrl }) : []), [body, documentKey, backend]);
    const change = useCallback((path, value) => { setMessage(''); setBody((b) => setAt(b, path, value)); }, []);

    const context = useMemo(() => ({
        backend,
        legal: !!meta.legal,
        formatted: documentKey === 'data/help',
        fixedLength: !!meta.fixedIds,
        // When a list is empty, the built-in content shows what an item looks like.
        sampleFor: (path) => {
            const list = getAt(bundledBody(documentKey), path.map((p) => (typeof p === 'number' ? 0 : p)));
            return Array.isArray(list) ? list[0] : undefined;
        },
        refTitle: (ref) => getDocument(ref.split('#')[0])?.title || ref,
    }), [backend, meta, documentKey]);

    const run = async (work, done) => {
        setBusy(true);
        setError('');
        try { await work(); setMessage(done); onChanged(); }
        catch (err) { setError(friendlyError(err)); }
        setBusy(false);
    };

    async function saveDraft() {
        if (problems.length) throw new Error('Fix the problems listed above before saving.');
        const revision = await backend.saveDraft(documentKey, body, loaded.draft?.revision || 0);
        setLoaded((l) => ({ ...l, draft: { revision, body } }));
        setSaved(body);
        return revision;
    }

    if (!body) return <div className="a-pane">{error ? <p className="a-error" role="alert">{error}</p> : <p>Loading…</p>}</div>;

    const live = loaded.published?.body || bundledBody(documentKey);
    const pending = describeChanges(live, body);

    return (
        <div className="a-pane">
            <header className="a-dochead">
                <div>
                    <h2>{meta.title}</h2>
                    <p className="a-help">
                        <code>{documentKey}</code> · {loaded.published ? `Live version ${loaded.published.version}` : 'Showing the built-in content'}
                        {loaded.draft ? ' · Unpublished draft' : ''}{dirty ? ' · Unsaved changes' : ''}
                        {loaded.published?.effective_date ? ` · Effective ${loaded.published.effective_date}` : ''}
                    </p>
                    {meta.routes.length > 0 && <p className="a-help">Appears on: {meta.routes.join(', ')}</p>}
                </div>
                <div className="a-row">
                    <button type="button" disabled={busy || !dirty || problems.length > 0} onClick={() => run(saveDraft, 'Draft saved. The app has not changed.')}>Save draft</button>
                    <button type="button" disabled={!meta.routes.length || problems.length > 0} onClick={() => openPreview(documentKey, body, meta.routes[0])}>Preview</button>
                    <button type="button" onClick={() => setPanel(panel === 'changes' ? null : 'changes')}>Changes ({pending.length})</button>
                    <button type="button" onClick={() => setPanel(panel === 'history' ? null : 'history')}>History</button>
                    {loaded.draft && (
                        <button type="button" disabled={busy} onClick={() => { if (window.confirm('Throw away this draft?')) run(async () => { await backend.discardDraft(documentKey); await load(); }, 'Draft discarded.'); }}>Discard draft</button>
                    )}
                    <button type="button" className="a-primary" disabled={busy || problems.length > 0 || (!dirty && !loaded.draft)} onClick={() => setPanel('publish')}>Publish…</button>
                </div>
            </header>

            {message && <p className="a-ok" role="status">{message}</p>}
            {error && <p className="a-error" role="alert">{error}</p>}
            {problems.length > 0 && (
                <div className="a-error" role="alert">
                    <strong>These must be fixed first:</strong>
                    <ul>{problems.slice(0, 8).map((p) => <li key={p}>{p}</li>)}</ul>
                </div>
            )}

            {panel === 'changes' && <Changes title="Compared with what is live" changes={pending} />}
            {panel === 'history' && (
                <History backend={backend} documentKey={documentKey} current={body} legal={!!meta.legal}
                    onRestore={(version) => run(async () => { await backend.restore(documentKey, version); await load(); setPanel(null); }, `Version ${version} is now a draft. Review it, then publish.`)}
                    onWithdraw={loaded.published ? () => { if (window.confirm('Go back to the content built into the app?')) run(async () => { await backend.withdraw(documentKey, 'Withdrawn'); await load(); setPanel(null); }, 'Withdrawn. The app now shows its built-in content.'); } : null} />
            )}
            {panel === 'publish' && (
                <PublishDialog documentKey={documentKey} legal={!!meta.legal} changes={pending} busy={busy}
                    onCancel={() => setPanel(null)}
                    onPublish={(details) => run(async () => {
                        const revision = dirty || !loaded.draft ? await saveDraft() : loaded.draft.revision;
                        await backend.publish(documentKey, revision, details);
                        await load();
                        setPanel(null);
                    }, 'Published. People see it the next time they open or return to the app.')} />
            )}

            <input type="search" className="a-search" placeholder="Find text in this section" aria-label="Find text in this section" value={query} onChange={(e) => setQuery(e.target.value)} />
            {meta.media && <MediaExtras body={body} onChange={change} backend={backend} />}
            {Object.entries(body).map(([name, value]) => (
                <Node key={`${documentKey}:${name}`} name={name} value={value} path={[name]} onChange={change} context={context} query={query.trim().toLowerCase()} bare={Object.keys(body).length === 1} />
            ))}
        </div>
    );
}
