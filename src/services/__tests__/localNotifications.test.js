// Regression tests for local notification planning and scheduling. The
// Capacitor plugin is a stand-in that keeps a pending list the way iOS does
// (one request per id). None of this shows how a real iPhone behaves.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createFakeIndexedDb } from './fakeIndexedDb.js';
import {
    computeReminderFireAt, describeReminder, joinMinutes, notificationKind, splitMinutes,
} from '../../utils/reminders.js';

const platform = { native: true };
const os = { pending: new Map(), permission: 'granted', failSchedule: false };
const plugin = {
    checkPermissions: vi.fn(async () => ({ display: os.permission })),
    requestPermissions: vi.fn(async () => ({ display: os.permission })),
    getPending: vi.fn(async () => ({ notifications: [...os.pending.values()] })),
    schedule: vi.fn(async ({ notifications }) => {
        if (os.failSchedule) throw new Error('could not schedule');
        for (const n of notifications) os.pending.set(n.id, n);
        return { notifications };
    }),
    cancel: vi.fn(async ({ notifications }) => {
        for (const n of notifications) os.pending.delete(n.id);
    }),
};

vi.mock('../../native/platform.js', () => ({ isNativeApp: () => platform.native }));
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: plugin }));

const DAY = 24 * 60 * 60 * 1000;
let store;
let originalZone;

beforeEach(() => {
    originalZone = process.env.TZ;
    process.env.TZ = 'America/New_York';
    vi.resetModules();
    vi.clearAllMocks();
    platform.native = true;
    os.pending.clear();
    os.permission = 'granted';
    os.failSchedule = false;
    store = new Map();
    vi.stubGlobal('localStorage', {
        getItem: (k) => store.get(k) ?? null,
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
    });
    vi.stubGlobal('indexedDB', createFakeIndexedDb().indexedDB);
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    if (originalZone === undefined) delete process.env.TZ;
    else process.env.TZ = originalZone;
});

async function load() {
    return {
        db: await import('../personalCalendarDb.js'),
        sync: await import('../reminderSync.js'),
        service: await import('../notificationService.js'),
        prefs: await import('../notificationPrefs.js'),
    };
}

const item = (over = {}) => ({
    id: 'a', type: 'reminder', title: 'Portfolio', startDate: '2099-03-01', startTime: '10:00', allDay: false,
    reminder: { enabled: true, minutesBefore: 60 }, createdAt: '1', updatedAt: '1', ...over,
});

// Only the clock is faked, so promises and the fake database still run.
const setClock = (iso) => vi.useFakeTimers({ now: new Date(iso), toFake: ['Date'] });
const pendingTimes = () => [...os.pending.values()].map((n) => n.schedule.at.toISOString()).sort();

describe('reminder timing', () => {
    it('keeps the clock time for "1 day before" across the spring and autumn changes', () => {
        for (const startDate of ['2027-03-14', '2027-11-07']) {
            const fireAt = computeReminderFireAt({ startDate, startTime: '15:00' }, 24 * 60);
            expect([fireAt.getHours(), fireAt.getMinutes()]).toEqual([15, 0]);
        }
        expect(computeReminderFireAt({ startDate: '2027-03-15', startTime: '15:00' }, 7 * 24 * 60).getHours()).toBe(15);
    });

    it('counts hours as elapsed time', () => {
        const fireAt = computeReminderFireAt({ startDate: '2027-03-14', startTime: '03:30' }, 60);
        expect(fireAt.toISOString()).toBe('2027-03-14T06:30:00.000Z');
    });

    it('uses the chosen time for items without one, and ignores it for timed items', () => {
        const options = { allDayTime: '17:45' };
        const allDay = computeReminderFireAt({ startDate: '2027-04-01', allDay: true, startTime: '08:00' }, 0, options);
        expect([allDay.getHours(), allDay.getMinutes()]).toEqual([17, 45]);
        expect(computeReminderFireAt({ startDate: '2027-04-01', startTime: '08:00' }, 0, options).getHours()).toBe(8);
    });

    it('reads a saved date as wall-clock time in whatever zone the device is in', () => {
        const eastern = computeReminderFireAt(item(), 0).getTime();
        process.env.TZ = 'America/Los_Angeles';
        expect(computeReminderFireAt(item(), 0).getTime() - eastern).toBe(3 * 60 * 60 * 1000);
    });

    it('converts and words custom lead times', () => {
        expect(joinMinutes('2', 'hours')).toBe(120);
        expect(joinMinutes('3', 'days')).toBe(4320);
        for (const bad of ['', '-1', '1.5', 'x', '366']) expect(joinMinutes(bad, 'days'), bad).toBeNull();
        expect(splitMinutes(4320)).toEqual({ amount: 3, unit: 'days' });
        expect(splitMinutes(90)).toEqual({ amount: 90, unit: 'minutes' });
        expect(describeReminder(4320)).toBe('3 days before');
        expect(describeReminder(60)).toBe('1 hour before');
        expect(describeReminder(null)).toBeNull();
    });

    it('sorts items into events, deadlines, milestones and other reminders', () => {
        expect(notificationKind({ type: 'event' })).toBe('event');
        expect(notificationKind({ type: 'reminder' })).toBe('reminder');
        expect(notificationKind({ type: 'reminder', reminderKind: 'milestone' })).toBe('milestone');
        expect(notificationKind({ type: 'reminder', reminderKind: 'deadline' })).toBe('deadline');
        expect(notificationKind({ type: 'reminder', linkedOfficialEventId: 'x', title: 'Conference Payment Deadline' })).toBe('deadline');
        expect(notificationKind({ type: 'reminder', linkedOfficialEventId: 'x', title: 'Forms due' })).toBe('deadline');
        expect(notificationKind({ type: 'reminder', linkedOfficialEventId: 'x', title: 'National TSA Conference' })).toBe('event');
    });
});

