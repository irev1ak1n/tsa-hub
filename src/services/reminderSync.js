// Decides what should be scheduled and makes the device match. It runs at
// startup, on every return to the app, and after anything that changes a
// reminder: a saved or deleted item, a notification setting, or newly published
// calendar dates. That also repairs anything a termination left half done: an
// item saved but never scheduled, one deleted but still scheduled, permission
// turned on in iOS Settings, or a change of time zone.

import { getAllPersonalItems } from './personalCalendarDb.js';
import {
    LATE_LIMIT_MS, NATIVE_MIN_LEAD_MS, cancelEventReminder, cancelOrphanedNativeReminders,
    cancelWebRemindersExcept, isScheduledAt, listNativeReminderIds, refreshNativePermission,
    scheduleEventReminder, scheduleNativeReminders, setDeliveryHooks,
} from './notificationService.js';
import { loadPrefs } from './notificationPrefs.js';
import { readLog, writeLog } from './reminderLog.js';
import { computeReminderFireAt, isUntimed, normalizeReminder, notificationKind } from '../utils/reminders.js';
import { isNativeApp } from '../native/platform.js';
import { CALENDAR_EVENTS } from '../data/tsaCalendar.js';
import { STATE_CONFERENCE_EVENTS } from '../data/stateConferenceDates.js';
import copy from '../content/ui/calendar-items.js';

// iOS keeps at most 64 pending notifications per app. Staying a little under
// leaves room, and choosing the soonest here means iOS never has to choose.
export const IOS_PENDING_LIMIT = 60;

// A reminder on an official TSA date follows that date when TSA moves it, unless
// the user has given the reminder a date of their own. Saved records are not
// rewritten here; every reader applies this to what it read.
export function followOfficialDates(items, official = [...CALENDAR_EVENTS, ...STATE_CONFERENCE_EVENTS]) {
    const byId = new Map(official.map((ev) => [ev.id, ev]));
    return items.map((item) => {
        const event = item.linkedOfficialEventId && byId.get(item.linkedOfficialEventId);
        if (!event?.startDate) return item;
        // Records saved before the official date was noted: only untouched ones follow.
        const copied = item.linkedOfficialDate || (item.updatedAt === item.createdAt ? item.startDate : null);
        if (item.startDate !== copied || event.startDate === copied) return item;
        return { ...item, startDate: event.startDate, endDate: event.startDate, linkedOfficialDate: event.startDate };
    });
}

function bodyFor(kind) {
    if (kind === 'deadline') return copy.deadlineNotification;
    if (kind === 'milestone') return copy.milestoneNotification;
    return copy.reminderNotification;
}

// The notification an item should have, or null when it should have none.
export function reminderEntry(item, prefs = loadPrefs()) {
    const reminder = normalizeReminder(item.reminder);
    if (!reminder.enabled || item.completed) return null;
    const kind = notificationKind(item);
    if (!prefs.enabled || !prefs.kinds[kind]) return null;
    const fireAt = computeReminderFireAt(item, reminder.minutesBefore, { allDayTime: prefs.allDayTime });
    if (!fireAt) return null;
    // Changes only when the user changes when the reminder should happen, not
    // when the device changes time zone.
    const when = isUntimed(item) ? `all-day ${prefs.allDayTime}` : item.startTime;
    const key = `${item.startDate} ${when} -${reminder.minutesBefore}`;
    return { id: item.id, title: item.title, body: bodyFor(kind), fireAt, key };
}

// Splits the calendar into what to schedule now and what to leave alone.
//   upcoming  future reminders, soonest first, cut to `limit`
//   imminent  due this moment or just past: whatever is waiting is left to run
//   overflow  how many future reminders did not fit under the limit
export function planReminders(items, { prefs = loadPrefs(), now = Date.now(), limit = Infinity, minLead = 0, log = {} } = {}) {
    const future = [];
    const imminent = [];
    for (const item of items) {
        const entry = reminderEntry(item, prefs);
        if (!entry) continue;
        const wait = entry.fireAt.getTime() - now;
        if (wait > minLead) {
            // Already fired once for this same setting.
            const previous = log[entry.id];
            if (previous?.key === entry.key && previous.at <= now) continue;
            future.push(entry);
        } else if (wait > -LATE_LIMIT_MS) {
            imminent.push(entry);
        }
    }
    future.sort((a, b) => a.fireAt - b.fireAt || (a.id < b.id ? -1 : 1));
    const upcoming = future.slice(0, limit);
    return { upcoming, imminent, overflow: future.length - upcoming.length };
}

