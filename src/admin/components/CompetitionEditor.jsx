import { useCallback, useEffect, useState } from 'react';
import { CATEGORY_CHOICES, COMPETITION_FIELDS, competitionKey, linesToLinks, linksToLines, newCompetition, validateCompetition } from '../competitions.js';
import { describeChanges } from '../model.js';
import { History, PublishDialog } from './Review.jsx';
import { friendlyError } from '../errors.js';

export default function CompetitionEditor({ backend, onChanged, setDirty }) {
    const [rows, setRows] = useState(null);
    const [query, setQuery] = useState('');
    const [form, setForm] = useState(null); // { original, row, revision, isNew }
    const [panel, setPanel] = useState(null);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [saved, setSaved] = useState(null);

    const refresh = useCallback(() => backend.competitions().then(setRows).catch((e) => setError(friendlyError(e))), [backend]);
    useEffect(() => { refresh(); }, [refresh]);

    const dirty = !!form && JSON.stringify(form.row) !== JSON.stringify(saved);
    useEffect(() => { setDirty(dirty); return () => setDirty(false); }, [dirty, setDirty]);

    async function open(original) {
        if (dirty && !window.confirm('Leave without saving your changes?')) return;
        setError(''); setMessage(''); setPanel(null);
        try {
            const isNew = !original;
            const draft = isNew ? null : (await backend.load(competitionKey(original.id))).draft;
            const row = draft?.body || { ...newCompetition(), ...(original || {}) };
            delete row.updated_at;
            setForm({ original: original || null, row, revision: draft?.revision || 0, isNew });
            setSaved(row);
        } catch (err) { setError(friendlyError(err)); }
    }

    const run = async (work, done) => {
        setBusy(true); setError('');
        try { await work(); setMessage(done); onChanged(); }
        catch (err) { setError(friendlyError(err)); }
        setBusy(false);
    };

    async function save() {
        const problems = validateCompetition(form.row);
        if (problems.length) throw new Error(problems.join(' '));
        if (form.isNew && rows.some((r) => r.id === form.row.id)) throw new Error('A competition with that ID already exists.');
        const revision = await backend.saveDraft(competitionKey(form.row.id), form.row, form.revision);
        setForm((f) => ({ ...f, revision }));
        setSaved(form.row);
        return revision;
    }

    const set = (column, value) => { setMessage(''); setForm((f) => ({ ...f, row: { ...f.row, [column]: value } })); };
    const before = form?.original ? Object.fromEntries(Object.keys(form.row).map((k) => [k, form.original[k] ?? (typeof form.row[k] === 'boolean' ? false : '')])) : {};

    return (
        <div className="a-pane">
            <header className="a-dochead">
                <div>
                    <h2>Competitions</h2>
                    <p className="a-help">Publishing writes straight into the events list the app reads. To remove a competition, tick “Hidden from the app”.</p>
                </div>
                <button type="button" onClick={() => open(null)}>+ New competition</button>
            </header>
            {message && <p className="a-ok" role="status">{message}</p>}
            {error && <p className="a-error" role="alert">{error}</p>}

            <div className="a-comp">
                <div className="a-complist">
                    <input type="search" aria-label="Find a competition" placeholder="Find a competition" value={query} onChange={(e) => setQuery(e.target.value)} />
                    {!rows && <p>Loading…</p>}
                    {rows?.filter((r) => `${r.name} ${r.division} ${r.id}`.toLowerCase().includes(query.toLowerCase())).map((r) => (
                        <button type="button" key={r.id} className={form?.row.id === r.id ? 'is-active' : ''} onClick={() => open(r)}>
                            <span>{r.division} · {r.name}</span>{r.archived && <em>hidden</em>}
                        </button>
                    ))}
                </div>
                {form && (
                    <div className="a-compform">
                        <div className="a-row">
                            <button type="button" disabled={busy || !dirty} onClick={() => run(save, 'Draft saved. The app has not changed.')}>Save draft</button>
                            <button type="button" onClick={() => setPanel(panel === 'history' ? null : 'history')}>History</button>
                            <button type="button" className="a-primary" disabled={busy || (!dirty && !form.revision)} onClick={() => setPanel('publish')}>Publish…</button>
                        </div>
                        {panel === 'history' && (
                            <History backend={backend} documentKey={competitionKey(form.row.id)} current={form.row} legal
                                onRestore={(version) => run(async () => { await backend.restore(competitionKey(form.row.id), version); setForm(null); }, 'Restored as a draft. Open the competition to review it.')} />
                        )}
                        {panel === 'publish' && (
                            <PublishDialog documentKey={competitionKey(form.row.id)} legal={false} busy={busy} changes={describeChanges(before, form.row)} onCancel={() => setPanel(null)}
                                onPublish={(details) => run(async () => {
                                    const revision = dirty || !form.revision ? await save() : form.revision;
                                    await backend.publish(competitionKey(form.row.id), revision, details);
                                    setForm(null); setPanel(null);
                                    await refresh();
                                }, 'Published to the app.')} />
                        )}
                        {COMPETITION_FIELDS.map(([column, label, kind]) => {
                            const value = form.row[column] ?? '';
                            if (kind === 'boolean') return <label key={column} className="a-field a-check"><input type="checkbox" checked={!!value} onChange={(e) => set(column, e.target.checked)} /> {label}</label>;
                            if (kind === 'fixed' && !form.isNew) return <div key={column} className="a-field"><span>{label}</span><code>{value}</code></div>;
                            return (
                                <label key={column} className="a-field">
                                    <span>{form.isNew && kind === 'fixed' ? 'ID (cannot be changed later)' : label}</span>
                                    {kind === 'division' ? <select value={value} onChange={(e) => set(column, e.target.value)}><option value="HS">HS</option><option value="MS">MS</option></select>
                                        : kind === 'category' ? <select value={value} onChange={(e) => set(column, e.target.value)}><option value="">(none)</option>{CATEGORY_CHOICES.map((c) => <option key={c}>{c}</option>)}</select>
                                            : kind === 'links' ? <textarea rows={3} value={linksToLines(value)} onChange={(e) => set(column, e.target.value.endsWith('\n') ? `${linesToLinks(e.target.value)};` : linesToLinks(e.target.value))} />
                                                : kind === 'long' ? <textarea rows={3} value={value} onChange={(e) => set(column, e.target.value)} />
                                                    : <input value={value} onChange={(e) => set(column, e.target.value)} />}
                                </label>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
