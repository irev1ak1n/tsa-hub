import { useState, useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useApp } from '../../context/AppContext.jsx';
import { EVENTS, CATEGORIES } from '../../data/events.js';
import { Icon, SlidersIcon } from '../../components/UI.jsx';
import { EventGrid, EventGridSkeleton } from './eventsShared.jsx';
import { LoadError } from '../../components/Skeleton.jsx';
import EventInfoModal from './EventInfoModal.jsx';
import SupportButton from '../../components/SupportButton.jsx';
import useEntryState from '../../hooks/useEntryState.js';
import copy from '../../content/ui/events.js';

const SORTS = [
    { id: 'default', get label() { return copy.default; } },
    { id: 'az', get label() { return copy.aToZ; } },
    { id: 'za', get label() { return copy.zToA; } },
    { id: 'time-asc', get label() { return copy.timeLowToHigh; } },
    { id: 'time-desc', get label() { return copy.timeHighToLow; } },
    { id: 'cost-asc', get label() { return copy.costLowToHigh; } },
    { id: 'cost-desc', get label() { return copy.costHighToLow; } },
    { id: 'diff-asc', get label() { return copy.difficultyEasyToHard; } },
    { id: 'diff-desc', get label() { return copy.difficultyHardToEasy; } },
];

const TIME_ORDER = { light: 0, medium: 1, heavy: 2, project: 3 };
const COST_ORDER = { '0-25': 0, '25-75': 1, '75-150': 2, '150-300': 3, '300+': 4 };
const DIFF_ORDER = { beginner: 0, challenging: 1, competitive: 2 };

const TIME_BUCKET = { light: 'light', medium: 'medium', heavy: 'high', project: 'high' };
const COST_BUCKET = { '0-25': 'low', '25-75': 'low', '75-150': 'medium', '150-300': 'high', '300+': 'high' };

const FILTER_GROUPS = [
    {
        key: 'participation',
        get title() { return copy.participation; },
        options: [
            { id: 'individual', get label() { return copy.canCompeteIndividually; }, test: (e) => !!e.eligibility?.individualOk },
            { id: 'team', get label() { return copy.teamRequired; }, test: (e) => teamRequired(e) },
        ],
    },
    {
        key: 'style',
        get title() { return copy.projectStyle; },
        options: [
            { id: 'digital', get label() { return copy.digital; }, test: (e) => hasStyle(e, 'digital') },
            { id: 'hands-on', get label() { return copy.handsOn; }, test: (e) => hasStyle(e, 'hands-on') },
            { id: 'creative', get label() { return copy.creative; }, test: (e) => hasStyle(e, 'creative') },
            { id: 'research', get label() { return copy.researchAnalysis; }, test: (e) => hasStyle(e, 'research') },
        ],
    },
    {
        key: 'difficulty',
        get title() { return copy.difficulty; },
        options: [
            { id: 'beginner', get label() { return copy.beginnerFriendly; }, test: (e) => e.difficulty === 'beginner' },
            { id: 'challenging', get label() { return copy.challenging; }, test: (e) => e.difficulty === 'challenging' },
            { id: 'competitive', get label() { return copy.highlyCompetitive; }, test: (e) => e.difficulty === 'competitive' },
        ],
    },
    {
        key: 'time',
        get title() { return copy.timeCommitment; },
        options: [
            { id: 'light', get label() { return copy.light; }, test: (e) => TIME_BUCKET[e.timeBand] === 'light' },
            { id: 'medium', get label() { return copy.medium; }, test: (e) => TIME_BUCKET[e.timeBand] === 'medium' },
            { id: 'high', get label() { return copy.high; }, test: (e) => TIME_BUCKET[e.timeBand] === 'high' },
        ],
    },
    {
        key: 'cost',
        get title() { return copy.cost; },
        options: [
            { id: 'low', get label() { return copy.low; }, test: (e) => COST_BUCKET[e.costBand] === 'low' },
            { id: 'medium', get label() { return copy.medium; }, test: (e) => COST_BUCKET[e.costBand] === 'medium' },
            { id: 'high', get label() { return copy.high; }, test: (e) => COST_BUCKET[e.costBand] === 'high' },
        ],
    },
];

function teamRequired(e) {
    const el = e.eligibility || {};
    if (el.individualOk) return false;
    const ts = el.teamSize;
    if (ts == null) return false;
    if (ts === '1') return false;
    return true;
}

