// ============================================================================
// NotificationService — the one place Calendar code asks for a reminder to
// be scheduled. Nothing else in the app should call the browser Notification
// API, a service worker, or (later) a native notification API directly.
//
// In the iOS app, Capacitor Local Notifications hands each reminder to iOS,
// which delivers it with the app closed. No server or push service is used.
//
// LIMITATIONS (never imply more than this in the UI):
//   - Website: a reminder only fires while a TSA Hub tab is open. A closed tab,
//     a closed browser or a suspended tab loses it. Reopening the app arms
//     whatever is still in the future.
//   - iOS keeps at most 64 pending notifications per app, so only the soonest
//     are handed over (see reminderSync.js) and the rest follow on later opens.
//   - iOS is given a fixed moment. After travelling to another time zone,
//     times are only recalculated when TSA Hub is next opened.
// What should be scheduled is decided in reminderSync.js.
// ============================================================================

import { isNativeApp } from '../native/platform.js';

// itemId -> { timeoutId, fireAt } (timeoutId is null for native reminders,
// which the OS owns).
const scheduled = new Map();

// In the native app the OS owns the trigger (Capacitor Local Notifications),
// so reminders fire with the app closed. Permission is asynchronous there, so
// the last known status is cached for the synchronous getters below.
let nativeStatus = 'default';

// Capacitor plugin proxies must never be returned from a promise (the proxy
// looks thenable and throws "not implemented"), so callers pass a function
// and only the call's own result comes back.
let pluginModule = null;
function withPlugin(fn) {
    pluginModule ||= import('@capacitor/local-notifications');
    return pluginModule.then((m) => fn(m.LocalNotifications));
}

function toNativeStatus(display) {
    if (display === 'granted') return 'granted';
    if (display === 'denied') return 'denied';
    return 'default';
}

// Stable positive 31-bit id derived from the item id (native ids are numeric).
export function nativeReminderId(id) {
    let h = 0;
    for (const ch of String(id)) h = (Math.imul(31, h) + ch.charCodeAt(0)) | 0;
    return (h & 0x7fffffff) || 1;
}

export async function refreshNativePermission() {
    if (!isNativeApp()) return getPermissionStatus();
    try {
        const res = await withPlugin((plugin) => plugin.checkPermissions());
        nativeStatus = toNativeStatus(res.display);
    } catch {
        // keep the cached value
    }
    return nativeStatus;
}

// Some browsers (Chrome on Android) have the Notification API but refuse to
// show one from a page. That is only found out by trying.
let webDeliveryFailed = false;

export function isSupported() {
    if (isNativeApp()) return true;
    if (webDeliveryFailed) return false;
    return typeof window !== 'undefined' && typeof Notification !== 'undefined';
}

export function getPermissionStatus() {
    if (isNativeApp()) return nativeStatus;
    if (!isSupported()) return 'unsupported';
    return Notification.permission; // 'granted' | 'denied' | 'default'
}

export async function requestPermission() {
    if (isNativeApp()) {
        try {
            const res = await withPlugin((plugin) => plugin.requestPermissions());
            nativeStatus = toNativeStatus(res.display);
        } catch {
            // keep the cached value
        }
        return nativeStatus;
    }
    if (!isSupported()) return 'unsupported';
    try {
        return await Notification.requestPermission();
    } catch {
        return getPermissionStatus();
    }
}

// Called with an entry just before a browser notification is shown. Resolving
// to false drops it: another tab may have deleted or changed the item.
let deliveryCheck = null;
let onDelivered = null;
export function setDeliveryHooks({ check, delivered } = {}) {
    deliveryCheck = check || null;
    onDelivered = delivered || null;
}

function show(entry) {
    if (!isSupported() || Notification.permission !== 'granted') return;
    try {
        // The tag makes a second tab replace the notification, not add one.
        new Notification(entry.title, { body: entry.body, tag: entry.id });
        onDelivered?.(entry);
    } catch {
        webDeliveryFailed = true;
    }
}

function fire(entry) {
    if (!deliveryCheck) {
        scheduled.delete(entry.id);
        show(entry);
        return;
    }
    const timer = scheduled.get(entry.id);
    Promise.resolve(deliveryCheck(entry)).catch(() => true).then((wanted) => {
        // Cancelled or replaced while the check was running.
        if (scheduled.get(entry.id) !== timer) return;
        scheduled.delete(entry.id);
        if (wanted) show(entry);
    });
}

// The plugin rejects a time that has passed, but its iOS code then still adds
// the request with no trigger, which delivers it at once. Nothing this close
// to now is handed over.
export const NATIVE_MIN_LEAD_MS = 3000;

function toNativeNotification(entry) {
    return {
        id: nativeReminderId(entry.id),
        title: entry.title,
        body: entry.body,
        schedule: { at: entry.fireAt, allowWhileIdle: true },
    };
}

