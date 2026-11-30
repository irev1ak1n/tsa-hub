// The Capacitor side of the lifecycle, with the plugins replaced. This checks
// the wiring only; it says nothing about how a real iPhone behaves.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createFakeIndexedDb } from '../../services/__tests__/fakeIndexedDb.js';

const appListeners = {};
const App = { addListener: vi.fn((name, fn) => { appListeners[name] = fn; }) };
const SplashScreen = { hide: vi.fn().mockResolvedValue() };
const Keyboard = { addListener: vi.fn() };
const StatusBar = { setStyle: vi.fn().mockResolvedValue() };
const notifications = {
    checkPermissions: vi.fn(),
    getPending: vi.fn(),
    schedule: vi.fn().mockResolvedValue({}),
    cancel: vi.fn().mockResolvedValue({}),
};

vi.mock('../platform.js', () => ({ isNativeApp: () => true, isExternalUrl: () => false, routeFromAppUrl: () => null }));
vi.mock('@capacitor/app', () => ({ App }));
vi.mock('@capacitor/browser', () => ({ Browser: {} }));
vi.mock('@capacitor/status-bar', () => ({ StatusBar, Style: { Light: 'L', Dark: 'D' } }));
vi.mock('@capacitor/splash-screen', () => ({ SplashScreen }));
vi.mock('@capacitor/keyboard', () => ({ Keyboard }));
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: notifications }));

let fake;

beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    fake = createFakeIndexedDb();
    vi.stubGlobal('indexedDB', fake.indexedDB);
    vi.stubGlobal('document', { documentElement: { classList: { add() {} }, getAttribute: () => 'dark' }, addEventListener() {} });
    vi.stubGlobal('MutationObserver', class { observe() {} });
    vi.stubGlobal('requestAnimationFrame', (fn) => fn());
    notifications.checkPermissions.mockResolvedValue({ display: 'granted' });
    notifications.getPending.mockResolvedValue({ notifications: [] });
});

afterEach(() => vi.unstubAllGlobals());

const future = (over = {}) => ({
    id: 'keep', type: 'reminder', title: 'Submit portfolio', startDate: '2099-03-01', startTime: '10:00', allDay: false,
    reminder: { enabled: true, minutesBefore: 60 }, ...over,
});

describe('native lifecycle', () => {
    it('turns appStateChange into suspend and resume', async () => {
        const lifecycle = await import('../../utils/lifecycle.js');
        const { initNative } = await import('../init.js');
        const seen = [];
        lifecycle.onSuspend(() => seen.push('suspend'));
        lifecycle.onResume(() => seen.push('resume'));
        await initNative();
        appListeners.appStateChange({ isActive: false });
        appListeners.appStateChange({ isActive: true });
        appListeners.appStateChange({ isActive: true });
        expect(seen).toEqual(['suspend', 'resume']);
    });

    it('still hides the splash screen if a setup step fails', async () => {
        const { initNative } = await import('../init.js');
        Keyboard.addListener.mockImplementationOnce(() => { throw new Error('plugin missing'); });
        await expect(initNative()).rejects.toThrow('plugin missing');
        expect(SplashScreen.hide).toHaveBeenCalled();
    });
});

describe('native reminders after a restart', () => {
    async function setup() {
        const db = await import('../../services/personalCalendarDb.js');
        const sync = await import('../../services/reminderSync.js');
        const service = await import('../../services/notificationService.js');
        return { db, sync, service };
    }
    const flush = () => new Promise((r) => setTimeout(r, 20));

    it('schedules a saved reminder the app was closed before scheduling', async () => {
        const { db, sync } = await setup();
        await db.putPersonalItem(future());
        await sync.syncAllReminders();
        await flush();
        expect(notifications.schedule).toHaveBeenCalledTimes(1);
        expect(notifications.schedule.mock.calls[0][0].notifications[0].title).toBe('Submit portfolio');
    });

    it('schedules once permission is turned on in iOS Settings', async () => {
        const { db, sync } = await setup();
        await db.putPersonalItem(future());
        notifications.checkPermissions.mockResolvedValue({ display: 'denied' });
        await sync.syncAllReminders();
        await flush();
        expect(notifications.schedule).not.toHaveBeenCalled();
        notifications.checkPermissions.mockResolvedValue({ display: 'granted' });
        await sync.syncAllReminders();
        await flush();
        expect(notifications.schedule).toHaveBeenCalledTimes(1);
    });

    it('cancels only notifications whose item has been deleted', async () => {
        const { db, sync, service } = await setup();
        await db.putPersonalItem(future());
        const orphan = service.nativeReminderId('deleted-just-before-termination');
        notifications.getPending.mockResolvedValue({ notifications: [{ id: orphan }, { id: service.nativeReminderId('keep') }] });
        await sync.syncAllReminders();
        await flush();
        const bulk = notifications.cancel.mock.calls.map((c) => c[0].notifications.map((n) => n.id));
        expect(bulk).toContainEqual([orphan]);
        expect(notifications.schedule).toHaveBeenCalled();
    });

    it('cancels nothing when the calendar cannot be read', async () => {
        const { sync } = await setup();
        fake.control.failOpens = 5;
        notifications.getPending.mockResolvedValue({ notifications: [{ id: 123 }] });
        expect(await sync.syncAllReminders()).toBe(false);
        await flush();
        expect(notifications.cancel).not.toHaveBeenCalled();
    });
});
