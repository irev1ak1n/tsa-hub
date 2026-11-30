import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../../context/AppContext.jsx';
import { Icon } from '../../components/UI.jsx';
import { EVENTS } from '../../data/events.js';
import { BackLink } from './resourcesShared.jsx';
import { Skeleton, LoadingRegion, LoadError } from '../../components/Skeleton.jsx';
import useEntryState from '../../hooks/useEntryState.js';
import copy from '../../content/ui/resources-event-themes.js';
import { fill } from '../../content/fill.js';

function byName(a, b) {
    return a.name.localeCompare(b.name);
}

const SKELETON_WIDTHS = ['72%', '58%', '66%', '80%', '54%', '70%'];

function GuideListSkeleton() {
    return (
        <LoadingRegion label={copy.loadingEvents}>
            {[copy.middleSchool, copy.highSchool].map((label) => (
                <div key={label}>
                    <div className="rs-group-label">{label}</div>
                    <div className="rs-card">
                        <div className="rs-event-grid">
                            {SKELETON_WIDTHS.map((w, i) => (
                                <div className="rs-event-link" key={i}>
                                    <Skeleton w={w} h={16} />
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            ))}
        </LoadingRegion>
    );
}

function DivisionGroup({ label, events }) {
    if (!events.length) return null;
    return (
        <>
            <div className="rs-group-label">{label}</div>
            <div className="rs-card">
                <div className="rs-event-grid">
                    {events.map((ev) => (
                        <Link key={ev.id} to={`/resources/events/${ev.id}`} className="rs-event-link">
                            <span>{ev.name}</span>
                            <Icon name="chevron-right" size={16} />
                        </Link>
                    ))}
                </div>
            </div>
        </>
    );
}

export default function ResourcesEventThemes() {
    const { eventsLoading, eventsError, reloadEvents } = useApp();
    const [query, setQuery] = useEntryState('query', '');

    const q = query.trim().toLowerCase();
    const matches = (e) => !q || e.name.toLowerCase().includes(q);

    const msEvents = EVENTS.filter((e) => e.division === 'MS' && matches(e)).sort(byName);
    const hsEvents = EVENTS.filter((e) => e.division === 'HS' && matches(e)).sort(byName);

    return (
        <>
            <BackLink />

            <div className="section">
                <div className="rs-eyebrow">{copy.events}</div>
                <h1 className="rs-h1">{copy.eventGuide}</h1>
                <p className="rs-sub">{copy.seeEachEventsCurrentTheme}</p>
            </div>

            {/* Filters the Middle School / High School lists below by event name —
                same search bar styling used elsewhere in TSA Hub. */}
            <div className="rs-search">
                <Icon name="search" size={18} />
                <input
                    type="text"
                    className="rs-search-input"
                    placeholder={copy.searchEventsByName}
                    value={query}
                    maxLength={200}
                    onChange={(e) => setQuery(e.target.value)}
                    aria-label={copy.searchEventGuideByEvent}
                />
                {query && (
                    <button type="button" className="rs-search-clear" onClick={() => setQuery('')} aria-label={copy.clearSearch}>
                        <Icon name="x" size={16} />
                    </button>
                )}
            </div>

            {eventsLoading && <GuideListSkeleton />}

            {!eventsLoading && eventsError && (
                <LoadError message={copy.weCouldntLoadEventsRight} onRetry={reloadEvents} />
            )}

            {!eventsLoading && !eventsError && (
                <>
                    <DivisionGroup label={copy.middleSchool} events={msEvents} />
                    <DivisionGroup label={copy.highSchool} events={hsEvents} />
                </>
            )}

            {!eventsLoading && !eventsError && msEvents.length === 0 && hsEvents.length === 0 && (
                <p className="rs-note">
                    {q ? fill(copy.noEventsMatch0, [query]) : copy.eventDataIsntAvailableRight}
                </p>
            )}
        </>
    );
}