function hasStyle(e, tag) {
    return Array.isArray(e.projectStyle) && e.projectStyle.includes(tag);
}

// FIX: key is now "groupKey:optionId" so time:medium and cost:medium are distinct.
// Previously both mapped to the same "medium" key and overwrote each other.
const OPTION_INDEX = {};
FILTER_GROUPS.forEach((g) =>
    g.options.forEach((o) => {
        OPTION_INDEX[`${g.key}:${o.id}`] = { group: g.key, test: o.test };
    })
);

// Build the composite key used in the active/draft maps.
function optKey(groupKey, optionId) {
    return `${groupKey}:${optionId}`;
}

export default function Events() {
    const { eventsLoading, eventsError, reloadEvents } = useApp();
    const location = useLocation();
    // Callers (e.g. the Home page's "High School events" preview) can pass a
    // starting division via navigate('/events', { state: { division } })
    // instead of a URL param — read once as the initial state, same as any
    // other default.
    const [division, setDivision] = useEntryState('division', () => location.state?.division || 'all');
    const [category, setCategory] = useEntryState('category', 'All');

    const [panelOpen, setPanelOpen] = useState(false);
    const [sort, setSort] = useEntryState('sort', 'default');
    const [active, setActive] = useEntryState('active', {});
    const [openEvent, setOpenEvent] = useState(null);

    const byDivision = EVENTS.filter((e) => division === 'all' || e.division === division);
    const divisionCount = byDivision.length;

    const toggleDivision = (d) => setDivision((cur) => (cur === d ? 'all' : d));

    function groupSelected(sel) {
        const byGroup = {};
        Object.keys(sel).forEach((key) => {
            if (!sel[key]) return;
            const meta = OPTION_INDEX[key];
            if (!meta) return;
            (byGroup[meta.group] = byGroup[meta.group] || []).push(meta.test);
        });
        return byGroup;
    }

    function applyFilters(list, sel) {
        const byGroup = groupSelected(sel);
        return list.filter((e) => {
            if (category !== 'All' && e.category !== category) return false;
            for (const tests of Object.values(byGroup)) {
                if (!tests.some((t) => t(e))) return false;
            }
            return true;
        });
    }

    function applySort(list, sortId) {
        const arr = [...list];
        switch (sortId) {
            case 'az': arr.sort((a, b) => a.name.localeCompare(b.name)); break;
            case 'za': arr.sort((a, b) => b.name.localeCompare(a.name)); break;
            case 'time-asc': arr.sort((a, b) => (TIME_ORDER[a.timeBand] ?? 99) - (TIME_ORDER[b.timeBand] ?? 99)); break;
            case 'time-desc': arr.sort((a, b) => (TIME_ORDER[b.timeBand] ?? -1) - (TIME_ORDER[a.timeBand] ?? -1)); break;
            case 'cost-asc': arr.sort((a, b) => (COST_ORDER[a.costBand] ?? 99) - (COST_ORDER[b.costBand] ?? 99)); break;
            case 'cost-desc': arr.sort((a, b) => (COST_ORDER[b.costBand] ?? -1) - (COST_ORDER[a.costBand] ?? -1)); break;
            case 'diff-asc': arr.sort((a, b) => (DIFF_ORDER[a.difficulty] ?? 99) - (DIFF_ORDER[b.difficulty] ?? 99)); break;
            case 'diff-desc': arr.sort((a, b) => (DIFF_ORDER[b.difficulty] ?? -1) - (DIFF_ORDER[a.difficulty] ?? -1)); break;
            default: break;
        }
        return arr;
    }

    const list = useMemo(
        () => applySort(applyFilters(byDivision, active), sort),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [byDivision, active, sort, category]
    );

    const activeCount = Object.values(active).filter(Boolean).length;

    const [draftSort, setDraftSort] = useState(sort);
    const [draftActive, setDraftActive] = useState(active);

    function openPanel() {
        setDraftSort(sort);
        setDraftActive(active);
        setPanelOpen(true);
    }
    function closePanel() { setPanelOpen(false); }

    function toggleDraft(groupKey, optionId) {
        const key = optKey(groupKey, optionId);
        setDraftActive((cur) => {
            const next = { ...cur };
            if (next[key]) delete next[key]; else next[key] = true;
            return next;
        });
    }

    function resetDraft() {
        setDraftActive({});
        setDraftSort('default');
        setActive({});
        setSort('default');
    }

    function applyPanel() {
        setSort(draftSort);
        setActive(draftActive);
        setPanelOpen(false);
    }

    const draftCount = useMemo(
        () => applySort(applyFilters(byDivision, draftActive), draftSort).length,
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [byDivision, draftActive, draftSort, category]
    );

    return (
        <div className="ev-page">
            <div className="ev-searchrow">
                <Link to="/events/search" className="ev-search ev-search-trigger" aria-label={copy.searchTsaEvents}>
                    <Icon name="search" size={18} />
                    <span className="ev-search-placeholder">{copy.searchTsaEvents2}</span>
                </Link>
                <button type="button" className="ev-filter-btn" aria-label={copy.filterAndSort} onClick={openPanel}>
                    <SlidersIcon size={26} />
                    {activeCount > 0 && <span className="ev-filter-badge">{activeCount}</span>}
                </button>
            </div>

            <div className="ev-chips" role="tablist" aria-label={copy.filters}>
                <button
                    type="button"
                    className={`ev-chip ${division === 'MS' ? 'on' : ''}`}
                    onClick={() => toggleDivision('MS')}
                >{copy.ms}</button>
                <button
                    type="button"
                    className={`ev-chip ${division === 'HS' ? 'on' : ''}`}
                    onClick={() => toggleDivision('HS')}
                >{copy.hs}</button>

                <span className="ev-chip-sep" aria-hidden="true" />

                <button
                    type="button"
                    className={`ev-chip ev-chip-all ${category === 'All' ? 'on' : ''}`}
                    onClick={() => setCategory('All')}
                >{copy.all}{eventsLoading ? '…' : divisionCount})
                </button>

                {CATEGORIES.map((c) => (
                    <button
                        key={c}
                        type="button"
                        className={`ev-chip ${category === c ? 'on' : ''}`}
                        onClick={() => setCategory(c)}
                    >
                        {c}
                    </button>
                ))}
            </div>

            {eventsLoading ? (
                <EventGridSkeleton />
            ) : eventsError ? (
                <div style={{ marginTop: 16 }}>
                    <LoadError message={copy.weCouldntLoadEventsRight} onRetry={reloadEvents} />
                </div>
            ) : (
                <EventGrid events={list} animKey={`${division}|${category}|${sort}|${activeCount}`} onSelect={setOpenEvent} />
            )}

            {!eventsLoading && !eventsError && list.length === 0 && (
                <p className="muted" style={{ marginTop: 16 }}>{copy.noEventsMatchThatFilter}</p>
            )}

            {panelOpen && (
                <div className="ev-sheet-backdrop" onClick={closePanel}>
                    <div className="ev-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={copy.filterAndSort}>
                        <div className="ev-sheet-head">
                            <h3 className="ev-sheet-title">{copy.filterSort}</h3>
                            <button className="ev-sheet-close" onClick={closePanel} aria-label={copy.close}>×</button>
                        </div>

                        <div className="ev-sheet-body">
                            <div className="ev-sheet-section">
                                <div className="ev-sheet-section-title">{copy.sortBy}</div>
                                <div className="ev-sort-list">
                                    {SORTS.map((s) => (
                                        <button
                                            key={s.id}
                                            className={`ev-sort-opt ${draftSort === s.id ? 'on' : ''}`}
                                            onClick={() => setDraftSort(s.id)}
                                        >
                                            <span className="ev-radio" aria-hidden="true" />
                                            <span>{s.label}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {FILTER_GROUPS.map((g) => (
                                <div className="ev-sheet-section" key={g.key}>
                                    <div className="ev-sheet-section-title">{g.title}</div>
                                    <div className="ev-pillwrap">
                                        {g.options.map((o) => (
                                            <button
                                                key={o.id}
                                                className={`ev-pill ${draftActive[optKey(g.key, o.id)] ? 'on' : ''}`}
                                                onClick={() => toggleDraft(g.key, o.id)}
                                            >
                                                {o.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </div>

                        <div className="ev-sheet-foot">
                            <button className="ev-sheet-reset" onClick={resetDraft}>{copy.reset}</button>
                            <button className="ev-sheet-apply" onClick={applyPanel}>{copy.show}{draftCount}{copy.events}</button>
                        </div>
                    </div>
                </div>
            )}

            {openEvent && <EventInfoModal event={openEvent} onClose={() => setOpenEvent(null)} />}

            <SupportButton preset="recommender" />
        </div>
    );
}