describe('notification preferences', () => {
    it('defaults to on and survives damaged storage field by field', async () => {
        const { prefs } = await load();
        expect(prefs.loadPrefs()).toEqual(prefs.defaultPrefs());
        expect(prefs.parsePrefs('{{')).toEqual(prefs.defaultPrefs());
        const parsed = prefs.parsePrefs(JSON.stringify({ enabled: 'no', allDayTime: '25:00', kinds: { deadline: false } }));
        expect(parsed.enabled).toBe(true);
        expect(parsed.allDayTime).toBe('09:00');
        expect(parsed.kinds).toMatchObject({ deadline: false, event: true });
    });

    it('keeps a choice for this run when storage cannot be written', async () => {
        const { prefs } = await load();
        localStorage.setItem = () => { throw new Error('full'); };
        expect(prefs.savePrefs({ ...prefs.defaultPrefs(), enabled: false })).toBe(false);
        expect(prefs.loadPrefs().enabled).toBe(false);
    });

    it('cancels what the OS holds when reminders are turned off, and restores it', async () => {
        const { db, sync, prefs } = await load();
        await db.putPersonalItem(item({ id: 'm', reminderKind: 'milestone' }));
        await db.putPersonalItem(item({ id: 'd', reminderKind: 'deadline' }));
        await sync.syncAllReminders();
        expect(os.pending.size).toBe(2);

        prefs.savePrefs({ ...prefs.defaultPrefs(), kinds: { ...prefs.defaultPrefs().kinds, milestone: false } });
        await sync.syncAllReminders();
        expect(os.pending.size).toBe(1);

        prefs.savePrefs({ ...prefs.defaultPrefs(), enabled: false });
        await sync.syncAllReminders();
        expect(os.pending.size).toBe(0);

        prefs.savePrefs(prefs.defaultPrefs());
        await sync.syncAllReminders();
        expect(os.pending.size).toBe(2);
    });

    it('moves all-day reminders when the all-day time changes', async () => {
        const { db, sync, prefs } = await load();
        await db.putPersonalItem(item({ allDay: true, startTime: '', reminder: { enabled: true, minutesBefore: 0 } }));
        await sync.syncAllReminders();
        expect(pendingTimes()).toEqual(['2099-03-01T14:00:00.000Z']);
        prefs.savePrefs({ ...prefs.defaultPrefs(), allDayTime: '18:00' });
        await sync.syncAllReminders();
        expect(pendingTimes()).toEqual(['2099-03-01T23:00:00.000Z']);
    });

    it('words the notification for deadlines and milestones', async () => {
        const { sync, prefs } = await load();
        const body = (over) => sync.reminderEntry(item(over), prefs.defaultPrefs()).body;
        expect(body({ reminderKind: 'deadline' })).toMatch(/deadline/i);
        expect(body({ reminderKind: 'milestone' })).toMatch(/milestone/i);
        expect(body({})).toBe('Coming up on your TSA Hub calendar.');
    });
});

