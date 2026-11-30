import { useState } from 'react';
import PrivacyNote from './PrivacyNote.jsx';
import { clearDraft, loadDraft, saveDraft, FORM_DRAFT_MS } from '../utils/drafts.js';

// Shared submit modal: a textarea + submit. `onSubmit` returns { ok }.
// Used for Send Feedback and Report Incorrect Information, from both
// Settings and Home's Quick Actions — one implementation, reused everywhere
// this flow is offered.
export default function SubmitModal({ title, hint, placeholder, doneText, onSubmit, onClose, draftName = 'feedback' }) {
    // What was typed is kept on the device until it is sent or cancelled, so
    // leaving the app (or iOS closing it) does not lose it.
    const [text, setText] = useState(() => {
        const kept = loadDraft(draftName, FORM_DRAFT_MS);
        return typeof kept === 'string' ? kept : '';
    });
    const [status, setStatus] = useState('idle'); // idle | sending | done | error

    async function send() {
        const msg = text.trim();
        if (!msg || status === 'sending') return;
        setStatus('sending');
        const res = await onSubmit(msg);
        // Runs even if the form was closed while sending.
        if (res.ok && String(loadDraft(draftName, FORM_DRAFT_MS) || '').trim() === msg) clearDraft(draftName);
        setStatus(res.ok ? 'done' : 'error');
    }

    function change(value) {
        setText(value);
        if (value) saveDraft(draftName, value);
        else clearDraft(draftName);
    }

    // Cancel throws the draft away. The X and tapping outside keep it.
    function discard() {
        clearDraft(draftName);
        onClose();
    }

    return (
        <div className="rs-modal-backdrop" onClick={onClose}>
            <div
                className="rs-modal fb-modal"
                role="dialog"
                aria-modal="true"
                aria-label={title}
                onClick={(e) => e.stopPropagation()}
            >
                <div className="rs-modal-head">
                    <h3>{title}</h3>
                    <button type="button" className="rs-modal-close" onClick={onClose} aria-label="Close">×</button>
                </div>
                <div className="rs-modal-body">
                    {status === 'done' ? (
                        <p className="fb-thanks">{doneText}</p>
                    ) : (
                        <>
                            <p className="fb-hint">{hint}</p>
                            <PrivacyNote />
                            <textarea
                                className="fb-textarea"
                                value={text}
                                onChange={(e) => change(e.target.value)}
                                placeholder={placeholder}
                                rows={5}
                                autoFocus
                                disabled={status === 'sending'}
                            />
                            {status === 'error' && (
                                <p className="fb-error">Couldn&rsquo;t send right now. Please try again.</p>
                            )}
                            <div className="fb-actions">
                                <button type="button" className="btn ghost small" onClick={discard}>
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    className="btn primary small"
                                    onClick={send}
                                    disabled={!text.trim() || status === 'sending'}
                                >
                                    {status === 'sending' ? 'Sending…' : 'Send'}
                                </button>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
