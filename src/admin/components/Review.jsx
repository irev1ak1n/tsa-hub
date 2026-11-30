import { useEffect, useState } from 'react';
import { describeChanges } from '../model.js';
import { friendlyError } from '../errors.js';

const show = (v) => (v === undefined ? '(not there)' : typeof v === 'string' ? v || '(empty)' : JSON.stringify(v));

export function Changes({ title, changes }) {
    return (
        <section className="a-panel">
            <h3>{title}</h3>
            {changes.length === 0 && <p>No differences.</p>}
            <ul className="a-changes">
                {changes.map((c) => (
                    <li key={c.path}>
                        <strong>{c.path}</strong>
                        <del>{show(c.before)}</del>
                        <ins>{show(c.after)}</ins>
                    </li>
                ))}
            </ul>
        </section>
    );
}

export function PublishDialog({ documentKey, legal, changes, busy, onPublish, onCancel }) {
    const [note, setNote] = useState('');
    const [effectiveDate, setEffectiveDate] = useState('');
    const [typed, setTyped] = useState('');
    const [reviewed, setReviewed] = useState(false);
    const ready = !legal || (effectiveDate && typed === documentKey && reviewed);
    return (
        <section className="a-panel a-publish" aria-label="Publish">
            <h3>Publish to the public app</h3>
            <Changes title={`${changes.length} change${changes.length === 1 ? '' : 's'}`} changes={changes} />
            <label className="a-field"><span>Note for history (optional)</span><input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /></label>
            {legal && (
                <div className="a-legal">
                    <p><strong>This is a legal document.</strong> Check that it matches what the app really does. A material change to how information is handled may also need new App Store privacy answers, a notice to users, or consent, which publishing here does not do. Update the “last updated” line in the document too.</p>
                    <label className="a-field"><span>Effective date</span><input type="date" value={effectiveDate} onChange={(e) => setEffectiveDate(e.target.value)} /></label>
                    <label className="a-field a-check"><input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} /> I reviewed every change above</label>
                    <label className="a-field"><span>Type <code>{documentKey}</code> to confirm</span><input value={typed} onChange={(e) => setTyped(e.target.value.trim())} /></label>
                </div>
            )}
            <div className="a-row">
                <button type="button" onClick={onCancel}>Cancel</button>
                <button type="button" className="a-primary" disabled={!ready || busy} onClick={() => onPublish({ note, effectiveDate: effectiveDate || null, confirm: legal ? typed : null })}>
                    {busy ? 'Publishing…' : 'Publish now'}
                </button>
            </div>
        </section>
    );
}

export function History({ backend, documentKey, current, legal, onRestore, onWithdraw }) {
    const [rows, setRows] = useState(null);
    const [open, setOpen] = useState(null);
    const [error, setError] = useState('');
    useEffect(() => { backend.history(documentKey).then(setRows).catch((e) => setError(friendlyError(e))); }, [backend, documentKey]);
    return (
        <section className="a-panel">
            <h3>History</h3>
            {error && <p className="a-error">{error}</p>}
            {!rows && !error && <p>Loading…</p>}
            {rows?.length === 0 && <p>Nothing has been published yet.</p>}
            <ul className="a-history">
                {rows?.map((row) => (
                    <li key={row.version}>
                        <div className="a-row">
                            <span><strong>Version {row.version}</strong> · {row.action} {new Date(row.published_at).toLocaleString()}{row.effective_date ? ` · effective ${row.effective_date}` : ''}{row.note ? ` · ${row.note}` : ''}</span>
                            <button type="button" onClick={() => setOpen(open === row.version ? null : row.version)}>Compare</button>
                            <button type="button" onClick={() => onRestore(row.version)}>Restore as draft</button>
                        </div>
                        {open === row.version && <Changes title="From that version to what is in the editor" changes={describeChanges(row.body, current)} />}
                    </li>
                ))}
            </ul>
            {onWithdraw && !legal && <button type="button" onClick={onWithdraw}>Withdraw the live version</button>}
        </section>
    );
}