describe('matching the OS to the calendar', () => {
    it('never holds two notifications for one item, however often it syncs', async () => {
        const { db, sync } = await load();
        await db.putPersonalItem(item());
        await Promise.all([sync.syncAllReminders(), sync.syncAllReminders(), sync.syncAllReminders()]);
        await sync.syncAllReminders();
        expect(os.pending.size).toBe(1);
        for (const [call] of plugin.schedule.mock.calls) {
            expect(new Set(call.notifications.map((n) => n.id)).size).toBe(call.notifications.length);
        }
    });

    it('does not run two syncs at once', async () => {
        const { db, sync } = await load();
        await db.putPersonalItem(item());
        let running = 0;
        let most = 0;
        const original = plugin.getPending.getMockImplementation();
        plugin.getPending.mockImplementation(async () => {
            running += 1;
            most = Math.max(most, running);
            await new Promise((r) => setTimeout(r, 10));
            running -= 1;
            return original();
        });
        const first = sync.syncAllReminders();
        await new Promise((r) => setTimeout(r, 2));
        const second = sync.syncAllReminders();
        await Promise.all([first, second]);
        plugin.getPending.mockImplementation(original);
        expect(most).toBe(1);
    });

    it('replaces the time after an edit and cancels after a delete', async () => {
        const { db, sync } = await load();
        await db.putPersonalItem(item());
        await sync.syncAllReminders();
        expect(pendingTimes()).toEqual(['2099-03-01T14:00:00.000Z']);

        await db.putPersonalItem(item({ startTime: '16:00' }));
        await sync.syncAllReminders();
        expect(pendingTimes()).toEqual(['2099-03-01T20:00:00.000Z']);

        await db.deletePersonalItem('a');
        await sync.syncAllReminders();
        expect(os.pending.size).toBe(0);
    });

    it('cancels when an item is moved into the past', async () => {
        const { db, sync } = await load();
        await db.putPersonalItem(item());
        await sync.syncAllReminders();
        await db.putPersonalItem(item({ startDate: '2001-01-01' }));
        await sync.syncAllReminders();
        expect(os.pending.size).toBe(0);
    });

    it('recalculates after a change of time zone', async () => {
        const { db, sync } = await load();
        await db.putPersonalItem(item());
        await sync.syncAllReminders();
        process.env.TZ = 'America/Los_Angeles';
        await sync.syncAllReminders();
        expect(pendingTimes()).toEqual(['2099-03-01T17:00:00.000Z']);
    });

    it('does not repeat a reminder that already fired before flying west', async () => {
        const { db, sync } = await load();
        setClock('2027-05-01T12:00:00Z'); // 8 AM in New York
        await db.putPersonalItem(item({ startDate: '2027-05-01', reminder: { enabled: true, minutesBefore: 0 } }));
        await sync.syncAllReminders();
        expect(os.pending.size).toBe(1);

        vi.setSystemTime(new Date('2027-05-01T14:30:00Z')); // fired at 10 AM New York
        os.pending.clear();
        process.env.TZ = 'America/Los_Angeles'; // now 7:30 AM; 10 AM is still ahead
        await sync.syncAllReminders();
        await sync.syncAllReminders();
        expect(os.pending.size).toBe(0);

        // A new time chosen by the user is a new reminder.
        await db.putPersonalItem(item({ startDate: '2027-05-01', startTime: '11:00', reminder: { enabled: true, minutesBefore: 0 } }));
        await sync.syncAllReminders();
        expect(os.pending.size).toBe(1);
    });

    it('can schedule again after a reminder was cancelled before it fired', async () => {
        const { db, sync, prefs } = await load();
        setClock('2027-05-01T12:00:00Z');
        await db.putPersonalItem(item({ startDate: '2027-05-01', reminder: { enabled: true, minutesBefore: 0 } }));
        await sync.syncAllReminders();
        prefs.savePrefs({ ...prefs.defaultPrefs(), enabled: false });
        await sync.syncAllReminders();
        vi.setSystemTime(new Date('2027-05-01T14:30:00Z')); // the old time passed unused
        process.env.TZ = 'America/Los_Angeles';
        prefs.savePrefs(prefs.defaultPrefs());
        await sync.syncAllReminders();
        expect(os.pending.size).toBe(1);
    });

    it('never hands iOS a time that is about to pass', async () => {
        const { db, sync } = await load();
        setClock('2027-05-01T13:59:58Z'); // two seconds before 10 AM New York
        await db.putPersonalItem(item({ startDate: '2027-05-01', reminder: { enabled: true, minutesBefore: 0 } }));
        await sync.syncAllReminders();
        expect(plugin.schedule).not.toHaveBeenCalled();
    });

    it('leaves a waiting notification alone in its last seconds', async () => {
        const { db, sync } = await load();
        setClock('2027-05-01T13:00:00Z');
        await db.putPersonalItem(item({ startDate: '2027-05-01', reminder: { enabled: true, minutesBefore: 0 } }));
        await sync.syncAllReminders();
        vi.setSystemTime(new Date('2027-05-01T13:59:59Z'));
        await sync.syncAllReminders();
        expect(os.pending.size).toBe(1);
    });

    it('tries again after the OS refuses to schedule', async () => {
        const { db, sync } = await load();
        await db.putPersonalItem(item());
        os.failSchedule = true;
        await expect(sync.syncAllReminders()).resolves.toBe(true);
        expect(os.pending.size).toBe(0);
        os.failSchedule = false;
        await sync.syncAllReminders();
        expect(os.pending.size).toBe(1);
    });

    it('schedules nothing and asks for nothing while permission is denied or undecided', async () => {
        const { db, sync } = await load();
        await db.putPersonalItem(item());
        for (const permission of ['denied', 'prompt']) {
            os.permission = permission;
            await sync.syncAllReminders();
        }
        expect(plugin.schedule).not.toHaveBeenCalled();
        expect(plugin.requestPermissions).not.toHaveBeenCalled();
        os.permission = 'granted';
        await sync.syncAllReminders();
        expect(os.pending.size).toBe(1);
    });
});