const planOptions = () => (isNativeApp()
    ? { limit: IOS_PENDING_LIMIT, minLead: NATIVE_MIN_LEAD_MS, log: readLog() }
    : { log: readLog() });

async function readItems() {
    return followOfficialDates(await getAllPersonalItems());
}

async function reconcile() {
    const permission = await refreshNativePermission();
    // Order matters: list what the OS holds BEFORE reading the calendar. An item
    // is always saved before it is scheduled, so anything listed here that is
    // missing from the later read really has been deleted.
    const pending = await listNativeReminderIds();
    let items;
    try {
        items = await readItems();
    } catch {
        return false; // never cancel anything on a failed read
    }
    const native = isNativeApp();
    const options = planOptions();
    const { upcoming, imminent } = planReminders(items, options);
    // A waiting notification that is about to fire is kept only if it was set
    // for this same time.
    const kept = imminent.filter((e) => (native ? options.log[e.id]?.key === e.key : isScheduledAt(e.id, e.fireAt)));
    const wanted = [...upcoming, ...kept].map((e) => e.id);

    // Cancel first, so that new requests have room under the iOS limit.
    if (native) await cancelOrphanedNativeReminders(pending, wanted);
    else cancelWebRemindersExcept(wanted);

    let accepted = [];
    if (native) accepted = await scheduleNativeReminders(upcoming);
    else upcoming.forEach((entry) => scheduleEventReminder(entry));

    // Forget deleted items, and anything cancelled before its time came. Read
    // again: a browser reminder may have been shown while the sync was waiting.
    const log = readLog();
    const now = Date.now();
    const existing = new Set(items.map((item) => item.id));
    const stillWanted = new Set(native && permission !== 'granted' ? [] : wanted);
    for (const [id, record] of Object.entries(log)) {
        if (!existing.has(id) || (record.at > now && !stillWanted.has(id))) delete log[id];
    }
    // iOS delivers on its own, so what it accepted is noted now.
    for (const entry of accepted) log[entry.id] = { key: entry.key, at: entry.fireAt.getTime() };
    writeLog(log);
    return true;
}

// One sync at a time: two running together could schedule from an older copy
// of the calendar after a newer one. Calls made while one waits share it.
let tail = Promise.resolve();
let waiting = null;

export function syncAllReminders() {
    if (!waiting) {
        waiting = tail.then(() => {
            waiting = null;
            return reconcile();
        });
        tail = waiting.catch(() => {});
    }
    return waiting;
}

export function requestReminderSync() {
    syncAllReminders().catch(() => {});
}

// Called after every create or update so the two never drift apart. A reminder
// that is no longer wanted is cancelled without waiting for the full sync.
export function syncReminder(item) {
    if (!reminderEntry(item)) cancelEventReminder(item.id);
    requestReminderSync();
}

// Counts for the Settings screen.
export async function reminderSummary() {
    const { upcoming, overflow } = planReminders(await readItems(), planOptions());
    return { upcoming: upcoming.length, overflow };
}

// Browser only: a timer re-reads the calendar before showing anything, and
// notes what it showed.
setDeliveryHooks({
    check: async (entry) => {
        const item = (await readItems()).find((it) => it.id === entry.id);
        return item ? reminderEntry(item)?.fireAt.getTime() === entry.fireAt.getTime() : false;
    },
    delivered: (entry) => {
        if (entry.key) writeLog({ ...readLog(), [entry.id]: { key: entry.key, at: entry.fireAt.getTime() } });
    },
});
