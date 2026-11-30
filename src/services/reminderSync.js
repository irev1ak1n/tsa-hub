// Keeps scheduled notifications in step with what is saved in the calendar.
// Runs at startup and every time the app comes back, which repairs anything a
// termination left half done: an item saved but never scheduled, one deleted
// but still scheduled, or permission turned on in iOS Settings meanwhile.

import { getAllPersonalItems } from './personalCalendarDb.js';
import {
    cancelEventReminder, cancelOrphanedNativeReminders, listNativeReminderIds,
    refreshNativePermission, scheduleEventReminder,
} from './notificationService.js';
import { computeReminderFireAt, normalizeReminder } from '../utils/reminders.js';
import copy from '../content/ui/calendar-items.js';

// The notification an item should have, or null when it should have none.
export function reminderEntry(item) {
    const reminder = normalizeReminder(item.reminder);
    if (!reminder.enabled || item.completed) return null;
    const fireAt = computeReminderFireAt(item, reminder.minutesBefore);
    return fireAt ? { id: item.id, title: item.title, body: copy.reminderNotification, fireAt } : null;
}

// Called after every create or update so the two never drift apart.
export function syncReminder(item) {
    const entry = reminderEntry(item);
    if (entry) scheduleEventReminder(entry);
    else cancelEventReminder(item.id);
}

// Past reminders are skipped, not fired late.
export function armReminders(items) {
    for (const item of items) {
        const entry = reminderEntry(item);
        if (!entry) cancelEventReminder(item.id);
        else if (entry.fireAt.getTime() > Date.now()) scheduleEventReminder(entry);
    }
}

export async function syncAllReminders() {
    await refreshNativePermission();
    // Order matters: list what the OS holds BEFORE reading the calendar. An item
    // is always saved before it is scheduled, so anything listed here that is
    // missing from the later read really has been deleted.
    const pending = await listNativeReminderIds();
    let items;
    try {
        items = await getAllPersonalItems();
    } catch {
        return false; // never cancel anything on a failed read
    }
    await cancelOrphanedNativeReminders(pending, items.map((item) => item.id));
    armReminders(items);
    return true;
}
