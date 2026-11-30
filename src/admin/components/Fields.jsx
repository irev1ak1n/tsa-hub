import { useRef, useState } from 'react';
import RichText, { InlineText } from '../../cms/RichText.jsx';
import { BUNDLED_ASSETS } from '../../cms/assets.js';
import { blankLike, fieldKind, humanize, isFixedField, itemTitle, moveItem } from '../model.js';

const matches = (value, query) => !query || JSON.stringify(value ?? '').toLowerCase().includes(query);

// Formatting buttons for long text. The text stays plain (see
// src/cms/richText.js), with a live preview of what the app will show.
export function RichEditor({ value, onChange, label }) {
    const area = useRef(null);
    const edit = (change) => {
        const el = area.current;
        const [start, end] = [el.selectionStart, el.selectionEnd];
        const { text, from, to } = change(value, start, end);
        onChange(text);
        requestAnimationFrame(() => { el.focus(); el.setSelectionRange(from, to); });
    };
    const wrap = (before, after, placeholder) => edit((text, start, end) => {
        const chosen = text.slice(start, end) || placeholder;
        return { text: text.slice(0, start) + before + chosen + after + text.slice(end), from: start + before.length, to: start + before.length + chosen.length };
    });
    const prefix = (mark) => edit((text, start) => {
        const line = text.lastIndexOf('\n', start - 1) + 1;
        const rest = text.slice(line).replace(/^(#{2,3}\s+|[-•]\s+|\d+\.\s+|>\s?)/, '');
        return { text: text.slice(0, line) + mark + rest, from: line + mark.length, to: line + mark.length };
    });
    const link = () => {
        const url = window.prompt('Web address (https://…) or in-app page (/terms)');
        if (url) wrap('[', `](${url.trim()})`, 'link text');
    };
    return (
        <div className="a-rich">
            <div className="a-toolbar" role="toolbar" aria-label={`Formatting for ${label}`}>
                <button type="button" onClick={() => prefix('## ')}>Heading</button>
                <button type="button" onClick={() => prefix('### ')}>Subheading</button>
                <button type="button" onClick={() => wrap('**', '**', 'bold text')}><b>B</b></button>
                <button type="button" onClick={() => wrap('*', '*', 'italic text')}><i>I</i></button>
                <button type="button" onClick={() => prefix('- ')}>• List</button>
                <button type="button" onClick={() => prefix('1. ')}>1. List</button>
                <button type="button" onClick={() => prefix('> ')}>Note</button>
                <button type="button" onClick={link}>Link</button>
            </div>
            <div className="a-split">
                <textarea ref={area} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} rows={22} spellCheck />
                <div className="a-preview doc-body" aria-label="Preview"><RichText source={value} /></div>
            </div>
            <p className="a-help">Leave a blank line between paragraphs.</p>
        </div>
    );
}

export function ImagePicker({ value, onChange, backend, label }) {
    const [library, setLibrary] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const shown = String(value || '').startsWith('asset:') ? BUNDLED_ASSETS[value.slice(6)] : value;

    async function upload(file) {
        if (!file) return;
        setBusy(true);
        setError('');
        try { onChange((await backend.uploadMedia(file)).url); setLibrary(null); }
        catch (err) { setError(err.message); }
        setBusy(false);
    }

    return (
        <div className="a-image">
            {shown && /^(https:|\/|data:|blob:)/.test(shown)
                ? <img src={library?.find((m) => m.url === shown)?.preview || shown} alt={`Current ${label}`} />
                : <span className="a-noimage">{value ? value : 'Using the picture built into the app'}</span>}
            <div className="a-row">
                <label className="a-button">
                    {busy ? 'Uploading…' : 'Upload'}
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden disabled={busy} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
                </label>
                <button type="button" onClick={async () => { try { setLibrary(await backend.listMedia()); } catch (err) { setError(err.message); } }}>Choose from library</button>
                {value && <button type="button" onClick={() => onChange('')}>Remove</button>}
            </div>
            {library && (
                <div className="a-library">
                    {library.length === 0 && <p className="a-help">No pictures uploaded yet.</p>}
                    {library.map((m) => (
                        <button type="button" key={m.name} onClick={() => { onChange(m.url); setLibrary(null); }}>
                            <img src={m.preview || m.url} alt="" />
                            <span>{m.name}</span>
                        </button>
                    ))}
                </div>
            )}
            {error && <p className="a-error" role="alert">{error}</p>}
        </div>
    );
}

function Leaf({ name, value, path, onChange, context }) {
    const label = humanize(name);
    if (typeof value === 'boolean') {
        return <label className="a-field a-check"><input type="checkbox" checked={value} onChange={(e) => onChange(path, e.target.checked)} /> {label}</label>;
    }
    if (typeof value === 'number') {
        return <label className="a-field"><span>{label}</span><input type="number" value={value} onChange={(e) => onChange(path, e.target.value === '' ? 0 : Number(e.target.value))} /></label>;
    }
    const text = value ?? '';
    if (isFixedField(name)) return <div className="a-field"><span>{label}</span><code>{String(text)}</code></div>;
    if (context.legal && name === 'body') {
        return <div className="a-field"><span>Document text</span><RichEditor label="Document text" value={text} onChange={(v) => onChange(path, v)} /></div>;
    }
    const kind = fieldKind(name, text, path);
    if (kind === 'image') return <div className="a-field"><span>{label}</span><ImagePicker label={label} value={text} backend={context.backend} onChange={(v) => onChange(path, v)} /></div>;
    const formatted = context.formatted && ['paragraphs', 'list'].includes(path[path.length - 2]);
    return (
        <label className="a-field">
            <span>{label}</span>
            {kind === 'long' || formatted
                ? <textarea value={text} rows={Math.min(10, Math.max(2, Math.ceil(text.length / 80)))} onChange={(e) => onChange(path, e.target.value)} />
                : <input type={kind === 'date' ? 'date' : 'text'} value={text} inputMode={kind === 'url' ? 'url' : undefined} onChange={(e) => onChange(path, e.target.value)} />}
            {formatted && /\*|\]\(/.test(text) && <span className="a-inline-preview"><InlineText text={text} /></span>}
            {formatted && <span className="a-help">Supports **bold**, *italic* and [links](https://…).</span>}
            {/\{\d+\}/.test(text) && <span className="a-help">{'Keep {0}, {1}: the app puts words there.'}</span>}
        </label>
    );
}

function List({ value, path, onChange, context, query }) {
    const add = () => {
        const sample = value[value.length - 1] ?? context.sampleFor(path);
        if (sample === undefined) return;
        onChange(path, [...value, blankLike(sample, value.map((x) => x?.id).filter(Boolean))]);
    };
    return (
        <div className="a-list">
            {value.map((item, i) => {
                if (!matches(item, query)) return null;
                const key = item?.id ?? i;
                const controls = !context.fixedLength && (
                    <span className="a-itemtools">
                        <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => onChange(path, moveItem(value, i, i - 1))}>↑</button>
                        <button type="button" aria-label="Move down" disabled={i === value.length - 1} onClick={() => onChange(path, moveItem(value, i, i + 1))}>↓</button>
                        <button type="button" aria-label="Delete item" onClick={() => { if (window.confirm(`Delete "${itemTitle(item, i)}"?`)) onChange(path, value.filter((_, j) => j !== i)); }}>Delete</button>
                    </span>
                );
                if (item === null || typeof item !== 'object') {
                    return (
                        <div className="a-item a-item-flat" key={i}>
                            <Leaf name={path[path.length - 1]} value={item} path={[...path, i]} onChange={onChange} context={context} />
                            {controls}
                        </div>
                    );
                }
                return (
                    <Collapsible key={key} title={itemTitle(item, i)} controls={controls} forceOpen={!!query}>
                        <Node name={i} value={item} path={[...path, i]} onChange={onChange} context={context} query={query} bare />
                    </Collapsible>
                );
            })}
            {!context.fixedLength && <button type="button" className="a-add" onClick={add}>+ Add item</button>}
        </div>
    );
}

function Collapsible({ title, controls, children, forceOpen, startOpen = false }) {
    const [open, setOpen] = useState(startOpen);
    const shown = open || forceOpen;
    return (
        <div className="a-item">
            <div className="a-itemhead">
                <button type="button" className="a-itemtitle" aria-expanded={shown} onClick={() => setOpen(!open)}>{shown ? '▾' : '▸'} {title}</button>
                {controls}
            </div>
            {shown && <div className="a-itembody">{children}</div>}
        </div>
    );
}

// Draws any part of a document as a form, following its shape.
export function Node({ name, value, path, onChange, context, query, bare, depth = 0 }) {
    if (Array.isArray(value)) {
        const list = <List value={value} path={path} onChange={onChange} context={context} query={query} />;
        return bare ? list : <Collapsible title={`${humanize(name)} (${value.length})`} forceOpen={!!query} startOpen={depth === 0}>{list}</Collapsible>;
    }
    if (value && typeof value === 'object') {
        if (value.$ref) return <p className="a-help">{humanize(name)} is shared with another section: edit it in “{context.refTitle(value.$ref)}”.</p>;
        const fields = Object.entries(value).filter(([k, v]) => matches([k, v], query));
        const body = (
            <div className="a-object">
                {fields.map(([k, v]) => <Node key={k} name={k} value={v} path={[...path, k]} onChange={onChange} context={context} query={query} depth={depth + 1} />)}
            </div>
        );
        return bare ? body : <Collapsible title={humanize(name)} forceOpen={!!query} startOpen={depth === 0}>{body}</Collapsible>;
    }
    return <Leaf name={typeof name === 'number' ? path[path.length - 2] : name} value={value} path={path} onChange={onChange} context={context} />;
}