// Hands a batch to the OS. A request with an id the OS already holds replaces
// it, so repeating this cannot create duplicates. Resolves to the entries the
// OS accepted.
export async function scheduleNativeReminders(entries) {
    if (!isNativeApp() || nativeStatus !== 'granted') return [];
    const due = entries.filter((e) => e.fireAt.getTime() - Date.now() > NATIVE_MIN_LEAD_MS);
    if (due.length === 0) return [];
    try {
        await withPlugin((plugin) => plugin.schedule({ notifications: due.map(toNativeNotification) }));
    } catch {
        return []; // tried again at the next sync
    }
    for (const entry of due) scheduled.set(entry.id, { timeoutId: null, fireAt: entry.fireAt });
    return due;
}

// entry: { id, title, body, fireAt: Date }. Replaces any existing timer for
// the same id, so callers never need to check "is one already scheduled".
export function scheduleEventReminder(entry) {
    cancelEventReminder(entry.id);
    const delay = entry.fireAt.getTime() - Date.now();
    if (delay <= 0) return false; // already past — nothing to arm
    if (isNativeApp()) {
        if (nativeStatus !== 'granted' || delay <= NATIVE_MIN_LEAD_MS) return false;
        scheduled.set(entry.id, { timeoutId: null, fireAt: entry.fireAt });
        withPlugin((plugin) => plugin.schedule({ notifications: [toNativeNotification(entry)] })).catch(() => {});
        return true;
    }
    if (!isSupported() || Notification.permission !== 'granted') return false;
    armWebTimer(entry);
    return true;
}

// setTimeout holds at most about 24.8 days; a longer delay overflows and fires
// at once. Longer waits are made of several timers.
const MAX_TIMER_MS = 2147483647;
// A suspended tab or phone runs timers late. Past this, the reminder is stale.
export const LATE_LIMIT_MS = 5 * 60 * 1000;

function armWebTimer(entry) {
    const delay = entry.fireAt.getTime() - Date.now();
    const timeoutId = setTimeout(() => {
        if (delay > MAX_TIMER_MS) {
            armWebTimer(entry);
            return;
        }
        if (Date.now() - entry.fireAt.getTime() > LATE_LIMIT_MS) scheduled.delete(entry.id);
        else fire(entry);
    }, Math.max(0, Math.min(delay, MAX_TIMER_MS)));
    scheduled.set(entry.id, { timeoutId, fireAt: entry.fireAt });
}

// Ids of notifications the OS is still holding for this app.
export async function listNativeReminderIds() {
    if (!isNativeApp()) return [];
    try {
        const res = await withPlugin((plugin) => plugin.getPending());
        return (res?.notifications || []).map((n) => n.id);
    } catch {
        return [];
    }
}

// Cancels held notifications that no longer belong to any calendar item.
export async function cancelOrphanedNativeReminders(pendingIds, itemIds) {
    if (!isNativeApp()) return 0;
    const wanted = new Set(itemIds.map(nativeReminderId));
    for (const id of [...scheduled.keys()]) if (!wanted.has(nativeReminderId(id))) scheduled.delete(id);
    const orphans = pendingIds.filter((id) => !wanted.has(Number(id)));
    if (orphans.length === 0) return 0;
    try {
        await withPlugin((plugin) => plugin.cancel({ notifications: orphans.map((id) => ({ id: Number(id) })) }));
        return orphans.length;
    } catch {
        return 0;
    }
}

export function cancelEventReminder(id) {
    const existing = scheduled.get(id);
    if (existing) {
        if (existing.timeoutId != null) clearTimeout(existing.timeoutId);
        scheduled.delete(id);
    }
    if (isNativeApp()) {
        withPlugin((plugin) => plugin.cancel({ notifications: [{ id: nativeReminderId(id) }] })).catch(() => {});
    }
}

// Cancel + reschedule in one call, so editing an event's time or its
// reminder preference can't leave a stale timer running alongside a new one.
export function updateEventReminder(entry) {
    cancelEventReminder(entry.id);
    return scheduleEventReminder(entry);
}

// Re-arms every still-future reminder in one pass — call this once when the
// Calendar data loads (app mount / page reload), since any timers from a
// previous page life are gone. Entries already in the past are silently
// skipped, not fired late.
export function rescheduleAll(entries) {
    for (const entry of entries) {
        if (entry.fireAt.getTime() > Date.now()) scheduleEventReminder(entry);
    }
}

export function isScheduled(id) {
    return scheduled.has(id);
}

// Browser only: whether a timer is already waiting for exactly this time.
export function isScheduledAt(id, fireAt) {
    return scheduled.get(id)?.fireAt.getTime() === fireAt.getTime();
}

// Browser only: drops every timer whose item no longer wants one.
export function cancelWebRemindersExcept(ids) {
    const wanted = new Set(ids);
    for (const id of [...scheduled.keys()]) if (!wanted.has(id)) cancelEventReminder(id);
}
