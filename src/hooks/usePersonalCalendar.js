import { useCallback, useEffect, useState } from 'react';
import { deletePersonalItem, genId, getAllPersonalItems, putPersonalItem } from '../services/personalCalendarDb.js';
import { cancelEventReminder } from '../services/notificationService.js';
import { armReminders, syncReminder } from '../services/reminderSync.js';
import { onResume } from '../utils/lifecycle.js';

// PERSONAL ITEM shape (stored in IndexedDB, never sent anywhere):
// {
//   id, type: 'event' | 'reminder', title,
//   startDate, endDate,           // "YYYY-MM-DD"
//   startTime, endTime,           // "HH:mm" or null
//   allDay,                       // boolean (events only; reminders are always point-in-time)
//   location, notes,
//   color,                        // optional swatch key
//   completed,                    // reminders only
//   reminder: { enabled, minutesBefore },
//     // Notification PREFERENCE, stored independently of whatever
//     // technology ends up delivering it — see src/services/
//     // notificationService.js. minutesBefore is one of the values in
//     // src/utils/reminders.js's REMINDER_OPTIONS, or null when disabled.
//     // Never store a browser-specific notification/timer id here; that's
//     // ephemeral scheduling state, not part of the reminder's definition.
//   linkedOfficialEventId,        // set only for a reminder created against
//     // a read-only Official TSA Calendar event (src/data/tsaCalendar.js),
//     // so the UI can show "Reminder set" on that event and let the user
//     // remove it. Official event data itself is never modified.
//   createdAt, updatedAt,         // ISO timestamps
// }

export function usePersonalCalendar() {
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const reload = useCallback(async () => {
        try {
            const rows = await getAllPersonalItems();
            setItems(rows);
            setError(null);
            // Re-arm every still-future reminder for this page life — any
            // timers from before a reload are gone (see notificationService
            // LIMITATIONS). Already-past reminders are left alone, not fired late.
            armReminders(rows);
        } catch (err) {
            setError(err.message || 'Could not load your local calendar items.');
        } finally {
            setLoading(false);
        }
    }, []);

    // Read again when the app comes back: another tab may have changed things,
    // and a read that failed while iOS was suspending the app gets a retry.
    useEffect(() => {
        reload();
        return onResume(reload);
    }, [reload]);

    // The editor gives each new item its id up front, so saving the same draft
    // twice (a retry, or a draft restored after the app was closed) replaces
    // the record instead of adding a second one.
    const createItem = useCallback(async (draft) => {
        const now = new Date().toISOString();
        const item = { ...draft, id: draft.id || genId(), createdAt: now, updatedAt: now };
        try {
            await putPersonalItem(item);
            setItems((prev) => [...prev.filter((it) => it.id !== item.id), item]);
            setError(null);
            syncReminder(item);
            return item;
        } catch (err) {
            setError(err.message || 'Could not save this item. It was not created.');
            throw err;
        }
    }, []);

    const updateItem = useCallback(async (id, patch) => {
        const updated = { ...patch, id, updatedAt: new Date().toISOString() };
        try {
            await putPersonalItem(updated);
            setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...updated } : it)));
            setError(null);
            syncReminder(updated);
            return updated;
        } catch (err) {
            setError(err.message || 'Could not save your changes.');
            throw err;
        }
    }, []);

    const removeItem = useCallback(async (id) => {
        try {
            await deletePersonalItem(id);
            setItems((prev) => prev.filter((it) => it.id !== id));
            setError(null);
            cancelEventReminder(id);
        } catch (err) {
            setError(err.message || 'Could not delete this item.');
            throw err;
        }
    }, []);

    const toggleComplete = useCallback(async (id) => {
        const current = items.find((it) => it.id === id);
        if (!current) return;
        await updateItem(id, { ...current, completed: !current.completed });
    }, [items, updateItem]);

    // Creates (or replaces) a personal reminder for a read-only Official TSA
    // Calendar event, without ever touching the official event's own data.
    const setOfficialReminder = useCallback(async (officialEvent, minutesBefore) => {
        const existing = items.find((it) => it.linkedOfficialEventId === officialEvent.id);
        const base = {
            type: 'reminder',
            title: officialEvent.title,
            startDate: officialEvent.startDate,
            endDate: officialEvent.startDate,
            startTime: '',
            allDay: false,
            location: officialEvent.location || '',
            notes: `Personal reminder for the official TSA event "${officialEvent.title}".`,
            completed: false,
            linkedOfficialEventId: officialEvent.id,
            reminder: { enabled: true, minutesBefore },
        };
        if (existing) return updateItem(existing.id, { ...existing, ...base });
        // One fixed id per official event: a double tap, or a tap before the
        // calendar has finished loading, cannot create a second reminder.
        return createItem({ ...base, id: `official-reminder-${officialEvent.id}` });
    }, [items, createItem, updateItem]);

    const removeOfficialReminder = useCallback(async (officialEventId) => {
        const existing = items.find((it) => it.linkedOfficialEventId === officialEventId);
        if (existing) await removeItem(existing.id);
    }, [items, removeItem]);

    return {
        items, loading, error,
        createItem, updateItem, removeItem, toggleComplete,
        setOfficialReminder, removeOfficialReminder,
        clearError: () => setError(null),
    };
}
