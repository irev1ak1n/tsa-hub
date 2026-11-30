import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DOCUMENTS } from '../cms/documents.js';
import DocumentEditor from './components/DocumentEditor.jsx';
import CompetitionEditor from './components/CompetitionEditor.jsx';
import MediaLibrary from './components/MediaLibrary.jsx';
import SignIn from './components/SignIn.jsx';
import { friendlyError } from './errors.js';

const GROUPS = ['Legal', 'Help Center', 'Competitions', 'Calendar', 'National Conference', 'People and states', 'Resources', 'Links and images', 'Screen text'];

// Every app page with the documents that supply it, for browsing by page.
function pageIndex() {
    const pages = new Map();
    for (const d of DOCUMENTS) for (const route of d.routes) pages.set(route, [...(pages.get(route) || []), d]);
    return [...pages].sort(([a], [b]) => a.localeCompare(b));
}

function Sidebar({ view, onOpen, overview }) {
    const [mode, setMode] = useState('sections');
    const [query, setQuery] = useState('');
    const drafts = new Set(overview.drafts.map((d) => d.key));
    const q = query.trim().toLowerCase();
    const pages = useMemo(pageIndex, []);
    // Searching looks inside the text too, so a sentence on screen can be found.
    const found = (d) => !q || `${d.title} ${d.key} ${d.routes.join(' ')}`.toLowerCase().includes(q) || JSON.stringify(Object.values(d.roots)).toLowerCase().includes(q);
    const link = (d) => (
        <button type="button" key={d.key} className={view.type === 'document' && view.key === d.key ? 'is-active' : ''} onClick={() => onOpen({ type: 'document', key: d.key })}>
            {d.title}{drafts.has(d.key) && <em>draft</em>}
        </button>
    );
    return (
        <nav className="a-side" aria-label="Content">
            <input type="search" placeholder="Search all content" aria-label="Search all content" value={query} onChange={(e) => setQuery(e.target.value)} />
            <div className="a-tabs">
                <button type="button" className={mode === 'sections' ? 'is-active' : ''} onClick={() => setMode('sections')}>Sections</button>
                <button type="button" className={mode === 'pages' ? 'is-active' : ''} onClick={() => setMode('pages')}>App pages</button>
            </div>
            <button type="button" className={view.type === 'competitions' ? 'is-active' : ''} onClick={() => onOpen({ type: 'competitions' })}>Competitions list</button>
            <button type="button" className={view.type === 'media' ? 'is-active' : ''} onClick={() => onOpen({ type: 'media' })}>Picture library</button>
            {mode === 'sections' && GROUPS.map((group) => {
                const docs = DOCUMENTS.filter((d) => d.group === group && found(d));
                if (!docs.length) return null;
                return (
                    <details key={group} open={!!q || group !== 'Screen text'}>
                        <summary>{group} ({docs.length})</summary>
                        {docs.map(link)}
                    </details>
                );
            })}
            {mode === 'pages' && pages.filter(([route, docs]) => !q || route.includes(q) || docs.some(found)).map(([route, docs]) => (
                <details key={route} open={!!q}>
                    <summary>{route}</summary>
                    {docs.map(link)}
                </details>
            ))}
        </nav>
    );
}

export default function AdminApp({ backend }) {
    const [auth, setAuth] = useState(null);
    const [view, setView] = useState({ type: 'home' });
    const [overview, setOverview] = useState({ published: [], drafts: [] });
    const [error, setError] = useState('');
    const dirty = useRef(false);
    const setDirty = useCallback((value) => { dirty.current = value; }, []);

    useEffect(() => { backend.state().then(setAuth).catch((e) => { setAuth({ step: 'sign-in' }); setError(friendlyError(e)); }); }, [backend]);
    const refresh = useCallback(() => { backend.overview().then(setOverview).catch((e) => setError(friendlyError(e))); }, [backend]);
    useEffect(() => { if (auth?.step === 'ready') refresh(); }, [auth, refresh]);
    useEffect(() => {
        const warn = (e) => { if (dirty.current) { e.preventDefault(); e.returnValue = ''; } };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, []);

    const open = (next) => {
        if (dirty.current && !window.confirm('Leave without saving your changes?')) return;
        dirty.current = false;
        setError('');
        setView(next);
    };

    if (!auth) return <main className="a-signin"><p>Loading…</p></main>;
    if (auth.step !== 'ready') return <SignIn backend={backend} auth={auth} onChange={setAuth} initialError={error} />;

    return (
        <div className="a-shell">
            <header className="a-top">
                <strong>TSA Hub content</strong>
                {backend.demo && <span className="a-demo">Demo mode: nothing is saved</span>}
                <span className="a-spacer" />
                <span className="a-help">{auth.email}</span>
                <button type="button" onClick={async () => { if (dirty.current && !window.confirm('Leave without saving your changes?')) return; await backend.signOut(); setAuth({ step: 'sign-in' }); }}>Sign out</button>
            </header>
            <Sidebar view={view} onOpen={open} overview={overview} />
            <main className="a-main">
                {error && <p className="a-error" role="alert">{error}</p>}
                {view.type === 'home' && (
                    <div className="a-pane">
                        <h2>What would you like to change?</h2>
                        <p>Pick a section on the left, or use “App pages” to find a screen. Search also looks inside the text.</p>
                        <p>{overview.published.length} sections are published. {overview.drafts.length} have unpublished drafts.</p>
                        {overview.drafts.map((d) => (
                            <p key={d.key}><button type="button" onClick={() => open(d.key.startsWith('competition/') ? { type: 'competitions' } : { type: 'document', key: d.key })}>{d.key}</button></p>
                        ))}
                    </div>
                )}
                {view.type === 'document' && <DocumentEditor key={view.key} documentKey={view.key} backend={backend} onChanged={refresh} setDirty={setDirty} />}
                {view.type === 'competitions' && <CompetitionEditor backend={backend} onChanged={refresh} setDirty={setDirty} />}
                {view.type === 'media' && <MediaLibrary backend={backend} />}
            </main>
        </div>
    );
}
