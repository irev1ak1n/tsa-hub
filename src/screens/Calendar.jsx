import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Icon } from '../components/UI.jsx';
import { CALENDAR_EVENTS } from '../data/tsaCalendar.js';
import { STATE_CONFERENCE_EVENTS } from '../data/stateConferenceDates.js';
import { ymd, addDays, isSameMonth } from '../utils/date.js';
import { mergeCalendarItems, indexItemsByDate } from '../utils/calendarItems.js';
import { usePersonalCalendar } from '../hooks/usePersonalCalendar.js';
import useToday from '../hooks/useToday.js';
import { MonthView, YearView, WeekView, ScheduleView, ScheduleSkeleton, buildScheduleDates } from './calendar/views.jsx';
import { DayPanel, ItemDetailsModal, ItemEditorModal } from './calendar/CalendarPanels.jsx';
import StateButton from './calendar/StateButton.jsx';
import copy from '../content/ui/calendar.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const VIEWS = [
    { id: 'year', get label() { return copy.year; } },
    { id: 'month', get label() { return copy.month; } },
    { id: 'week', get label() { return copy.week; } },
    { id: 'schedule', get label() { return copy.schedule; } },
];
const VIEW_STORAGE_KEY = 'tsa-hub-calendar-view';

// National TSA's synced calendar (tsaCalendar.js) plus the hand-verified
// state conference dates (stateConferenceDates.js) — two sources, same
// official-event shape, merged once here so the rest of the screen never
// has to know they came from different files.
// Joined when used, so updated dates are picked up.
const officialEvents = () => [...CALENDAR_EVENTS, ...STATE_CONFERENCE_EVENTS];

function loadDefaultView() {
    try {
        const saved = localStorage.getItem(VIEW_STORAGE_KEY);
        if (saved && VIEWS.some((v) => v.id === saved)) return saved;
    } catch { /* localStorage unavailable — fall through to default */ }
    return 'month';
}

