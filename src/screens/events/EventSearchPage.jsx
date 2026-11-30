import { useState, useRef, useEffect } from 'react';
import { useApp } from '../../context/AppContext.jsx';
import { Icon } from '../../components/UI.jsx';
import { BackLink } from '../resources/resourcesShared.jsx';
import { EVENTS } from '../../data/events.js';
import { matchesQuery } from '../../data/eventSearch.js';
import { EventGrid, EventGridSkeleton } from './eventsShared.jsx';
import { LoadError } from '../../components/Skeleton.jsx';
import EventInfoModal from './EventInfoModal.jsx';
import useEntryState from '../../hooks/useEntryState.js';

const RECENT_KEY = 'ev-recent';

export default function EventSearchPage() {
    const { eventsLoading, eventsError, reloadEvents } = useApp();
    const inputRef = useRef(null);

    const [query, setQuery] = useEntryState('query', '');
    const [openEvent, setOpenEvent] = useState(null);
    const [recent, setRecent] = useState(() => {
        try {
            const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
            return Array.isArray(list) ? list : [];
        } catch { return []; }
    });

    const q = query.trim();

    // Focus an empty search box on arrival. When coming back to a search, leave focus
    // (and the keyboard) alone and never scroll the page to the input.
    useEffect(() => { if (!query) inputRef.current?.focus({ preventScroll: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const saveRecent = (list) => {
        setRecent(list);
        try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch { /* ignore */ }
    };
    const addRecent = (term) => {
        const t = (term || '').trim();
        if (!t) return;
        saveRecent([t, ...recent.filter((r) => r.toLowerCase() !== t.toLowerCase())].slice(0, 5));
    };
    const removeRecent = (term) => saveRecent(recent.filter((r) => r !== term));
    const clearRecent = () => saveRecent([]);

    // Live search across all events (both divisions).
    const results = q ? EVENTS.filter((e) => matchesQuery(e, q)) : [];

    return (
        <div className="ev-page">
            <BackLink to="/events" />

            {/* Search bar */}
            <div className="ev-searchrow">
                <div className="ev-search">
                    <Icon name="search" size={18} />
                    <input
                        ref={inputRef}
                        className="ev-search-input"
                        placeholder="Search TSA events..."
                        value={query}
                        maxLength={200}
                        onChange={(e) => setQuery(e.target.value)}
                        onBlur={() => addRecent(query)}
                        aria-label="Search TSA events"
                    />
                    {query && (
                        <button type="button" className="ev-search-clear" onClick={() => setQuery('')} aria-label="Clear search">
                            <Icon name="x" size={16} />
                        </button>
                    )}
                </div>
            </div>

            {q ? (
                <>
                    {eventsLoading ? (
                        <EventGridSkeleton count={9} />
                    ) : eventsError ? (
                        <div style={{ marginTop: 16 }}>
                            <LoadError message="We couldn't load events right now." onRetry={reloadEvents} />
                        </div>
                    ) : (
                        <EventGrid events={results} animKey={q} onSelect={setOpenEvent} />
                    )}
                    {!eventsLoading && !eventsError && results.length === 0 && (
                        <p className="muted" style={{ marginTop: 16 }}>No events match that search.</p>
                    )}
                </>
            ) : recent.length > 0 ? (
                <div className="ev-recent">
                    <div className="ev-recent-head">
                        <span className="ev-recent-label">Recent searches</span>
                        <button type="button" className="ev-recent-clear" onClick={clearRecent}>Clear</button>
                    </div>
                    <div className="ev-recent-list">
                        {recent.map((term) => (
                            <div key={term} className="ev-recent-item">
                                <button type="button" className="ev-recent-term" onClick={() => setQuery(term)}>
                                    <Icon name="search" size={14} />
                                    <span>{term}</span>
                                </button>
                                <button
                                    type="button"
                                    className="ev-recent-remove"
                                    onClick={() => removeRecent(term)}
                                    aria-label={`Remove ${term}`}
                                >
                                    <Icon name="x" size={13} />
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            ) : (
                <p className="ev-search-hint">Search events by name, skill, or keyword.</p>
            )}

            {openEvent && <EventInfoModal event={openEvent} onClose={() => setOpenEvent(null)} />}
        </div>
    );
}