describe('the iOS pending limit', () => {
    const many = (count) => Array.from({ length: count }, (_, i) => item({
        id: `r${String(i).padStart(3, '0')}`,
        startDate: new Date(Date.UTC(2099, 0, 1) + i * DAY).toISOString().slice(0, 10),
    }));

    it('hands over only the soonest, and refills as earlier ones go', async () => {
        const { db, sync, service } = await load();
        const items = many(75);
        for (const it_ of [...items].reverse()) await db.putPersonalItem(it_);
        await sync.syncAllReminders();
        expect(sync.IOS_PENDING_LIMIT).toBeLessThanOrEqual(64);
        expect(os.pending.size).toBe(sync.IOS_PENDING_LIMIT);
        const held = () => new Set(os.pending.keys());
        expect(held().has(service.nativeReminderId('r000'))).toBe(true);
        expect(held().has(service.nativeReminderId('r060'))).toBe(false);
        expect(await sync.reminderSummary()).toEqual({ upcoming: 60, overflow: 15 });

        await db.deletePersonalItem('r000');
        await sync.syncAllReminders();
        expect(os.pending.size).toBe(60);
        expect(held().has(service.nativeReminderId('r060'))).toBe(true);
    });

    it('drops the latest one when an earlier reminder is added, cancelling first', async () => {
        const { db, sync, service } = await load();
        for (const it_ of many(60)) await db.putPersonalItem(it_);
        await sync.syncAllReminders();
        await db.putPersonalItem(item({ id: 'soon', startDate: '2098-01-01' }));
        let largest = 0;
        const add = plugin.schedule.getMockImplementation();
        plugin.schedule.mockImplementation(async (arg) => {
            const result = await add(arg);
            largest = Math.max(largest, os.pending.size);
            return result;
        });
        await sync.syncAllReminders();
        plugin.schedule.mockImplementation(add);
        expect(largest).toBe(60);
        expect(os.pending.has(service.nativeReminderId('soon'))).toBe(true);
        expect(os.pending.has(service.nativeReminderId('r059'))).toBe(false);
    });
});

