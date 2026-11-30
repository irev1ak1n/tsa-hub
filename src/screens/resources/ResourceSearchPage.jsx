import { useState, useRef, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../../context/AppContext.jsx';
import { Icon } from '../../components/UI.jsx';
import { getStateTsa } from '../../data/stateTsa.js';
import { BackLink } from './resourcesShared.jsx';
import { buildResourceIndex, searchResources, SearchResults } from './resourceSearch.jsx';
import { Skeleton, LoadingRegion } from '../../components/Skeleton.jsx';
import { getSearchAssistAnswer } from '../../services/chatbot/searchAssist.js';
import useEntryState from '../../hooks/useEntryState.js';
import copy from '../../content/ui/resource-search-page.js';

// TSA Coach's direct-answer suggestion for a question-like search — reuses
// Coach's real answering engine (see searchAssist.js), shown above the
// normal results only when Coach has a confident, relevant answer.
function CoachSearchAssist({ query }) {
    const assist = useMemo(() => getSearchAssistAnswer(query), [query]);
    if (!assist) return null;
    return (
        <div className="rs-coach-assist">
            <div className="rs-coach-assist-label">
                <Icon name="spark" size={14} />{copy.thisMayBeHelpful}</div>
            <p className="rs-coach-assist-text">{assist.text}</p>
            {assist.source && (
                <Link to={assist.source.route} className="rs-coach-assist-source">{copy.viewSource}</Link>
            )}
        </div>
    );
}

export default function ResourceSearch() {
    const { prefs, eventsLoading } = useApp();
    const stateInfo = getStateTsa(prefs?.state);
    const inputRef = useRef(null);

    const [query, setQuery] = useEntryState('query', '');
    const [recent, setRecent] = useState(() => {
        try {
            const list = JSON.parse(localStorage.getItem('rs-recent') || '[]');
            return Array.isArray(list) ? list : [];
        } catch { return []; }
    });

    const q = query.trim().toLowerCase();

    // Focus the field as soon as the page opens.
    // Focus an empty search box on arrival. When coming back to a search, leave focus
    // (and the keyboard) alone and never scroll the page to the input.
    useEffect(() => { if (!query) inputRef.current?.focus({ preventScroll: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps


    const saveRecent = (list) => {
        setRecent(list);
        try { localStorage.setItem('rs-recent', JSON.stringify(list)); } catch { /* ignore */ }
    };
    const addRecent = (term) => {
        const t = (term || '').trim();
        if (!t) return;
        saveRecent([t, ...recent.filter((r) => r.toLowerCase() !== t.toLowerCase())].slice(0, 5));
    };
    const removeRecent = (term) => saveRecent(recent.filter((r) => r !== term));
    const clearRecent = () => saveRecent([]);

    const results = q ? searchResources(buildResourceIndex(stateInfo), q) : [];

    return (
        <>
            <BackLink to="/resources" />

            {/* Search bar */}
            <div className="rs-search rs-search-page">
                <Icon name="search" size={18} />
                <input
                    ref={inputRef}
                    type="text"
                    className="rs-search-input"
                    placeholder={copy.searchResources}
                    value={query}
                    maxLength={200}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') addRecent(query); }}
                    aria-label={copy.searchResources}
                />
                {query && (
                    <button type="button" className="rs-search-clear" onClick={() => setQuery('')} aria-label={copy.clearSearch}>
                        <Icon name="x" size={16} />
                    </button>
                )}
            </div>

            {q ? (
                <>
                    <CoachSearchAssist query={query} />
                    <SearchResults results={results} query={query} onPick={() => addRecent(query)} />
                    {eventsLoading && (
                        <LoadingRegion label={copy.loadingMoreResults} className="rs-card" style={{ marginTop: 8 }}>
                            <div className="rs-row"><Skeleton w={20} h={20} r={6} /><Skeleton w="62%" h={14} /></div>
                            <div className="rs-row"><Skeleton w={20} h={20} r={6} /><Skeleton w="48%" h={14} /></div>
                        </LoadingRegion>
                    )}
                </>
            ) : recent.length > 0 ? (
                <div className="rs-recent">
                    <div className="rs-recent-head">
                        <span className="rs-recent-label">{copy.recentSearches}</span>
                        <button type="button" className="rs-recent-clear" onClick={clearRecent}>{copy.clear}</button>
                    </div>
                    <div className="rs-recent-list">
                        {recent.map((term) => (
                            <div key={term} className="rs-recent-item">
                                <button type="button" className="rs-recent-term" onClick={() => setQuery(term)}>
                                    <Icon name="search" size={14} />
                                    <span>{term}</span>
                                </button>
                                <button
                                    type="button"
                                    className="rs-recent-remove"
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
                <p className="rs-search-hint">{copy.searchTsaGuidesRulesPrograms}</p>
            )}
        </>
    );
}