export default function Calendar() {
    // If the view was sitting on today, move it along when the day changes.
    // A date the user browsed to stays where it is.
    const today = useToday((previous, current) => {
        setAnchor((a) => (ymd(a) === ymd(previous) ? current : a));
    });
    const todayKey = ymd(today);
    const location = useLocation();

    const [viewMode, setViewMode] = useState(loadDefaultView);
    const [anchor, setAnchor] = useState(today); // current navigation reference date
    const [selectedDate, setSelectedDate] = useState(null); // day panel
    const [openItemId, setOpenItemId] = useState(null); // details modal
    const [editor, setEditor] = useState({ open: false, editingId: null, defaultDate: todayKey, defaultStartTime: '', defaultType: 'event' });

    const {
        items: personalItems, loading, error,
        createItem, updateItem, removeItem, toggleComplete,
        setOfficialReminder, removeOfficialReminder,
        clearError,
    } = usePersonalCalendar();

    useEffect(() => {
        try { localStorage.setItem(VIEW_STORAGE_KEY, viewMode); } catch { /* ignore */ }
    }, [viewMode]);

    // Home's "Add Calendar Event" Quick Action reuses this exact editor by
    // navigating here with router state instead of a second add-event flow.
    useEffect(() => {
        if (!location.state?.openAdd) return;
        openCreate();
        // Use the request once. Left in history, it would reopen the editor
        // after a reload or on coming Back to this page.
        window.history.replaceState({ ...window.history.state, usr: null }, '');
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const mergedItems = useMemo(() => mergeCalendarItems(officialEvents(), personalItems), [personalItems]);
    const itemsByDate = useMemo(() => indexItemsByDate(mergedItems), [mergedItems]);

    const openItem = openItemId ? mergedItems.find((i) => i.id === openItemId) || null : null;
    const openItemOfficialReminder = openItem?.kind === 'official'
        ? personalItems.find((p) => p.linkedOfficialEventId === openItem.raw.id) || null
        : null;
    const editingRaw = editor.editingId ? personalItems.find((p) => p.id === editor.editingId) || null : null;
    const editingNormalized = editingRaw ? { ...editingRaw } : null;

    function goToday() {
        setAnchor(today);
        setSelectedDate(today);
    }

    function goPrev() {
        setAnchor((a) => {
            if (viewMode === 'year') return new Date(a.getFullYear() - 1, a.getMonth(), 1);
            if (viewMode === 'month') return new Date(a.getFullYear(), a.getMonth() - 1, 1);
            if (viewMode === 'week') return addDays(a, -7);
            return addDays(a, -30); // schedule: shift the visible window back
        });
    }
    function goNext() {
        setAnchor((a) => {
            if (viewMode === 'year') return new Date(a.getFullYear() + 1, a.getMonth(), 1);
            if (viewMode === 'month') return new Date(a.getFullYear(), a.getMonth() + 1, 1);
            if (viewMode === 'week') return addDays(a, 7);
            return addDays(a, 30);
        });
    }

    function openDayPanel(date) {
        setSelectedDate(date);
    }
    function openDetails(item) {
        setOpenItemId(item.id);
    }
    function closeDetails() {
        setOpenItemId(null);
    }

    function openCreate(defaultDate = selectedDate || today, defaultStartTime = '', defaultType = 'event') {
        setEditor({ open: true, editingId: null, defaultDate: ymd(defaultDate), defaultStartTime, defaultType });
    }
    function openEdit(item) {
        if (item.kind === 'official') return; // read-only
        closeDetails();
        setEditor({ open: true, editingId: item.raw.id, defaultDate: item.startDate, defaultStartTime: item.startTime || '', defaultType: item.raw.type });
    }
    function closeEditor() {
        setEditor((e) => ({ ...e, open: false, editingId: null }));
    }

    async function handleSave(draft) {
        if (editor.editingId) {
            await updateItem(editor.editingId, { ...editingRaw, ...draft });
        } else {
            await createItem(draft);
        }
        closeEditor();
    }

    async function handleDelete(item) {
        if (item.kind === 'official') return;
        await removeItem(item.raw.id);
        closeDetails();
    }

    async function handleToggleComplete(item) {
        if (item.kind !== 'personal-reminder') return;
        await toggleComplete(item.raw.id);
    }

    const headerLabel = viewMode === 'year'
        ? String(anchor.getFullYear())
        : viewMode === 'month'
            ? `${MONTHS[anchor.getMonth()]} ${anchor.getFullYear()}`
            : viewMode === 'week'
                ? `${MONTHS[anchor.getMonth()]} ${anchor.getFullYear()}`
                : 'Schedule';

    const scheduleDates = useMemo(() => buildScheduleDates(anchor, 14, 180), [anchor]);
    const selectedDayItems = selectedDate ? (itemsByDate[ymd(selectedDate)] || []) : [];
    const showHelperText = !loading && personalItems.length === 0 && viewMode === 'month';

    return (
        <div className={`cal-page ${viewMode === 'month' ? 'cal-page--fill' : ''} ${showHelperText ? 'cal-page--has-helper' : ''}`}>
            <div className="section cal-header">
                <div className="rs-eyebrow">{copy.calendar}</div>
                <StateButton />
                <h1 className="cal-h1">{headerLabel}</h1>
                <p className="muted small" style={{ margin: 0 }}>{copy.officialTsaDatesAndYour}</p>
            </div>

            <div className="cal-view-switcher">
                {VIEWS.map((v) => (
                    <button
                        key={v.id}
                        type="button"
                        className={viewMode === v.id ? 'is-active' : ''}
                        onClick={() => setViewMode(v.id)}
                    >
                        {v.label}
                    </button>
                ))}
            </div>

            {(viewMode === 'year' || viewMode === 'month' || viewMode === 'week') && (
                <div className="cal-nav">
                    <button type="button" className="cal-nav-btn" onClick={goPrev} aria-label={copy.previous}>
                        <span style={{ display: 'inline-flex', transform: 'rotate(180deg)' }}>
                            <Icon name="chevron-right" size={20} />
                        </span>
                    </button>
                    <button type="button" className="cal-today-btn" onClick={goToday}>{copy.today}</button>
                    <button type="button" className="cal-nav-btn" onClick={goNext} aria-label={copy.next}>
                        <Icon name="chevron-right" size={20} />
                    </button>
                </div>
            )}
            {viewMode === 'schedule' && (
                <div className="cal-nav">
                    <button type="button" className="cal-today-btn" onClick={goToday} style={{ flex: 'none', padding: '0 20px' }}>{copy.today}</button>
                </div>
            )}

            {error && (
                <div className="notice" style={{ marginBottom: 12 }}>
                    <span aria-hidden="true">⚠</span>
                    <span>{error}</span>
                    <button type="button" className="cal-add-inline" onClick={clearError} aria-label={copy.dismiss}>×</button>
                </div>
            )}

            {viewMode === 'year' && (
                <YearView
                    year={anchor.getFullYear()}
                    today={today}
                    itemsByDate={itemsByDate}
                    onSelectMonth={(m) => { setAnchor(new Date(anchor.getFullYear(), m, 1)); setViewMode('month'); }}
                />
            )}

            {viewMode === 'month' && (
                <div className="cal-month-area">
                    <MonthView
                        year={anchor.getFullYear()}
                        month={anchor.getMonth()}
                        today={today}
                        selected={selectedDate && isSameMonth(selectedDate, anchor) ? selectedDate : null}
                        items={mergedItems}
                        itemsByDate={itemsByDate}
                        firstDay={0}
                        onSelectDay={openDayPanel}
                    />
                </div>
            )}

            {showHelperText && (
                <p className="cal-helper-text muted small">{copy.youCanAddYourOwn}</p>
            )}

            {viewMode === 'week' && (
                <WeekView
                    anchor={anchor}
                    today={today}
                    itemsByDate={itemsByDate}
                    firstDay={0}
                    onSelectDay={openDayPanel}
                    onCreateAt={(date, time) => openCreate(date, time, 'event')}
                    onOpenItem={openDetails}
                />
            )}

            {viewMode === 'schedule' && loading && <ScheduleSkeleton />}

            {viewMode === 'schedule' && !loading && (
                <ScheduleView
                    dates={scheduleDates}
                    today={today}
                    itemsByDate={itemsByDate}
                    onOpenItem={openDetails}
                    onAddForDay={(d) => openCreate(d)}
                />
            )}

            <div className="cal-fab-anchor">
                <button type="button" className="cal-fab" onClick={() => openCreate()} aria-label={copy.addEventOrReminder}>
                    <Icon name="plus" size={22} />
                </button>
            </div>

            <DayPanel
                date={selectedDate}
                items={selectedDayItems}
                onClose={() => setSelectedDate(null)}
                onOpenItem={openDetails}
                onAdd={() => openCreate(selectedDate)}
            />

            <ItemDetailsModal
                item={openItem}
                onClose={closeDetails}
                onEdit={openEdit}
                onDelete={handleDelete}
                onToggleComplete={handleToggleComplete}
                officialReminder={openItemOfficialReminder}
                onSetOfficialReminder={setOfficialReminder}
                onRemoveOfficialReminder={removeOfficialReminder}
            />

            <ItemEditorModal
                open={editor.open}
                editing={editingNormalized}
                defaultDate={editor.defaultDate}
                defaultStartTime={editor.defaultStartTime}
                defaultType={editor.defaultType}
                onSave={handleSave}
                onCancel={closeEditor}
            />
        </div>
    );
}