describe('reminders on official TSA dates', () => {
    const official = [{ id: 'ev', startDate: '2027-05-10' }];
    const linked = (over = {}) => item({
        linkedOfficialEventId: 'ev', linkedOfficialDate: '2027-05-03', startDate: '2027-05-03', ...over,
    });

    it('follows a date TSA has moved', async () => {
        const { sync } = await load();
        const [next] = sync.followOfficialDates([linked()], official);
        expect(next).toMatchObject({ startDate: '2027-05-10', endDate: '2027-05-10', linkedOfficialDate: '2027-05-10' });
    });

    it('leaves a date the user chose, a removed event and other items alone', async () => {
        const { sync } = await load();
        const items = [linked({ startDate: '2027-05-01' }), linked({ linkedOfficialEventId: 'gone' }), item()];
        expect(sync.followOfficialDates(items, official)).toEqual(items);
    });

    it('follows older saved reminders only if they were never edited', async () => {
        const { sync } = await load();
        const old = linked({ linkedOfficialDate: undefined });
        expect(sync.followOfficialDates([old], official)[0].startDate).toBe('2027-05-10');
        expect(sync.followOfficialDates([{ ...old, updatedAt: '2' }], official)[0].startDate).toBe('2027-05-03');
    });

    it('schedules for the date in the current calendar', async () => {
        const { db, sync } = await load();
        const { CALENDAR_EVENTS } = await import('../../data/tsaCalendar.js');
        CALENDAR_EVENTS.push({ id: 'test-moved', title: 'Moved', startDate: '2099-06-02' });
        await db.putPersonalItem(linked({ linkedOfficialEventId: 'test-moved', linkedOfficialDate: '2099-06-01', startDate: '2099-06-01' }));
        await sync.syncAllReminders();
        expect(pendingTimes()[0].slice(0, 10)).toBe('2099-06-02');
    });
});

describe('browser reminders', () => {
    let shown;

    function stubNotification({ broken = false } = {}) {
        shown = [];
        class Notification {
            constructor(title) {
                if (broken) throw new TypeError('Illegal constructor');
                shown.push(title);
            }
        }
        Notification.permission = 'granted';
        vi.stubGlobal('window', {});
        vi.stubGlobal('Notification', Notification);
        platform.native = false;
    }

    // Two minutes ahead of the faked clock, in the device zone.
    const soon = () => {
        const at = new Date(Date.now() + 2 * 60 * 1000);
        const pad = (n) => String(n).padStart(2, '0');
        return {
            startDate: `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`,
            startTime: `${pad(at.getHours())}:${pad(at.getMinutes())}`,
            reminder: { enabled: true, minutesBefore: 0 },
        };
    };
    const advance = async (ms) => {
        await vi.advanceTimersByTimeAsync(ms);
        // The fake database answers through further timers.
        for (let i = 0; i < 10; i += 1) await vi.advanceTimersByTimeAsync(1);
    };

    it('shows a due reminder once, even after the calendar is read again', async () => {
        stubNotification();
        vi.useFakeTimers({ now: new Date('2027-05-01T12:00:00Z') });
        const { db, sync } = await load();
        const saved = db.putPersonalItem(item(soon()));
        await advance(5);
        await saved;
        const first = sync.syncAllReminders();
        await advance(5);
        await first;
        await advance(3 * 60 * 1000);
        expect(shown).toEqual(['Portfolio']);
        const again = sync.syncAllReminders();
        await advance(5);
        await again;
        await advance(10 * 60 * 1000);
        expect(shown).toEqual(['Portfolio']);
    });

    it('shows nothing for an item another tab deleted', async () => {
        stubNotification();
        vi.useFakeTimers({ now: new Date('2027-05-01T12:00:00Z') });
        const { db, sync } = await load();
        const saved = db.putPersonalItem(item(soon()));
        await advance(5);
        await saved;
        const first = sync.syncAllReminders();
        await advance(5);
        await first;
        const removed = db.deletePersonalItem('a'); // this tab is not told
        await advance(5);
        await removed;
        await advance(3 * 60 * 1000);
        expect(shown).toEqual([]);
    });

    it('stops claiming support when the browser refuses to show a notification', async () => {
        stubNotification({ broken: true });
        vi.useFakeTimers({ now: new Date('2027-05-01T12:00:00Z') });
        const { service } = await load();
        expect(service.isSupported()).toBe(true);
        service.setDeliveryHooks();
        service.scheduleEventReminder({ id: 'w', title: 't', body: 'b', fireAt: new Date(Date.now() + 1000) });
        await vi.advanceTimersByTimeAsync(1000);
        expect(service.isSupported()).toBe(false);
    });
});
