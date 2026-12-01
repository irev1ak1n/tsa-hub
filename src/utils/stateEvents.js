// Which official events a calendar shows. National TSA events are always shown.
// Everything in the state list belongs to one state and is shown only when that
// state is the one chosen in Resources. Saved data is never changed; this only
// decides what is visible. Personal items do not pass through here.
//
// The state list covers conferences and any competition schedule added to it.
// An entry says which state it belongs to in its `state` field. Entries without
// one (including published content older than the field) are read from the title
// ("Texas TSA ...") or the id ("state-conf-texas-2027"). An entry whose state
// cannot be told for certain is hidden from everyone.

import { CALENDAR_EVENTS } from '../data/tsaCalendar.js';
import { STATE_CONFERENCE_EVENTS } from '../data/stateConferenceDates.js';
import { STATE_ABBREVIATIONS, ABBREVIATION_TO_STATE } from '../data/stateAbbreviations.js';

const NAMES = Object.keys(STATE_ABBREVIATIONS);
const BY_NAME = new Map(NAMES.map((name) => [name.toLowerCase(), name]));
const BY_SLUG = new Map(NAMES.map((name) => [name.toLowerCase().replace(/ /g, '-'), name]));

// A full name or a two-letter code, in any capitals.
function canonicalState(value) {
    const key = String(value).trim().toLowerCase();
    return BY_NAME.get(key) || ABBREVIATION_TO_STATE[key] || null;
}

const stateFromTitle = (title) => {
    const text = String(title || '').trim().toLowerCase();
    return NAMES.find((name) => text.startsWith(`${name.toLowerCase()} tsa `)) || null;
};

const stateFromId = (id) => {
    const slug = /^state-(?:conf|comp)-([a-z-]+?)(?:-(?:ms|hs))?-\d{4}(?:-|$)/.exec(String(id || ''))?.[1];
    return BY_SLUG.get(slug) || null;
};

export function stateOfEvent(event) {
    // A filled-in field decides on its own, even if it is misspelled.
    if (String(event?.state ?? '').trim()) return canonicalState(event.state);
    const fromTitle = stateFromTitle(event?.title);
    const fromId = stateFromId(event?.id);
    if (fromTitle && fromId && fromTitle !== fromId) return null;
    return fromTitle || fromId;
}

export function stateEventsFor(selectedState, events = STATE_CONFERENCE_EVENTS) {
    const chosen = selectedState ? canonicalState(selectedState) : null;
    return chosen ? events.filter((event) => stateOfEvent(event) === chosen) : [];
}

// Joined when called, so newly published dates are picked up.
export const officialEventsFor = (selectedState) => [...CALENDAR_EVENTS, ...stateEventsFor(selectedState)];
