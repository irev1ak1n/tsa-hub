// Interruption, termination and recovery (docs/INTERRUPTION_AUDIT.md).
// "Restart" means the modules are loaded again while storage is kept, which is
// what happens when iOS ends the app and the user opens it later.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createFakeIndexedDb } from './fakeIndexedDb.js';
import { createLifecycle } from '../../utils/lifecycle.js';
import { createEventsRefresher, EVENTS_MAX_AGE_MS } from '../eventsRefresher.js';
import { msUntilNextDay } from '../../utils/day.js';

vi.mock('../supabase.js', () => ({ supabase: {} }));

function memoryStorage() {
    const data = new Map();
    return {
        data,
        getItem: (k) => (data.has(k) ? data.get(k) : null),
        setItem: (k, v) => { data.set(k, String(v)); },
        removeItem: (k) => { data.delete(k); },
    };
}

let storage;
let fake;

beforeEach(() => {
    storage = memoryStorage();
    fake = createFakeIndexedDb();
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('indexedDB', fake.indexedDB);
    vi.resetModules();
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

const restart = () => vi.resetModules();
const item = (over = {}) => ({ id: 'a', type: 'event', title: 'Practice', startDate: '2027-03-01', allDay: true, ...over });

describe('background and foreground', () => {
    function targets() {
        const make = () => {
            const handlers = {};
            return {
                addEventListener: (type, fn) => { handlers[type] = fn; },
                fire: (type) => handlers[type]?.(),
            };
        };
        return { doc: Object.assign(make(), { visibilityState: 'visible' }), win: make() };
    }

    it('delivers each change once, even when several sources report it', () => {
        const { doc, win } = targets();
        const life = createLifecycle({ doc, win });
        const seen = [];
        life.onSuspend(() => seen.push('suspend'));
        life.onResume(() => seen.push('resume'));

        doc.visibilityState = 'hidden';
        doc.fire('visibilitychange');
        win.fire('pagehide');
        life.emitSuspend(); // native appStateChange for the same transition
        doc.visibilityState = 'visible';
        doc.fire('visibilitychange');
        win.fire('pageshow');
        life.emitResume();
        expect(seen).toEqual(['suspend', 'resume']);
    });

    it('does not treat the first page show as a return', () => {
        const { doc, win } = targets();
        const life = createLifecycle({ doc, win });
        const resumed = vi.fn();
        life.onResume(resumed);
        win.fire('pageshow');
        expect(resumed).not.toHaveBeenCalled();
    });

    it('keeps running other handlers when one fails, and can unsubscribe', () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const { doc, win } = targets();
        const life = createLifecycle({ doc, win });
        const good = vi.fn();
        life.onOnline(() => { throw new Error('boom'); });
        const off = life.onOnline(good);
        win.fire('online');
        off();
        win.fire('online');
        expect(good).toHaveBeenCalledTimes(1);
    });
});

describe('calendar storage', () => {
    it('keeps saved items across a termination and restart', async () => {
        let db = await import('../personalCalendarDb.js');
        await db.putPersonalItem(item());
        restart();
        db = await import('../personalCalendarDb.js');
        expect(await db.getAllPersonalItems()).toEqual([item()]);
    });

    it('does not report a save that never committed', async () => {
        const db = await import('../personalCalendarDb.js');
        fake.control.abortCommits = 1;
        await expect(db.putPersonalItem(item())).rejects.toThrow('QuotaExceededError');
        expect(fake.disk.size).toBe(0);
        await db.putPersonalItem(item());
        expect(fake.disk.size).toBe(1);
    });

    it('does not report a delete that never committed', async () => {
        const db = await import('../personalCalendarDb.js');
        await db.putPersonalItem(item());
        fake.control.abortCommits = 1;
        await expect(db.deletePersonalItem('a')).rejects.toThrow();
        expect(fake.disk.size).toBe(1);
    });

    it('reconnects when iOS drops the connection in the background', async () => {
        const db = await import('../personalCalendarDb.js');
        await db.putPersonalItem(item());
        fake.control.connections[0].dead = true;
        await db.putPersonalItem(item({ id: 'b' }));
        expect((await db.getAllPersonalItems()).map((i) => i.id).sort()).toEqual(['a', 'b']);
        expect(fake.control.opens).toBe(2);
    });

    it('reconnects after the browser reports the connection closed', async () => {
        const db = await import('../personalCalendarDb.js');
        await db.putPersonalItem(item());
        fake.control.connections[0].dead = true;
        fake.control.connections[0].onclose();
        expect(await db.getAllPersonalItems()).toHaveLength(1);
    });

    it('does not remember a failed open', async () => {
        const db = await import('../personalCalendarDb.js');
        fake.control.failOpens = 2;
        await expect(db.getAllPersonalItems()).rejects.toThrow();
        expect(await db.getAllPersonalItems()).toEqual([]);
    });

    it('stores one record when the same draft is saved twice', async () => {
        const db = await import('../personalCalendarDb.js');
        await Promise.all([db.putPersonalItem(item()), db.putPersonalItem(item())]);
        expect(fake.disk.size).toBe(1);
    });
});

describe('unfinished work', () => {
    it('survives a restart and expires on time', async () => {
        vi.useFakeTimers({ now: new Date('2027-01-01T12:00:00Z') });
        let drafts = await import('../../utils/drafts.js');
        drafts.saveDraft('feedback', 'half written');
        restart();
        drafts = await import('../../utils/drafts.js');
        vi.setSystemTime(new Date('2027-01-02T11:00:00Z'));
        expect(drafts.loadDraft('feedback', drafts.FORM_DRAFT_MS)).toBe('half written');
        vi.setSystemTime(new Date('2027-01-03T12:00:00Z'));
        drafts.pruneDrafts();
        expect(storage.data.size).toBe(0);
    });

    it('throws away a damaged draft instead of failing', async () => {
        const drafts = await import('../../utils/drafts.js');
        storage.setItem('tsa-hub-draft:report', '{cut off');
        expect(drafts.loadDraft('report', drafts.FORM_DRAFT_MS)).toBeNull();
        expect(storage.data.size).toBe(0);
    });

    it('carries on when storage is full', async () => {
        const drafts = await import('../../utils/drafts.js');
        vi.stubGlobal('localStorage', { ...storage, setItem: () => { throw new Error('QuotaExceededError'); } });
        expect(() => drafts.saveDraft('feedback', 'x')).not.toThrow();
    });
});

describe('saved preferences', () => {
    it('restores saved events, state and theme after a long absence', async () => {
        const { loadState, STATE_KEY } = await import('../../context/appState.js');
        const saved = { prefs: { name: '', state: 'Ohio' }, theme: 'light', myEvents: ['x', 'y'], coachCount: 2, quickActions: ['a'] };
        storage.setItem(STATE_KEY, JSON.stringify(saved));
        expect(loadState()).toEqual(saved);
    });

    it('loses only the damaged field, not everything', async () => {
        const { parseState } = await import('../../context/appState.js');
        const state = parseState(JSON.stringify({ prefs: 'bad', theme: 'light', myEvents: null, quickActions: 'bad' }));
        expect(state).toMatchObject({ theme: 'light', myEvents: [], quickActions: null, prefs: { name: '', state: '' } });
        expect(parseState(JSON.stringify({ myEvents: ['x', 'x', null] })).myEvents).toEqual(['x']);
    });

    it('starts clean from unreadable data', async () => {
        const { parseState, EMPTY_STATE } = await import('../../context/appState.js');
        for (const raw of ['{cut', 'null', '[]', '"text"', '42']) expect(parseState(raw)).toEqual(EMPTY_STATE);
    });
});

describe('Event Recommender progress', () => {
    const options = { defaultOrder: ['a', 'b', 'c'], stepCount: 7 };
    const progress = {
        step: 4, division: 'HS', intOrder: ['c', 'a', 'b'], snapshot: null, editing: false,
        workRank: ['robot'], careers: ['eng'], time: 'low', teamAvail: '', placement: { p: 'prefer' }, showResults: false,
    };
    const load = async () => (await import('../recommenderProgress.js')).loadProgress(options);

    it('comes back after the app is terminated', async () => {
        (await import('../recommenderProgress.js')).saveProgress(progress);
        restart();
        expect(await load()).toEqual(progress);
    });

    it('is kept for weeks, then dropped', async () => {
        vi.useFakeTimers({ now: new Date('2027-01-01') });
        (await import('../recommenderProgress.js')).saveProgress(progress);
        vi.setSystemTime(new Date('2027-01-29'));
        expect(await load()).not.toBeNull();
        vi.setSystemTime(new Date('2027-02-02'));
        expect(await load()).toBeNull();
    });

    it('stores nothing for an untouched quiz, and Restart clears it', async () => {
        const service = await import('../recommenderProgress.js');
        service.saveProgress(progress);
        service.saveProgress({ ...progress, step: 0, division: '' });
        expect(storage.data.size).toBe(0);
    });

    it('repairs saved data that no longer fits the quiz', async () => {
        const { normalizeProgress } = await import('../recommenderProgress.js');
        const fixed = normalizeProgress({ ...progress, version: 1, step: 99, intOrder: ['old'], editing: true, careers: [1, 'a', 'b', 'c', 'd'], placement: { p: 'x' } }, options);
        expect(fixed).toMatchObject({ step: 6, intOrder: ['a', 'b', 'c'], editing: false, careers: ['a', 'b', 'c'], placement: {} });
        expect(normalizeProgress({ ...progress, version: 99 }, options)).toBeNull();
    });
});

describe('returning later and reconnecting', () => {
    const rows = [{ id: 'x' }];
    function make(fetchRows) {
        let time = 0;
        const apply = vi.fn();
        const refresher = createEventsRefresher({ fetchRows, apply, now: () => time });
        return { refresher, apply, advance: (ms) => { time += ms; } };
    }

    it('refreshes after days away, but not on a quick app switch', async () => {
        const fetchRows = vi.fn().mockResolvedValue(rows);
        const { refresher, apply, advance } = make(fetchRows);
        refresher.markFresh();
        advance(30 * 1000);
        expect(await refresher.refreshIfStale()).toBe(false);
        advance(3 * 24 * 60 * 60 * 1000);
        expect(await refresher.refreshIfStale()).toBe(true);
        expect(apply).toHaveBeenCalledWith(rows);
        expect(fetchRows).toHaveBeenCalledTimes(1);
    });

    it('recovers when the connection returns, without losing what is shown', async () => {
        const fetchRows = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(rows);
        const { refresher, apply } = make(fetchRows);
        expect(await refresher.refreshIfStale()).toBe(false);
        expect(apply).not.toHaveBeenCalled();
        expect(await refresher.refreshIfStale()).toBe(true);
        expect(apply).toHaveBeenCalledTimes(1);
    });

    it('shares one request between resume and online, and ignores an empty reply', async () => {
        const fetchRows = vi.fn().mockResolvedValue([]);
        const { refresher, apply, advance } = make(fetchRows);
        refresher.markFresh();
        advance(EVENTS_MAX_AGE_MS);
        await Promise.all([refresher.refreshIfStale(), refresher.refreshIfStale()]);
        expect(fetchRows).toHaveBeenCalledTimes(1);
        expect(apply).not.toHaveBeenCalled();
    });

    it('finds the next midnight', () => {
        expect(msUntilNextDay(new Date(2027, 0, 31, 23, 59, 0))).toBe(61 * 1000);
        expect(msUntilNextDay(new Date(2027, 0, 1, 0, 0, 1))).toBe(24 * 60 * 60 * 1000);
    });
});

describe('browser reminders', () => {
    function stubNotification() {
        const shown = [];
        class Notification { constructor(title) { shown.push(title); } }
        Notification.permission = 'granted';
        vi.stubGlobal('window', {});
        vi.stubGlobal('Notification', Notification);
        return shown;
    }
    const day = 24 * 60 * 60 * 1000;

    it('does not fire a reminder weeks early', async () => {
        const shown = stubNotification();
        vi.useFakeTimers({ now: new Date('2027-01-01') });
        const service = await import('../notificationService.js');
        service.scheduleEventReminder({ id: 'far', title: 'State conference', body: '', fireAt: new Date(Date.now() + 60 * day) });
        await vi.advanceTimersByTimeAsync(59 * day);
        expect(shown).toEqual([]);
        await vi.advanceTimersByTimeAsync(day);
        expect(shown).toEqual(['State conference']);
    });

    it('does not show a stale reminder after a long suspension', async () => {
        const shown = stubNotification();
        vi.useFakeTimers({ now: new Date('2027-01-01') });
        const service = await import('../notificationService.js');
        service.scheduleEventReminder({ id: 'late', title: 'Meeting', body: '', fireAt: new Date(Date.now() + 60 * 1000) });
        vi.setSystemTime(Date.now() + 3 * day); // asleep: time passed, timers did not run
        await vi.advanceTimersByTimeAsync(60 * 1000);
        expect(shown).toEqual([]);
        expect(service.isScheduled('late')).toBe(false);
    });

    it('wants no notification for a completed reminder', async () => {
        const { reminderEntry } = await import('../reminderSync.js');
        const withReminder = item({ reminder: { enabled: true, minutesBefore: 0 } });
        expect(reminderEntry(withReminder)).not.toBeNull();
        expect(reminderEntry({ ...withReminder, completed: true })).toBeNull();
    });
});

describe('sending feedback over a bad connection', () => {
    const ok = { ok: true, json: async () => ({ ok: true }) };

    it('gives up on a request that never answers, so it can be retried', async () => {
        vi.useFakeTimers();
        const fetch = vi.fn((_url, { signal }) => new Promise((_resolve, reject) => {
            signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }));
        vi.stubGlobal('fetch', fetch);
        const service = await import('../feedbackService.js');
        const pending = service.submitFeedback('stuck');
        await vi.advanceTimersByTimeAsync(service.SUBMIT_TIMEOUT_MS);
        expect(await pending).toEqual({ ok: false, error: 'network error' });
        fetch.mockImplementation(async () => ok);
        expect(await service.submitFeedback('stuck')).toEqual({ ok: true });
    });

    it('sends once however many times Send is pressed', async () => {
        const fetch = vi.fn(async () => ok);
        vi.stubGlobal('fetch', fetch);
        const service = await import('../feedbackService.js');
        const results = await Promise.all([service.submitReport('same'), service.submitReport('same'), service.submitReport('same')]);
        expect(results.every((r) => r.ok)).toBe(true);
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('works again after going offline and coming back', async () => {
        const fetch = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(ok);
        vi.stubGlobal('fetch', fetch);
        const service = await import('../feedbackService.js');
        expect((await service.submitFeedback('offline')).ok).toBe(false);
        expect((await service.submitFeedback('offline')).ok).toBe(true);
    });
});
