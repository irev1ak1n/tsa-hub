import { describe, it, expect } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CALENDAR_EVENTS } from '../../data/tsaCalendar.js';
import { STATE_CONFERENCE_EVENTS } from '../../data/stateConferenceDates.js';
import { US_STATES } from '../../data/stateTsa.js';
import { MonthView, YearView, WeekView, ScheduleView, buildScheduleDates } from '../../screens/calendar/views.jsx';
import { mergeCalendarItems, indexItemsByDate } from '../calendarItems.js';
import { officialEventsFor, stateEventsFor, stateOfEvent } from '../stateEvents.js';
import { bundledBody, validateDocument } from '../../cms/documents.js';

const ids = (events) => events.map((e) => e.id);
const withoutField = ({ state, ...rest }) => rest;

describe('which state an entry belongs to', () => {
    it('names a real state on every built-in entry', () => {
        for (const event of STATE_CONFERENCE_EVENTS) {
            expect(US_STATES, event.id).toContain(event.state);
            expect(event.title.startsWith(`${event.state} TSA `), event.id).toBe(true);
        }
    });

    it('reads the same state without the field, as older published content has it', () => {
        for (const event of STATE_CONFERENCE_EVENTS) expect(stateOfEvent(withoutField(event)), event.id).toBe(event.state);
    });

    it('does not confuse states with overlapping names', () => {
        expect(ids(stateEventsFor('Virginia'))).toEqual(['state-conf-virginia-2027']);
        expect(ids(stateEventsFor('West Virginia'))).toEqual(['state-conf-west-virginia-2027']);
        expect(stateOfEvent({ id: 'state-conf-west-virginia-2027' })).toBe('West Virginia');
    });

    it('shows a later competition schedule entry that names its state, whatever its title', () => {
        const heat = { id: 'new-abc', title: 'Coding preliminaries, Room 2', state: 'North Carolina' };
        expect(stateEventsFor('North Carolina', [heat])).toEqual([heat]);
        expect(stateEventsFor('South Carolina', [heat])).toEqual([]);
        expect(stateOfEvent({ ...heat, state: ' nc ' })).toBe('North Carolina');
    });

    it('hides an entry whose state cannot be told for certain', () => {
        const unclear = [
            { id: 'new-1', title: 'Coding preliminaries' },
            { id: 'new-2', title: 'Texas TSA Regionals', state: 'Texsa' },
            { id: 'state-conf-ohio-2027', title: 'Texas TSA State Conference' },
            { id: 'new-3', title: 'Regionals in Texas', state: '' },
            {},
        ];
        for (const state of US_STATES) expect(stateEventsFor(state, unclear), state).toEqual([]);
    });
});

describe('what the calendar is given', () => {
    const national = ids(CALENDAR_EVENTS);

    it('has national events only when no usable state is chosen', () => {
        for (const state of ['', undefined, null, 'Atlantis']) expect(ids(officialEventsFor(state)), String(state)).toEqual(national);
    });

    it('adds the chosen state and no other, for every state', () => {
        for (const state of US_STATES) {
            const extra = officialEventsFor(state).slice(CALENDAR_EVENTS.length);
            expect(ids(officialEventsFor(state)).slice(0, national.length), state).toEqual(national);
            expect(ids(extra), state).toEqual(ids(STATE_CONFERENCE_EVENTS.filter((e) => e.state === state)));
        }
    });

    it('leaves the stored list as it was', () => {
        const before = JSON.stringify(STATE_CONFERENCE_EVENTS);
        officialEventsFor('Texas');
        officialEventsFor('Utah');
        expect(JSON.stringify(STATE_CONFERENCE_EVENTS)).toBe(before);
    });
});

describe('every calendar view', () => {
    const noop = () => {};
    const today = new Date(2027, 3, 15);
    const personal = [
        { id: 'p1', type: 'event', title: 'My build night', startDate: '2027-04-15', endDate: '2027-04-15', allDay: true },
        { id: 'p2', type: 'reminder', title: 'My portfolio reminder', startDate: '2027-04-16', startTime: '' },
    ];
    const NC = 'North Carolina TSA State Conference';
    const PA = 'Pennsylvania TSA State Conference';
    const NATIONAL = 'Test national date';

    // The real lists plus one national date in the week being looked at.
    function views(state) {
        const official = [...officialEventsFor(state), { id: 'n1', title: NATIONAL, startDate: '2027-04-14', endDate: '2027-04-14' }];
        const items = mergeCalendarItems(official, personal);
        const itemsByDate = indexItemsByDate(items);
        const common = { today, itemsByDate, firstDay: 0, onSelectDay: noop, onOpenItem: noop };
        return {
            itemsByDate,
            month: renderToStaticMarkup(h(MonthView, { ...common, year: 2027, month: 3, selected: null, items })),
            week: renderToStaticMarkup(h(WeekView, { ...common, anchor: today, onCreateAt: noop })),
            schedule: renderToStaticMarkup(h(ScheduleView, { ...common, dates: buildScheduleDates(today, 3, 5), onAddForDay: noop })),
            year: renderToStaticMarkup(h(YearView, { year: 2027, today, itemsByDate, onSelectMonth: noop })),
        };
    }
    const dots = (html) => html.split('cal-year-mini-dot').length - 1;
    const onDay = (result, day) => (result.itemsByDate[day] || []).map((i) => i.title);

    it('shows the chosen state with national and personal items, then follows a change of state', () => {
        const sequence = [['North Carolina', NC, PA], ['Pennsylvania', PA, NC], ['', null, null], ['North Carolina', NC, PA]];
        for (const [state, shown, hidden] of sequence) {
            const result = views(state);
            for (const view of ['month', 'week', 'schedule']) {
                const label = `${view} with "${state}"`;
                for (const title of [NATIONAL, 'My build night', 'My portfolio reminder']) expect(result[view], label).toContain(title);
                if (shown) expect(result[view], label).toContain(shown);
                for (const title of state ? [hidden] : [NC, PA]) expect(result[view], label).not.toContain(title);
            }
        }
    });

    it('counts and marks only what is visible', () => {
        const none = views('');
        const nc = views('North Carolina');
        const pa = views('Pennsylvania');
        // 15 April: the NC conference starts; Pennsylvania's runs 14 to 17.
        expect(onDay(none, '2027-04-15')).toEqual(['My build night']);
        expect(onDay(nc, '2027-04-15')).toHaveLength(2);
        expect(onDay(pa, '2027-04-17')).toEqual([PA]);
        expect(onDay(none, '2027-04-17')).toEqual([]);
        // Year dots follow the same list: 17 April has nothing without a state.
        expect(dots(nc.year)).toBe(dots(none.year) + 1);
        expect(dots(pa.year)).toBe(dots(none.year) + 1);
    });
});

describe('published state dates', () => {
    const body = () => bundledBody('data/state-conference-dates');

    it('are accepted with or without the state field', () => {
        expect(validateDocument('data/state-conference-dates', body())).toEqual([]);
        const older = body();
        older.STATE_CONFERENCE_EVENTS = older.STATE_CONFERENCE_EVENTS.map(withoutField);
        expect(validateDocument('data/state-conference-dates', older)).toEqual([]);
    });

    it('still need their other fields', () => {
        const broken = body();
        delete broken.STATE_CONFERENCE_EVENTS[0].startDate;
        expect(validateDocument('data/state-conference-dates', broken).join()).toMatch(/startDate: required field is missing/);
    });
});
