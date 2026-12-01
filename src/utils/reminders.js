// ============================================================================
// Portable reminder-preference helpers, shared by the Calendar editor UI and
// the notification-scheduling code. The reminder itself is stored as plain
// data ({ enabled, minutesBefore }) on a calendar item — see the PERSONAL
// ITEM shape docs in src/hooks/usePersonalCalendar.js — independent of
// whatever technology ends up delivering the notification (see
// src/services/notificationService.js for that boundary).
// ============================================================================

import { parseYmd } from './date.js';
import copy from '../content/ui/reminders.js';
import { fill } from '../content/fill.js';

// `minutesBefore: null` represents "no reminder" (kept out of the picker
// list itself — the UI renders that as an explicit toggle-off rather than
// one more option in the same dropdown).
export const REMINDER_OPTIONS = [
    { id: 'at-time', get label() { return copy.atEventTime; }, minutesBefore: 0 },
    { id: 'm5', get label() { return copy.n5MinutesBefore; }, minutesBefore: 5 },
    { id: 'm10', get label() { return copy.n10MinutesBefore; }, minutesBefore: 10 },
    { id: 'm15', get label() { return copy.n15MinutesBefore; }, minutesBefore: 15 },
    { id: 'm30', get label() { return copy.n30MinutesBefore; }, minutesBefore: 30 },
    { id: 'h1', get label() { return copy.n1HourBefore; }, minutesBefore: 60 },
    { id: 'd1', get label() { return copy.n1DayBefore; }, minutesBefore: 60 * 24 },
    { id: 'w1', get label() { return copy.n1WeekBefore; }, minutesBefore: 60 * 24 * 7 },
];

export function reminderLabel(minutesBefore) {
    return REMINDER_OPTIONS.find((o) => o.minutesBefore === minutesBefore)?.label || null;
}

export const MINUTES_PER_DAY = 60 * 24;
export const CUSTOM_UNITS = [
    { id: 'minutes', size: 1, get label() { return copy.minutesUnit; } },
    { id: 'hours', size: 60, get label() { return copy.hoursUnit; } },
    { id: 'days', size: MINUTES_PER_DAY, get label() { return copy.daysUnit; } },
];
export const MAX_MINUTES_BEFORE = 365 * MINUTES_PER_DAY;

// A custom lead time as { amount, unit }, using the largest unit that is exact.
export function splitMinutes(minutes) {
    const unit = [...CUSTOM_UNITS].reverse().find((u) => minutes > 0 && minutes % u.size === 0) || CUSTOM_UNITS[0];
    return { amount: minutes / unit.size, unit: unit.id };
}

// null when the amount is not a whole number in range.
export function joinMinutes(amount, unitId) {
    const unit = CUSTOM_UNITS.find((u) => u.id === unitId);
    if (!unit || String(amount).trim() === '') return null;
    const total = Number(amount) * unit.size;
    return Number.isInteger(Number(amount)) && total >= 0 && total <= MAX_MINUTES_BEFORE ? total : null;
}

// The preset's label, or wording for a custom lead time.
export function describeReminder(minutesBefore) {
    const preset = reminderLabel(minutesBefore);
    if (preset || !Number.isFinite(minutesBefore) || minutesBefore < 0) return preset;
    const { amount, unit } = splitMinutes(minutesBefore);
    return fill(copy.customBefore, [amount, CUSTOM_UNITS.find((u) => u.id === unit).label.toLowerCase()]);
}

// What an item is, for wording and for the per-kind switches in Settings.
export const NOTIFICATION_KINDS = ['event', 'deadline', 'milestone', 'reminder'];

export function notificationKind(item) {
    // A reminder set on an official TSA date.
    if (item.linkedOfficialEventId) return /\bdeadline\b|\bdue\b/i.test(item.title || '') ? 'deadline' : 'event';
    if (item.type !== 'reminder') return 'event';
    return item.reminderKind === 'deadline' || item.reminderKind === 'milestone' ? item.reminderKind : 'reminder';
}

export function defaultReminder() {
    return { enabled: false, minutesBefore: null };
}

export function normalizeReminder(reminder) {
    if (!reminder || typeof reminder.minutesBefore !== 'number') return defaultReminder();
    return { enabled: !!reminder.enabled, minutesBefore: reminder.minutesBefore };
}

// Anchor time for an all-day item, since "X minutes before" needs an actual
// clock time to count back from and an all-day item has none. 9:00 AM local
// is the default (changeable in Settings) — not an official TSA time.
export const DEFAULT_ALL_DAY_TIME = '09:00';

export const isUntimed = (item) => !!item.allDay || !item.startTime;

// Computes the actual local Date a reminder should fire at, for a calendar
// item shaped like { startDate, startTime, allDay } (works for both the
// normalized merged-item shape and a raw personal item). Returns null when
// there isn't enough information to schedule anything real.
//
// Saved dates and times are wall-clock values with no time zone, so the result
// is worked out in whatever zone the device is in now.
export function computeReminderFireAt(item, minutesBefore, { allDayTime = DEFAULT_ALL_DAY_TIME } = {}) {
    if (typeof minutesBefore !== 'number' || !Number.isFinite(minutesBefore)) return null;
    const day = parseYmd(item.startDate);
    if (!day) return null;
    const [h, m] = (isUntimed(item) ? allDayTime : item.startTime).split(':').map(Number);
    // Whole days count back on the calendar, so "1 day before" keeps the same
    // clock time across a daylight saving change.
    const wholeDays = minutesBefore % MINUTES_PER_DAY === 0 ? minutesBefore / MINUTES_PER_DAY : 0;
    const anchor = new Date(day);
    anchor.setDate(anchor.getDate() - wholeDays);
    anchor.setHours(h || 0, m || 0, 0, 0);
    return new Date(anchor.getTime() - (wholeDays ? 0 : minutesBefore) * 60 * 1000);
}
